#!/usr/bin/env node
/**
 * Test one migration's revert against a real PGlite database.
 *
 * RULING 2026-12-21 (D-5): where supabase/rollbacks/<NNNN>_revert.sql exists, that file is the
 * one executable revert and is what this script runs (it may keep nothing: its whole text runs,
 * and S2 must equal S0). Otherwise the migration's own REVERT block is used, as below.
 *
 *   node scripts/verify-migration-reverts.mjs <migration-file-name> [more file names]
 *
 * Each file runs in a fresh in-process PGlite, with the same setup, Supabase shim
 * (supabase/pglite-prelude.sql) and file order as scripts/check-pglite.mjs. That
 * script runs every gate when imported, so its setup is copied here, not imported.
 *
 *   1. Read the REVERT block: the lines strictly between "-- REVERT BEGIN" and
 *      "-- REVERT END". Each line loses its leading "-- ". The lines
 *      "-- REVERT KEEPS column table.column", "-- REVERT KEEPS table name" and "-- REVERT KEEPS constraint table.name" are
 *      not executed; they declare items the revert deliberately keeps.
 *   2. Apply every migration that sorts before the file, then snapshot state S0.
 *   3. Apply the file as written, one exec, then the REVERT block, one exec.
 *   4. Snapshot S2 and diff it against S0. Every difference must belong to a KEPT item.
 *
 * A KEPT item covers each catalogue line named by it or under it: "table t" (public.t)
 * covers its columns, constraints, policies, indexes, triggers and privileges;
 * "column t.c" covers that column only; "constraint t.c" covers that constraint only. A name without a schema means public.
 *
 * Block lines must be SQL once the "-- " is removed; prose inside the block is a SQL
 * error and fails the file. Output: one PASS or FAIL line per file.
 *
 * Local PGlite only: no network, no Supabase project, no environment secrets.
 * Not wired into package.json or the gates. Exit 0 only if every file passes.
 */
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const PRELUDE = join(ROOT, 'supabase', 'pglite-prelude.sql')
const ROLLBACKS = join(ROOT, 'supabase', 'rollbacks')

// ── catalogue snapshot ───────────────────────────────────────────────────────
// Each query yields one text column, `line`, per item. The item's name follows
// its kind word; isKept() reads that name.
const SYS = `n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_toast%' and n.nspname not like 'pg_temp%'`
const REL = `('r', 'p', 'v', 'm', 'f', 'S')`
const WHO = `case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end || ' ' || a.privilege_type || case when a.is_grantable then ' grantable' else '' end`
const SNAPSHOT = [
  `select 'schema ' || n.nspname as line from pg_namespace n where ${SYS}`,
  `select 'rel ' || n.nspname || '.' || c.relname || ' kind=' || c.relkind::text || ' rls=' || c.relrowsecurity
     || ' force=' || c.relforcerowsecurity || ' opts=' || coalesce(array_to_string(c.reloptions, ','), '') as line
   from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ${REL} and ${SYS}`,
  `select 'col ' || n.nspname || '.' || c.relname || '.' || a.attname || ' type=' || format_type(a.atttypid, a.atttypmod)
     || ' notnull=' || a.attnotnull || ' identity=' || a.attidentity::text || ' generated=' || a.attgenerated::text
     || ' default=' || coalesce(pg_get_expr(d.adbin, d.adrelid), '') as line
   from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
   left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where a.attnum > 0 and not a.attisdropped and c.relkind in ${REL} and ${SYS}`,
  `select 'con ' || n.nspname || '.' || c.relname || '.' || co.conname || ' ' || pg_get_constraintdef(co.oid) as line
   from pg_constraint co join pg_class c on c.oid = co.conrelid join pg_namespace n on n.oid = c.relnamespace
   where ${SYS}`,
  `select 'type ' || n.nspname || '.' || t.typname || ' ' || t.typtype::text
     || ' base=' || coalesce(format_type(nullif(t.typbasetype, 0), t.typtypmod), '')
     || ' labels=' || coalesce((select string_agg(e.enumlabel, ',' order by e.enumsortorder)
                                from pg_enum e where e.enumtypid = t.oid), '') as line
   from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typtype in ('e', 'd') and ${SYS}`,
  `select 'fn ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid)
     || ') acl=' || coalesce((select string_agg(x::text, ',' order by x::text) from unnest(p.proacl) x), '') || ' ' || pg_get_functiondef(p.oid) as line
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.prokind in ('f', 'p') and ${SYS}`, // RULING 2026-12-20: fn ACL text is sorted; aclitem order is not schema state, so a revert that re-grants in another order is not a diff.
  `select 'rpriv ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || ${WHO} as line
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace, aclexplode(p.proacl) a
   where p.proacl is not null and ${SYS}`,
  `select 'tpriv ' || n.nspname || '.' || c.relname || ' ' || ${WHO} as line
   from pg_class c join pg_namespace n on n.oid = c.relnamespace, aclexplode(c.relacl) a
   where c.relacl is not null and c.relkind in ${REL} and ${SYS}`,
  `select 'cpriv ' || n.nspname || '.' || c.relname || '.' || att.attname || ' ' || ${WHO} as line
   from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace,
     aclexplode(att.attacl) a
   where att.attacl is not null and not att.attisdropped and ${SYS}`,
  `select 'defacl ' || pg_get_userbyid(d.defaclrole) || ' ns=' || case when d.defaclnamespace = 0 then '-'
     else d.defaclnamespace::regnamespace::text end || ' objtype=' || d.defaclobjtype::text || ' ' || ${WHO} as line
   from pg_default_acl d, aclexplode(d.defaclacl) a`,
  `select 'trg ' || n.nspname || '.' || c.relname || '.' || t.tgname || ' ' || pg_get_triggerdef(t.oid) as line
   from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and ${SYS}`,
  `select 'pol ' || schemaname || '.' || tablename || '.' || policyname || ' ' || permissive || ' cmd=' || cmd
     || ' roles=' || array_to_string(roles, ',') || ' qual=' || coalesce(qual, '')
     || ' check=' || coalesce(with_check, '') as line
   from pg_policies`,
  `select 'view ' || n.nspname || '.' || c.relname || ' ' || pg_get_viewdef(c.oid, true) as line
   from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('v', 'm') and ${SYS}`,
  `select 'idx ' || schemaname || '.' || tablename || '.' || indexname || ' ' || indexdef as line
   from pg_indexes where schemaname not in ('pg_catalog', 'information_schema') and schemaname not like 'pg_toast%'`,
]

async function snapshot(db) {
  const lines = new Set()
  for (const sql of SNAPSHOT) {
    for (const { line } of (await db.query(sql)).rows) lines.add(line.replace(/\s+/g, ' ').trim())
  }
  return lines
}

// ── REVERT block ─────────────────────────────────────────────────────────────
const BEGIN = /^\s*--\s*REVERT BEGIN\s*$/
const END = /^\s*--\s*REVERT END\s*$/
const KEEPS = /^\s*--\s*REVERT KEEPS\s+(table|column|constraint)\s+(\S+)/

// "table t" -> "public.t"; "column t.c" and "constraint t.c" -> "public.t.c". Schema-qualified names pass through. RULING 2026-12-20: a constraint is its own catalogue line, so a KEPT column does not cover its FK; declare it as "constraint".
function keptToken(kind, name) {
  const bare = kind === 'table' ? 1 : 2
  const parts = name.split('.').length
  if (parts !== bare && parts !== bare + 1) {
    throw new Error(`REVERT KEEPS ${kind} ${name}: write ${bare === 1 ? 'table' : 'table.' + kind}`)
  }
  return parts === bare ? `public.${name}` : name
}

function parseRevert(text) {
  const lines = text.split(/\r?\n/)
  const begins = lines.flatMap((l, i) => (BEGIN.test(l) ? [i] : []))
  const ends = lines.flatMap((l, i) => (END.test(l) ? [i] : []))
  if (begins.length === 0 && ends.length === 0) throw new Error('no REVERT block')
  if (begins.length !== 1 || ends.length !== 1 || ends[0] < begins[0]) {
    throw new Error('REVERT BEGIN and REVERT END must each appear once, in that order')
  }
  const kept = []
  const sql = []
  for (const line of lines.slice(begins[0] + 1, ends[0])) {
    const keep = line.match(KEEPS)
    if (keep) kept.push(keptToken(keep[1], keep[2]))
    else sql.push(line.replace(/^--\s?/, ''))
  }
  return { sql: sql.join('\n'), kept }
}

// A catalogue line is KEPT when its name is a KEPT token or sits under one.
const NAME = /^\w+ ([^\s(]+)/
function isKept(line, kept) {
  const name = line.match(NAME)?.[1] ?? ''
  return kept.some((k) => name === k || name.startsWith(`${k}.`))
}

// ── per-file check ───────────────────────────────────────────────────────────
const fail = (msg) => ({ ok: false, msg })

async function step(label, fn) {
  try {
    return await fn()
  } catch (e) {
    throw new Error(`${label}: ${String(e.message).split('\n')[0]}`)
  }
}

async function checkFile(file, files) {
  const idx = files.indexOf(file)
  if (idx === -1) return fail('not a file in supabase/migrations')
  let revert
  const rollback = join(ROLLBACKS, `${file.slice(0, 4)}_revert.sql`)
  try {
    revert = existsSync(rollback)
      ? { sql: readFileSync(rollback, 'utf8'), kept: [], source: `supabase/rollbacks/${file.slice(0, 4)}_revert.sql` }
      : { ...parseRevert(readFileSync(join(MIGRATIONS, file), 'utf8')), source: 'REVERT block' }
  } catch (e) {
    return fail(e.message)
  }

  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await step('prelude', () => db.exec(readFileSync(PRELUDE, 'utf8')))
    for (const f of files.slice(0, idx)) {
      await step(`S0 build stopped at ${f}`, () => db.exec(readFileSync(join(MIGRATIONS, f), 'utf8')))
    }
    const s0 = await snapshot(db)
    await step('target did not apply', () => db.exec(readFileSync(join(MIGRATIONS, file), 'utf8')))
    await step(`${revert.source} failed`, () => db.exec(revert.sql))
    const s2 = await snapshot(db)

    const all = [
      ...[...s0].filter((l) => !s2.has(l)).map((l) => `-${l}`),
      ...[...s2].filter((l) => !s0.has(l)).map((l) => `+${l}`),
    ].sort()
    const uncovered = all.filter((d) => !isKept(d.slice(1), revert.kept))
    if (uncovered.length) {
      const first = uncovered.slice(0, 3).map((d) => d.slice(0, 160)).join(' ; ')
      return fail(`${revert.source}: ${uncovered.length} difference(s) not covered by KEPT; first: ${first}`)
    }
    return {
      ok: true,
      msg: `${revert.source}: ${all.length} difference(s) between S0 and S2, all covered by ${revert.kept.length} KEPT item(s)`,
    }
  } catch (e) {
    return fail(e.message)
  } finally {
    await db.close()
  }
}

// ── main ─────────────────────────────────────────────────────────────────────
const names = process.argv.slice(2)
if (names.length === 0) {
  console.error('usage: node scripts/verify-migration-reverts.mjs <migration-file-name> [more file names]')
  process.exit(2)
}
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
let pass = true
for (const name of names) {
  const r = await checkFile(name, files)
  if (!r.ok) pass = false
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${name}: ${r.msg}`)
}
process.exitCode = pass ? 0 : 1

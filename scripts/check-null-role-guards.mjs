#!/usr/bin/env node
/**
 * `node scripts/check-null-role-guards.mjs` — part of `npm run check:security`.
 *
 * bug-review 2026-12-15 #34. 0275 named this gate but it was never written.
 * It builds the whole migration chain in an in-process PGlite (no Docker, no
 * network), reads every function in `public` from pg_proc as the chain leaves
 * it (the final body, whatever migration last replaced it), and fails on:
 *
 *   1. a NULL-unsafe role guard: a role variable compared with `not in (` /
 *      `<>` / `!=` without coalesce() or an `is null` test (the 0275 class);
 *   2. a SECURITY DEFINER function that `authenticated` may execute and whose
 *      body has no role or ownership check (the bug-review #1 class), unless it
 *      is on the commented allow-list in allowed-unguarded-definer-functions.mjs.
 *
 * It also fails on a stale allow-list entry, so the list cannot silently rot.
 *
 *   node scripts/check-null-role-guards.mjs           # run the gate
 *   node scripts/check-null-role-guards.mjs --verbose # also list what passed
 */
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyse } from './null-role-guards.mjs'
import { ALLOWED_UNGUARDED_DEFINER_FUNCTIONS } from './allowed-unguarded-definer-functions.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const verbose = process.argv.includes('--verbose')

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))
for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).sort()) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  } catch (e) {
    console.error(`check-null-role-guards: migration ${f} failed to apply — ${String(e.message).split('\n')[0]}`)
    console.error('Run `npm run check:pglite` first; this gate needs the chain to build.')
    process.exit(2)
  }
}

const { rows } = await db.query(`
  select p.oid::regprocedure::text as signature,
         p.prosrc as src,
         p.prosecdef as definer,
         has_function_privilege('authenticated', p.oid, 'execute') as "authenticatedCanExecute",
         p.prorettype = 'trigger'::regtype as "returnsTrigger"
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
   where n.nspname = 'public'
     and l.lanname in ('plpgsql', 'sql')
   order by 1`)

const result = analyse(rows, ALLOWED_UNGUARDED_DEFINER_FUNCTIONS)
let failed = false

if (result.nullUnsafe.length) {
  failed = true
  console.error(`\nNULL-unsafe role guards (${result.nullUnsafe.length}) — wrap the role in coalesce(v_role, '') or test it for NULL (0275):`)
  for (const f of result.nullUnsafe) console.error(`  ${f.signature}  [${f.variable}]  …${f.snippet}…`)
}
if (result.unguarded.length) {
  failed = true
  console.error(`\nSECURITY DEFINER functions executable by authenticated with no role or ownership check (${result.unguarded.length}).`)
  console.error('Add a caller check, revoke execute from authenticated, or allow-list it WITH A REASON in scripts/allowed-unguarded-definer-functions.mjs:')
  for (const f of result.unguarded) console.error(`  ${f.signature}`)
}
if (result.staleAllow.length) {
  failed = true
  console.error(`\nStale allow-list entries (${result.staleAllow.length}) — the function is gone, no longer executable by authenticated, or now checks its caller. Remove them:`)
  for (const s of result.staleAllow) console.error(`  ${s}`)
}

const definerExec = rows.filter((r) => r.definer && r.authenticatedCanExecute && !r.returnsTrigger).length
if (verbose) console.log(`checked ${rows.length} functions, ${definerExec} definer RPCs executable by authenticated`)
if (failed) process.exit(1)
console.log(
  `null-role-guard gate: ${rows.length} public function(s) checked, 0 NULL-unsafe role guards; ` +
    `${definerExec} definer RPC(s) executable by authenticated, 0 without a caller check ` +
    `(${Object.keys(ALLOWED_UNGUARDED_DEFINER_FUNCTIONS).length} allow-listed).`,
)

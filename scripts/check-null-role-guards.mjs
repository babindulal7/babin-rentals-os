#!/usr/bin/env node
/**
 * check-null-role-guards.mjs — static gate over the BUILT chain (PGlite).
 *
 * Fails when a SECURITY DEFINER function compares a role variable with
 * `<var> not in (...)` while that variable is filled from a SELECT (so it can be
 * NULL for a caller with no staff row) and the body never NULL-guards it.
 * `NULL not in (...)` is NULL, so `if ... then raise` silently does not raise.
 *
 * Guarded forms accepted: `coalesce(<var>, ...)`, `<var> is null`,
 * `<var> is distinct from`. Variables filled from auth_user_role() are not
 * flagged: that helper resolves an unknown caller to 'Client', never NULL.
 *
 * Found 0261 sync_external_holds (fixed 0274) and eight delivery / rider-link /
 * calendar functions (fixed 0275). Read-only; no network.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
await db.exec('alter table storage.buckets add column public boolean default true')
for (const f of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
}

const { rows } = await db.query(`
  select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' fn, p.prosrc
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and p.prorettype <> 'trigger'::regtype`)

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const failures = []
let checked = 0
for (const { fn, prosrc } of rows) {
  const src = prosrc.replace(/--[^\n]*/g, '')
  const vars = new Set()
  for (const m of src.matchAll(/(?<!coalesce\(\s*)\b([a-z_][a-z0-9_]*role[a-z0-9_]*)\s+not\s+in\s*\(/gi)) vars.add(m[1])
  for (const v of vars) {
    checked++
    const V = esc(v)
    const guarded = new RegExp(`\\b${V}\\s+is\\s+(null|distinct)|coalesce\\(\\s*${V}\\b`, 'i').test(src)
    if (guarded) continue
    const fromSelect =
      new RegExp(`into\\s+(strict\\s+)?([a-z_0-9]+\\s*,\\s*)*${V}\\b`, 'i').test(src) ||
      new RegExp(`\\b${V}\\b[^;]{0,60}:=\\s*\\(\\s*select`, 'i').test(src)
    const strict = new RegExp(`into\\s+strict\\s+([a-z_0-9]+\\s*,\\s*)*${V}\\b`, 'i').test(src)
    if (fromSelect && !strict) failures.push(`${fn}: ${v} comes from a SELECT and is compared with NOT IN without a NULL guard`)
  }
}

console.log(`null-role-guard gate: ${rows.length} definer function(s), ${checked} role comparison(s) checked, ${failures.length} violation(s)`)
for (const f of failures) console.log('  FAIL ' + f)
process.exit(failures.length ? 1 : 0)

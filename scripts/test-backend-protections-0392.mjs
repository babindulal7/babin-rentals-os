// 0392: the calendar feed RPC is closed to browser roles, and TRUNCATE is closed to anon and authenticated.
// Replays the whole chain (PGlite), checks the state after 0392, then runs its partial rollback and checks that
// only the calendar feed grant comes back, then re-applies 0392.   node scripts/test-backend-protections-0392.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const one = async (sql) => (await db.query(sql)).rows[0]
const fn = (role) => one(`select has_function_privilege('${role}', 'public.get_calendar_feed(text)', 'EXECUTE') as ok`).then((r) => r.ok)
const truncateCount = async () => (await one(`select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p') and (has_table_privilege('authenticated', c.oid, 'TRUNCATE') or has_table_privilege('anon', c.oid, 'TRUNCATE'))`)).n
const apply = (rel) => db.exec(readFileSync(join(root, rel), 'utf8'))

await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
const files = readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql') && !f.startsWith('0392_')).sort()
for (const f of files) await db.exec(readFileSync(join(root, 'supabase/migrations', f), 'utf8'))
// The chain as main has it: the calendar RPC is executable by authenticated.
assert.equal(await fn('authenticated'), true, 'before 0392: authenticated can execute the calendar feed RPC (the gap)')
const truncateBefore = await truncateCount()
console.log(`before 0392: calendar RPC authenticated=true, tables with TRUNCATE for a browser role=${truncateBefore}`)

await apply('supabase/migrations/0392_backend_security_protections.sql')
assert.equal(await fn('authenticated'), false, 'after 0392: authenticated cannot execute the calendar feed RPC')
assert.equal(await fn('anon'), false, 'after 0392: anon cannot execute the calendar feed RPC')
assert.equal(await truncateCount(), 0, 'after 0392: no public table grants TRUNCATE to a browser role')
const service = await one(`select has_function_privilege('service_role', 'public.get_calendar_feed(text)', 'EXECUTE') as ok`)
assert.equal(service.ok, true, 'after 0392: service_role keeps the calendar feed RPC (the edge function uses it)')
console.log('after 0392: all checks passed')

await apply('supabase/rollbacks/0392_revert.sql')
assert.equal(await fn('authenticated'), true, 'rollback: the calendar RPC grant is restored exactly as main has it')
assert.equal(await truncateCount(), 0, 'rollback: TRUNCATE stays closed (the revert does not reopen it)')
console.log('rollback: restores the calendar RPC grant, keeps TRUNCATE closed')

await apply('supabase/migrations/0392_backend_security_protections.sql')
assert.equal(await fn('authenticated'), false, 're-apply: 0392 applies again cleanly')
console.log('re-apply: 0392 applies again cleanly')
console.log('0392: all checks passed')

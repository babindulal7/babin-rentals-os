// Disposable PostgreSQL 17 rehearsal (Duet DUET-07). Localhost container only; synthetic schema, no data.
// usage: node pg17-apply.mjs <repo> <db> [--until NNNN] [--only a,b,c] [--fresh]
import pg from 'pg'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const [repo, dbName, ...rest] = process.argv.slice(2)
const arg = (k) => { const i = rest.indexOf(k); return i === -1 ? null : rest[i + 1] }
const until = arg('--until'), only = arg('--only'), fresh = rest.includes('--fresh')
const cfg = { host: '127.0.0.1', port: 55499, user: 'postgres' }
if (fresh) {
  const a = new pg.Client({ ...cfg, database: 'postgres' }); await a.connect()
  await a.query(`drop database if exists ${dbName}`); await a.query(`create database ${dbName}`); await a.end()
}
const db = new pg.Client({ ...cfg, database: dbName }); await db.connect()
db.on('notice', () => {})
const mig = join(repo, 'supabase/migrations')
let files = readdirSync(mig).filter((f) => f.endsWith('.sql')).sort()
if (fresh) {
  await db.query(readFileSync(join(repo, 'supabase/pglite-prelude.sql'), 'utf8'))
  await db.query('alter default privileges in schema public grant all on tables to anon, authenticated, service_role')
  await db.query('create table if not exists public._rehearsal_ledger (version text primary key, applied_at timestamptz default now(), ms integer)')
}
if (only) files = only.split(',').flatMap((n) => { const m = files.filter((f) => f.startsWith(n + '_')); if (!m.length) throw new Error('no file ' + n); return m })
else if (until) files = files.filter((f) => f.slice(0, 4) <= until && /^\d{4}_/.test(f))
let n = 0
for (const f of files) {
  const t = Date.now()
  try {
    await db.query('begin'); await db.query(readFileSync(join(mig, f), 'utf8'))
    await db.query('insert into public._rehearsal_ledger(version, ms) values ($1, $2)', [f, Date.now() - t])
    await db.query('commit')
  } catch (e) {
    try { await db.query('rollback') } catch {}
    console.log(`FAIL ${f}: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; break
  }
  n++
}
if (fresh && !only && !until) await db.query('alter default privileges in schema public revoke all on tables from anon, authenticated, service_role')
console.log(`applied ${n} of ${files.length} files to ${dbName}`)
await db.end()

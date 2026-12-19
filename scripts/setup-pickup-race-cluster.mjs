#!/usr/bin/env node
/**
 * Provision the disposable local PostgreSQL 17 cluster that
 * scripts/test-pickup-concurrency-local.mjs requires. Disposable scope:
 * the data directory lives under the OS temp dir and owns nothing else.
 *
 * Mirrors the disposable-CI order exactly:
 *   initdb -> start -> createdb -> legacy default grants -> prelude +
 *   migrations (filename order) -> revoke default grants.
 *
 * Refuses to run with Docker env vars set (same guard as the probe) and
 * refuses non-localhost. No remote project can ever be addressed.
 *
 *   node scripts/setup-pickup-race-cluster.mjs          # create or reuse
 *   node scripts/setup-pickup-race-cluster.mjs --stop   # stop the cluster
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = resolve(HERE, '..', 'supabase', 'migrations')
const PRELUDE = resolve(HERE, '..', 'supabase', 'pglite-prelude.sql')

const PORT = 55487
const DB = 'babin_pickup_race'
// Fixed port + fixed temp path by contract: scripts/test-pickup-concurrency-local.mjs
// asserts both (and that the data_directory setting resolves here). The probe
// refuses to run without its explicit opt-in, so a collision means a second
// local operator on the same machine — stop this cluster first.
const DATA_DIR = resolve(tmpdir(), 'babin-pickup-pg17-55487')
const PG_BIN_CANDIDATES = [
  'C:\\Program Files\\PostgreSQL\\17\\bin',
  'C:\\Program Files\\PostgreSQL\\16\\bin',
]
const pgBin = PG_BIN_CANDIDATES.find((dir) => existsSync(join(dir, 'initdb.exe')) || existsSync(join(dir, 'initdb')))
if (!pgBin) throw new Error('PostgreSQL 17 binaries not found (looked in standard install locations).')

const run = (file, args, opts = {}) => {
  const result = spawnSync(file, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', ...opts })
  if (result.status !== 0) {
    throw new Error(`${file} ${args.join(' ')} failed (${result.status}): ${(result.stderr || result.stdout || '').slice(0, 2000)}`)
  }
  return result.stdout || ''
}

if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) {
  throw new Error('Docker env vars are set; this setup refuses to run inside/against Docker.')
}

const tempRoot = resolve(tmpdir())
if (!DATA_DIR.startsWith(tempRoot + sep)) throw new Error('Data dir must live under the OS temp directory.')
if (process.argv.includes('--stop')) {
  run(join(pgBin, 'pg_ctl.exe'), ['-D', DATA_DIR, '-m', 'fast', 'stop'])
  console.log('Cluster stopped.')
  process.exit(0)
}

if (!existsSync(DATA_DIR)) {
  console.log(`initdb -> ${DATA_DIR}`)
  run(join(pgBin, 'initdb.exe'), ['-U', 'postgres', '-D', DATA_DIR, '-E', 'UTF8', '--no-locale', '-A', 'trust'])
} else {
  console.log('Data directory exists; reusing.')
}

// Start (idempotent: pg_ctl reports status and exits non-zero if already running)
const status = spawnSync(join(pgBin, 'pg_ctl.exe'), ['-D', DATA_DIR, 'status'], { encoding: 'utf8' })
if (status.status !== 0) {
  console.log(`starting postgres on 127.0.0.1:${PORT}`)
  // pg_ctl detaches postgres; on Windows the child inherits the stdio pipes and
  // spawnSync would wait on them forever. Detach explicitly and drop stdio.
  const startResult = spawnSync(join(pgBin, 'pg_ctl.exe'),
    ['-D', DATA_DIR, '-l', join(DATA_DIR, 'pg.log'), '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`, 'start'],
    { stdio: 'ignore', detached: true })
  startResult.stdout = ''
  if (startResult.status !== 0) throw new Error(`pg_ctl start failed (${startResult.status})`)
} else {
  console.log('Cluster already running.')
}

// Wait for readiness
let ready = false
for (let i = 0; i < 30 && !ready; i++) {
  const probe = spawnSync(join(pgBin, 'pg_isready.exe'), ['-h', '127.0.0.1', '-p', PORT, '-U', 'postgres'], { encoding: 'utf8' })
  ready = probe.status === 0
  if (!ready) await new Promise((r) => setTimeout(r, 500))
}
if (!ready) throw new Error('postgres did not become ready on 127.0.0.1:55487')

const admin = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', database: 'postgres' })
await admin.connect()
const exists = (await admin.query('select 1 from pg_database where datname=$1', [DB])).rowCount > 0
if (!exists) {
  console.log(`createdb ${DB}`)
  await admin.query(`create database ${DB} owner postgres`)
}
await admin.end()

const db = new pg.Client({ host: '127.0.0.1', port: PORT, user: 'postgres', database: DB })
await db.connect()
const applied = (await db.query("select count(*)::int as n from information_schema.tables where table_schema='public' and table_name='migrations_applied_marker'")).rows[0]?.n
// Schema presence check: bookings table means migrations were already applied.
const hasSchema = (await db.query("select count(*)::int as n from information_schema.tables where table_schema='public' and table_name='bookings'")).rows[0]?.n > 0
if (!hasSchema) {
  console.log('applying prelude, legacy default grants and all migrations')
  // The prelude creates the anon/authenticated/service_role/authenticator roles
  // and the auth-schema mock, so it must come before the legacy default grants.
  await db.query(readFileSync(PRELUDE, 'utf8'))
  // Historical migration-time default grants (same as disposable CI).
  await db.query('alter default privileges in schema public grant all on tables to anon, authenticated, service_role')
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
    try {
      // One transaction per migration file: a mid-file failure rolls back the
      // whole file, so a rerun never sees partially-applied statements.
      await db.query('begin')
      await db.query(sql)
      await db.query('commit')
    } catch (err) {
      try { await db.query('rollback') } catch { /* connection may be aborted; proceed to report */ }
      console.error(`migration ${file} failed: ${err.message}`)
      process.exit(1)
    }
  }
  await db.query('alter default privileges in schema public revoke all on tables from anon, authenticated, service_role')
  console.log(`applied prelude + ${files.length} migrations`)
} else {
  console.log('schema already present; skipping migration apply')
}
await db.end()
console.log(`Cluster ready: host=127.0.0.1 port=${PORT} db=${DB} user=postgres datadir=${DATA_DIR}`)

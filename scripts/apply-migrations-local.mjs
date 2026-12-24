#!/usr/bin/env node
/**
 * Apply every migration in `supabase/migrations/` to the LOCAL Supabase stack,
 * in filename order, stopping at the first error.
 *
 * ## Why this exists instead of `supabase db reset`
 *
 * The CLI only recognises migrations named `<14-digit-timestamp>_name.sql`.
 * This repo's are `0001_enums.sql` … `0062_law6_column_grants_arm_the_mask.sql`,
 * and that numbering is load-bearing: `0055`'s header states an apply-order
 * dependency, `0057`–`0060` were renumbered on 15 Aug specifically so that
 * filename order equals the order that built production, and half a dozen code
 * comments cite migrations by number. Renaming 63 files to timestamps to satisfy
 * the CLI would throw all of that away to gain nothing.
 *
 * So the files stay as they are and this script applies them directly through
 * `psql` inside the stack's own Postgres container.
 *
 * ## Safety
 *
 * It refuses to run against anything that is not localhost. The connection is
 * hardcoded to the local stack's container; there is no flag, env var or
 * argument that can point it at a remote project. That is deliberate — this
 * script's whole job is to be the one that cannot touch production.
 *
 *   node scripts/apply-migrations-local.mjs            # apply all
 *   node scripts/apply-migrations-local.mjs --list     # show order, apply nothing
 *   node scripts/apply-migrations-local.mjs --from 0047
 */
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync, execSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyPending, listMigrations } from './migration-ledger-atomic.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(HERE, '..', 'supabase', 'migrations')

const args = process.argv.slice(2)
const listOnly = args.includes('--list')
const fromIdx = args.indexOf('--from')
const from = fromIdx === -1 ? null : args[fromIdx + 1]

/**
 * `0062` IS applied on live — supabase_migrations.schema_migrations carries it
 * at 20260828070623, right after 0065 (read 3 Sep 2026); PLAN.md §4.28's
 * "WRITTEN, NOT APPLIED" was stale. It is still skipped here BY DEFAULT, for
 * a different reason than the old comment gave: it revokes table-level SELECT,
 * which breaks every base-table money read until the call sites have moved,
 * and locally that is usually what you want to test around. Be clear about what
 * that buys you: a local database built this way is QUIETER than live on Law 6.
 * `scripts/check-rebuild.mjs` — the disaster-recovery gate — applies it, because
 * a rebuild that leaves the money mask unarmed is not a rebuild of production.
 * Pass --include-held-back to match live here too.
 */
const HELD_BACK = new Set(['0062_law6_column_grants_arm_the_mask.sql'])
const withHeldBack = args.includes('--include-held-back')

function containerName() {
  // `supabase start` names it supabase_db_<project-id>, project id = the dir name.
  const out = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8' })
  const db = out
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('supabase_db_'))
  if (db.length === 0) {
    console.error(
      'No `supabase_db_*` container is running.\n' +
        'Start the local stack first:  npx supabase start\n' +
        '(and make sure Docker Desktop is running).',
    )
    process.exit(1)
  }
  if (db.length > 1) {
    console.error(`More than one Supabase DB container is running: ${db.join(', ')}. Stop the others.`)
    process.exit(1)
  }
  return db[0]
}

const files = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .filter((f) => (from ? f >= from : true))
  .filter((f) => (withHeldBack ? true : !HELD_BACK.has(f)))

if (files.length === 0) {
  console.error('No migrations matched.')
  process.exit(1)
}

console.log(`${files.length} migration(s), in this order:`)
for (const f of files) console.log(`  ${f}`)
for (const held of HELD_BACK) {
  if (!withHeldBack) console.log(`\n  (skipped, held back by PLAN.md §4.28: ${held} — pass --include-held-back to apply)`)
}

if (listOnly) process.exit(0)

const container = containerName()

// RC22: the ledger decides what runs. A file already recorded in supabase_migrations is skipped, a
// recorded file whose content has changed is refused, and each pending file runs in one transaction
// together with its ledger row (see scripts/migration-ledger-atomic.mjs). Re-running this script is safe.
const psql = (input, extra = []) => {
  try {
    return execFileSync(
      'docker',
      ['exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', 'postgres', '-d', 'postgres', ...extra],
      { input, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8' },
    )
  } catch (err) {
    throw new Error(String(err.stderr || err.message).trim())
  }
}
const runner = {
  exec: async (sql) => {
    psql(sql)
  },
  query: async (sql) => {
    // psql on Windows writes CRLF; strip the carriage returns or every name keeps a trailing \r.
    const out = psql('', ['-A', '-F', '\t', '--pset', 'footer=off', '-c', sql]).replace(/\r/g, '').trim()
    if (out === '') return []
    const [head, ...rows] = out.split('\n')
    const cols = head.split('\t')
    return rows.map((r) => Object.fromEntries(r.split('\t').map((v, i) => [cols[i], v])))
  },
}

const pending = listMigrations(MIGRATIONS).filter((m) => files.includes(m.file))
console.log(`\nApplying to ${container}: ledger-checked, one transaction per file …\n`)
try {
  const result = await applyPending(runner, pending)
  for (const f of result.skipped) console.log(`  ${f} … already recorded, skipped`)
  for (const f of result.applied) console.log(`  ${f} … ok`)
  console.log(`\n${result.applied.length} migration(s) applied; ${result.skipped.length} already recorded.`)
} catch (err) {
  console.error(`\n${err.message}`)
  console.error('\nNothing after the failing file was applied. Fix the file and re-run; recorded files are skipped.')
  process.exit(1)
}
console.log('Seed data: 0047_seed_reference_corpus.sql is included above and IS the local corpus.')

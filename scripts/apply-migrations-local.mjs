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
 * Reject Docker environment overrides and unapproved endpoints. Pin the full
 * ID of the canonical local DB container. This is not a substitute for the
 * disposable runner's independent ownership and isolation preflight.
 *
 *   node scripts/apply-migrations-local.mjs            # apply all
 *   node scripts/apply-migrations-local.mjs --list     # show order, apply nothing
 *   node scripts/apply-migrations-local.mjs --from 0047
 */
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { requireLocalDockerEnvironment, requireLocalDockerEndpoint, requireMigrationContainer } from './local-migration-target-guard.mjs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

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

function migrationTarget() {
  requireLocalDockerEnvironment(process.env)
  const context = execFileSync('docker', ['context', 'show'], { encoding: 'utf8' }).trim()
  const endpoint = requireLocalDockerEndpoint(execFileSync('docker',
    ['context', 'inspect', context, '--format', '{{.Endpoints.docker.Host}}'], { encoding: 'utf8' }))
  // Pin the endpoint and full container ID; do not resolve a mutable name again for each SQL file.
  const list = execFileSync('docker', ['--host', endpoint, 'ps', '--no-trunc', '--format', '{{.ID}}\t{{.Names}}'], { encoding: 'utf8' })
  return { endpoint, container: requireMigrationContainer(list) }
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

const { endpoint, container } = migrationTarget()
console.log(`\nApplying to ${container} …\n`)

let applied = 0
for (const f of files) {
  const sql = readFileSync(join(MIGRATIONS, f), 'utf8')
  process.stdout.write(`  ${f} … `)
  try {
    execFileSync(
      'docker',
      ['--host', endpoint, 'exec', '-i', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-q', '-U', 'postgres', '-d', 'postgres'],
      { input: sql, stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8' },
    )
    applied += 1
    console.log('ok')
  } catch (err) {
    console.log('FAILED\n')
    console.error(String(err.stderr || err.message).trim())
    console.error(
      `\nStopped at ${f} after ${applied} successful migration(s). ` +
        `Nothing after it was applied.\nFix the file, then re-run with:  --from ${f}`,
    )
    process.exit(1)
  }
}

console.log(`\n${applied} migration(s) applied to the local stack.`)
console.log('Seed data: 0047_seed_reference_corpus.sql is included above and IS the local corpus.')

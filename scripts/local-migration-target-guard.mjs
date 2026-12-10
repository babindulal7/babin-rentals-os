/**
 * Fail-closed guards for the LOCAL migration target.
 *
 * `scripts/apply-migrations-local.mjs` already refuses to take a connection
 * string: it pipes SQL into `psql` inside the one running `supabase_db_*`
 * container. These guards make that property testable, so a later edit cannot
 * quietly add a way to point the apply at a hosted project.
 *
 * Pure functions only: nothing here starts Docker, Supabase or a network
 * request. Import them in a test, or run the CLI with `--check`.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/** `supabase start` names the database container `supabase_db_<project-id>`. */
export const LOCAL_CONTAINER_PREFIX = 'supabase_db_'

/** Flags and subcommands that can reach a linked or hosted project. */
export const REMOTE_MARKERS = [
  '--db-url',
  '--pooler-url',
  '--project-ref',
  '--linked',
  '--remote',
  'db push',
  'link --project-ref',
]

function fail(message) {
  throw new Error('SAFETY BLOCK: ' + message)
}

/** argv for the apply script may carry no remote-target flag. */
export function assertNoRemoteFlags(argv) {
  const list = Array.isArray(argv) ? argv.map((a) => String(a)) : []
  const found = REMOTE_MARKERS.filter((marker) => list.some((arg) => arg.includes(marker)))
  if (found.length > 0) fail('remote migration target flag refused: ' + found.join(', '))
  return { checked: list.length }
}

/** Exactly one local Supabase database container, and it is this project's. */
export function assertSingleDbContainer(names, projectId) {
  const list = (Array.isArray(names) ? names : []).map((n) => String(n).trim()).filter(Boolean)
  const db = list.filter((name) => name.startsWith(LOCAL_CONTAINER_PREFIX))
  if (db.length === 0) fail('no ' + LOCAL_CONTAINER_PREFIX + '* container is running; start the local stack first')
  if (db.length > 1) fail('more than one Supabase database container is running: ' + db.join(', '))
  const name = db[0]
  if (projectId && name !== LOCAL_CONTAINER_PREFIX + projectId) {
    fail('database container ' + name + ' does not belong to project ' + projectId)
  }
  return name
}

/** The apply script's own source must stay container-only and remote-free. */
export function assertApplyScriptIsLocal(source, projectId) {
  const text = String(source ?? '')
  if (!text.trim()) fail('the apply script source is empty')
  const present = REMOTE_MARKERS.filter((marker) => text.includes(marker))
  // The header comment explains the refusals, so a marker is only a failure
  // when it is not inside a comment.
  const code = text
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('/*'))
    .join('\n')
  const inCode = REMOTE_MARKERS.filter((marker) => code.includes(marker))
  if (inCode.length > 0) fail('the apply script can reach a remote target: ' + inCode.join(', '))
  if (!code.includes("'docker'") && !code.includes('"docker"')) fail('the apply script does not use the local Docker container')
  if (!code.includes(LOCAL_CONTAINER_PREFIX)) fail('the apply script does not select a ' + LOCAL_CONTAINER_PREFIX + '* container')
  if (projectId && !code.includes("'..', 'supabase', 'migrations'") && !code.includes('supabase')) {
    fail('the apply script does not read this repository\'s migrations')
  }
  return { markersAllowedInComments: present.length }
}

/** A connection string handed to this lane must be loopback PostgreSQL only. */
export function assertLocalDatabaseUrl(raw) {
  let url
  try {
    url = new URL(String(raw))
  } catch {
    fail('database URL cannot be parsed')
  }
  const allowed = new Set(['localhost', '127.0.0.1', '[::1]'])
  if (!allowed.has(url.hostname)) fail('database URL host must be loopback')
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) fail('database URL must be PostgreSQL')
  if (url.search || url.hash) fail('database URL must be bare')
  // `URL.origin` is "null" for a non-special scheme, so build it explicitly.
  return url.protocol + '//' + url.host
}

const HERE = dirname(fileURLToPath(import.meta.url))

function main(argv) {
  try {
    if (argv.includes('--check')) {
      const projectId = process.argv[2] === '--project' ? process.argv[3] : 'babin-rentals-os'
      assertNoRemoteFlags(argv)
      const source = readFileSync(join(HERE, 'apply-migrations-local.mjs'), 'utf8')
      assertApplyScriptIsLocal(source, projectId)
      console.log('Local migration target accepted: container-only apply, no remote flag.')
    } else {
      console.error('Usage: local-migration-target-guard.mjs --check [--project <id>]')
      process.exit(2)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'guard failed')
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1].endsWith('local-migration-target-guard.mjs')) main(process.argv.slice(2))

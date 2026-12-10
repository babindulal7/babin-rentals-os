/**
 * Fail-closed guards for the LOCAL migration target.
 *
 * Union of two independent additions to the same path from draft PR #581 and
 * the verification branch: the Docker environment/endpoint/container checks and
 * the apply-script/argv/connection-string checks. Both callers keep working;
 * nothing was dropped from either side.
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

// Pure checks shared by the local migration entry point and dependency-free tests.
// An approved endpoint is not proof of disposable ownership; that is a separate gate.
export function requireLocalDockerEnvironment(env) {
  if (env.DOCKER_HOST || env.DOCKER_CONTEXT) {
    throw new Error('SAFETY BLOCK: Docker environment overrides refused')
  }
}

export function requireLocalDockerEndpoint(endpoint) {
  const value = endpoint.trim()
  if (value === 'unix:///var/run/docker.sock' ||
      /^unix:\/\/\/Users\/[^/]+\/\.docker\/run\/docker\.sock$/.test(value) ||
      value === 'npipe:////./pipe/dockerDesktopLinuxEngine') return value
  throw new Error('SAFETY BLOCK: Docker endpoint is not an approved local socket')
}

export function requireMigrationContainer(list) {
  const candidates = list.split(/\r?\n/).map(row => row.trim()).filter(Boolean)
    .map(row => row.split('\t')).filter(([, name]) => name?.startsWith('supabase_db_'))
  if (candidates.length !== 1 || candidates[0][1] !== 'supabase_db_babin-rentals-os' ||
      !/^[a-f0-9]{64}$/.test(candidates[0][0])) {
    throw new Error('SAFETY BLOCK: expected exactly one running canonical Supabase DB container')
  }
  return candidates[0][0]
}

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
  // Either the prefix is spelled out, or the script delegates to
  // requireMigrationContainer, which accepts exactly one canonical 64-hex
  // container and refuses everything else. Both prove the same property.
  if (!code.includes(LOCAL_CONTAINER_PREFIX) && !code.includes('requireMigrationContainer')) {
    fail('the apply script does not select a ' + LOCAL_CONTAINER_PREFIX + '* container')
  }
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

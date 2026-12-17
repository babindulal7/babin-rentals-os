/**
 * Fail-closed gate for the disposable Supabase browser suite.
 *
 * RULING 2026-12-18 (R-1218.1): the suite runs on the owner's own Mac, not on a
 * paid GitHub runner. Exactly two machines are accepted:
 *   1. GitHub-hosted Linux: the original gate, with its original fixed ports.
 *   2. The owner's Apple silicon Mac (self-hosted runner), only when the workflow
 *      sets BABIN_DISPOSABLE_MODE=self-hosted-macos and names a throwaway stack.
 * A developer machine, any other self-hosted runner and any hosted project are refused.
 *
 * Pure functions: no network, no child processes, no files. The design follows the
 * guard written for the 17 Dec 2026 acceptance runs on BABIN-WIN-01.
 */
import { requirePublicClientKey } from './local-api-guard.mjs'

const HOSTED_API_PORT = '54321'
const HOSTED_DB_PORT = '54322'
const STACK_NAME = /^babin-disposable-[a-z0-9-]{1,40}$/
const LOOPBACK = new Set(['127.0.0.1', 'localhost'])

function privatePort(raw, label) {
  const value = String(raw ?? '')
  const n = Number(value)
  if (!/^\d{4,5}$/.test(value) || n < 1024 || n > 65535) throw new Error(`Disposable ${label} port must be a number from 1024 to 65535`)
  // Never the Supabase defaults: a developer's own local stack could be listening there.
  if (value === HOSTED_API_PORT || value === HOSTED_DB_PORT) throw new Error(`Disposable ${label} port must not be a Supabase default port`)
  return value
}

/** @returns {{ mode: string, apiPort: string, dbPort: string, stack: string | null }} */
export function assertDisposableRunnerEnv(env) {
  const inActions = env.GITHUB_ACTIONS === 'true'
  const hostedLinux = inActions && env.RUNNER_ENVIRONMENT === 'github-hosted' && env.RUNNER_OS === 'Linux'
  const ownerMac = inActions && env.RUNNER_ENVIRONMENT === 'self-hosted' && env.RUNNER_OS === 'macOS'
    && env.RUNNER_ARCH === 'ARM64' && env.BABIN_DISPOSABLE_MODE === 'self-hosted-macos'
  if (!hostedLinux && !ownerMac) throw new Error("The disposable suite runs only on GitHub-hosted Linux or the owner's Mac runner")
  if (env.DOCKER_HOST || env.DOCKER_CONTEXT) throw new Error('Remote Docker context refused')

  if (hostedLinux) return { mode: 'github-hosted-linux', apiPort: HOSTED_API_PORT, dbPort: HOSTED_DB_PORT, stack: null }

  const stack = env.BABIN_DISPOSABLE_STACK ?? ''
  if (!STACK_NAME.test(stack)) throw new Error('A throwaway stack name (babin-disposable-...) is required')
  const apiPort = privatePort(env.BABIN_DISPOSABLE_API_PORT, 'API')
  const dbPort = privatePort(env.BABIN_DISPOSABLE_DB_PORT, 'database')
  if (apiPort === dbPort) throw new Error('Disposable API and database ports must differ')
  return { mode: 'self-hosted-macos', apiPort, dbPort, stack }
}

/**
 * Accept a Supabase CLI status only when it describes this run's local stack:
 * loopback addresses on exactly the guarded ports, and on the Mac a native stack.
 * @returns {{ apiUrl: string, dbUrl: string, publicKey: string, adminKey: string }}
 */
export function requireDisposableStatus(runner, raw) {
  const mac = runner.mode === 'self-hosted-macos'
  // `status -o json` (hosted) is flat; `stack status --output-format json` (Mac) nests the same names under env.
  const values = mac ? raw?.env : raw
  let api
  let db
  try {
    api = new URL(values.API_URL)
    db = new URL(values.DB_URL)
  } catch {
    throw new Error('Local Supabase status refused: no usable addresses')
  }
  const apiOk = api.protocol === 'http:' && LOOPBACK.has(api.hostname) && api.port === runner.apiPort && api.pathname === '/'
    && !api.search && !api.hash && !api.username && !api.password
  const dbOk = db.protocol === 'postgresql:' && LOOPBACK.has(db.hostname) && db.port === runner.dbPort && db.pathname === '/postgres'
    && !db.search && !db.hash
  if (!apiOk || !dbOk || (mac && raw.runtime !== 'native')) throw new Error('Local Supabase status refused: not this run\'s disposable stack')
  const adminKey = values.SERVICE_ROLE_KEY || values.SECRET_KEY
  if (!adminKey) throw new Error('Local admin key missing')
  return { apiUrl: `http://127.0.0.1:${runner.apiPort}`, dbUrl: values.DB_URL, publicKey: requirePublicClientKey(values.PUBLISHABLE_KEY || values.ANON_KEY), adminKey }
}

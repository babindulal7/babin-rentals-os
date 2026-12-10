// Disposable CI only. No hosted project or permanent credentials are used.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { runDisposableFixtures } from './disposable-playwright-fixtures.mjs'

/**
 * Hosted Linux CI, or the manual self-hosted Windows acceptance lane. Every
 * other runner is refused; the loopback checks inside the fixtures still apply
 * to both. The Windows allowance comes from the verification branch, the shared
 * fixture entry point from draft PR #581.
 */
function requireDisposableRunner() {
  const actions = process.env.GITHUB_ACTIONS === 'true'
  const hostedLinux = actions && process.env.RUNNER_ENVIRONMENT === 'github-hosted' && process.env.RUNNER_OS === 'Linux'
  const selfHostedWindows = actions && process.env.RUNNER_OS === 'Windows' && process.env.RUNNER_ENVIRONMENT !== 'github-hosted'
  if (!(hostedLinux || selfHostedWindows)) {
    throw new Error('Disposable auth bootstrap requires a hosted Linux or self-hosted Windows CI runner')
  }
  if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) throw new Error('Remote Docker context refused')
  return true
}

/**
 * `supabase status` reads the locally running CLI project only; never call link
 * or db push. On Windows a bare `supabase` is a `.cmd` shim that execFileSync
 * cannot start, so the repository-local CLI runs through node instead.
 */
function readLocalStatus() {
  const args = ['status', '-o', 'json']
  const output = process.env.RUNNER_OS === 'Windows'
    ? execFileSync(process.execPath, [join(process.cwd(), 'node_modules', 'supabase', 'dist', 'supabase.js'), ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    : execFileSync('supabase', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  return JSON.parse(output)
}

async function run() {
  requireDisposableRunner()
  await runDisposableFixtures(readLocalStatus(), process.env, requireDisposableRunner)
}
run().catch(() => { console.error('Disposable E2E failed. Inspect the failing step and role preflight; no credentials printed.'); process.exitCode = 1 })

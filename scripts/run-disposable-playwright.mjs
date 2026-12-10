// Disposable CI only. No hosted project or permanent credentials are used.
import { execFileSync } from 'node:child_process'
import { runDisposableFixtures } from './disposable-playwright-fixtures.mjs'

function requireHostedLinux() {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted' || process.env.RUNNER_OS !== 'Linux') {
    throw new Error('Disposable auth bootstrap requires a hosted Linux CI runner')
  }
  if (process.env.DOCKER_HOST || process.env.DOCKER_CONTEXT) throw new Error('Remote Docker context refused')
  return true
}
async function run() {
  requireHostedLinux()
  // status reads the locally running CLI project only; never call link or db push.
  const status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
  await runDisposableFixtures(status, process.env, requireHostedLinux)
}
run().catch(() => { console.error('Disposable E2E failed. Inspect the failing step and role preflight; no credentials printed.'); process.exitCode = 1 })

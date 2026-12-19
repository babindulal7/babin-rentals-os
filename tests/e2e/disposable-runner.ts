import { assertDisposableRunnerEnv } from '../../scripts/disposable-runner-guard.mjs'

// The one place the browser tests ask "is this the disposable run, and where is its API?".

/**
 * Loopback origin of the disposable API, or '' when this is not a disposable run.
 * Throws when the disposable flag is set on a machine the guard refuses, so a
 * mistake can never fall through to staging.
 */
export function disposableApiOrigin(): string {
  if (process.env.BABIN_E2E_DISPOSABLE !== '1') return ''
  return `http://127.0.0.1:${assertDisposableRunnerEnv(process.env).apiPort}`
}

export function isDisposableRun(): boolean {
  const origin = disposableApiOrigin()
  return origin !== '' && process.env.E2E_LOCAL_URL === origin
}

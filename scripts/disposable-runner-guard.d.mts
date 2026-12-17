// Types for disposable-runner-guard.mjs, for the Playwright config and the e2e helpers.
export interface DisposableRunner {
  mode: 'github-hosted-linux' | 'self-hosted-macos'
  apiPort: string
  dbPort: string
  stack: string | null
}
export interface DisposableStatus {
  apiUrl: string
  dbUrl: string
  publicKey: string
  adminKey: string
}
export declare function assertDisposableRunnerEnv(env: Record<string, string | undefined>): DisposableRunner
export declare function requireDisposableStatus(runner: DisposableRunner, raw: unknown): DisposableStatus

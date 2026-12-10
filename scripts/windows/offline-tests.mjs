#!/usr/bin/env node
/**
 * The ONE offline test list for the Windows disposable lane.
 *
 * Both workflow files call this script, so the suites can never drift apart:
 * this branch's guard tests and draft PR #581's inert-contract tests run
 * together, followed by the tracked migration manifest and syntax checks.
 *
 * No Docker, database, browser or network call happens here.
 */
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Every offline test file, from both implementations. */
export const TEST_FILES = Object.freeze([
  'scripts/windows/disposable-guards.test.mjs',
  'scripts/windows/storage-inspect.test.mjs',
  'scripts/windows/host-lock.test.mjs',
  'scripts/windows/lane.test.mjs',
  'scripts/local-migration-target-guard.test.mjs',
  'scripts/local-api-guard.test.mjs',
  'scripts/windows-disposable-ownership.test.mjs',
  'scripts/windows-disposable-host-lock.test.mjs',
  'scripts/windows-disposable-orchestration.test.mjs',
  'scripts/windows-disposable-docker-readonly.test.mjs',
  'scripts/windows-disposable-startup.test.mjs',
  'scripts/windows-disposable-cleanup.test.mjs',
  'scripts/windows-disposable-creation-evidence.test.mjs',
  'scripts/windows-disposable-event-capture.test.mjs',
  'scripts/windows-disposable-playwright.test.mjs',
  'scripts/windows-disposable-catalogue.test.mjs',
  'scripts/windows-disposable-migrations.test.mjs',
])

/** Files that must at least parse before any live step runs. */
export const SYNTAX_FILES = Object.freeze([
  'scripts/disposable-playwright-fixtures.mjs',
  'scripts/test-cancellation-two-session.mjs',
  'scripts/run-disposable-playwright.mjs',
  'scripts/windows/lane.mjs',
])

export function commands(execPath = process.execPath) {
  return [
    // Static, read-only review: config profile diff plus sanitized seed contact counts.
    { label: 'Static review preflight', command: execPath, args: ['scripts/windows-disposable-review-preflight.mjs'] },
    { label: 'Tracked migration manifest', command: execPath, args: ['scripts/windows-disposable-verify-manifest.mjs'] },
    ...SYNTAX_FILES.map((file) => ({ label: 'Syntax ' + file, command: execPath, args: ['--check', file] })),
    { label: 'Offline safety contracts', command: execPath, args: ['--test', ...TEST_FILES] },
  ]
}

function main() {
  for (const step of commands()) {
    console.log('[windows-offline] ' + step.label)
    try {
      execFileSync(step.command, step.args, { cwd: root, stdio: 'inherit' })
    } catch {
      console.error('[windows-offline] FAILED: ' + step.label)
      process.exitCode = 1
      return
    }
  }
  console.log('[windows-offline] All offline checks passed. No Docker, database, browser or network API invoked.')
  console.log('[windows-offline] These are mock safety contracts and tracked-inventory checks, not executed migrations.')
}

if (process.argv[1] && process.argv[1].endsWith('offline-tests.mjs')) main()

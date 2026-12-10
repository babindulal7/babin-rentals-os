#!/usr/bin/env node
/**
 * Print the one running local Supabase database container, or fail.
 *
 * The workflow must never guess `supabase_db_<name>`: a different project id,
 * a second stack, or no stack at all is a stop, not a fallback. The name is the
 * only thing printed; no connection string and no credential.
 *
 *   node scripts/windows/db-container.mjs [--project babin-rentals-os]
 */
import { execFileSync } from 'node:child_process'
import { assertSingleDbContainer } from '../local-migration-target-guard.mjs'

function runningNames() {
  return execFileSync('docker', ['ps', '--format', '{{.Names}}'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

function main(argv) {
  const i = argv.indexOf('--project')
  const projectId = i === -1 ? 'babin-rentals-os' : argv[i + 1]
  try {
    const name = assertSingleDbContainer(runningNames(), projectId)
    console.log(name)
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'container lookup failed')
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1].endsWith('db-container.mjs')) main(process.argv.slice(2))

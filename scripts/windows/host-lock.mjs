#!/usr/bin/env node
/**
 * Exclusive host ownership for the Windows disposable lane.
 *
 * GitHub concurrency stops two workflow runs of the same group from overlapping,
 * but it cannot stop a manual `supabase start`, another checkout, or a second
 * repository from using the same Docker engine. This lock does, by refusing to
 * start unless the lock directory is absent and creating it atomically.
 *
 * A lock is never deleted automatically: a stale lock means a human must check
 * what is still running before the lane may proceed.
 *
 *   node scripts/windows/host-lock.mjs acquire --dir D:\\BabinQA\\lock --run <id>
 *   node scripts/windows/host-lock.mjs release --dir D:\\BabinQA\\lock
 *   node scripts/windows/host-lock.mjs status  --dir D:\\BabinQA\\lock
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export function acquireLock(dir, owner) {
  if (!dir) throw new Error('SAFETY BLOCK: lock directory is missing')
  try {
    mkdirSync(dir, { recursive: false })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    let held = 'unknown'
    try {
      held = readFileSync(join(dir, 'owner.json'), 'utf8')
    } catch {
      held = 'unreadable'
    }
    throw new Error(
      'SAFETY BLOCK: the host lock is held; another local job may be using Docker. ' +
        'Inspect it and remove the directory yourself only when nothing else runs. Owner: ' + held,
    )
  }
  const record = { ...owner, acquired_at: new Date().toISOString() }
  writeFileSync(join(dir, 'owner.json'), JSON.stringify(record))
  return record
}

export function releaseLock(dir) {
  if (!dir) throw new Error('SAFETY BLOCK: lock directory is missing')
  // Only the directory this script made is removed; nothing else is touched.
  if (!existsSync(join(dir, 'owner.json'))) {
    throw new Error('SAFETY BLOCK: lock directory has no owner record; refusing to delete it')
  }
  rmSync(dir, { recursive: true, force: false })
}

function main(argv) {
  const mode = argv[0]
  const dir = argv[argv.indexOf('--dir') + 1]
  const run = argv[argv.indexOf('--run') + 1] || process.env.GITHUB_RUN_ID || 'local'
  try {
    if (mode === 'acquire') {
      const owner = { run, runner: process.env.RUNNER_NAME || 'local', repo: process.env.GITHUB_REPOSITORY || 'local' }
      acquireLock(dir, owner)
      console.log('Host lock acquired for run ' + run + '.')
    } else if (mode === 'release') {
      releaseLock(dir)
      console.log('Host lock released.')
    } else if (mode === 'status') {
      const file = join(dir, 'owner.json')
      if (!existsSync(file)) {
        console.log('Host lock is free.')
        return
      }
      console.log('Host lock is held: ' + readFileSync(file, 'utf8'))
      process.exitCode = 1
    } else {
      console.error('Usage: host-lock.mjs <acquire|release|status> --dir <path> [--run <id>]')
      process.exit(2)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'lock failed')
    process.exitCode = 1
  }
}

if (process.argv[1] && process.argv[1].endsWith('host-lock.mjs')) main(process.argv.slice(2))

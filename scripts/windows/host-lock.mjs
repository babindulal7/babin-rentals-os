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
 * Release also requires the token that `acquire` returned, so a different run
 * cannot free a lock it does not own. The token proves ownership, so it is never
 * printed: `status` and every error message show the owner record without it.
 * `verify` answers whether a token is the current owner, and prints nothing secret.
 *
 * The lock directory is always passed explicitly with --dir. A missing value, or
 * another flag in its place, is refused rather than guessed.
 *
 *   node scripts/windows/host-lock.mjs acquire --dir D:\\BabinQA\\lock --run <id>
 *   node scripts/windows/host-lock.mjs verify  --dir D:\\BabinQA\\lock --token <token>
 *   node scripts/windows/host-lock.mjs release --dir D:\\BabinQA\\lock --token <token>
 *   node scripts/windows/host-lock.mjs status  --dir D:\\BabinQA\\lock
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

/** The owner record without its token, which is safe to print. */
export function describeOwner(text) {
  try {
    const record = { ...JSON.parse(text) }
    delete record.token
    return JSON.stringify(record)
  } catch {
    return 'unreadable owner record'
  }
}

export function acquireLock(dir, owner) {
  if (!dir) throw new Error('SAFETY BLOCK: lock directory is missing')
  try {
    mkdirSync(dir, { recursive: false })
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    let held = 'unknown'
    try {
      held = describeOwner(readFileSync(join(dir, 'owner.json'), 'utf8'))
    } catch {
      held = 'unreadable'
    }
    throw new Error(
      'SAFETY BLOCK: the host lock is held; another local job may be using Docker. ' +
        'Inspect it and remove the directory yourself only when nothing else runs. Owner: ' + held,
    )
  }
  const record = { ...owner, token: randomUUID(), acquired_at: new Date().toISOString() }
  writeFileSync(join(dir, 'owner.json'), JSON.stringify(record))
  return record
}

/** True only when the token is the current owner's. A missing or unreadable record is false, never a throw. */
export function verifyLock(dir, token) {
  if (!dir) throw new Error('SAFETY BLOCK: lock directory is missing')
  if (!token) return false
  try {
    return JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8')).token === token
  } catch {
    return false
  }
}

export function releaseLock(dir, token) {
  if (!dir) throw new Error('SAFETY BLOCK: lock directory is missing')
  // Only the directory this script made is removed; nothing else is touched.
  if (!existsSync(join(dir, 'owner.json'))) {
    throw new Error('SAFETY BLOCK: lock directory has no owner record; refusing to delete it')
  }
  const held = JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8'))
  if (!token) throw new Error('SAFETY BLOCK: the acquire token is required to release the host lock')
  if (held.token !== token) throw new Error('SAFETY BLOCK: the host lock belongs to another run; refusing to release it')
  rmSync(dir, { recursive: true, force: false })
}

/** The lock directory must be given explicitly. A missing value, or another flag in its place, is refused. */
export function requireDir(argv) {
  const index = argv.indexOf('--dir')
  const dir = index === -1 ? undefined : argv[index + 1]
  if (!dir || dir.startsWith('--')) throw new Error('SAFETY BLOCK: --dir <lock directory> is required')
  return dir
}

const MODES = ['acquire', 'verify', 'release', 'status']

function main(argv) {
  const mode = argv[0]
  if (!MODES.includes(mode)) {
    console.error('Usage: host-lock.mjs <acquire|verify|release|status> --dir <path> [--run <id>] [--token <token>]')
    process.exitCode = 2
    return
  }
  try {
    const dir = requireDir(argv)
    const runIndex = argv.indexOf('--run')
    const run = (runIndex === -1 ? undefined : argv[runIndex + 1]) || process.env.GITHUB_RUN_ID || 'local'
    const tokenIndex = argv.indexOf('--token')
    const token = tokenIndex === -1 ? undefined : argv[tokenIndex + 1]
    if (mode === 'acquire') {
      const owner = { run, runner: process.env.RUNNER_NAME || 'local', repo: process.env.GITHUB_REPOSITORY || 'local' }
      const record = acquireLock(dir, owner)
      // A workflow writes this to the job environment so later steps can prove ownership. It is never printed.
      if (process.env.GITHUB_ENV) writeFileSync(process.env.GITHUB_ENV, 'lock_token=' + record.token + '\n', { flag: 'a' })
      console.log('Host lock acquired for run ' + run + '.')
    } else if (mode === 'verify') {
      if (verifyLock(dir, token ?? process.env.lock_token)) {
        console.log('Host lock belongs to this run.')
      } else {
        console.log('Host lock does not belong to this run.')
        process.exitCode = 1
      }
    } else if (mode === 'release') {
      releaseLock(dir, token ?? process.env.lock_token)
      console.log('Host lock released.')
    } else {
      const file = join(dir, 'owner.json')
      if (!existsSync(file)) {
        console.log('Host lock is free.')
        return
      }
      console.log('Host lock is held: ' + describeOwner(readFileSync(file, 'utf8')))
      process.exitCode = 1
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'lock failed')
    process.exitCode = 1
  }
}

if (process.argv[1] && process.argv[1].endsWith('host-lock.mjs')) main(process.argv.slice(2))

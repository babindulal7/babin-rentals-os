import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acquireLock, releaseLock, verifyLock, describeOwner, requireDir } from './host-lock.mjs'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'babin-host-lock-'))
}

test('a free host can be acquired once and released by its owner', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    const record = acquireLock(dir, { run: '1', runner: 'BABIN-WIN-01' })
    assert.equal(record.run, '1')
    assert.match(record.token, /^[a-f0-9-]{36}$/)
    releaseLock(dir, record.token)
    // Released means acquirable again.
    const second = acquireLock(dir, { run: '2' })
    releaseLock(dir, second.token)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a held host refuses a second acquire and keeps the first owner', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    acquireLock(dir, { run: 'first' })
    assert.throws(() => acquireLock(dir, { run: 'second' }), /host lock is held/)
    assert.throws(() => acquireLock(dir, { run: 'third' }), /first/)
    const held = JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8'))
    releaseLock(dir, held.token)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('release refuses a directory it did not create', () => {
  const root = tempDir()
  const dir = join(root, 'elsewhere')
  try {
    mkdirSync(dir)
    writeFileSync(join(dir, 'important.txt'), 'not ours')
    assert.throws(() => releaseLock(dir), /no owner record/)
    assert.throws(() => releaseLock(dir, 'any-token'), /no owner record/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a missing lock directory is a block, never a silent success', () => {
  assert.throws(() => acquireLock('', { run: '1' }), /lock directory is missing/)
  assert.throws(() => releaseLock(''), /lock directory is missing/)
})

test('release needs the acquire token, so another run cannot free the lock', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    const record = acquireLock(dir, { run: 'owner' })
    assert.throws(() => releaseLock(dir), /token is required/)
    assert.throws(() => releaseLock(dir, 'wrong-token'), /belongs to another run/)
    // The refused attempts must leave the lock in place for its owner.
    assert.equal(JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8')).run, 'owner')
    releaseLock(dir, record.token)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the owner record that people see never includes the token', () => {
  const shown = describeOwner(JSON.stringify({ run: '7', token: 'secret-token-value', acquired_at: 'now' }))
  assert.doesNotMatch(shown, /secret-token-value/)
  assert.match(shown, /"run":"7"/)
  assert.equal(describeOwner('not json'), 'unreadable owner record')
})

test('a refused acquire does not reveal the held token', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    const record = acquireLock(dir, { run: 'first' })
    assert.throws(
      () => acquireLock(dir, { run: 'second' }),
      (error) => /host lock is held/.test(error.message) && !error.message.includes(record.token),
    )
    releaseLock(dir, record.token)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('verify is true only for the current owner token', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    const record = acquireLock(dir, { run: 'owner' })
    assert.equal(verifyLock(dir, record.token), true)
    assert.equal(verifyLock(dir, 'wrong-token'), false)
    assert.equal(verifyLock(dir, undefined), false)
    releaseLock(dir, record.token)
    assert.equal(verifyLock(dir, record.token), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the lock directory must be given explicitly', () => {
  assert.throws(() => requireDir(['status']), /--dir <lock directory> is required/)
  assert.throws(() => requireDir(['status', '--dir']), /is required/)
  assert.throws(() => requireDir(['status', '--dir', '--run', '1']), /is required/)
  assert.equal(requireDir(['status', '--dir', 'D:\\BabinQA\\lock']), 'D:\\BabinQA\\lock')
})

test('the workflow stops and releases only what this run owns, in the right order', () => {
  const workflow = readFileSync(fileURLToPath(new URL('../../.github/workflows/windows-disposable-postgres.yml', import.meta.url)), 'utf8')
  const at = (needle, from = 0) => {
    const index = workflow.indexOf(needle, from)
    assert.notEqual(index, -1, 'missing from the workflow: ' + needle)
    return index
  }
  // A failed start is still cleaned up, because the attempt is recorded before the start.
  assert.ok(at('stack_attempted=1') < at('supabase.js start'))
  // The destructive stop comes after an ownership check.
  assert.ok(at('host-lock.mjs verify') < at('supabase.js stop --no-backup'))
  // The release comes after an ownership check, and the residual check is not the only guard.
  const stop = at('supabase.js stop --no-backup')
  assert.ok(at('host-lock.mjs verify', stop) < at('host-lock.mjs release', stop))
  // No step decides ownership from a status exit code any more.
  assert.equal(workflow.includes('host-lock.mjs status'), false)
})

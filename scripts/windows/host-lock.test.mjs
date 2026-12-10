import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireLock, releaseLock } from './host-lock.mjs'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'babin-host-lock-'))
}

test('a free host can be acquired once and released by its owner', () => {
  const root = tempDir()
  const dir = join(root, 'lock')
  try {
    const record = acquireLock(dir, { run: '1', runner: 'BABIN-WIN-01' })
    assert.equal(record.run, '1')
    releaseLock(dir)
    // Released means acquirable again.
    acquireLock(dir, { run: '2' })
    releaseLock(dir)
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
    releaseLock(dir)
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
    assert.throws(() => releaseLock(dir), /refuses? to delete|no owner record/)
    assert.throws(() => releaseLock(dir), /no owner record/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a missing lock directory is a block, never a silent success', () => {
  assert.throws(() => acquireLock('', { run: '1' }), /lock directory is missing/)
  assert.throws(() => releaseLock(''), /lock directory is missing/)
})

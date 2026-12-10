import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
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

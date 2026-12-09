import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, realpathSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireDisposableLock } from './windows-disposable-lock.mjs'

function fixture(t) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'babin-lock-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return root
}
test('exclusive lock refuses a competing session and permits acquisition after release', t => {
  const root = fixture(t)
  const first = acquireDisposableLock(root)
  assert.throws(() => acquireDisposableLock(root), { code: 'EEXIST' })
  first.release()
  const second = acquireDisposableLock(root)
  second.release()
  assert.throws(() => first.release(), /already released/)
})
test('stale lock is never overwritten or reclaimed', t => {
  const root = fixture(t), path = join(root, 'babin-disposable.lock')
  writeFileSync(path, 'previous session')
  assert.throws(() => acquireDisposableLock(root), { code: 'EEXIST' })
  assert.equal(readFileSync(path, 'utf8'), 'previous session')
})
test('release refuses changed ownership', t => {
  const root = fixture(t), path = join(root, 'babin-disposable.lock')
  const lock = acquireDisposableLock(root)
  writeFileSync(path, 'other owner')
  assert.throws(() => lock.release(), /ownership changed/)
  assert.equal(readFileSync(path, 'utf8'), 'other owner')
})
test('refuses relative, absent and symlinked roots', t => {
  const root = fixture(t)
  assert.throws(() => acquireDisposableLock('relative'))
  assert.throws(() => acquireDisposableLock(join(root, 'missing')))
  const link = join(root, 'alias')
  symlinkSync(root, link, 'junction')
  assert.throws(() => acquireDisposableLock(link))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireDisposableHostLock } from './windows-disposable-host-lock.mjs'
async function withPath(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'babin-lock-test-'))
  try { await fn(join(dir,'host.lock')) } finally { await rm(dir,{recursive:true,force:true}) }
}
test('second cooperative caller is refused, then can acquire after release',()=>withPath(async path=>{
  const first=await acquireDisposableHostLock(path,'run-1')
  await assert.rejects(acquireDisposableHostLock(path,'run-2'),{code:'EEXIST'})
  await first.assertHeld()
  await first.release()
  const second=await acquireDisposableHostLock(path,'run-2')
  await second.release()
}))
test('stale lock is never overwritten',()=>withPath(async path=>{
  await writeFile(path,'stale')
  await assert.rejects(acquireDisposableHostLock(path,'run-1'),{code:'EEXIST'})
  assert.equal(await readFile(path,'utf8'),'stale')
}))
test('invalid run identity refused',()=>withPath(async path=>{
  await assert.rejects(acquireDisposableHostLock(path,'../other'),/Invalid/)
}))
test('released lease cannot assert ownership',()=>withPath(async path=>{
  const lock=await acquireDisposableHostLock(path,'run-1')
  await lock.release()
  await assert.rejects(lock.assertHeld(),/ownership lost/)
}))

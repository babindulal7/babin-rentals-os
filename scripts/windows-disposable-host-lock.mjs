// Draft host-level cooperative lock. No automatic stale-lock recovery.
import { open, lstat, readFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { isAbsolute, dirname } from 'node:path'

export async function acquireDisposableHostLock(path, runId) {
  if (!isAbsolute(path) || typeof runId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(runId)) {
    throw new Error('Invalid lock path or run identity')
  }
  const parent = await lstat(dirname(path))
  if (!parent.isDirectory() || parent.isSymbolicLink()) throw new Error('Lock directory must be pre-provisioned and reviewed')
  const token = randomUUID()
  const payload = JSON.stringify({ runId, token })
  // wx is atomic against other cooperating callers; an existing lock fails closed.
  const handle = await open(path, 'wx', 0o600)
  try { await handle.writeFile(payload, 'utf8'); await handle.sync() }
  catch (err) { await handle.close(); throw err }
  let released = false
  async function assertHeld() {
    if (released || await readFile(path, 'utf8') !== payload) throw new Error('Host lock ownership lost')
  }
  return {
    assertHeld,
    async release() {
      await assertHeld()
      await handle.close()
      // Windows requires closing the handle first. The dedicated lock directory
      // must be access-controlled; non-cooperating processes are not excluded.
      if (await readFile(path, 'utf8') !== payload) throw new Error('Lock replaced; manual review required')
      await unlink(path)
      released = true
    },
  }
}

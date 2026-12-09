// Cooperative machine-wide lock, only for a pre-provisioned shared local root.
// A crashed process leaves a stale lock: never reclaim it automatically.
import { openSync, closeSync, writeFileSync, readFileSync, unlinkSync, lstatSync, realpathSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export function acquireDisposableLock(root) {
  if (typeof root !== 'string' || !isAbsolute(root)) throw new Error('Absolute shared lock root required')
  const stat = lstatSync(root)
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(root) !== resolve(root)) {
    throw new Error('Shared lock root must be a real directory')
  }
  const path = join(root, 'babin-disposable.lock')
  const token = randomUUID()
  // Exclusive creation is atomic; never overwrite or age out an existing lock.
  const fd = openSync(path, 'wx', 0o600)
  try { writeFileSync(fd, token, 'utf8') } finally { closeSync(fd) }
  let released = false
  return {
    release() {
      if (released) throw new Error('Lock already released')
      const current = lstatSync(path)
      if (!current.isFile() || current.isSymbolicLink() || readFileSync(path, 'utf8') !== token) {
        throw new Error('Lock ownership changed; release refused')
      }
      unlinkSync(path)
      released = true
    }
  }
}

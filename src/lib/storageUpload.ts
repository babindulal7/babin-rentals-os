/**
 * Idempotent upload to a deterministic storage path (bug-review #29).
 *
 * Evidence photos and expense receipts are uploaded with `upsert: false` to a
 * path built from the work's own `client_uuid`. When the upload landed but the
 * metadata insert after it failed, every retry hit "The resource already
 * exists" at that same path and could never succeed. An object already at the
 * exact path is accepted ONLY when its bytes are the same file (SHA-256);
 * anything else is still refused, and nothing is ever overwritten.
 */

interface UploadErrorLike {
  message?: unknown
  status?: unknown
  statusCode?: unknown
  code?: unknown
  error?: unknown
}

/** The bucket methods this helper needs (a subset of storage-js's file API). */
export interface DeterministicUploadBucket {
  upload(path: string, file: Blob, options: { contentType?: string; upsert: false }):
    Promise<{ data: { path: string } | null; error: UploadErrorLike | null }>
  download(path: string): Promise<{ data: Blob | null; error: UploadErrorLike | null }>
}

/** Storage answers a duplicate path with HTTP 400 carrying statusCode "409" / "Duplicate". */
export function isAlreadyExistsError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as UploadErrorLike
  if (String(e.statusCode) === '409' || e.status === 409) return true
  if (e.code === 'Duplicate' || e.error === 'Duplicate') return true
  return typeof e.message === 'string' && /already exists|duplicate/i.test(e.message)
}

export async function sha256Hex(blob: Blob): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure browser hashing is unavailable')
  }
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
}

export type DeterministicUploadResult =
  | { ok: true; path: string; reused: boolean }
  | { ok: false; reason: string }

/**
 * Uploads `file` to `path` without overwriting. If an object is already at that
 * exact path, downloads it and accepts it only when its SHA-256 equals the
 * file's (`expectedDigest` when the caller already has it).
 */
export async function uploadToDeterministicPath(
  bucket: DeterministicUploadBucket,
  path: string,
  file: Blob,
  contentType: string,
  expectedDigest?: string,
): Promise<DeterministicUploadResult> {
  const { data, error } = await bucket.upload(path, file, { contentType, upsert: false })
  if (!error) {
    return data?.path === path ? { ok: true, path, reused: false } : { ok: false, reason: 'invalid upload response' }
  }
  if (!isAlreadyExistsError(error)) {
    return { ok: false, reason: typeof error.message === 'string' ? error.message : 'unknown storage error' }
  }
  const existing = await bucket.download(path)
  if (existing.error || !existing.data) {
    return { ok: false, reason: 'a file already exists at this path and could not be checked' }
  }
  const [stored, wanted] = await Promise.all([sha256Hex(existing.data), expectedDigest ?? sha256Hex(file)])
  return stored === wanted
    ? { ok: true, path, reused: true }
    : { ok: false, reason: 'a different file already exists at this path' }
}

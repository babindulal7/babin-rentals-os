/**
 * Classifying a failed Supabase/PostgREST request.
 *
 * postgrest-js does not throw on a dropped connection: it resolves with
 * `status: 0` and an error whose message is the fetch error's name and text,
 * e.g. `"TypeError: Failed to fetch"` (Chrome), `"TypeError: Load failed"`
 * (Safari) or `"TypeError: NetworkError when attempting to fetch resource."`
 * (Firefox). An exact `=== 'Failed to fetch'` comparison never matched any of
 * them (bug-review #13), so "network failed, queue it" never ran.
 */

const NETWORK_MESSAGE = /failed to fetch|load failed|networkerror|network request failed/i

interface ErrorLike {
  message?: unknown
  code?: unknown
  name?: unknown
}

function asErrorLike(error: unknown): ErrorLike | null {
  return error && typeof error === 'object' ? (error as ErrorLike) : null
}

/**
 * The request never got a server answer: the device dropped the connection,
 * the browser blocked it, or it timed out. Whether it reached the server is
 * UNKNOWN — the caller must keep the same `client_uuid` for any retry.
 */
export function isNetworkFailure(error: unknown, status?: number | null): boolean {
  if (status === 0) return true
  const e = asErrorLike(error)
  if (!e) return false
  if (e.code === '408') return true
  const message = typeof e.message === 'string' ? e.message : ''
  return NETWORK_MESSAGE.test(message)
}

/**
 * A failure worth retrying later without counting it against the offline
 * outbox's retry budget: no server answer, a server-side 5xx, a request
 * timeout (408) or rate limiting (429). Everything else — a 4xx, a Postgres
 * constraint or permission error — is permanent and may dead-letter.
 */
export function isTransientFailure(error: unknown, status?: number | null): boolean {
  if (isNetworkFailure(error, status)) return true
  if (typeof status === 'number' && (status >= 500 || status === 408 || status === 429)) return true
  return false
}

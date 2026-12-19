/**
 * Confirmation read-backs must reach the database (bug-review #30).
 *
 * The service worker answers `bookings` / `booking_items` reads NetworkFirst
 * with a 3-second timeout, falling back to its cache. That is right for a
 * list on a weak connection and wrong for the read that proves a write landed
 * (Confirm's stage read-back): a cached row can report a stage the database
 * never reached, or hide one it did. A read-back carries this header and the
 * service worker leaves it alone, so it either gets the database's answer or
 * fails loudly.
 *
 * Keep this file free of imports: `vite.config.ts` imports the matcher below,
 * and Workbox copies its source text into the service worker.
 */
export const FRESH_READ_HEADER = 'x-babin-fresh-read'

interface HeaderSettable {
  setHeader?: (name: string, value: string) => unknown
}

/** Marks a PostgREST query as a read-back that must skip the service worker cache. */
export function freshRead<T>(query: T): T {
  const setHeader = (query as HeaderSettable).setHeader
  if (typeof setHeader === 'function') setHeader.call(query, FRESH_READ_HEADER, '1')
  return query
}

/**
 * Workbox `urlPattern` for the operational (NetworkFirst) cache. Literals only:
 * this function's source is serialised into the generated service worker, so
 * it may not reference anything outside its own body.
 */
export function isCacheableOperationalRead({ url, request }: { url: URL; request: Request }): boolean {
  return /^https:\/\/[^/]+\.supabase\.co\/rest\/v1\/(bookings|booking_items)/.test(url.href) &&
    request.headers.get('x-babin-fresh-read') !== '1'
}

// @vitest-environment jsdom
/**
 * bug-review #30 — after a deploy, an open tab's not-yet-visited screens fail
 * to load (`vite:preloadError`), and the bookings NetworkFirst cache could
 * answer Confirm's read-back with a stale row.
 */
import { describe, expect, it, vi } from 'vitest'
import { handlePreloadError, hasUnsavedLocalWork, PRELOAD_RELOAD_GUARD_MS, PRELOAD_RELOAD_KEY } from '../preloadRecovery'
import { FRESH_READ_HEADER, freshRead, isCacheableOperationalRead } from '../freshRead'

function deps(initial: Record<string, string> = {}, now = 1_000_000) {
  const store = new Map(Object.entries(initial))
  const target = new EventTarget()
  return {
    store,
    target,
    reload: vi.fn(),
    storage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    now: () => now,
  }
}

const preloadError = () => new Event('vite:preloadError', { cancelable: true })

describe('vite:preloadError recovery (bug-review #30)', () => {
  it('reloads once into the new build when nothing is unsaved', () => {
    const d = deps()
    const event = preloadError()
    expect(handlePreloadError(event, d)).toBe('reloaded')
    expect(d.reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(d.store.get(PRELOAD_RELOAD_KEY)).toBe('1000000')
  })

  it('does not reload again straight after its own reload (loop guard)', () => {
    const d = deps({ [PRELOAD_RELOAD_KEY]: String(1_000_000 - 5_000) })
    const event = preloadError()
    expect(handlePreloadError(event, d)).toBe('loop_guard')
    expect(d.reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('may reload for a later deploy once the guard window has passed', () => {
    const d = deps({ [PRELOAD_RELOAD_KEY]: String(1_000_000 - PRELOAD_RELOAD_GUARD_MS - 1) })
    expect(handlePreloadError(preloadError(), d)).toBe('reloaded')
  })

  it('never reloads over unsaved work guarded by a beforeunload listener', () => {
    const d = deps()
    d.target.addEventListener('beforeunload', (e) => e.preventDefault())
    expect(hasUnsavedLocalWork(d.target)).toBe(true)
    expect(handlePreloadError(preloadError(), d)).toBe('unsaved_work')
    expect(d.reload).not.toHaveBeenCalled()
  })

  it('treats a guard that only sets returnValue (RecordWorkspace style) as unsaved', () => {
    const d = deps()
    d.target.addEventListener('beforeunload', (e) => { (e as BeforeUnloadEvent).returnValue = '' })
    expect(handlePreloadError(preloadError(), d)).toBe('unsaved_work')
  })

  it('does not reload when the loop guard cannot be stored', () => {
    const d = deps()
    d.storage.setItem = () => { throw new Error('quota') }
    expect(handlePreloadError(preloadError(), d)).toBe('loop_guard')
    expect(d.reload).not.toHaveBeenCalled()
  })
})

describe('confirmation read-backs skip the bookings cache (bug-review #30)', () => {
  const url = new URL('https://abcd.supabase.co/rest/v1/bookings?select=stage&id=eq.b1')
  const request = (headers: Record<string, string> = {}) => new Request(url.href, { headers })

  it('caches ordinary bookings reads', () => {
    expect(isCacheableOperationalRead({ url, request: request() })).toBe(true)
  })

  it('leaves a marked read-back to the network', () => {
    expect(isCacheableOperationalRead({ url, request: request({ [FRESH_READ_HEADER]: '1' }) })).toBe(false)
  })

  it('does not match other tables', () => {
    const other = new URL('https://abcd.supabase.co/rest/v1/payments?select=id')
    expect(isCacheableOperationalRead({ url: other, request: new Request(other.href) })).toBe(false)
  })

  it('freshRead sets the header on a PostgREST builder', () => {
    const setHeader = vi.fn()
    const query = { setHeader }
    expect(freshRead(query)).toBe(query)
    expect(setHeader).toHaveBeenCalledWith(FRESH_READ_HEADER, '1')
    // A test double without setHeader passes through untouched.
    expect(freshRead({ maybeSingle: vi.fn() })).toBeDefined()
  })

  it('the matcher is self-contained, so Workbox can copy it into the service worker', () => {
    const source = isCacheableOperationalRead.toString()
    expect(source).toMatch(new RegExp(`['"]${FRESH_READ_HEADER}['"]`))
    expect(source).not.toMatch(/FRESH_READ_HEADER|import/)
  })
})

/**
 * After a deploy, an open tab still runs the old build. The PWA updates itself
 * (`registerType: 'autoUpdate'`) and the old build's lazy chunks are gone, so
 * opening a screen this tab has not visited yet fails to load (bug-review #30).
 * Vite reports that as `vite:preloadError`; the fix is to load the new build.
 *
 * Reload only when that cannot lose anything:
 *  - nothing on screen is unsaved. Every screen that holds unsaved work already
 *    guards it with a `beforeunload` listener (RecordWorkspace,
 *    OperationsShell), so a cancelable probe event asks them all at once. Queued
 *    offline work lives in IndexedDB and survives a reload.
 *  - it has not just reloaded for this reason. A sessionStorage stamp stops a
 *    reload loop when the new build fails too; a later deploy in the same tab
 *    may reload again once the stamp is older than the guard window.
 * Otherwise the error is left to surface as before.
 */
export const PRELOAD_RELOAD_KEY = 'babin-rentals:preload-reload-at'
/** How long after one recovery reload another is refused (loop guard). */
export const PRELOAD_RELOAD_GUARD_MS = 60_000

/** True when any screen's beforeunload guard says it holds unsaved work. */
export function hasUnsavedLocalWork(target: EventTarget = window): boolean {
  const probe = new Event('beforeunload', { cancelable: true })
  target.dispatchEvent(probe)
  return probe.defaultPrevented
}

export type PreloadRecovery = 'reloaded' | 'unsaved_work' | 'loop_guard'

export interface PreloadRecoveryDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  reload: () => void
  now: () => number
  target: EventTarget
}

export function handlePreloadError(event: Event, deps: PreloadRecoveryDeps): PreloadRecovery {
  if (hasUnsavedLocalWork(deps.target)) return 'unsaved_work'
  try {
    const last = Number(deps.storage.getItem(PRELOAD_RELOAD_KEY))
    if (Number.isFinite(last) && last > 0 && deps.now() - last < PRELOAD_RELOAD_GUARD_MS) return 'loop_guard'
    deps.storage.setItem(PRELOAD_RELOAD_KEY, String(deps.now()))
  } catch {
    // Without a working stamp there is no loop guard: do not reload.
    return 'loop_guard'
  }
  event.preventDefault()
  deps.reload()
  return 'reloaded'
}

export function installPreloadRecovery(): void {
  if (typeof window === 'undefined') return
  window.addEventListener('vite:preloadError', (event) => {
    handlePreloadError(event, {
      storage: window.sessionStorage,
      reload: () => window.location.reload(),
      now: () => Date.now(),
      target: window,
    })
  })
}

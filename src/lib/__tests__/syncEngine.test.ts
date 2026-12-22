import { describe, it, expect, vi } from 'vitest'
import { syncEngine, type SyncState } from '../syncEngine'

/*
 * F-RC17-28: a failed outbox read must never be reported as a clear outbox.
 * These mocks are inert for the other tests in this file; only the last test
 * switches them on, and it restores them in a finally block.
 */
const floorSync = vi.hoisted(() => ({
  indexedDbAvailable: false,
  summaryError: null as Error | null,
}))

vi.mock('../localStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../localStore')>()
  return { ...actual, isIndexedDbAvailable: () => floorSync.indexedDbAvailable }
})

vi.mock('../offlineQueue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../offlineQueue')>()
  return {
    ...actual,
    drainQueue: async () => {},
    getOfflineQueueSummary: async () => {
      if (floorSync.summaryError) throw floorSync.summaryError
      return actual.getOfflineQueueSummary()
    },
  }
})

vi.mock('../supabase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../supabase')>()
  const empty = { data: [], error: null, status: 200 }
  const query: Record<string, unknown> = {}
  query.select = () => query
  query.order = () => query
  query.limit = () => Promise.resolve(empty)
  return {
    ...actual,
    supabase: {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: 'u-1' }, access_token: 'token-1' } },
          error: null,
        }),
      },
      from: () => query,
    },
  }
})

describe('SyncEngine State & Subscriptions', () => {
  it('reports initial sync state correctly', () => {
    const state = syncEngine.getState()
    expect(state).toHaveProperty('status')
    expect(state).toHaveProperty('pendingCount')
  })

  it('subscribes to state updates when listeners register', () => {
    let notifiedState: SyncState | null = null
    const unsub = syncEngine.subscribe((s) => {
      notifiedState = s
    })

    expect(notifiedState).not.toBeNull()
    expect(notifiedState).toHaveProperty('status')
    unsub()
  })

  it('handles refreshPendingCount gracefully when indexedDB is absent in test', async () => {
    const count = await syncEngine.refreshPendingCount()
    expect(typeof count).toBe('number')
  })

  it('manages background sync interval timers cleanly', () => {
    syncEngine.startBackgroundSync(10000)
    syncEngine.stopBackgroundSync()
    // Repeated stop does not throw
    expect(() => syncEngine.stopBackgroundSync()).not.toThrow()
  })

  it('refuses syncAll and sets offline status when offline', async () => {
    const originalOnLine = navigator.onLine
    try {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
      const result = await syncEngine.syncAll()
      expect(result.success).toBe(false)
      expect(result.error).toBe('Offline')
      expect(syncEngine.getState().status).toBe('offline')
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true })
    }
  })

  it('F-RC17-28: does not report synced with zero pending when the outbox summary cannot be read', async () => {
    const originalOnLine = navigator.onLine
    try {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
      floorSync.indexedDbAvailable = true
      floorSync.summaryError = new Error('Outbox summary unavailable')

      const result = await syncEngine.syncAll()

      expect(syncEngine.getState()).not.toMatchObject({ status: 'synced', pendingCount: 0 })
      expect(syncEngine.getState().status).toBe('error')
      expect(result.success).toBe(false)
    } finally {
      floorSync.indexedDbAvailable = false
      floorSync.summaryError = null
      Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true })
    }
  })
})


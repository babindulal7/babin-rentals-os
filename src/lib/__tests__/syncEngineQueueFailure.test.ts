import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({
  available: vi.fn(), summary: vi.fn(), drain: vi.fn(), session: vi.fn(), capture: vi.fn(),
}))
vi.mock('../localStore', () => ({ isIndexedDbAvailable: m.available, localStore: {} }))
vi.mock('../offlineQueue', () => ({ drainQueue: m.drain, getOfflineQueueSummary: m.summary, onQueueChange: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: { auth: { getSession: m.session } } }))
vi.mock('../monitoring', () => ({ captureError: m.capture }))
import { syncEngine } from '../syncEngine'
let originalOnline: boolean
beforeEach(() => {
  syncEngine.stopBackgroundSync()
  vi.resetAllMocks()
  originalOnline = navigator.onLine
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  m.available.mockReturnValue(true)
  m.summary.mockResolvedValue({ total: 3, held: 0, failed: 0 })
  m.drain.mockResolvedValue(undefined)
  m.session.mockResolvedValue({ data: { session: { user: { id: 'synthetic-actor' }, access_token: 'synthetic-token' } }, error: null })
})
afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: originalOnline, configurable: true })
})
describe('offline queue status must not imply an unverified sync', () => {
  it('retains the known count and exposes a failed queue read', async () => {
    await syncEngine.refreshPendingCount()
    m.summary.mockRejectedValue(new Error('Synthetic storage failure'))
    await expect(syncEngine.refreshPendingCount()).rejects.toThrow(/Could not verify saved offline work/)
    expect(syncEngine.getState()).toMatchObject({ status: 'error', pendingCount: 3 })
  })
  it('cannot report sync success after a failed queue read', async () => {
    m.summary.mockRejectedValue(new Error('Synthetic storage failure'))
    const result = await syncEngine.syncAll()
    expect(result).toMatchObject({ success: false, error: expect.stringContaining('Could not verify saved offline work') })
    expect(syncEngine.getState().status).toBe('error')
  })
  it('does not replace a known pending count with zero when storage disappears', async () => {
    await syncEngine.refreshPendingCount()
    m.available.mockReturnValue(false)
    await expect(syncEngine.refreshPendingCount()).rejects.toThrow(/Offline storage unavailable/)
    expect(syncEngine.getState()).toMatchObject({ status: 'error', pendingCount: 3 })
    expect(m.summary).toHaveBeenCalledTimes(1)
  })
  it('does not report success when storage disappears before the downstream read', async () => {
    m.summary.mockResolvedValue({ total: 0, held: 0, failed: 0 })
    m.available.mockReturnValueOnce(true).mockReturnValueOnce(true).mockReturnValue(false)
    const result = await syncEngine.syncAll()
    expect(result).toMatchObject({ success: false, error: expect.stringContaining('Offline storage unavailable') })
    expect(syncEngine.getState().status).toBe('error')
  })
  it('refuses sync when storage cannot be verified', async () => {
    m.available.mockReturnValue(false)
    expect(await syncEngine.syncAll()).toMatchObject({ success: false, error: expect.stringContaining('Offline storage unavailable') })
    expect(m.drain).not.toHaveBeenCalled()
    expect(m.session).not.toHaveBeenCalled()
  })
})

// @vitest-environment jsdom
/**
 * bug-review #2 — floor scans stamped the literal environment 'live', which
 * never equals the project URL `getOfflineSession()` reports, so every scan
 * was held forever and blocked the PIN staff switch. This suite deliberately
 * does NOT mock `offlineIdentity`: the writer and the reader must share it.
 */
import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ actor: 'staff-1' }))

vi.stubEnv('VITE_SUPABASE_URL', 'https://proj.supabase.co')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-anon-key')
vi.mock('../supabase', () => ({
  IS_MOCK: false,
  newClientUuid: () => crypto.randomUUID(),
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: state.actor }, access_token: 'tok', refresh_token: 'r', expires_at: 4_102_444_800 } },
        error: null,
      }),
    },
    from: () => { throw new Error('no network in this test') },
  },
}))
vi.mock('../monitoring', () => ({ captureError: vi.fn() }))

const { db, getPendingMutations, getOfflineQueueSummary } = await import('../offlineQueue')
const { recordFloorScanEvent } = await import('../floorScanStorage')

beforeEach(async () => {
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  await db.mutations.clear()
  state.actor = 'staff-1'
})
afterAll(async () => { await db.delete() })

describe('floor scans share the outbox identity (bug-review #2)', () => {
  it('a scan queued by an operator is replayable by that same operator', async () => {
    expect(await recordFloorScanEvent({ bookingId: 'b1', context: 'packing', code: 'X1', actorId: 'staff-1' })).toBe(true)
    const stored = await db.mutations.toArray()
    expect(stored.map(m => [m.actorId, m.environment])).toEqual([['staff-1', 'https://proj.supabase.co']])
    expect(await getPendingMutations()).toHaveLength(1)
    expect(await getOfflineQueueSummary()).toEqual({ total: 1, held: 0, failed: 0 })
  })

  it("re-stamps legacy 'live' rows of the signed-in operator only, once", async () => {
    const base = { table: 'scan_events', action: 'insert' as const, payload: {}, timestamp: new Date().toISOString(), status: 'pending' as const }
    state.actor = 'staff-legacy'
    await db.mutations.bulkAdd([
      { ...base, clientUuid: 'own-1', actorId: 'staff-legacy', environment: 'live' },
      { ...base, clientUuid: 'other-1', actorId: 'someone-else', environment: 'live' },
    ])
    expect((await getPendingMutations()).map(m => m.clientUuid)).toEqual(['own-1'])
    const rows = await db.mutations.toArray()
    expect(rows.find(m => m.clientUuid === 'own-1')?.environment).toBe('https://proj.supabase.co')
    // Another actor's legacy work is never adopted by this operator.
    expect(rows.find(m => m.clientUuid === 'other-1')?.environment).toBe('live')
    expect(await getOfflineQueueSummary()).toEqual({ total: 2, held: 1, failed: 0 })
    // Idempotent: a second read changes nothing.
    expect(await getPendingMutations()).toHaveLength(1)
  })
})

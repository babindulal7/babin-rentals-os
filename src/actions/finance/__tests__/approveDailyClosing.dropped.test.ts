/**
 * A dropped connection during APPROVE_DAILY_CLOSING. The real dataAccess and offline
 * queue run; only the server and the identity are faked.
 */
import 'fake-indexeddb/auto'
import { it, expect, vi, afterEach } from 'vitest'
import type { Paisa } from '../../../lib/money'

const server = vi.hoisted(() => ({ inserts: 0 }))

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  newClientUuid: () => crypto.randomUUID(),
  supabase: {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        // No earlier attempt is stored; only the approver's own row is found.
        maybeSingle: async () => ({ data: table === 'users' ? { branch_id: 'br1' } : null, error: null }),
        insert: () => {
          server.inserts += 1
          return {
            select: () => ({
              single: async () => ({ data: null, status: 0, error: { message: 'TypeError: Failed to fetch' } }),
            }),
          }
        },
      }
      return builder
    },
  },
}))

const identity = vi.hoisted(() => ({ actorId: 'u1', environment: 'https://x.supabase.co' }))
vi.mock('../../../lib/offlineIdentity', () => ({
  getOfflineQueueIdentity: async () => identity,
  getOfflineSession: async () => identity,
  ownsOfflineWork: () => true,
}))

const { approveDailyClosing } = await import('../approveDailyClosing')
const { db } = await import('../../../lib/offlineQueue')
const zero = 0 as Paisa

afterEach(() => vi.unstubAllGlobals())

it('queues nothing and tells the operator to check before signing again', async () => {
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('navigator', { onLine: true })
  await db.mutations.clear()

  await expect(
    approveDailyClosing(
      {
        businessDate: '2026-12-22', countedCash: zero, expectedCash: zero, variance: zero,
        pickupsCount: 0, returnsCount: 0, newCount: 0, collectedCash: zero, collectedBank: zero,
        collectedCard: zero, collectedOther: zero, receivables: zero, depositsHeld: zero, depositCashIn: 0 as never, depositCashOut: 0 as never, refundCashOut: 0 as never, clientUuid: 'k1',
      },
      { userId: 'u1', role: 'Owner', isOnline: true },
    ),
  ).rejects.toThrow(/could not be confirmed.*check whether the day is already closed/i)

  expect(server.inserts).toBe(1)
  expect(await db.mutations.count()).toBe(0)
})

/**
 * Dropped connections around RECORD_PAYMENT (G14-01, card T12-05 item 2).
 * The real dataAccess and offline queue run; only the server and the identity are faked.
 */
import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const server = vi.hoisted(() => ({
  invoice: {} as Record<string, unknown>,
  payment: null as Record<string, unknown> | null,
  inserts: 0,
}))

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  newClientUuid: () => crypto.randomUUID(),
  supabase: {
    rpc: async () => ({ data: 'PAY-2026-0009', error: null }),
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: async () => ({ data: table === 'payments' ? server.payment : server.invoice, error: null }),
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

const { recordPayment } = await import('../recordPayment')
const { db } = await import('../../../lib/offlineQueue')

const CTX = { userId: 'u1', role: 'Owner' as const, isOnline: true }
const INPUT = { invoiceId: 'i1', amountPaisa: 500_000, clientUuid: 'k1' }
const OPEN_INVOICE = {
  id: 'i1', booking_id: 'b1', client_id: 'c1', branch_id: 'br1', invoice_no: 'INV-1',
  voided_at: null, status: 'Draft', outstanding_amount: 10_000,
}
/** What the server holds when the insert committed and only the reply was lost. */
const LANDED = { id: 'p1', payment_no: 'PAY-2026-0001', invoice_id: 'i1', amount: 5000 }

beforeEach(async () => {
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('navigator', { onLine: true })
  server.invoice = { ...OPEN_INVOICE }
  server.payment = null
  server.inserts = 0
  await db.mutations.clear()
})
afterEach(() => vi.unstubAllGlobals())

describe('RECORD_PAYMENT when the connection drops', () => {
  it('reports the payment as not recorded and queues nothing', async () => {
    await expect(recordPayment(INPUT, CTX)).rejects.toThrow(/NOT written/)
    expect(server.inserts).toBe(1) // the request left the device and the reply was lost
    expect(await db.mutations.count()).toBe(0)
  })

  it('returns the saved payment when the same attempt is retried after it landed', async () => {
    server.payment = LANDED
    server.invoice = { ...OPEN_INVOICE, status: 'Paid', outstanding_amount: 0 }
    await expect(recordPayment(INPUT, CTX)).resolves.toMatchObject({ paymentId: 'p1', paymentNo: 'PAY-2026-0001' })
    expect(server.inserts).toBe(0)
  })

  it('refuses a retry whose amount differs from the payment already saved', async () => {
    server.payment = LANDED
    await expect(recordPayment({ ...INPUT, amountPaisa: 600_000 }, CTX)).rejects.toThrow(/already saved as PAY-2026-0001/)
    expect(server.inserts).toBe(0)
  })
})

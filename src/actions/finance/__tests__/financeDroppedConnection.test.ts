/**
 * Money writes on a bad connection: RECORD_PAYMENT and APPROVE_DAILY_CLOSING.
 * The real actions, dataAccess and offline queue run against a small stateful fake server.
 */
import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Paisa } from '../../../lib/money'

type Row = Record<string, unknown>
const server = vi.hoisted(() => ({
  /** ok · drop (never arrives) · timeout (aborted) · lost (commits, reply lost) */
  mode: 'ok' as 'ok' | 'drop' | 'timeout' | 'lost',
  rows: {} as Record<string, Row[]>,
  inserts: 0,
  calls: 0,
}))

vi.mock('../../../lib/supabase', () => {
  const failed = (message: string) => ({ data: null, status: 0, error: { message } })
  const from = (table: string) => {
    server.calls += 1
    const filters: Array<[string, unknown]> = []
    const stored = () => (server.rows[table] ?? []).filter((r) => filters.every(([c, v]) => r[c] === v))
    const read = async () => {
      if (table === 'users') return { data: { branch_id: 'br1' }, error: null }
      if (table === 'invoices') {
        return {
          data: { id: 'i1', booking_id: 'b1', client_id: 'c1', branch_id: 'br1', invoice_no: 'INV-1', voided_at: null, status: 'Draft', outstanding_amount: 10_000 },
          error: null,
        }
      }
      return { data: stored()[0] ?? null, error: null }
    }
    const write = async (payload: Row) => {
      server.inserts += 1
      if (server.mode === 'drop') return failed('TypeError: Failed to fetch')
      if (server.mode === 'timeout') return failed('AbortError: The operation was aborted')
      const name = table === 'daily_closings_v' ? 'daily_closings' : table
      const list = (server.rows[name] ??= [])
      if (list.some((r) => r['client_uuid'] === payload['client_uuid'])) {
        return { data: null, status: 409, error: { code: '23505', message: `duplicate key value violates unique constraint "${name}_client_uuid_key"` } }
      }
      const row = { id: `${name}-${list.length + 1}`, approved_at: '2026-12-22T12:00:00Z', ...payload }
      list.push(row)
      if (name === 'daily_closings') (server.rows['daily_closings_v'] ??= []).push(row)
      return server.mode === 'lost' ? failed('TypeError: Failed to fetch') : { data: row, status: 201, error: null }
    }
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push([column, value])
        return builder
      },
      maybeSingle: read,
      single: read,
      insert: (payload: Row) => ({ select: () => ({ single: () => write(payload) }) }),
    }
    return builder
  }
  return {
    IS_MOCK: false,
    newClientUuid: () => crypto.randomUUID(),
    supabase: { from, rpc: async () => ((server.calls += 1), { data: 'PAY-2026-0001', error: null }) },
  }
})

const identity = vi.hoisted(() => ({ actorId: 'u1', environment: 'https://x.supabase.co' }))
vi.mock('../../../lib/offlineIdentity', () => ({
  getOfflineQueueIdentity: async () => identity,
  getOfflineSession: async () => identity,
  ownsOfflineWork: () => true,
}))

const { recordPayment } = await import('../recordPayment')
const { approveDailyClosing } = await import('../approveDailyClosing')
const { ActionPermissionError } = await import('../../core')
const { db, drainQueue } = await import('../../../lib/offlineQueue')

type Role = 'Owner' | 'Admin' | 'Manager' | 'Coordinator' | 'Accounts' | 'Warehouse' | 'Technician' | 'Driver' | 'Client'
const zero = 0 as Paisa
const pay = (role: Role = 'Owner') =>
  recordPayment({ invoiceId: 'i1', amountPaisa: 500_000, clientUuid: 'pay-1' }, { userId: 'u1', role, isOnline: true })
const close = (role: Role = 'Owner', counted = 200_000) =>
  approveDailyClosing(
    {
      businessDate: '2026-12-22', countedCash: counted as Paisa, expectedCash: 200_000 as Paisa, variance: (counted - 200_000) as Paisa,
      pickupsCount: 0, returnsCount: 0, newCount: 0, collectedCash: 200_000 as Paisa, collectedBank: zero,
      collectedCard: zero, collectedOther: zero, receivables: zero, depositsHeld: zero, depositCashIn: zero, depositCashOut: zero, refundCashOut: zero, clientUuid: 'close-1',
    },
    { userId: 'u1', role, isOnline: true },
  )

beforeEach(async () => {
  vi.stubGlobal('window', globalThis)
  // The queue replays only under a Web Lock; the test environment has none.
  vi.stubGlobal('navigator', { onLine: true, locks: { request: async (...args: unknown[]) => (args.at(-1) as (lock: object) => unknown)({}) } })
  server.mode = 'ok'
  server.rows = {}
  server.inserts = 0
  server.calls = 0
  await db.mutations.clear()
})
afterEach(() => vi.unstubAllGlobals())

const flows = [
  { name: 'payment', table: 'payments', run: () => pay(), refused: ['Admin', 'Manager', 'Warehouse', 'Technician', 'Driver', 'Client'] as Role[], as: pay },
  { name: 'daily closing', table: 'daily_closings', run: () => close(), refused: ['Coordinator', 'Warehouse', 'Technician', 'Driver', 'Client'] as Role[], as: close },
]

describe.each(flows)('$name on a bad connection', ({ table, run, refused, as }) => {
  const count = () => (server.rows[table] ?? []).length

  it.each(['drop', 'timeout', 'lost'] as const)('%s: reports failure, queues nothing, replays nothing', async (mode) => {
    server.mode = mode
    await expect(run()).rejects.toThrow()
    expect(await db.mutations.count()).toBe(0)
    server.mode = 'ok'
    await drainQueue()
    expect(server.inserts).toBe(1)
    expect(count()).toBe(mode === 'lost' ? 1 : 0)
  })

  it('a manual retry after a dropped request writes exactly once', async () => {
    server.mode = 'drop'
    await expect(run()).rejects.toThrow()
    server.mode = 'ok'
    await run()
    expect(count()).toBe(1)
  })

  it('a manual retry after a lost reply returns the stored row', async () => {
    server.mode = 'lost'
    await expect(run()).rejects.toThrow()
    server.mode = 'ok'
    await expect(run()).resolves.toBeDefined()
    expect(count()).toBe(1)
  })

  it('a double submission writes exactly once', async () => {
    await Promise.allSettled([run(), run()])
    expect(count()).toBe(1)
  })

  it.each(refused)('%s is refused before anything reaches the server', async (role) => {
    await expect(as(role)).rejects.toBeInstanceOf(ActionPermissionError)
    expect(server.calls).toBe(0)
  })
})

it('a daily closing retried with a different count does not report the stored one as signed', async () => {
  server.mode = 'lost'
  await expect(close('Owner', 200_000)).rejects.toThrow()
  server.mode = 'ok'
  await expect(close('Owner', 250_000)).rejects.toThrow(/different figures/i)
  expect(server.rows['daily_closings']).toHaveLength(1)
})

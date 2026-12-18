/**
 * bug-review #9 follow-up. Confirm routes a booking with an "Allow overbooking" line through
 * `confirm_booking_atomic`; the mock answered "not implemented", so that Confirm failed in dev:mock.
 * The stand-in mirrors 0253 as revised by 0317 (release, never delete) and 0318 (effective window).
 * The SQL itself is proven by lifecycle steps L120, L140 and L141.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Row } from '../engine'

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed))
  return {
    get length() { return data.size },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
    clear: () => { data.clear() },
  }
}

const ACTOR = '00000000-0000-4000-8000-0000000000a1'
const BRANCH = '00000000-0000-4000-8000-0000000000b1'
const LENS = '00000000-0000-4000-8000-0000000000d1'
const HAZE = '00000000-0000-4000-8000-0000000000d2'
const STAND = '00000000-0000-4000-8000-0000000000d3'
const OUTER = '00000000-0000-4000-8000-0000000000e1'
const INNER = '00000000-0000-4000-8000-0000000000e2'
const U1 = '00000000-0000-4000-8000-0000000000f1'
const U2 = '00000000-0000-4000-8000-0000000000f2'
const T0 = '2026-12-01T00:00:00Z'

const booking = (id: string, no: string, stage: string, from: string, to: string): { table: string; row: Row } => ({
  table: 'bookings',
  row: { id, booking_no: no, stage, branch_id: BRANCH, client_id: 'client-1', project_type: 'Music Video', pickup_at: from, return_at: to, created_at: T0 },
})
const line = (id: string, bookingId: string, productId: string, qty: number, description: string): { table: string; row: Row } => ({
  table: 'booking_lines',
  row: { id, booking_id: bookingId, product_id: productId, qty, description, line_type: 'Equipment', short_quantity: 0, created_at: T0 },
})

function seed(role: string, extra: Array<{ table: string; row: Row }> = []) {
  return [
    { table: 'users', row: { id: ACTOR, primary_role: role, is_active: true, branch_id: BRANCH } },
    { table: 'products', row: { id: LENS, name: 'Lens', tracking_mode: 'Serialised', total_quantity: 0, allow_overbooking: true, created_at: T0 } },
    { table: 'products', row: { id: HAZE, name: 'Haze', tracking_mode: 'Quantity', total_quantity: 1, allow_overbooking: true, prep_time_minutes: 0, cleaning_time_minutes: 120, created_at: T0 } },
    { table: 'products', row: { id: STAND, name: 'Stand', tracking_mode: 'Quantity', total_quantity: 1, allow_overbooking: false, created_at: T0 } },
    { table: 'product_units', row: { id: U1, product_id: LENS, status: 'In Stock', created_at: '2026-12-01T00:00:01Z' } },
    { table: 'product_units', row: { id: U2, product_id: LENS, status: 'In Stock', created_at: '2026-12-01T00:00:02Z' } },
    ...extra,
  ]
}

async function boot(role: string, extra: Array<{ table: string; row: Row }> = []) {
  vi.stubEnv('VITE_MOCK_SEEDED', 'false')
  vi.stubGlobal('localStorage', memoryStorage({
    'babin.mock.overlay.v1': JSON.stringify({ inserts: seed(role, extra), updates: [], deletes: [], seq: {} }),
    'babin.mock.session.v1': JSON.stringify({ user: { id: ACTOR, email: 'a@b.test' } }),
  }))
  vi.resetModules()
  return (await import('../client')).mockSupabase
}

type Mock = Awaited<ReturnType<typeof boot>>
const confirm = (m: Mock, bookingId: string, key = 'key-1') =>
  m.rpc('confirm_booking_atomic', { p_booking_id: bookingId, p_actor_id: ACTOR, p_client_uuid: key, p_occurred_at: '2026-12-16T04:15:00.000Z', p_reason: null })
const rows = async (m: Mock, table: string) => ((await m.from(table).select('*')).data ?? []) as Row[]
const stage = async (m: Mock, id: string) => (await rows(m, 'bookings')).find((b) => b['id'] === id)?.['stage']

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('mock confirm_booking_atomic', () => {
  it('confirms a short Allow-overbooking serial line: records the shortage, releases (never deletes) the surplus unit', async () => {
    const m = await boot('Coordinator', [
      booking(OUTER, '901', 'Booked', '2099-08-10T00:15:00Z', '2099-08-14T00:15:00Z'),
      line('line-outer', OUTER, LENS, 1, 'Lens'),
      booking(INNER, '902', 'Quote', '2099-08-11T00:15:00Z', '2099-08-13T00:15:00Z'),
      line('line-inner', INNER, LENS, 2, 'Lens'),
      { table: 'booking_line_units', row: { id: 'blu-1', booking_line_id: 'line-inner', asset_id: U1, created_at: '2026-12-02T00:00:01Z' } },
      { table: 'booking_line_units', row: { id: 'blu-2', booking_line_id: 'line-inner', asset_id: U2, created_at: '2026-12-02T00:00:02Z' } },
    ])
    const { data, error } = await confirm(m, INNER)
    expect(error).toBeNull()
    expect(data).toMatchObject({ success: true, stage: 'Booked' })
    expect(await stage(m, INNER)).toBe('Booked')
    expect((await rows(m, 'booking_lines')).find((l) => l['id'] === 'line-inner')?.['short_quantity']).toBe(1)

    const units = (await rows(m, 'booking_line_units')).filter((u) => u['booking_line_id'] === 'line-inner')
    expect(units).toHaveLength(2)
    expect(units.find((u) => u['id'] === 'blu-2')).toMatchObject({ released_at: '2026-12-16T04:15:00.000Z', released_by: ACTOR })
    expect(units.find((u) => u['id'] === 'blu-1')?.['released_at'] ?? null).toBeNull()

    const risk = (await rows(m, 'booking_at_risk')).filter((r) => r['booking_id'] === INNER)
    expect(risk).toHaveLength(1)
    expect(risk[0]).toMatchObject({ cause: 'overbooking_shortage', product_id: LENS })
    expect((await rows(m, 'booking_stage_transitions')).filter((t) => t['booking_id'] === INNER)).toHaveLength(1)
  })

  it('measures free stock over the effective window (Per product cleaning time)', async () => {
    const m = await boot('Owner', [
      { table: 'settings', row: { id: 'set-1', key: 'timeBetweenRentals', scope: 'org', value: 'Per product' } },
      booking(OUTER, '903', 'Booked', '2099-11-20T04:15:00Z', '2099-11-20T12:15:00Z'),
      line('line-a', OUTER, HAZE, 1, 'Haze'),
      booking(INNER, '904', 'Quote', '2099-11-20T00:15:00Z', '2099-11-20T03:15:00Z'),
      line('line-b', INNER, HAZE, 1, 'Haze'),
    ])
    const { error } = await confirm(m, INNER)
    expect(error).toBeNull()
    expect((await rows(m, 'booking_lines')).find((l) => l['id'] === 'line-b')?.['short_quantity']).toBe(1)
  })

  it('fails closed for a line not marked Allow overbooking and writes nothing', async () => {
    const m = await boot('Owner', [
      booking(OUTER, '905', 'Booked', '2099-09-10T00:15:00Z', '2099-09-14T00:15:00Z'),
      line('line-o', OUTER, STAND, 1, 'Stand'),
      booking(INNER, '906', 'Quote', '2099-09-11T00:15:00Z', '2099-09-13T00:15:00Z'),
      line('line-s', INNER, STAND, 1, 'Stand'),
      line('line-h', INNER, HAZE, 1, 'Haze'),
    ])
    const { error } = await confirm(m, INNER)
    expect(error?.message).toMatch(/Reservation rejected: product "Stand"/)
    expect(await stage(m, INNER)).toBe('Quote')
    expect((await rows(m, 'booking_stage_transitions')).filter((t) => t['booking_id'] === INNER)).toHaveLength(0)
  })

  it('keeps the SQL gates: role, actor, already Booked', async () => {
    const refused = await boot('Accounts', [booking(INNER, '907', 'Quote', '2099-10-01T00:15:00Z', '2099-10-02T00:15:00Z'), line('l1', INNER, HAZE, 1, 'Haze')])
    expect((await confirm(refused, INNER)).error?.code).toBe('42501')

    const m = await boot('Owner', [booking(INNER, '908', 'Booked', '2099-10-01T00:15:00Z', '2099-10-02T00:15:00Z'), line('l2', INNER, HAZE, 1, 'Haze')])
    expect((await m.rpc('confirm_booking_atomic', { p_booking_id: INNER, p_actor_id: 'someone-else', p_client_uuid: 'k' })).error?.code).toBe('42501')
    expect((await confirm(m, INNER)).data).toMatchObject({ already_confirmed: true })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countDamagePhotos, fetchDamagePhotos } from '../damagePhotos'
import { supabase } from '../../supabase'

vi.mock('../../supabase', () => ({ supabase: { from: vi.fn() } }))

const BOOKING = '10000000-0000-4000-8000-000000000001'
const file = (id: string, over: Record<string, unknown> = {}) =>
  ({ id, storage_path: `${BOOKING}/direct/${id}_a.jpg`, category: 'Damage', media_type: 'Image', removed_at: null, ...over })
const ref = (id: string, item: string | null, f: unknown) =>
  ({ id, booking_id: BOOKING, item_id: item, created_at: '2026-12-22T10:00:00Z', unit: item ? { serial_no: `SN-${item}`, product_id: 'p1' } : null, file: f })

let reply: { data: unknown; error: { message: string } | null }
beforeEach(() => {
  const chain: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'is', 'order']) chain[m] = vi.fn(() => chain)
  chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(reply).then(ok)
  vi.mocked(supabase.from).mockReturnValue(chain as never)
})

describe('saved damage photos', () => {
  it('lists only live damage images, each with its unit', async () => {
    reply = { data: [
      ref('r1', 'u1', file('f1')),
      ref('r2', 'u1', file('f2', { category: 'Client Documents' })),
      ref('r3', 'u1', file('f3', { removed_at: '2026-12-22T11:00:00Z' })),
      ref('r4', 'u2', [file('f4')]),
      ref('r5', 'u2', null),
    ], error: null }
    expect((await fetchDamagePhotos(BOOKING)).map((p) => [p.fileId, p.unitId, p.serial])).toEqual([['f1', 'u1', 'SN-u1'], ['f4', 'u2', 'SN-u2']])
  })

  it('shows one photo once when two links point at it', async () => {
    reply = { data: [ref('r1', 'u1', file('f1')), ref('r2', 'u1', file('f1'))], error: null }
    expect(await fetchDamagePhotos(BOOKING)).toHaveLength(1)
  })

  it('refuses a failed read instead of reporting no photos', async () => {
    reply = { data: null, error: { message: 'denied' } }
    await expect(fetchDamagePhotos(BOOKING)).rejects.toThrow('could not be loaded')
    await expect(countDamagePhotos([BOOKING])).rejects.toThrow('could not be loaded')
  })

  it('counts per booking and unit', async () => {
    reply = { data: [ref('r1', 'u1', file('f1')), ref('r2', 'u1', file('f2')), ref('r3', 'u2', file('f3'))], error: null }
    const counts = await countDamagePhotos([BOOKING])
    expect([counts.get(`${BOOKING}|u1`), counts.get(`${BOOKING}|u2`)]).toEqual([2, 1])
  })
})

// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'

vi.mock('../../supabase', () => ({
  IS_MOCK: true,
  supabase: {},
}))

import {
  DEFAULT_DELIVERY_ZONES,
  fetchDeliveryZones,
  updateDeliveryZone,
  getZoneFee,
  _resetMockDeliveryZones,
} from '../deliveryZones'
import { rupees } from '../../money'

describe('deliveryZones (T4-07, Rulings W48, W85, L6, O-15)', () => {
  beforeEach(() => {
    _resetMockDeliveryZones()
    vi.restoreAllMocks()
  })

  it('declares 4 Kathmandu starting zones in canonical display order', () => {
    expect(DEFAULT_DELIVERY_ZONES).toHaveLength(4)
    expect(DEFAULT_DELIVERY_ZONES.map((z) => z.code)).toEqual([
      'inside_ring_road',
      'outside_ring_road',
      'far_valley',
      'outside_valley',
    ])

    // Valley zones start at Rs 3,500 (O-15, L6)
    expect(DEFAULT_DELIVERY_ZONES[0]!.feePaisa).toBe(350000)
    expect(DEFAULT_DELIVERY_ZONES[1]!.feePaisa).toBe(350000)
    expect(DEFAULT_DELIVERY_ZONES[2]!.feePaisa).toBe(350000)

    // Outside valley is quoted per trip
    expect(DEFAULT_DELIVERY_ZONES[3]!.isCustomQuote).toBe(true)
    expect(DEFAULT_DELIVERY_ZONES[3]!.feePaisa).toBe(0)
  })

  it('fetchDeliveryZones returns fees for roles with financial access', async () => {
    const zones = await fetchDeliveryZones({ role: 'Manager', canViewMoney: true })
    expect(zones).toHaveLength(4)
    expect(zones[0]!.feePaisa).toBe(350000)
    expect(zones[1]!.feePaisa).toBe(350000)
    expect(zones[2]!.feePaisa).toBe(350000)
    expect(zones[3]!.feePaisa).toBe(0)
  })

  it('fetchDeliveryZones masks feePaisa as NULL for money-blind roles (Law 6)', async () => {
    for (const role of ['Warehouse', 'Technician', 'Driver', 'Client'] as const) {
      const zones = await fetchDeliveryZones({ role })
      expect(zones).toHaveLength(4)
      for (const z of zones) {
        expect(z.feePaisa).toBeNull()
      }
    }
  })

  it('updates zone fee and dispatches update event', async () => {
    const listener = vi.fn()
    window.addEventListener('babin:delivery-zones-updated', listener)

    const updated = await updateDeliveryZone('inside_ring_road', rupees(4000))
    expect(updated.code).toBe('inside_ring_road')
    expect(updated.feePaisa).toBe(400000)

    expect(listener).toHaveBeenCalled()

    const fresh = await fetchDeliveryZones({ role: 'Owner', canViewMoney: true })
    const inside = fresh.find((z) => z.code === 'inside_ring_road')
    expect(inside?.feePaisa).toBe(400000)

    window.removeEventListener('babin:delivery-zones-updated', listener)
  })

  it('getZoneFee helper retrieves correct fee', () => {
    expect(getZoneFee('inside_ring_road')).toBe(350000)
    expect(getZoneFee('outside_valley')).toBe(0)
  })
})

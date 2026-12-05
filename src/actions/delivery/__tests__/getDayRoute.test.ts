import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  supabase: { rpc: mockRpc },
}))

import { getDayRoute, toDayRouteStop } from '../getDayRoute'

describe('toDayRouteStop & getDayRoute', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps snake_case DayRouteRow to camelCase DayRouteStop', () => {
    const stop = toDayRouteStop({
      id: 'stop-1',
      booking_id: 'b-1',
      booking_no: 'BK-001',
      leg: 'Outbound',
      scheduled_at: '2026-11-10T09:00:00Z',
      status: 'scheduled',
      route_position: 1,
      client_name: 'Sita',
      client_phone: '9800000000',
      address: 'Lazimpat',
      neighborhood: 'Kathmandu',
      map_pin_lat: 27.72,
      map_pin_lng: 85.32,
      driver_name: 'Ram',
      driver_phone: '9811111111',
      vehicle: 'Van',
      zone_name: 'Ring Road',
      zone_fee_paisa: '150000',
      zone_fee_status: 'known',
    })
    expect(stop.zoneFeePaisa).toBe(150000)
    expect(stop.bookingNo).toBe('BK-001')
  })

  it('validates inputs and calls get_day_route RPC', async () => {
    await expect(
      getDayRoute({ branchId: '', date: '2026-11-10' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/branch ID/i)

    mockRpc.mockResolvedValue({ data: [], error: null })
    const out = await getDayRoute(
      { branchId: 'br-1', date: '2026-11-10' },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(out.stops).toEqual([])
    expect(mockRpc).toHaveBeenCalledWith('get_day_route', {
      p_branch_id: 'br-1',
      p_date: '2026-11-10',
    })
  })
})

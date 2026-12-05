import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockSelect = vi.hoisted(() => vi.fn())
const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../supabase', () => ({
  supabase: {
    from: () => ({ select: mockSelect }),
    rpc: mockRpc,
  },
}))

import { fetchDistanceBands, setDistanceBand } from '../deliveryDistanceBands'

describe('deliveryDistanceBands', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('maps rows into a zone Map and skips rows with null min_km', async () => {
    mockSelect.mockResolvedValue({
      data: [
        { zone_id: 'z-1', min_km: '0', max_km: '5' },
        { zone_id: 'z-2', min_km: 15, max_km: null },
        { zone_id: 'z-3', min_km: null, max_km: null },
      ],
      error: null,
    })

    const bands = await fetchDistanceBands()
    expect(bands.size).toBe(2)
    expect(bands.get('z-1')).toEqual({ minKm: 0, maxKm: 5 })
    expect(bands.get('z-2')).toEqual({ minKm: 15, maxKm: null })
    expect(bands.has('z-3')).toBe(false)
  })

  it('throws on read failure', async () => {
    mockSelect.mockResolvedValue({ data: null, error: { message: 'network error' } })
    await expect(fetchDistanceBands()).rejects.toThrow(/Could not read the zone distance bands: network error/)
  })

  it('saves or clears a zone distance band via RPC', async () => {
    mockRpc.mockResolvedValue({ error: null })
    await setDistanceBand('z-1', { minKm: 5, maxKm: 12 })
    expect(mockRpc).toHaveBeenCalledWith('set_delivery_zone_distance_band', {
      p_zone_id: 'z-1',
      p_min_km: 5,
      p_max_km: 12,
    })

    await setDistanceBand('z-1', null)
    expect(mockRpc).toHaveBeenCalledWith('set_delivery_zone_distance_band', {
      p_zone_id: 'z-1',
      p_min_km: null,
      p_max_km: null,
    })
  })
})

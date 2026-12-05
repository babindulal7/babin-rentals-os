import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  supabase: { rpc: mockRpc },
}))

import { setClientMapPin } from '../setClientMapPin'

const COORDINATOR = { userId: 'u-coord', role: 'Coordinator' as const }

describe('setClientMapPin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects missing clientId or out-of-range coordinates', async () => {
    await expect(
      setClientMapPin({ clientId: '', lat: 27.7, lng: 85.3, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/client ID/i)

    await expect(
      setClientMapPin({ clientId: 'c-1', lat: 95, lng: 85.3, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/Latitude/i)

    await expect(
      setClientMapPin({ clientId: 'c-1', lat: 27.7, lng: -190, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/Longitude/i)
  })

  it('calls set_client_map_pin RPC and returns updated coordinates', async () => {
    mockRpc.mockResolvedValue({ error: null })
    const out = await setClientMapPin(
      { clientId: 'c-1', lat: 27.7172, lng: 85.324, requestKey: 'k1' },
      COORDINATOR,
    )
    expect(out.clientId).toBe('c-1')
    expect(out.lat).toBe(27.7172)
    expect(out.lng).toBe(85.324)
    expect(mockRpc).toHaveBeenCalledWith('set_client_map_pin', {
      p_client_id: 'c-1',
      p_lat: 27.7172,
      p_lng: 85.324,
    })
  })

  it('surfaces RPC failures cleanly', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'permission denied' } })
    await expect(
      setClientMapPin({ clientId: 'c-1', lat: 27.7, lng: 85.3, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/Failed to set client map pin: permission denied/)
  })
})

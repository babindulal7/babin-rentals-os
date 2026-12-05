import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  supabase: { rpc: mockRpc },
}))

import { setRoutePosition } from '../setRoutePosition'

const COORDINATOR = { userId: 'u-coord', role: 'Coordinator' as const }

describe('setRoutePosition', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('rejects empty jobId or negative routePosition', async () => {
    await expect(
      setRoutePosition({ jobId: '', routePosition: 1, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/job ID/i)

    await expect(
      setRoutePosition({ jobId: 'job-1', routePosition: -1, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/non-negative/i)
  })

  it('calls set_delivery_route_position RPC and returns new position', async () => {
    mockRpc.mockResolvedValue({ error: null })
    const out = await setRoutePosition(
      { jobId: 'job-1', routePosition: 3, requestKey: 'k1' },
      COORDINATOR,
    )
    expect(out).toEqual({ jobId: 'job-1', routePosition: 3 })
    expect(mockRpc).toHaveBeenCalledWith('set_delivery_route_position', {
      p_job_id: 'job-1',
      p_route_position: 3,
    })
  })

  it('surfaces RPC failures cleanly', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'not found' } })
    await expect(
      setRoutePosition({ jobId: 'job-1', routePosition: 0, requestKey: 'k1' }, COORDINATOR),
    ).rejects.toThrow(/Failed to set route position: not found/)
  })
})

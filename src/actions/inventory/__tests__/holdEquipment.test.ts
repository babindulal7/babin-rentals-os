import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

vi.mock('../../../lib/dataAccess', () => ({
  generateClientUuid: () => 'uuid-hold-1',
}))

import { createHold, releaseHold } from '../holdEquipment'

describe('holdEquipment actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('createHold requires assetId or productId and calls create_or_extend_hold RPC', async () => {
    await expect(
      createHold({ bookingId: 'b-1', bookingLineId: 'bl-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/assetId or productId/)

    mockRpc.mockResolvedValue({
      data: {
        success: true,
        reservation_id: 'res-1',
        hold_state: 'active_hold',
        expires_at: '2026-11-10T14:00:00Z',
        qty: 2,
      },
      error: null,
    })

    const out = await createHold(
      { bookingId: 'b-1', bookingLineId: 'bl-1', productId: 'p-1', qty: 2 },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(out).toEqual({
      success: true,
      reservationId: 'res-1',
      holdState: 'active_hold',
      expiresAt: '2026-11-10T14:00:00Z',
      qty: 2,
    })
  })

  it('releaseHold calls release_hold RPC and throws if not successful', async () => {
    mockRpc.mockResolvedValue({ data: { success: true, reservation_id: 'res-1' }, error: null })
    const out = await releaseHold({ reservationId: 'res-1' }, { userId: 'u-1', role: 'Coordinator' })
    expect(out).toEqual({ success: true, reservationId: 'res-1' })

    mockRpc.mockResolvedValue({ data: { success: false, reservation_id: 'res-1' }, error: null })
    await expect(
      releaseHold({ reservationId: 'res-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/could not be released/)
  })
})

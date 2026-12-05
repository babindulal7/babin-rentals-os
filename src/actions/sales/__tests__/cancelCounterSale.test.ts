import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { cancelCounterSale } from '../cancelCounterSale'

const VALID_UUID = '22222222-2222-4222-8222-222222222222'

describe('cancelCounterSale', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates booking UUID and non-empty reason', async () => {
    await expect(
      cancelCounterSale({ bookingId: 'not-a-uuid', reason: 'Mistake' }, { userId: 'u-1', role: 'Manager' }),
    ).rejects.toThrow(/valid booking UUID/)

    await expect(
      cancelCounterSale({ bookingId: VALID_UUID, reason: '   ' }, { userId: 'u-1', role: 'Manager' }),
    ).rejects.toThrow(/reason is required/i)
  })

  it('calls cancel_counter_sale RPC and returns status', async () => {
    mockRpc.mockResolvedValue({ data: { status: 'cancelled' }, error: null })
    const out = await cancelCounterSale(
      { bookingId: VALID_UUID, reason: '  Client changed mind  ' },
      { userId: 'u-1', role: 'Manager' },
    )
    expect(mockRpc).toHaveBeenCalledWith('cancel_counter_sale', {
      p_booking_id: VALID_UUID,
      p_reason: 'Client changed mind',
      p_actor_id: 'u-1',
    })
    expect(out).toEqual({
      success: true,
      bookingId: VALID_UUID,
      status: 'cancelled',
    })
  })
})

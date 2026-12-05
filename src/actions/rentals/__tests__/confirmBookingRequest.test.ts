import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { confirmBookingRequest } from '../confirmBookingRequest'

describe('confirmBookingRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requires requestId and bookingId and enforces Coordinator+ role', async () => {
    await expect(
      confirmBookingRequest({ requestId: '', bookingId: 'b-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/required/)

    await expect(
      confirmBookingRequest({ requestId: 'req-1', bookingId: 'b-1' }, { userId: 'u-1', role: 'Driver' }),
    ).rejects.toThrow(/cannot perform/i)
  })

  it('confirms booking request in test mode', async () => {
    const out = await confirmBookingRequest(
      { requestId: 'req-1', bookingId: 'b-1' },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(out).toEqual({
      success: true,
      requestId: 'req-1',
      bookingId: 'b-1',
    })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { declineBookingRequest } from '../declineBookingRequest'

describe('declineBookingRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requires requestId and non-empty reason and enforces Coordinator+ role', async () => {
    await expect(
      declineBookingRequest({ requestId: 'req-1', reason: '   ' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/reason is required/i)

    await expect(
      declineBookingRequest({ requestId: 'req-1', reason: 'Out of stock' }, { userId: 'u-1', role: 'Driver' }),
    ).rejects.toThrow(/cannot perform/i)
  })

  it('declines booking request in test mode', async () => {
    const out = await declineBookingRequest(
      { requestId: 'req-1', reason: 'Out of stock' },
      { userId: 'u-1', role: 'Manager' },
    )
    expect(out).toEqual({
      success: true,
      requestId: 'req-1',
      status: 'declined',
    })
  })
})

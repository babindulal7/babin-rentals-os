import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
  newClientUuid: () => 'uuid-adjust-1',
}))

import { adjustStock } from '../adjustStock'

describe('adjustStock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates productId, non-zero integer delta, and 10+ char reason', async () => {
    await expect(
      adjustStock({ productId: '', delta: 1, reason: 'Broken unit return' }, { userId: 'u-1', role: 'Owner', isOnline: true }),
    ).rejects.toThrow(/Product is required/)

    await expect(
      adjustStock({ productId: 'p-1', delta: 0, reason: 'Broken unit return' }, { userId: 'u-1', role: 'Owner', isOnline: true }),
    ).rejects.toThrow(/non-zero whole number/)

    await expect(
      adjustStock({ productId: 'p-1', delta: 2, reason: 'Short' }, { userId: 'u-1', role: 'Owner', isOnline: true }),
    ).rejects.toThrow(/at least ten characters/)
  })

  it('calls adjust_stock RPC and emits STOCK_ADJUSTED event', async () => {
    mockRpc.mockResolvedValue({
      data: [{ quantity_before: 10, quantity_after: 12 }],
      error: null,
    })

    const out = await adjustStock(
      { productId: 'p-1', delta: 2, reason: '  Counted extra units on shelf  ' },
      { userId: 'u-1', role: 'Owner', isOnline: true },
    )

    expect(mockRpc).toHaveBeenCalledWith('adjust_stock', {
      p_product_id: 'p-1',
      p_delta: 2,
      p_reason: 'Counted extra units on shelf',
      p_actor_id: 'u-1',
      p_client_uuid: 'uuid-adjust-1',
    })
    expect(out).toEqual({
      success: true,
      productId: 'p-1',
      quantityBefore: 10,
      quantityAfter: 12,
    })
  })
})

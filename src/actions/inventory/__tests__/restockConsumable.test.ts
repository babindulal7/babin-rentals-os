import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
  newClientUuid: () => '44444444-4444-4444-8444-444444444444',
}))

import { restockConsumable } from '../restockConsumable'

const PRODUCT_UUID = '55555555-5555-4555-8555-555555555555'

describe('restockConsumable', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates product UUID and positive integer qty', async () => {
    await expect(
      restockConsumable({ productId: 'bad', qty: 5 }, { userId: 'u-1', role: 'Warehouse' }),
    ).rejects.toThrow(/valid product UUID/)

    await expect(
      restockConsumable({ productId: PRODUCT_UUID, qty: 0 }, { userId: 'u-1', role: 'Warehouse' }),
    ).rejects.toThrow(/positive whole number/)
  })

  it('calls restock_consumable RPC and returns normalized result', async () => {
    mockRpc.mockResolvedValue({
      data: [{
        id: 'tx-1',
        product_id: PRODUCT_UUID,
        qty: 10,
        quantity_before: 5,
        quantity_after: 15,
        supplier: 'Sony Nepal',
        cost: 2500,
        received_date: '2026-11-10',
      }],
      error: null,
    })

    const out = await restockConsumable(
      { productId: PRODUCT_UUID, qty: 10, supplier: ' Sony Nepal ', cost: 2500 },
      { userId: 'u-1', role: 'Warehouse' },
    )

    expect(out).toEqual({
      success: true,
      id: 'tx-1',
      productId: PRODUCT_UUID,
      qty: 10,
      quantityBefore: 5,
      quantityAfter: 15,
      supplier: 'Sony Nepal',
      cost: 2500,
      receivedDate: '2026-11-10',
    })
  })
})

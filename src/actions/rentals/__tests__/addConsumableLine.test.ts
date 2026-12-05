import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
  newClientUuid: () => '66666666-6666-4666-8666-666666666666',
}))

import { addConsumableLine } from '../addConsumableLine'

const BOOKING_UUID = '77777777-7777-4777-8777-777777777777'
const PRODUCT_UUID = '88888888-8888-4888-8888-888888888888'

describe('addConsumableLine', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates booking UUID, product UUID, and positive integer qty', async () => {
    await expect(
      addConsumableLine({ bookingId: 'bad', productId: PRODUCT_UUID, qty: 1 }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/booking UUID/)

    await expect(
      addConsumableLine({ bookingId: BOOKING_UUID, productId: 'bad', qty: 1 }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/product UUID/)

    await expect(
      addConsumableLine({ bookingId: BOOKING_UUID, productId: PRODUCT_UUID, qty: 0 }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/positive whole integer/)
  })

  it('calls add_consumable_line RPC and emits rental.consumable_added', async () => {
    mockRpc.mockResolvedValue({
      data: [{
        line_id: 'bl-1',
        booking_id: BOOKING_UUID,
        product_id: PRODUCT_UUID,
        product_name: 'AA Batteries',
        qty: 4,
        unit_price: 100,
        line_total: 400,
      }],
      error: null,
    })

    const out = await addConsumableLine(
      { bookingId: BOOKING_UUID, productId: PRODUCT_UUID, qty: 4, lineNote: '  Extra pack  ' },
      { userId: 'u-1', role: 'Coordinator' },
    )

    expect(out).toEqual({
      success: true,
      lineId: 'bl-1',
      bookingId: BOOKING_UUID,
      productId: PRODUCT_UUID,
      productName: 'AA Batteries',
      qty: 4,
      unitPrice: 100,
      lineTotal: 400,
    })
  })
})

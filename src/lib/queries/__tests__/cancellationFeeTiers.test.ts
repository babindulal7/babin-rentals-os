import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockOrder = vi.hoisted(() => vi.fn())

vi.mock('../../supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        is: () => ({
          order: mockOrder,
        }),
      }),
    }),
  },
}))

import type { Paisa } from '../../money'
import {
  calculateOptionACancellationFee,
  fetchCancellationFeeTiers,
  suggestCancellationFee,
} from '../cancellationFeeTiers'

describe('cancellationFeeTiers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('computes Option A cancellation fees across notice and duration boundaries', () => {
    const subtotal = 1_750_000 as Paisa // Rs 17,500 (5 days x Rs 3,500)
    const oneDay = 350_000 as Paisa // Rs 3,500

    expect(
      calculateOptionACancellationFee({
        hoursUntilStart: 72,
        rentalDays: 5,
        rentalSubtotalBeforeVatPaisa: subtotal,
        oneDayChargePaisa: oneDay,
      }).isFree,
    ).toBe(true)

    expect(
      calculateOptionACancellationFee({
        hoursUntilStart: 36,
        rentalDays: 2,
        rentalSubtotalBeforeVatPaisa: (700_000 as Paisa),
        oneDayChargePaisa: oneDay,
      }).isFree,
    ).toBe(true)

    const multiDay36h = calculateOptionACancellationFee({
      hoursUntilStart: 36,
      rentalDays: 5,
      rentalSubtotalBeforeVatPaisa: subtotal,
      oneDayChargePaisa: oneDay,
      paidAdvancePaisa: 1_000_000 as Paisa,
    })
    expect(multiDay36h.suggestedFeePaisa).toBe(875_000)
    expect(multiDay36h.refundPaisa).toBe(125_000)
    expect(multiDay36h.remainingOwedPaisa).toBe(0)

    const short12h = calculateOptionACancellationFee({
      hoursUntilStart: 12,
      rentalDays: 2,
      rentalSubtotalBeforeVatPaisa: (700_000 as Paisa),
      oneDayChargePaisa: oneDay,
    })
    expect(short12h.suggestedFeePaisa).toBe(350_000)
    expect(short12h.remainingOwedPaisa).toBe(350_000)
  })

  it('fetches active tiers and suggests highest matching threshold', async () => {
    mockOrder.mockResolvedValue({
      data: [
        { id: 't-48', notice_hours: 48, fee_percent: '0', retired_at: null, created_at: '2026-11-01' },
        { id: 't-24', notice_hours: 24, fee_percent: '50', retired_at: null, created_at: '2026-11-01' },
      ],
      error: null,
    })

    const tiers = await fetchCancellationFeeTiers()
    expect(tiers).toHaveLength(2)
    expect(tiers[1]?.feePercent).toBe(50)

    await expect(suggestCancellationFee(30, tiers)).resolves.toBe(50)
    await expect(suggestCancellationFee(10, tiers)).resolves.toBeNull()
  })

  it('throws on database read failure', async () => {
    mockOrder.mockResolvedValue({ data: null, error: { message: 'db down' } })
    await expect(fetchCancellationFeeTiers()).rejects.toThrow(/Could not read cancellation fee tiers: db down/)
  })
})

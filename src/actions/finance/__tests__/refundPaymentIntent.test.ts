import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { refundPaymentIntent } from '../refundPaymentIntent'

describe('refundPaymentIntent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls record_online_payment_refund RPC and returns result', async () => {
    const payload = {
      success: true,
      intent_id: 'pi-1',
      refund_type: 'wallet_refund' as const,
      refund_ref: 'REF-123',
      status: 'refunded',
      reversal_id: 'rev-1',
      amount_paisa: 50000,
    }
    mockRpc.mockResolvedValue({ data: payload, error: null })

    const res = await refundPaymentIntent({
      intentId: 'pi-1',
      refundType: 'wallet_refund',
      refundRef: 'REF-123',
      reason: 'Cancelled booking',
    })

    expect(mockRpc).toHaveBeenCalledWith('record_online_payment_refund', {
      p_intent_id: 'pi-1',
      p_refund_type: 'wallet_refund',
      p_refund_ref: 'REF-123',
      p_reason: 'Cancelled booking',
    })
    expect(res).toEqual(payload)
  })

  it('throws when RPC returns an error', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'Only money roles can refund' } })
    await expect(
      refundPaymentIntent({ intentId: 'pi-1', refundType: 'account_credit' }),
    ).rejects.toThrow('Only money roles can refund')
  })
})

import { describe, expect, it, vi, beforeEach } from 'vitest'
import {
  formatOverrideConfirmationSummary,
  refundDepositConfig,
  requestDepositRefundException,
} from '../refundDeposit'
import { rupees } from '../../../lib/money'

const rpcMock = vi.fn()

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}))

describe('O-114 Option A: refundDeposit & requestDepositRefundException', () => {
  beforeEach(() => {
    rpcMock.mockReset()
  })

  it('formats explicit confirmation displaying deposit held, refund, and outstanding dues', () => {
    const text = formatOverrideConfirmationSummary({
      depositHeldPaisa: rupees(5000),
      refundPaisa: rupees(3000),
      outstandingDuesPaisa: rupees(3390),
      confirmedExplicitly: true,
    })
    expect(text).toContain('5,000')
    expect(text).toContain('3,000')
    expect(text).toContain('3,390')
  })

  it('requires >= 10 char reason and explicit confirmation when overrideUnresolvedDues is true', () => {
    expect(() =>
      refundDepositConfig.validate?.({
        bookingId: 'b-1',
        clientUuid: 'uuid-1',
        amountPaisa: rupees(1000),
        method: 'Cash',
        overrideUnresolvedDues: true,
        reason: 'too short',
        overrideConfirmation: {
          depositHeldPaisa: rupees(5000),
          refundPaisa: rupees(1000),
          outstandingDuesPaisa: rupees(3390),
          confirmedExplicitly: true,
        },
      }),
    ).toThrow(/at least 10 characters/i)

    expect(() =>
      refundDepositConfig.validate?.({
        bookingId: 'b-1',
        clientUuid: 'uuid-1',
        amountPaisa: rupees(1000),
        method: 'Cash',
        overrideUnresolvedDues: true,
        reason: 'Owner approved partial cash return against corporate PO',
        overrideConfirmation: {
          depositHeldPaisa: rupees(5000),
          refundPaisa: rupees(1000),
          outstandingDuesPaisa: rupees(3390),
          confirmedExplicitly: false,
        },
      }),
    ).toThrow(/explicit confirmation/i)
  })

  it('calls refund_security_deposit RPC with override_unresolved_dues = true and parses result', async () => {
    rpcMock.mockResolvedValue({
      data: {
        movement_id: 'mv-1',
        movement_no: 'DEP-1-M2',
        deposit_id: 'dep-1',
        booking_no: 'B-101',
        refund_amount: 2000,
        deposit_held_before: 5000,
        remaining_held: 3000,
        outstanding_dues: 3390,
        override_unresolved_dues: true,
        override_audit_event_id: 'aud-99',
        already_recorded: false,
      },
      error: null,
    })

    const res = await refundDepositConfig.execute(
      {
        bookingId: 'b-1',
        clientUuid: 'uuid-1',
        amountPaisa: rupees(2000),
        method: 'Cash',
        overrideUnresolvedDues: true,
        reason: 'Owner approved release against signed corporate PO',
        overrideConfirmation: {
          depositHeldPaisa: rupees(5000),
          refundPaisa: rupees(2000),
          outstandingDuesPaisa: rupees(3390),
          confirmedExplicitly: true,
        },
      },
      {} as never,
    )

    expect(rpcMock).toHaveBeenCalledWith('refund_security_deposit', {
      p_booking_id: 'b-1',
      p_client_uuid: 'uuid-1',
      p_amount: 2000,
      p_method: 'Cash',
      p_bank_account_id: null,
      p_transaction_ref: null,
      p_override_unresolved_dues: true,
      p_reason: 'Owner approved release against signed corporate PO',
    })
    expect(res.result.overrideUnresolvedDues).toBe(true)
    expect(res.result.overrideAuditEventId).toBe('aud-99')
    expect(res.result.outstandingDuesPaisa).toBe(rupees(3390))
  })

  it('validates and submits Manager/Admin exception requests via request_deposit_refund_exception', async () => {
    await expect(
      requestDepositRefundException({
        bookingId: 'b-1',
        clientUuid: 'uuid-2',
        amountPaisa: rupees(1500),
        reason: 'short',
      }),
    ).rejects.toThrow(/at least 10 characters/i)

    rpcMock.mockResolvedValue({
      data: {
        status: 'requested',
        audit_event_id: 'aud-req-1',
        deposit_id: 'dep-1',
        booking_no: 'B-101',
        requested_amount: 1500,
        deposit_held: 5000,
        outstanding_dues: 3390,
        owners_notified: 1,
      },
      error: null,
    })

    const req = await requestDepositRefundException({
      bookingId: 'b-1',
      clientUuid: 'uuid-2',
      amountPaisa: rupees(1500),
      reason: 'Client awaiting corporate bank transfer clearance tomorrow',
    })
    expect(req.status).toBe('requested')
    expect(req.ownersNotified).toBe(1)
  })
})

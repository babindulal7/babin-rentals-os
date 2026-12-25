import { describe, it, expect, vi, beforeEach } from 'vitest'
import { settleDeposit, settleDepositConfig } from '../settleDeposit'
import { rupees } from '../../../lib/money'
import type { ActionContext } from '../../core'

const rpcMock = vi.fn()
const selectMock = vi.fn()

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: (...args: unknown[]) => selectMock(table, ...args),
    }),
    rpc: (...args: unknown[]) => rpcMock(...args),
  },
}))

vi.mock('../../../lib/dataAccess', () => ({
  idempotentInsert: vi.fn(async (_table: string, payload: Record<string, unknown>) => ({
    data: { id: 'mov-1', ...payload },
    error: null,
  })),
}))

// RC-19.5 (R-1220.5): deposit release is Owner-only until an approved figure is set, so the settlement
// fixtures act as Owner. The validation and idempotency assertions below are unchanged.
const OWNER: ActionContext = {
  userId: 'usr-owner-1',
  role: 'Owner',
  isOnline: true,
}

const ACCOUNTS: ActionContext = {
  userId: 'usr-accounts-1',
  role: 'Accounts',
  isOnline: true,
}

describe('settleDeposit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('declares name, permissions, and implementation', () => {
    expect(settleDepositConfig.name).toBe('SETTLE_DEPOSIT')
    expect(settleDepositConfig.permissions).toEqual(['deposit.release'])
    expect(settleDepositConfig.implemented).toBe(true)
  })

  it('refuses non-Owner roles under R-1220.5 / OS-035 (deposit.release is Owner-only)', async () => {
    await expect(
      settleDeposit({ bookingRef: 'B-715', releasePaisa: rupees(100), refundMethod: 'Cash' as const, clientUuid: 'k' }, ACCOUNTS),
    ).rejects.toThrow(/deposit\.release/)
  })

  it('validates required fields', async () => {
    await expect(
      settleDeposit({ bookingRef: '', releasePaisa: rupees(100), refundMethod: 'Cash' as const, clientUuid: 'k' }, OWNER),
    ).rejects.toThrow(/booking reference is required/)

    await expect(
      settleDeposit({ bookingRef: 'B-715', releasePaisa: rupees(100), refundMethod: 'Cash' as const, clientUuid: '' }, OWNER),
    ).rejects.toThrow(/idempotency key/)

    await expect(
      settleDeposit({ bookingRef: 'B-715', releasePaisa: rupees(0), clientUuid: 'k' }, OWNER),
    ).rejects.toThrow(/non-zero release or applied amount/)

    // A fraction of a paisa was stored rounded (numeric(14,2)) while the action
    // reported the unrounded remainder.
    await expect(
      settleDeposit({ bookingRef: 'B-715', releasePaisa: 12345.5 as never, refundMethod: 'Cash' as const, clientUuid: 'k' }, OWNER),
    ).rejects.toThrow(/whole paisa/)
  })

  it('requires chargeType and appliedReason (>= 10 chars) when applying deposit to charges', async () => {
    await expect(
      settleDeposit(
        {
          bookingRef: 'B-715',
          releasePaisa: rupees(0),
          appliedPaisa: rupees(500),
          clientUuid: 'k',
        },
        OWNER,
      ),
    ).rejects.toThrow(/charge type.*is required/)

    await expect(
      settleDeposit(
        {
          bookingRef: 'B-715',
          releasePaisa: rupees(0),
          appliedPaisa: rupees(500),
          chargeType: 'Damage',
          appliedReason: 'bad note',
          clientUuid: 'k',
        },
        OWNER,
      ),
    ).rejects.toThrow(/at least 10 characters/)
  })

  it('refuses when total to settle exceeds held balance', async () => {
    selectMock.mockImplementation((table: string) => {
      if (table === 'bookings') {
        return {
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'book-uuid-1', booking_no: 'B-715' },
              error: null,
            }),
          }),
        }
      }
      if (table === 'security_deposits') {
        return {
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'dep-uuid-1',
                deposit_no: 'DEP-1',
                received_amount: '25000.00',
                refunded_amount: '0.00',
                applied_amount: '0.00',
              },
              error: null,
            }),
          }),
        }
      }
      if (table === 'deposit_movements') {
        return { in: async () => ({ data: [], error: null }) }
      }
      return { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }
    })

    await expect(
      settleDeposit(
        {
          bookingRef: 'B-715',
          releasePaisa: rupees(30000), // more than 25,000 held
          refundMethod: 'Cash',
          clientUuid: 'test-uuid-1',
        },
        OWNER,
      ),
    ).rejects.toThrow(/Cannot settle Rs 30,000; only Rs 25,000 is currently held/)
  })

  it('records settlement successfully and mints movements', async () => {
    selectMock.mockImplementation((table: string, ..._args: unknown[]) => {
      if (table === 'bookings') {
        return {
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'book-uuid-1', booking_no: 'B-715' },
              error: null,
            }),
          }),
        }
      }
      if (table === 'security_deposits') {
        return {
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: 'dep-uuid-1',
                deposit_no: 'DEP-1',
                received_amount: '25000.00',
                refunded_amount: '0.00',
                applied_amount: '0.00',
              },
              error: null,
            }),
          }),
        }
      }
      if (table === 'deposit_movements') {
        return {
          eq: async () => ({
            count: 1, // DEP-1-M1 already exists
            error: null,
          }),
          in: async () => ({ data: [], error: null }),
        }
      }
      return { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }
    })

    const result = await settleDeposit(
      {
        bookingRef: 'B-715',
        releasePaisa: rupees(20000), refundMethod: 'Cash' as const,
        appliedPaisa: rupees(5000),
        chargeType: 'Damage',
        appliedReason: 'Scratch on lens front element',
        clientUuid: 'client-key-1',
      },
      OWNER,
    )

    expect(result.success).toBe(true)
    expect(result.depositId).toBe('dep-uuid-1')
    expect(result.bookingNo).toBe('B-715')
    expect(result.releasedPaisa).toBe(rupees(20000))
    expect(result.appliedPaisa).toBe(rupees(5000))
    expect(result.remainingHeldPaisa).toBe(rupees(0))
    expect(result.movementNos).toEqual(['DEP-1-M2', 'DEP-1-M3'])
  })

  it('asks how a refund is given back', async () => {
    await expect(settleDeposit({ bookingRef: 'B-715', releasePaisa: rupees(100), clientUuid: 'k' }, OWNER)).rejects.toThrow('Choose how the deposit is given back.')
  })

  describe('a retry of the same settlement (bug-review #7)', () => {
    /** Applied 5,000 landed on the first attempt; the release failed. */
    function seedPartial(priorAmount: string) {
      selectMock.mockImplementation((table: string) => {
        if (table === 'bookings') {
          return { eq: () => ({ maybeSingle: async () => ({ data: { id: 'book-uuid-1', booking_no: 'B-715' }, error: null }) }) }
        }
        if (table === 'security_deposits') {
          return {
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'dep-uuid-1',
                  deposit_no: 'DEP-1',
                  received_amount: '25000.00',
                  refunded_amount: '0.00',
                  applied_amount: priorAmount,
                },
                error: null,
              }),
            }),
          }
        }
        if (table === 'deposit_movements') {
          return {
            eq: async () => ({ count: 2, error: null }),
            in: async (_col: string, keys: string[]) => ({
              // keys[0] is the derived Applied key
              data: [{ client_uuid: keys[0], movement_type: 'Applied', amount: priorAmount, movement_no: 'DEP-1-M2' }],
              error: null,
            }),
          }
        }
        return { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }
      })
    }

    it('counts the Applied row it already wrote and writes only the missing release', async () => {
      seedPartial('5000.00')
      const { idempotentInsert } = await import('../../../lib/dataAccess')
      const result = await settleDeposit(
        {
          bookingRef: 'B-715',
          releasePaisa: rupees(20000), refundMethod: 'Cash' as const,
          appliedPaisa: rupees(5000),
          chargeType: 'Damage',
          appliedReason: 'Scratch on lens front element',
          clientUuid: 'client-key-1',
        },
        OWNER,
      )
      expect(result.remainingHeldPaisa).toBe(rupees(0))
      expect(result.movementNos).toEqual(['DEP-1-M2', 'DEP-1-M3'])
      expect(vi.mocked(idempotentInsert)).toHaveBeenCalledTimes(1)
      expect(vi.mocked(idempotentInsert).mock.calls[0]?.[1]).toMatchObject({ movement_type: 'Released', amount: 20000, notes: 'Method: Cash', applied_reason: null })
    })

    it('stores the Owner reason for refunding while money is owed, and shows the database refusal in plain words', async () => {
      seedPartial('5000.00')
      const { idempotentInsert } = await import('../../../lib/dataAccess')
      const input = {
        bookingRef: 'B-715', releasePaisa: rupees(20000), refundMethod: 'Fonepay' as const, appliedPaisa: rupees(5000), chargeType: 'Damage' as const,
        appliedReason: 'Scratch on lens front element', clientUuid: 'client-key-1',
      }
      await settleDeposit({ ...input, owedReason: ' Client is leaving the country ' }, OWNER)
      expect(vi.mocked(idempotentInsert).mock.calls[0]?.[1]).toMatchObject({ notes: 'Method: Fonepay', applied_reason: 'Client is leaving the country' })
      vi.mocked(idempotentInsert).mockResolvedValueOnce({ data: null, error: { message: 'GATE:gate.deposit.refund_owed|This rental still owes money. Nothing was saved.' } } as never)
      await expect(settleDeposit(input, OWNER)).rejects.toThrow('The refund was not recorded. This rental still owes money. Nothing was saved.')
    })

    it('refuses when the row already written under the key carries a different amount', async () => {
      seedPartial('4000.00')
      await expect(
        settleDeposit(
          {
            bookingRef: 'B-715',
            releasePaisa: rupees(20000), refundMethod: 'Cash' as const,
            appliedPaisa: rupees(5000),
            chargeType: 'Damage',
            appliedReason: 'Scratch on lens front element',
            clientUuid: 'client-key-1',
          },
          OWNER,
        ),
      ).rejects.toThrow(/already recorded a charge of Rs 4,000/)
    })
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { recordDeposit } from '../recordDeposit'
import { rupees } from '../../../lib/money'
import type { ActionContext } from '../../core'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc: mocks.rpc, from: () => { throw new Error('a deposit never touches a table directly') } } }))

const as = (role: string): ActionContext => ({ userId: 'u1', role: role as ActionContext['role'], isOnline: true })
const input = { bookingId: 'b1', amountPaisa: rupees(2000), method: 'Cash' as const, clientUuid: 'key-1' }
const stored = { movement_id: 'm1', movement_no: 'DEP-70-M1', booking_no: 'B-9', amount: 2000, held: 2000, created_at: '2026-12-23T05:00:00Z' }

describe('recordDeposit (R-1223.2)', () => {
  beforeEach(() => {
    mocks.rpc.mockReset().mockResolvedValue({ data: stored, error: null, status: 200 })
    vi.stubGlobal('navigator', { onLine: true })
  })

  it('sends rupees, the method and the retry key, and returns the stored movement', async () => {
    const result = await recordDeposit(input, as('Coordinator'))
    expect(mocks.rpc).toHaveBeenCalledWith('record_security_deposit', {
      p_booking_id: 'b1', p_client_uuid: 'key-1', p_amount: 2000, p_method: 'Cash', p_bank_account_id: null, p_transaction_ref: null,
    })
    expect(result).toMatchObject({ movementNo: 'DEP-70-M1', heldPaisa: rupees(2000) })
  })

  it.each(['Warehouse', 'Technician', 'Driver'])('refuses %s before anything is sent', async (role) => {
    await expect(recordDeposit(input, as(role))).rejects.toThrow()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it.each([[{ amountPaisa: rupees(0) }], [{ amountPaisa: 10.5 as never }], [{ clientUuid: '' }], [{ method: '' as never }]])('refuses %o', async (bad) => {
    await expect(recordDeposit({ ...input, ...bad }, as('Owner'))).rejects.toThrow()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('refuses offline instead of saving for later', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    await expect(recordDeposit(input, as('Owner'))).rejects.toThrow()
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it('says a lost answer is unknown, and shows a database refusal in plain words', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' }, status: 0 })
    await expect(recordDeposit(input, as('Owner'))).rejects.toThrow(/not known whether the deposit was saved/)
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '23514', message: 'GATE:gate.deposit.over_required|This is more than the deposit still due.' }, status: 400 })
    await expect(recordDeposit(input, as('Owner'))).rejects.toThrow(/^This is more than the deposit still due\.$/)
  })

  it('does not report success the database did not confirm', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null, status: 200 })
    await expect(recordDeposit(input, as('Owner'))).rejects.toThrow(/did not confirm/)
  })
})

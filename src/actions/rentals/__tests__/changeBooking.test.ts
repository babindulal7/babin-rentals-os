import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changeBookingConfig } from '../changeBooking'
import { quoteToDraft, type QuoteSnapshot } from '../../../lib/queries/quoteEditor'
import { rupees } from '../../../lib/money'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc }, newClientUuid: () => crypto.randomUUID() }))

const snapshot: QuoteSnapshot = {
  id: 'booking-id', code: 'BK-100', revision: 'before', editable: true,
  values: { stage: 'Booked', client_id: 'client-id', project: 'Shoot', project_type: 'Other', project_type_other: 'Studio',
    pickup_at: '2099-11-01T00:15:00Z', return_at: '2099-11-03T00:15:00Z', deposit_required: 500, vat_rate: 0.13, delivery_type: 'Client Pickup' },
  lines: [], crew: [], discounts: [], transport: null,
}
const input = () => ({ bookingId: snapshot.id, expectedRevision: snapshot.revision, clientUuid: 'press-key', snapshot,
  draft: quoteToDraft(snapshot), depositPaisa: rupees(500) })
const ctx = { userId: 'owner-id', role: 'Owner' as const, isOnline: true }

beforeEach(() => rpc.mockReset())

describe('confirmed booking form action', () => {
  it('uses one revision-locked, idempotent RPC and accepts only a confirmed response', async () => {
    const saved = { ...snapshot, revision: 'after' }
    rpc.mockResolvedValue({ data: saved, error: null })
    const result = await changeBookingConfig.execute(input(), ctx)
    expect(changeBookingConfig.permissions).toEqual(['rental.change'])
    expect(rpc).toHaveBeenCalledWith('change_booking', { p_payload: expect.objectContaining({
      booking_id: 'booking-id', revision: 'before', client_uuid: 'press-key',
      patch: expect.objectContaining({ values: expect.objectContaining({ vat_rate: 0.13 }) }),
    }) })
    expect(result.result).toEqual(saved)
  })

  it('retains the draft when the server refuses a reservation conflict', async () => {
    const value = input()
    const before = structuredClone(value)
    rpc.mockResolvedValue({ data: null, error: { message: 'Reservation rejected: no units available.' } })
    await expect(changeBookingConfig.execute(value, ctx)).rejects.toThrow('Reservation rejected')
    expect(value).toEqual(before)
  })

  it('refuses offline, money-blind and unconfirmed saves without pretending success', async () => {
    await expect(changeBookingConfig.execute(input(), { ...ctx, isOnline: false })).rejects.toThrow('Connect')
    await expect(changeBookingConfig.execute(input(), { ...ctx, role: 'Warehouse' })).rejects.toThrow('cannot edit')
    expect(rpc).not.toHaveBeenCalled()
    rpc.mockResolvedValue({ data: {}, error: null })
    await expect(changeBookingConfig.execute(input(), ctx)).rejects.toThrow('not confirmed')
  })
})

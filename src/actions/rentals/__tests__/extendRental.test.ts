import { describe, it, expect, beforeEach, vi } from 'vitest'
import { extendRentalConfig, type ExtendRentalInput } from '../extendRental'
import { EVENT_TYPES } from '../../../events/eventBus'

const db = vi.hoisted(() => {
  const state = {
    bookingRow: null as { id: string; booking_no: string } | null,
    rpcResult: null as Record<string, unknown> | null,
    rpcError: null as { message: string } | null,
    rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  }

  const builder: Record<string, unknown> = {}
  builder['select'] = () => builder
  builder['eq'] = () => builder
  builder['maybeSingle'] = async () => ({ data: state.bookingRow, error: null })

  return {
    state,
    supabase: {
      from: () => builder,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        state.rpcCalls.push({ fn, args })
        if (state.rpcError) {
          return { data: null, error: state.rpcError }
        }
        return { data: state.rpcResult, error: null }
      },
    },
  }
})

vi.mock('../../../lib/supabase', () => ({
  supabase: db.supabase,
}))

describe('EXTEND_RENTAL action', () => {
  beforeEach(() => {
    db.state.bookingRow = null
    db.state.rpcResult = {
      booking_id: '11111111-1111-4111-8111-111111111111',
      booking_no: 'BK-2026-0001',
      old_return_at: '2026-09-12T10:00:00.000Z',
      new_return_at: '2026-09-14T10:00:00.000Z',
      days_added: 2,
    }
    db.state.rpcError = null
    db.state.rpcCalls = []
  })

  it('declares implemented: true and permissions: [rental.extend]', () => {
    expect(extendRentalConfig.implemented).toBe(true)
    expect(extendRentalConfig.permissions).toEqual(['rental.extend'])
  })

  it('validates input: requires booking ID', () => {
    expect(() =>
      extendRentalConfig.validate({ id: '', reason: 'Client requested extra shooting days' })
    ).toThrow(/Booking ID is required/)
  })

  it('validates input: requires days to be an integer >= 1 if provided', () => {
    expect(() =>
      extendRentalConfig.validate({
        id: '11111111-1111-4111-8111-111111111111',
        days: 0,
        reason: 'Client requested extra shooting days',
      })
    ).toThrow(/Extension days must be a whole number of at least 1/)

    expect(() =>
      extendRentalConfig.validate({
        id: '11111111-1111-4111-8111-111111111111',
        days: 1.5,
        reason: 'Client requested extra shooting days',
      })
    ).toThrow(/Extension days must be a whole number of at least 1/)
  })

  it('validates input: requires reason >= 10 characters', () => {
    expect(() =>
      extendRentalConfig.validate({
        id: '11111111-1111-4111-8111-111111111111',
        days: 2,
        reason: 'too short',
      })
    ).toThrow(/Extension reason of at least ten characters is required/)
  })

  it('calls extend_booking RPC with booking UUID, days, and actor ID', async () => {
    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 2,
      reason: 'Director requested additional shooting schedule',
      clientUuid: 'action-uuid-extend-1',
    }

    const res = await extendRentalConfig.execute(input, {
      userId: 'user-actor-coord',
      role: 'Coordinator',
    })

    expect(res.result.success).toBe(true)
    expect(res.result.bookingId).toBe('11111111-1111-4111-8111-111111111111')
    expect(res.result.daysAdded).toBe(2)
    expect(res.result.newReturnAt).toBe('2026-09-14T10:00:00.000Z')

    expect(db.state.rpcCalls).toHaveLength(1)
    expect(db.state.rpcCalls[0]!.fn).toBe('extend_booking')
    expect(db.state.rpcCalls[0]!.args).toEqual({
      p_payload: {
        booking_id: '11111111-1111-4111-8111-111111111111',
        days: 2,
        reason: 'Director requested additional shooting schedule',
        pricing_option: 'same_rate',
        actor_id: 'user-actor-coord',
        client_uuid: 'action-uuid-extend-1',
      },
    })

    expect(res.events).toHaveLength(1)
    expect(res.events[0]!.type).toBe(EVENT_TYPES.RENTAL_EXTENDED)
    expect(res.events[0]!.payload).toMatchObject({
      id: '11111111-1111-4111-8111-111111111111',
      daysAdded: 2,
      reason: 'Director requested additional shooting schedule',
      userId: 'user-actor-coord',
    })
  })

  it('resolves bare booking numbers to UUID before calling RPC', async () => {
    db.state.bookingRow = {
      id: '22222222-2222-4222-8222-222222222222',
      booking_no: '900',
    }

    const input: ExtendRentalInput = {
      id: '900',
      days: 1,
      reason: 'Weather delay pushed wrap time',
    }

    const res = await extendRentalConfig.execute(input, {
      userId: 'user-mgr-1',
      role: 'Manager',
    })

    expect(res.result.bookingId).toBe('22222222-2222-4222-8222-222222222222')
    expect(db.state.rpcCalls).toHaveLength(1)
    expect(db.state.rpcCalls[0]!.args.p_payload).toMatchObject({
      booking_id: '22222222-2222-4222-8222-222222222222',
      days: 1,
    })
  })

  it('throws helpful error if booking number cannot be resolved', async () => {
    db.state.bookingRow = null

    const input: ExtendRentalInput = {
      id: 'NONEXISTENT',
      days: 1,
      reason: 'Valid extension reason for missing booking',
    }

    await expect(
      extendRentalConfig.execute(input, {
        userId: 'user-1',
        role: 'Coordinator',
      })
    ).rejects.toThrow(/Could not resolve booking number NONEXISTENT/)
  })

  it('supports W41 pricingOption standard_rate', async () => {
    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 1,
      pricingOption: 'standard_rate',
      reason: 'Extra day at catalog standard rate',
      clientUuid: 'action-uuid-extend-std',
    }

    const res = await extendRentalConfig.execute(input, {
      userId: 'user-actor-coord',
      role: 'Coordinator',
    })

    expect(res.result.pricingOption).toBe('standard_rate')
    expect(db.state.rpcCalls[0]!.args).toEqual({
      p_payload: {
        booking_id: '11111111-1111-4111-8111-111111111111',
        days: 1,
        reason: 'Extra day at catalog standard rate',
        pricing_option: 'standard_rate',
        actor_id: 'user-actor-coord',
        client_uuid: 'action-uuid-extend-std',
      },
    })
  })

  it('propagates RPC errors directly from Postgres', async () => {
    db.state.rpcError = {
      message: 'extend_booking: conflicting key value violates exclusion constraint "inventory_reservations_no_double_booking"',
    }

    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 3,
      reason: 'Extended shoot schedule requested',
    }

    await expect(
      extendRentalConfig.execute(input, {
        userId: 'user-1',
        role: 'Coordinator',
      })
    ).rejects.toThrow(/Failed to extend booking: extend_booking: conflicting key value violates exclusion constraint/)
  })

  it('records manager decision and refuses extension when decision is refuse (T3-29, B41)', async () => {
    db.state.bookingRow = {
      id: '11111111-1111-4111-8111-111111111111',
      booking_no: 'BK-2026-0001',
    }

    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 1,
      reason: 'Client requested extension but gear needed tomorrow',
      clashDecision: {
        decision: 'refuse',
        reason: 'Client must return on time because another commercial shoot starts tomorrow',
      },
    }

    const res = await extendRentalConfig.execute(input, {
      userId: 'user-mgr-1',
      role: 'Manager',
    })

    expect(res.result.success).toBe(true)
    expect(res.result.refused).toBe(true)
    expect(res.result.decision).toBe('refuse')
    expect(res.result.daysAdded).toBe(0)

    expect(db.state.rpcCalls.some((c) => c.fn === 'record_extension_clash_decision')).toBe(true)
    const decisionCall = db.state.rpcCalls.find((c) => c.fn === 'record_extension_clash_decision')
    expect(decisionCall?.args.p_payload).toMatchObject({
      booking_id: '11111111-1111-4111-8111-111111111111',
      decision: 'refuse',
      reason: 'Client must return on time because another commercial shoot starts tomorrow',
    })
  })

  it('passes manager decision to extend_booking RPC when decision is mark_at_risk (T3-29, B42)', async () => {
    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 2,
      reason: 'Extra days approved with next booking marked at risk',
      clashDecision: {
        decision: 'mark_at_risk',
        reason: 'Will cover upcoming booking from partner or substitute gear',
      },
    }

    const res = await extendRentalConfig.execute(input, {
      userId: 'user-mgr-1',
      role: 'Manager',
    })

    expect(res.result.success).toBe(true)
    expect(res.result.daysAdded).toBe(2)

    expect(db.state.rpcCalls.some((c) => c.fn === 'record_extension_clash_decision')).toBe(true)
    expect(db.state.rpcCalls.some((c) => c.fn === 'extend_booking')).toBe(true)
    const extendCall = db.state.rpcCalls.find((c) => c.fn === 'extend_booking')
    expect(extendCall?.args.p_payload).toMatchObject({
      clash_decision: 'mark_at_risk',
      clash_decision_reason: 'Will cover upcoming booking from partner or substitute gear',
    })
  })

  // RULING 2026-12-22 (R-1222.12): one Manager decision for each clashing booking.
  it('records one clash decision for each distinct clashing booking (R-1222.12)', async () => {
    const b2 = '22222222-2222-4222-8222-222222222222'
    const b3 = '33333333-3333-4333-8333-333333333333'
    const input: ExtendRentalInput = {
      id: '11111111-1111-4111-8111-111111111111',
      days: 1,
      reason: 'Client asked for one more shoot day on location',
      clientUuid: '44444444-4444-4444-8444-444444444444',
      clashDecision: {
        decision: 'mark_at_risk',
        reason: 'Both following bookings get substitute gear',
        conflictingBookingId: b2,
        conflictingBookingIds: [b2, b2, b3, 'BK-2002'],
      },
    }

    await extendRentalConfig.execute(input, { userId: 'user-mgr-1', role: 'Manager' })

    const decisions = db.state.rpcCalls.filter((c) => c.fn === 'record_extension_clash_decision')
    expect(decisions.map((c) => (c.args.p_payload as Record<string, unknown>).conflicting_booking_id)).toEqual([b2, b3])
    for (const c of decisions) {
      expect((c.args.p_payload as Record<string, unknown>).client_uuid).toBe('44444444-4444-4444-8444-444444444444')
    }
  })
})

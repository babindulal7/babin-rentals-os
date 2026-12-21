/**
 * # FB-03-D2 — reserveEquipment wrote columns that booking_line_units does not have
 *
 * Reproduced defect: `reserveEquipment` inserted
 * `{ client_uuid, booking_line_id, product_unit_id, assigned_at, assigned_by }`
 * into `booking_line_units`. The real table (migration 0002, plus
 * `released_at` from 0076) has `asset_id`, `created_at` and `created_by` and
 * none of `product_unit_id`, `assigned_at` or `assigned_by`. The old test
 * mocked `idempotentInsert`, so the wrong shape was never checked against the
 * schema and the failure could not be seen in any test.
 *
 * The action also created no asset reservation, so a client-side insert would
 * let the same serial be assigned to two bookings. The repair refuses the
 * assignment instead of writing it. This test pins both properties.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ActionContext } from '../../core';
import { reserveEquipmentConfig, type ReserveEquipmentInput } from '../reserveEquipment';

const db = vi.hoisted(() => {
  const state = {
    bookings: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        booking_no: 'BK-2026-0001',
        stage: 'Booked',
      },
    ],
    insertCalls: [] as Array<{ table: string; row: Record<string, unknown> }>,
    transitionCalls: [] as Array<{ bookingId: string; stage: string }>,
  };

  const queryMock = () => {
    let currentTable = '';
    let orFilter = '';
    let eqFilters: Record<string, unknown> = {};

    const chain: Record<string, any> = {
      from: (table: string) => {
        currentTable = table;
        eqFilters = {};
        return chain;
      },
      select: () => chain,
      or: (condition: string) => {
        orFilter = condition;
        return chain;
      },
      eq: (field: string, val: unknown) => {
        eqFilters[field] = val;
        return chain;
      },
      maybeSingle: async () => {
        if (currentTable === 'bookings') {
          const match = state.bookings.find(
            (b) =>
              (orFilter && (orFilter.includes(b.id) || orFilter.includes(b.booking_no))) ||
              (eqFilters.booking_no && b.booking_no === eqFilters.booking_no) ||
              (eqFilters.id && b.id === eqFilters.id),
          );
          return { data: match || null, error: null };
        }
        return { data: null, error: null };
      },
    };
    return chain;
  };

  return {
    state,
    supabase: { from: (table: string) => queryMock().from(table) },
  };
});

vi.mock('../../../lib/supabase', () => ({ supabase: db.supabase }));

vi.mock('../../../lib/dataAccess', () => ({
  idempotentInsert: async (table: string, row: Record<string, unknown>) => {
    db.state.insertCalls.push({ table, row });
    return { id: 'generated-assign-id', ...row };
  },
  generateClientUuid: () => 'mocked-reserve-uuid',
}));

vi.mock('../../../lib/bookingTransition', () => ({
  applyBookingTransition: async (req: { bookingId: string; to: string }) => {
    db.state.transitionCalls.push({ bookingId: req.bookingId, stage: req.to });
    return { ok: true };
  },
}));

/** Columns that `booking_line_units` really has: 0002_bookings.sql plus 0076. */
const BOOKING_LINE_UNIT_COLUMNS = new Set([
  'id',
  'client_uuid',
  'booking_line_id',
  'asset_id',
  'qty',
  'unit_state',
  'is_required',
  'packed',
  'packed_at',
  'packed_by',
  'packing_session_id',
  'handover_session_id',
  'return_session_id',
  'returned_at',
  'condition',
  'missing_reason',
  'damaged',
  'reset_done_at',
  'cleaning_done_at',
  'created_at',
  'created_by',
  'released_at',
]);

describe('reserveEquipment — booking_line_units column contract (FB-03-D2)', () => {
  const context: ActionContext = { userId: 'user-coordinator-1', role: 'Coordinator' };

  beforeEach(() => {
    db.state.insertCalls = [];
    db.state.transitionCalls = [];
  });

  it('never writes a column that booking_line_units does not have', async () => {
    const input: ReserveEquipmentInput = {
      id: '22222222-2222-4222-8222-222222222222',
      bookingLineId: '22222222-2222-4222-8222-222222222222',
      unitId: '33333333-3333-4333-8333-333333333333',
      clientUuid: 'assign-client-uuid',
    };

    // The refusal itself is pinned below; this assertion is about the payload.
    await reserveEquipmentConfig.execute!(input, context).catch(() => undefined);

    const writes = db.state.insertCalls.filter((call) => call.table === 'booking_line_units');
    for (const write of writes) {
      const unknownColumns = Object.keys(write.row).filter((key) => !BOOKING_LINE_UNIT_COLUMNS.has(key));
      expect(unknownColumns, `unknown booking_line_units columns: ${unknownColumns.join(', ')}`).toEqual([]);
    }
  });

  it('refuses a unit assignment it cannot perform safely and writes nothing', async () => {
    const input: ReserveEquipmentInput = {
      id: '22222222-2222-4222-8222-222222222222',
      bookingLineId: '22222222-2222-4222-8222-222222222222',
      unitId: '33333333-3333-4333-8333-333333333333',
    };

    await expect(reserveEquipmentConfig.execute!(input, context)).rejects.toThrow(
      /Unit assignment is not available in this build/,
    );

    expect(db.state.insertCalls).toHaveLength(0);
    expect(db.state.transitionCalls).toHaveLength(0);
  });

  it('still moves a Draft booking to Booked through the ruled transition', async () => {
    db.state.bookings[0]!.stage = 'Draft';

    const { result } = await reserveEquipmentConfig.execute!({ id: 'BK-2026-0001' }, context);

    expect(result.success).toBe(true);
    expect(result.bookingId).toBe('11111111-1111-4111-8111-111111111111');
    expect(db.state.transitionCalls).toHaveLength(1);
    expect(db.state.insertCalls).toHaveLength(0);
  });
});

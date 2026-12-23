import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { ActionContext } from '../../core';
import { createSubRentalConfig, type CreateSubRentalInput } from '../createSubRental';

const db = vi.hoisted(() => {
  const state = {
    bookings: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        booking_no: 'BK-2026-0001',
        pickup_at: '2026-12-24T04:15:00Z',
        return_at: '2026-12-27T04:15:00Z',
        rental_day_start: 360,
      },
    ],
    suppliers: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        supplier_code: 'SUP-001',
        name: 'Cine Gear Nepal',
      },
    ],
    /** What an earlier, unanswered try already saved. */
    stored: {} as Record<string, unknown>,
    insertCalls: [] as Array<{ table: string; row: Record<string, unknown>; options?: unknown }>,
    subrentalCount: 1,
  };

  const queryMock = () => {
    let currentTable = '';
    let orFilter = '';
    let eqField = '';
    let eqValue: unknown = '';

    const chain: Record<string, any> = {
      from: (table: string) => {
        currentTable = table;
        return chain;
      },
      select: (_cols?: string, _opts?: { count?: string; head?: boolean }) => {
        return chain;
      },
      or: (condition: string) => {
        orFilter = condition;
        return chain;
      },
      eq: (field: string, val: unknown) => {
        eqField = field;
        eqValue = val;
        return chain;
      },
      then: (resolve: (val: unknown) => unknown) => {
        return Promise.resolve(resolve({ count: state.subrentalCount, error: null }));
      },
      maybeSingle: async () => {
        if (currentTable === 'bookings') {
          const match = state.bookings.find((b) =>
            (orFilter && (orFilter.includes(b.id) || orFilter.includes(b.booking_no))) ||
            (eqField === 'booking_no' && b.booking_no === eqValue) ||
            (eqField === 'id' && b.id === eqValue)
          );
          return { data: match || null, error: null };
        }
        if (currentTable === 'suppliers') {
          const match = state.suppliers.find((s) =>
            (orFilter && (orFilter.includes(s.id) || orFilter.includes(s.supplier_code))) ||
            (eqField === 'supplier_code' && s.supplier_code === eqValue) ||
            (eqField === 'id' && s.id === eqValue)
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
    supabase: {
      from: (table: string) => queryMock().from(table),
      rpc: async (fn: string, args: { p_sequence_key: string }) =>
        fn === 'next_document_number' && args.p_sequence_key === 'sub_rental'
          ? { data: 'SR-2026-0007', error: null }
          : { data: null, error: { message: `unexpected rpc ${fn} ${args.p_sequence_key}` } },
    },
  };
});

vi.mock('../../../lib/supabase', () => ({
  supabase: db.supabase,
}));

vi.mock('../../../lib/dataAccess', () => ({
  idempotentInsert: async (table: string, row: Record<string, unknown>, options?: unknown) => {
    db.state.insertCalls.push({ table, row, options });
    return { data: { id: (row.client_uuid as string) || 'generated-line-id', ...row, ...db.state.stored }, error: null };
  },
  generateClientUuid: () => 'mocked-client-uuid',
}));

describe('createSubRental', () => {
  const context: ActionContext = {
    userId: 'user-coordinator-1',
    role: 'Coordinator',
  };

  beforeEach(() => {
    db.state.insertCalls = [];
  });

  describe('validation', () => {
    it('requires a real, current or future vendor return-by date', () => {
      const base = { itemDescription: 'ARRI Alexa', returnByDate: '2099-01-01' };
      expect(() => createSubRentalConfig.validate!({ ...base, returnByDate: '' })).toThrow(/return-by date is required/);
      expect(() => createSubRentalConfig.validate!({ ...base, returnByDate: '2099-02-30' })).toThrow(/real calendar date/);
      expect(() => createSubRentalConfig.validate!({ ...base, returnByDate: '2020-01-01' })).toThrow(/past/);
      expect(() => createSubRentalConfig.validate!(base)).not.toThrow();
    });
    it('throws when itemDescription is empty or missing', () => {
      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: '' } as CreateSubRentalInput)
      ).toThrow(/Item description is required/);

      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: '   ' } as CreateSubRentalInput)
      ).toThrow(/Item description is required/);
    });

    it('throws when costPaisa is negative', () => {
      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: 'ARRI Alexa', returnByDate: '2099-01-01', costPaisa: -100 })
      ).toThrow(/Cost amount must be a non-negative number/);
    });

    it('throws when chargePaisa is negative', () => {
      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: 'ARRI Alexa', returnByDate: '2099-01-01', chargePaisa: -100 })
      ).toThrow(/Client charge amount must be a non-negative number/);
    });

    it('throws when days or qty is less than 1', () => {
      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: 'ARRI Alexa', returnByDate: '2099-01-01', days: 0 })
      ).toThrow(/Days must be greater than or equal to 1/);

      expect(() =>
        createSubRentalConfig.validate!({ itemDescription: 'ARRI Alexa', returnByDate: '2099-01-01', qty: 0 })
      ).toThrow(/Quantity must be greater than or equal to 1/);
    });
  });

  describe('execute', () => {
    it('refuses a sub-rental with no booking, or an unknown one, instead of reporting a reference nothing stored', async () => {
      const input: CreateSubRentalInput = { itemDescription: 'Sony FX9 Package', returnByDate: '2099-01-01', costPaisa: 3500000 };
      await expect(createSubRentalConfig.execute!(input, context)).rejects.toThrow(/Choose the booking/);
      await expect(createSubRentalConfig.execute!({ ...input, bookingId: 'BK-0000' }, context)).rejects.toThrow(/BK-0000/);
      expect(db.state.insertCalls).toHaveLength(0);
    });

    it('creates sub-rental attached to a booking with booking_lines insertion', async () => {
      const input: CreateSubRentalInput = {
        bookingId: 'BK-2026-0001',
        returnByDate: '2099-01-01',
        vendorId: 'SUP-001',
        vendorName: 'Cine Gear Nepal',
        itemDescription: 'ARRI Alexa Mini Body',
        costPaisa: 3500000, // Rs 35,000
        chargePaisa: 4500000, // Rs 45,000
        days: 3,
        qty: 1,
        clientUuid: 'subrental-line-uuid-1',
      };

      const { result, events } = await createSubRentalConfig.execute!(input, context);

      expect(result.success).toBe(true);
      expect(result.lineId).toBe('subrental-line-uuid-1');

      expect(db.state.insertCalls).toHaveLength(1);
      const insert = db.state.insertCalls[0]!;
      expect(insert.table).toBe('booking_lines');
      expect(insert.options).toEqual({ returningColumns: 'id, line_note' });
      expect(insert.row).toMatchObject({
        client_uuid: 'subrental-line-uuid-1',
        booking_id: '11111111-1111-4111-8111-111111111111',
        line_type: 'Sub-rental',
        subrental_return_by: '2099-01-01',
        description: 'ARRI Alexa Mini Body',
        qty: 1,
        days: 3,
        rate: 45000,
        supplier_id: '22222222-2222-4222-8222-222222222222',
        supplier_cost: 35000,
        markup_amount: 100000, // (45000 * 3) - 35000 = 135000 - 35000 = 100000
        created_by: 'user-coordinator-1',
      });

      expect(events![0]!.payload).toMatchObject({
        bookingId: '11111111-1111-4111-8111-111111111111',
        bookingNo: 'BK-2026-0001',
        lineId: 'subrental-line-uuid-1',
        vendorId: 'SUP-001',
        itemDescription: 'ARRI Alexa Mini Body',
      });
    });
  });
});

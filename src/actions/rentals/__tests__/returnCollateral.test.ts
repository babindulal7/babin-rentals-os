import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockMaybeSingle, mockSelectCollaterals, mockUpdateEq, mockFrom, mockLogAudit } = vi.hoisted(() => ({
  mockMaybeSingle: vi.fn(),
  mockSelectCollaterals: vi.fn(),
  mockUpdateEq: vi.fn(),
  mockFrom: vi.fn(),
  mockLogAudit: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../../../lib/audit', () => ({
  logAuditEvent: mockLogAudit,
}))

import { returnCollateral } from '../returnCollateral'

describe('returnCollateral', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMaybeSingle.mockResolvedValue({ data: { id: 'b-1', branch_id: 'br-1' }, error: null })
    mockSelectCollaterals.mockResolvedValue({
      data: [{ id: 'col-1', collateral_type: 'citizenship_card' }],
      error: null,
    })
    mockUpdateEq.mockResolvedValue({ error: null })
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookings') {
        return { select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }) }
      }
      return {
        select: () => ({
          eq: () => ({
            is: () => ({
              eq: mockSelectCollaterals,
              then: (resolve: (v: unknown) => void) => Promise.resolve(mockSelectCollaterals()).then(resolve),
            }),
          }),
        }),
        update: () => ({ eq: mockUpdateEq }),
      }
    })
  })

  it('rejects unauthorized roles and missing active collateral', async () => {
    await expect(
      returnCollateral({ bookingId: 'b-1' }, { userId: 'u-1', role: 'Driver' }),
    ).rejects.toThrow(/not permitted/)

    mockSelectCollaterals.mockResolvedValueOnce({ data: [], error: null })
    await expect(
      returnCollateral({ bookingId: 'b-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/No active held collateral/)
  })

  it('updates collateral returned_at and logs audit event', async () => {
    const res = await returnCollateral(
      { bookingId: 'b-1', collateralId: 'col-1', notes: 'Returned in person' },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(res.success).toBe(true)
    expect(res.collateralId).toBe('col-1')
    expect(res.bookingId).toBe('b-1')
    expect(typeof res.returnedAt).toBe('string')
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'collateral_documents',
        recordId: 'col-1',
        action: 'Update',
      }),
    )
  })
})

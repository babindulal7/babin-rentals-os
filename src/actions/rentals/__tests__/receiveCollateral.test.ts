import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockMaybeSingle, mockSingle, mockFrom, mockLogAudit } = vi.hoisted(() => ({
  mockMaybeSingle: vi.fn(),
  mockSingle: vi.fn(),
  mockFrom: vi.fn(),
  mockLogAudit: vi.fn(() => Promise.resolve()),
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../../../lib/dataAccess', () => ({
  generateClientUuid: () => 'uuid-collateral-1',
}))

vi.mock('../../../lib/audit', () => ({
  logAuditEvent: mockLogAudit,
}))

import { receiveCollateral } from '../receiveCollateral'

describe('receiveCollateral', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMaybeSingle.mockResolvedValue({ data: { id: 'b-1', branch_id: 'br-1' }, error: null })
    mockSingle.mockResolvedValue({ data: { id: 'col-1' }, error: null })
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookings') {
        return { select: () => ({ eq: () => ({ maybeSingle: mockMaybeSingle }) }) }
      }
      return { insert: () => ({ select: () => ({ single: mockSingle }) }) }
    })
  })

  it('rejects unauthenticated or unauthorized roles and blank documentNumber', async () => {
    await expect(
      receiveCollateral(
        { bookingId: 'b-1', collateralType: 'citizenship_card', documentNumber: '123' },
        { userId: 'u-1', role: 'Driver' },
      ),
    ).rejects.toThrow(/not permitted/)

    await expect(
      receiveCollateral(
        { bookingId: 'b-1', collateralType: 'citizenship_card', documentNumber: '   ' },
        { userId: 'u-1', role: 'Coordinator' },
      ),
    ).rejects.toThrow(/document number is required/)
  })

  it('inserts collateral document and records audit log', async () => {
    const res = await receiveCollateral(
      { bookingId: 'b-1', collateralType: 'citizenship_card', documentNumber: ' 44-55-66 ' },
      { userId: 'u-1', role: 'Coordinator' },
    )
    expect(res).toEqual({
      success: true,
      collateralId: 'col-1',
      bookingId: 'b-1',
      collateralType: 'citizenship_card',
    })
    expect(mockLogAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'collateral_documents',
        recordId: 'col-1',
        branchId: 'br-1',
      }),
    )
  })
})

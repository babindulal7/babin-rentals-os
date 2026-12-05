import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockMaybeSingle, mockSafeUpdate, mockLogAudit } = vi.hoisted(() => ({
  mockMaybeSingle: vi.fn(),
  mockSafeUpdate: vi.fn(),
  mockLogAudit: vi.fn(() => Promise.resolve({ ok: true })),
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: mockMaybeSingle }),
      }),
    }),
  },
}))

vi.mock('../../../lib/dataAccess', () => ({
  safeUpdate: mockSafeUpdate,
}))

vi.mock('../../../lib/audit', () => ({
  logAuditEvent: mockLogAudit,
}))

vi.mock('../../../lib/monitoring', () => ({
  captureError: vi.fn(),
}))

import { approvePurchaseRequest } from '../approvePurchaseRequest'

describe('approvePurchaseRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMaybeSingle.mockResolvedValue({
      data: { id: 'pr-uuid-1', pr_no: 'PR-101', status: 'Submitted' },
      error: null,
    })
    mockSafeUpdate.mockResolvedValue({
      data: { id: 'pr-uuid-1', pr_no: 'PR-101', status: 'Approved' },
      error: null,
    })
  })

  it('validates prNo, decision, and clientUuid, and enforces purchase.approve permission', async () => {
    await expect(
      approvePurchaseRequest({ prNo: '', decision: 'Approved', clientUuid: 'u-1' }, { userId: 'u-1', role: 'Owner' }),
    ).rejects.toThrow(/number is required/)

    await expect(
      approvePurchaseRequest({ prNo: 'PR-101', decision: 'Approved', clientUuid: 'u-1' }, { userId: 'u-1', role: 'Coordinator' }),
    ).rejects.toThrow(/cannot perform/i)
  })

  it('rejects illegal state transitions and approves Submitted PRs', async () => {
    await expect(
      approvePurchaseRequest({ prNo: 'PR-101', decision: 'Ordered', clientUuid: 'u-1' }, { userId: 'u-1', role: 'Owner' }),
    ).rejects.toThrow(/only reachable from Approved/)

    const out = await approvePurchaseRequest(
      { prNo: 'PR-101', decision: 'Approved', clientUuid: 'uuid-pr-1' },
      { userId: 'u-1', role: 'Manager' },
    )
    expect(out).toEqual({
      prId: 'pr-uuid-1',
      prNo: 'PR-101',
      status: 'Approved',
    })
    expect(mockSafeUpdate).toHaveBeenCalledWith(
      'purchase_requests',
      'pr-uuid-1',
      expect.objectContaining({ status: 'Approved', approved_by: 'u-1' }),
      'uuid-pr-1',
      { returningColumns: 'id, pr_no, status' },
    )
  })
})

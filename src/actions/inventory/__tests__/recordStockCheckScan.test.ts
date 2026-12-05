import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockFindItem = vi.hoisted(() => vi.fn())
const mockSafeUpdate = vi.hoisted(() => vi.fn())
const mockMaybeSingle = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/queries/stockAudits', () => ({
  findStockAuditItemByCode: mockFindItem,
}))

vi.mock('../../../lib/dataAccess', () => ({
  safeUpdate: mockSafeUpdate,
  generateClientUuid: () => 'scan-uuid-1',
}))

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mockMaybeSingle,
          }),
        }),
      }),
    }),
  },
}))

import { recordStockCheckScan, recordStockCheckScanConfig } from '../recordStockCheckScan'

const WAREHOUSE = { userId: 'u-wh', role: 'Warehouse' as const }

describe('recordStockCheckScan', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('validates required auditId and code', () => {
    expect(() =>
      recordStockCheckScanConfig.validate!({ auditId: '', code: 'CAM-01' }),
    ).toThrow(/auditId/i)
    expect(() =>
      recordStockCheckScanConfig.validate!({ auditId: 'aud-1', code: '  ' }),
    ).toThrow(/code/i)
  })

  it('returns match: false when code is not on the audit manifest', async () => {
    mockFindItem.mockResolvedValue(null)
    const out = await recordStockCheckScan({ auditId: 'aud-1', code: 'UNKNOWN-99' }, WAREHOUSE)
    expect(out.success).toBe(false)
    expect(out.match).toBe(false)
    expect(out.outcome).toBe('Left unverified')
    expect(mockSafeUpdate).not.toHaveBeenCalled()
  })

  it('marks matched manifest item as Found via safeUpdate', async () => {
    mockFindItem.mockResolvedValue({
      id: 'item-1',
      stockAuditId: 'aud-1',
      productUnitId: 'unit-1',
      outcome: 'Left unverified',
      expectedState: 'In Stock',
    })
    mockSafeUpdate.mockResolvedValue({ data: null, error: null })

    const out = await recordStockCheckScan(
      { auditId: 'aud-1', code: 'CAM-01', clientUuid: 'cu-scan-1' },
      WAREHOUSE,
    )
    expect(out.success).toBe(true)
    expect(out.match).toBe(true)
    expect(out.outcome).toBe('Found')
    expect(mockSafeUpdate).toHaveBeenCalledWith(
      'stock_audit_items',
      'item-1',
      expect.objectContaining({
        outcome: 'Found',
        scanned_state: 'In Stock',
        scanned_by: 'u-wh',
      }),
      'cu-scan-1',
      { returnRow: false },
    )
  })
})

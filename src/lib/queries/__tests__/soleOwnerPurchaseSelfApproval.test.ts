import { describe, expect, it } from 'vitest'
import { canUserApprove, type ApprovalItem } from '../approvals'

function makePurchaseItem(overrides: Partial<ApprovalItem> = {}): ApprovalItem {
  return {
    id: 'pr-1',
    type: 'purchase_request',
    entityId: '00000000-0000-4000-8000-000000000001',
    title: 'PR-001',
    subtitle: 'Camera body',
    amountPaisa: 50_000_00,
    submittedBy: { id: 'owner-1', name: 'Babin', role: 'Owner' },
    submittedAt: '2026-12-25T00:00:00Z',
    status: 'Pending',
    requiredLevel: 'Owner',
    ...overrides,
  }
}

describe('canUserApprove — sole-Owner Rs 50,000+ purchase self-approval (RULING 2026-12-25)', () => {
  it('allows sole Owner to self-approve a purchase_request at Owner threshold (>= Rs 50,000)', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', 1)
    expect(res).toEqual({ allowed: true })
  })

  it('blocks self-approval when multiple active Owners exist', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', 2)
    expect(res.allowed).toBe(false)
    expect(res.reason).toContain('Self-approval forbidden')
  })

  it('blocks sole-Owner self-approval for purchase_request below Owner threshold (Manager level)', () => {
    const item = makePurchaseItem({ amountPaisa: 49_999_00, requiredLevel: 'Manager' })
    const res = canUserApprove(item, 'Owner', 'owner-1', 'standard', 1)
    expect(res.allowed).toBe(false)
  })

  it('blocks sole-Owner self-approval for non-purchase items (e.g. damage_charge)', () => {
    const item = makePurchaseItem({ type: 'damage_charge' })
    const res = canUserApprove(item, 'Owner', 'owner-1', 'standard', 1)
    expect(res.allowed).toBe(false)
  })

  it('blocks Manager and Admin self-approval on purchase_request', () => {
    const mgrItem = makePurchaseItem({
      submittedBy: { id: 'mgr-1', name: 'Manager', role: 'Manager' },
      requiredLevel: 'Manager',
    })
    expect(canUserApprove(mgrItem, 'Manager', 'mgr-1', 'standard', 1).allowed).toBe(false)

    const adminItem = makePurchaseItem({
      submittedBy: { id: 'admin-1', name: 'Admin', role: 'Admin' },
      requiredLevel: 'Manager',
    })
    expect(canUserApprove(adminItem, 'Admin', 'admin-1', 'standard', 1).allowed).toBe(false)
  })
})

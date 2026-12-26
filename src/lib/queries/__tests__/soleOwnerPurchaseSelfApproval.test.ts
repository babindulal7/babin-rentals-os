import { describe, expect, it } from 'vitest'
import { canUserApprove, type ApprovalItem } from '../approvals'
import { rupees } from '../../money'

function makePurchaseItem(overrides: Partial<ApprovalItem> = {}): ApprovalItem {
  return {
    id: 'pr-1',
    type: 'purchase_request',
    entityId: '00000000-0000-4000-8000-000000000001',
    entityNumber: 'PR-001',
    title: 'PR-001',
    description: 'Camera body',
    amountPaisa: rupees(50000),
    submittedBy: { id: 'owner-1', name: 'Babin', role: 'Owner' },
    submittedAtAd: '2026-12-25T00:00:00Z',
    submittedAtBs: '2083-09-10',
    status: 'Pending',
    requiredLevel: 'Owner',
    linkUrl: '/inventory/purchases/PR-001',
    ...overrides,
  }
}

describe('canUserApprove — sole-Owner Rs 50,000+ purchase self-approval (RULING 2026-12-25)', () => {
  it('allows sole Owner to self-approve a purchase_request at Owner threshold (>= Rs 50,000)', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', 1)
    expect(res).toEqual({ allowed: true })
  })

  it('denies self-approval when two active Owners exist', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', 2)
    expect(res.allowed).toBe(false)
    expect(res.reason).toContain('Self-approval forbidden')
  })

  it('denies self-approval when zero active Owners exist', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', 0)
    expect(res.allowed).toBe(false)
    expect(res.reason).toContain('Self-approval forbidden')
  })

  it('denies self-approval when active Owner count is unknown (null)', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard', null)
    expect(res.allowed).toBe(false)
    expect(res.reason).toContain('Self-approval forbidden')
  })

  it('denies self-approval when active Owner count is omitted (undefined)', () => {
    const res = canUserApprove(makePurchaseItem(), 'Owner', 'owner-1', 'standard')
    expect(res.allowed).toBe(false)
    expect(res.reason).toContain('Self-approval forbidden')
  })

  it('denies sole-Owner self-approval for purchase_request below NPR 50,000', () => {
    const item = makePurchaseItem({ amountPaisa: rupees(49999), requiredLevel: 'Manager' })
    expect(canUserApprove(item, 'Owner', 'owner-1', 'standard', 1).allowed).toBe(false)

    const mislabeled = makePurchaseItem({ amountPaisa: rupees(49999), requiredLevel: 'Owner' })
    expect(canUserApprove(mislabeled, 'Owner', 'owner-1', 'standard', 1).allowed).toBe(false)
  })

  it('denies sole-Owner self-approval for non-purchase items (e.g. damage_charge)', () => {
    const item = makePurchaseItem({ type: 'damage_charge' })
    const res = canUserApprove(item, 'Owner', 'owner-1', 'standard', 1)
    expect(res.allowed).toBe(false)
  })

  it('denies Manager and Admin self-approval on purchase_request', () => {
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

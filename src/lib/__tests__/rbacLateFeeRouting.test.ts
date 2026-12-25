import { describe, it, expect } from 'vitest'
import { canApproveLateFeeWaiver } from '../rbac'

/**
 * Regression coverage for the late-fee waiver rule used by LateFeePanel and
 * ReturnSettlementModal (rbac.ts). Routing is read from settings by the
 * components and passed in; the default is standard (RULING 2026-12-23).
 * Admin is never an approver of a waiver.
 */
describe('canApproveLateFeeWaiver (rbac) — manager approval routing', () => {
  it('defaults to standard when no routing is passed', () => {
    expect(canApproveLateFeeWaiver('Manager')).toBe(true)
    expect(canApproveLateFeeWaiver('Owner')).toBe(true)
  })

  it('standard routing: Owner and Manager may approve', () => {
    expect(canApproveLateFeeWaiver('Owner', 'standard')).toBe(true)
    expect(canApproveLateFeeWaiver('Manager', 'standard')).toBe(true)
  })

  it('owner_only routing: Manager is refused, Owner remains allowed', () => {
    expect(canApproveLateFeeWaiver('Owner', 'owner_only')).toBe(true)
    expect(canApproveLateFeeWaiver('Manager', 'owner_only')).toBe(false)
  })

  it('Admin and floor roles are refused under both routings', () => {
    for (const routing of ['standard', 'owner_only'] as const) {
      expect(canApproveLateFeeWaiver('Admin', routing)).toBe(false)
      expect(canApproveLateFeeWaiver('Warehouse', routing)).toBe(false)
      expect(canApproveLateFeeWaiver('Accounts', routing)).toBe(false)
    }
  })
})

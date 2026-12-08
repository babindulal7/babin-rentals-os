/* RULING 2026-12-04 (R-12-04-C): only the Owner may change who sees which setting. */
import { describe, it, expect } from 'vitest'
import { canManageStaffSettingsAccess, type SystemRole } from '../rbac'

const ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver', 'Client']

describe('canManageStaffSettingsAccess (R-12-04-C)', () => {
  it('is true for the Owner and false for every other role', () => {
    for (const role of ROLES) {
      expect(canManageStaffSettingsAccess(role)).toBe(role === 'Owner')
    }
  })
})

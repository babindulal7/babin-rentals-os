/**
 * RULING 2026-12-04 ("Ok hide"): who may open Settings and its tabs.
 *
 * The expected sets are the Settings rows of docs/PERMISSIONS.md §3, read as "may view":
 * ✅, 👁 and ◐ count as visible, ✕ does not. Admin's partial (◐ AD2) on People counts as visible.
 * Columns in the matrix: Owner, Admin, Manager, Coordinator, Accounts, Warehouse, Technician, Driver, Client.
 */
import { describe, expect, it } from 'vitest'
import { canViewSettings, canViewSettingsBranches, canViewSettingsFinancial, canViewSettingsPeople } from '../rbac'
import type { SystemRole } from '../../types/database'

const ROLES: SystemRole[] = [
  'Owner',
  'Admin',
  'Manager',
  'Coordinator',
  'Accounts',
  'Warehouse',
  'Technician',
  'Driver',
  'Client',
]

const SURFACES: Record<string, { check: (role: SystemRole) => boolean; visible: SystemRole[] }> = {
  'open the Settings screen': {
    check: canViewSettings,
    visible: ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts'],
  },
  'Settings ▸ Financial cards': {
    check: canViewSettingsFinancial,
    visible: ['Owner', 'Admin', 'Manager', 'Accounts'],
  },
  'Settings ▸ People & Access': {
    check: canViewSettingsPeople,
    visible: ['Owner', 'Admin', 'Manager'],
  },
  'Settings ▸ Branches': {
    check: canViewSettingsBranches,
    visible: ['Owner', 'Admin', 'Manager'],
  },
}

describe('Settings visibility follows PERMISSIONS.md (Settings rows, settings.view)', () => {
  for (const [surface, { check, visible }] of Object.entries(SURFACES)) {
    it.each(ROLES)(`${surface}: %s`, (role) => {
      expect(check(role)).toBe(visible.includes(role))
    })
  }
})

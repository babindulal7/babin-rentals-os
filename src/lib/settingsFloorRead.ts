// RULING 2026-12-04 (O-31, R-12-04-B): which shared settings a floor role may read from the database.
// Mirrors settings_floor_read_allowlist (migration 0273). The database is the gate; this module stops a
// device from falling back to its own old copy of a key the role may not read.
// src/lib/__tests__/settingsFloorRead.test.ts fails if the two drift apart.

export const FLOOR_ROLES = ['Warehouse', 'Technician', 'Driver'] as const
export type FloorRole = (typeof FLOOR_ROLES)[number]

/**
 * The non-money shared keys every floor role reads today. Money keys are never listed (migrations 0158,
 * 0202, 0249). Device-local `density` and user-preference `language` never reach the database.
 * A key that is not listed here is denied to floor roles by default.
 */
const FLOOR_SHARED_KEYS: readonly string[] = [
  'businessDescription',
  'businessPhone',
  'crewPayoutTdsPercent',
  'dateFormat',
  'decimalPlaces',
  'defaultPickupTime',
  'defaultReturnTime',
  'evidenceRetentionDays',
  'managerApprovalRouting',
  'operationalDayStart',
  'organisationName',
  'ownerWhatsappNumber',
  'packingPhotosRequired',
  'packingTreeGrouping',
  'passwordPolicy',
  'rentalTurnaround',
  'resetNeededNextHours',
  'sessionTimeoutMinutes',
  'timeBetweenRentals',
  'unitAvailabilityRule',
  'vatNumber',
  'weekStarts',
  'managerApprovalsToOwner',
  'onlineBookingAway',
  'onlineBookingAwayMessage',
  'onlineBookingAwayResumeDate',
  'twoStepAuthRequired',
]

export const FLOOR_READ_ALLOWLIST: Readonly<Record<FloorRole, readonly string[]>> = {
  Warehouse: FLOOR_SHARED_KEYS,
  Technician: FLOOR_SHARED_KEYS,
  Driver: FLOOR_SHARED_KEYS,
}

export function isFloorRole(role: string | null | undefined): role is FloorRole {
  return role === 'Warehouse' || role === 'Technician' || role === 'Driver'
}

/**
 * Whether this device may read the shared setting for this role. Roles outside the floor are not filtered
 * here; the database applies its own rules to them. A floor role is denied any key the allowlist does not name.
 */
export function mayReadSharedSetting(role: string | null | undefined, key: string): boolean {
  if (!isFloorRole(role)) return true
  return FLOOR_READ_ALLOWLIST[role].includes(key)
}

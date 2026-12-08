// @vitest-environment jsdom
/**
 * RULING 2026-12-04 (O-31, R-12-04-B): T-1 fixture for the floor-role settings allowlist.
 *
 * The TypeScript mirror in `src/lib/settingsFloorRead.ts` must equal the rows of migration 0273, which the
 * database enforces (`scripts/test-settings-floor-read.mjs` proves the database side on PGlite). This file also
 * proves that a floor role never shows a device's old local copy of a key it may not read.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FLOOR_READ_ALLOWLIST, FLOOR_ROLES, isFloorRole, mayReadSharedSetting } from '../settingsFloorRead'
import {
  SETTINGS_DEFAULTS,
  SETTING_SPECS,
  applyRemoteSettings,
  clearRemoteSettings,
  getSetting,
  isDeviceLocalKey,
  resetSettings,
  setSettingsReadRole,
  validateSetting,
  writeSettings,
  type SettingKey,
  type SettingsRecord,
  type SettingValue,
} from '../settingsStore'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS = join(HERE, '..', '..', '..', 'supabase', 'migrations')

/** The eight money keys (migration 0249). A floor role never reads them, whatever the allowlist says. */
const MONEY_KEYS: readonly string[] = [
  'vatRatePercent',
  'crewCoordinationFeeRupees',
  'paymentTermsDays',
  'overdueStopDays',
  'latePaymentPercentPerMonth',
  'allowDepositSkipOnClose',
  'staffDiscountPercent',
  'lateNightDeliveryRupees',
]
const NON_FLOOR_ROLES = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Client'] as const
const ALL_KEYS = Object.keys(SETTING_SPECS) as SettingKey[]

/** The (role, key) rows of migration 0273, read from the file the database will run. */
function migrationRows(): Array<{ role: string; key: string }> {
  const file = readdirSync(MIGRATIONS).find((f) => f.startsWith('0273_') && f.endsWith('.sql'))
  if (!file) return []
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8')
  return [...sql.matchAll(/\(\s*'(Warehouse|Technician|Driver)'\s*,\s*'([A-Za-z][A-Za-z0-9]*)'\s*\)/g)].map((m) => ({
    role: m[1] ?? '',
    key: m[2] ?? '',
  }))
}

/** A device-local value for `key` that the store accepts and that differs from the default, or null. */
function localValueFor(key: SettingKey): SettingValue | null {
  const spec = SETTING_SPECS[key]
  const def = SETTINGS_DEFAULTS[key]
  const candidates: SettingValue[] =
    spec.kind === 'number'
      ? [Number(def) + 1, Number(def) - 1, 0, 1, 7, 10]
      : spec.kind === 'select'
        ? [...(spec.options ?? [])]
        : ['stale device copy', '+9779800000000', '10:30', '0000000000']
  return candidates.find((v) => v !== def && validateSetting(key, v) === null) ?? null
}

beforeEach(() => {
  resetSettings()
  clearRemoteSettings()
  setSettingsReadRole(null)
})

afterEach(() => {
  setSettingsReadRole(null)
})

describe('floor-role settings allowlist (O-31, R-12-04-B)', () => {
  it('the TypeScript mirror equals the rows of migration 0273, role by role', () => {
    const rows = migrationRows()
    expect(rows.length).toBeGreaterThan(0)
    for (const role of FLOOR_ROLES) {
      const fromSql = rows
        .filter((r) => r.role === role)
        .map((r) => r.key)
        .sort()
      expect([...FLOOR_READ_ALLOWLIST[role]].sort()).toEqual(fromSql)
    }
  })

  it('no floor role is allowed a money key', () => {
    for (const role of FLOOR_ROLES) {
      for (const key of FLOOR_READ_ALLOWLIST[role]) expect(MONEY_KEYS).not.toContain(key)
    }
  })

  it('no floor role is allowed a device-local key or the language preference', () => {
    for (const role of FLOOR_ROLES) {
      for (const key of FLOOR_READ_ALLOWLIST[role]) {
        expect(key).not.toBe('language')
        if (key in SETTING_SPECS) expect(isDeviceLocalKey(key as SettingKey)).toBe(false)
      }
    }
  })

  it('isFloorRole recognises exactly the three floor roles', () => {
    for (const role of FLOOR_ROLES) expect(isFloorRole(role)).toBe(true)
    for (const role of NON_FLOOR_ROLES) expect(isFloorRole(role)).toBe(false)
    expect(isFloorRole(null)).toBe(false)
    expect(isFloorRole(undefined)).toBe(false)
  })

  it('non-floor roles are never filtered', () => {
    for (const role of NON_FLOOR_ROLES) {
      for (const key of ALL_KEYS) expect(mayReadSharedSetting(role, key)).toBe(true)
    }
    expect(mayReadSharedSetting(null, 'ownerWhatsappNumber')).toBe(true)
  })

  it('a floor role may read only the keys its allowlist names', () => {
    for (const role of FLOOR_ROLES) {
      for (const key of ALL_KEYS) {
        expect(mayReadSharedSetting(role, key)).toBe(FLOOR_READ_ALLOWLIST[role].includes(key))
      }
    }
  })

  it('a key the allowlist does not name is denied to floor roles by default, and open to every other role', () => {
    expect(mayReadSharedSetting('Warehouse', 'brandNewKey')).toBe(false)
    expect(mayReadSharedSetting('Technician', 'brandNewKey')).toBe(false)
    expect(mayReadSharedSetting('Driver', 'brandNewKey')).toBe(false)
    expect(mayReadSharedSetting('Owner', 'brandNewKey')).toBe(true)
  })

  it('every non-money, non-device-local key is listed for every floor role today (option 1: no change for floor roles)', () => {
    const shared = ALL_KEYS.filter((k) => !isDeviceLocalKey(k) && k !== 'language' && !MONEY_KEYS.includes(k))
    for (const role of FLOOR_ROLES) {
      for (const key of shared) expect(FLOOR_READ_ALLOWLIST[role]).toContain(key)
    }
  })

  it('a floor role still sees this device copy of a key it may read, when the database has no row', () => {
    const allowed = FLOOR_READ_ALLOWLIST.Warehouse.find(
      (k) => k in SETTING_SPECS && !isDeviceLocalKey(k as SettingKey) && localValueFor(k as SettingKey) !== null,
    ) as SettingKey | undefined
    expect(allowed).toBeDefined()
    if (!allowed) return
    const value = localValueFor(allowed)
    writeSettings({ [allowed]: value } as Partial<SettingsRecord>)

    setSettingsReadRole('Warehouse')
    applyRemoteSettings([])
    expect(getSetting(allowed)).toBe(value)
  })
})

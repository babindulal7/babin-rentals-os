// @vitest-environment jsdom
/* RULING 2026-12-04 (R-12-04-C, revised after review): the Settings lists each role does not see, the money rule on
   a device (Law 6), and the reporting of stored values that no longer validate. */
import { describe, it, expect, beforeEach, vi } from 'vitest'

const monitoring = vi.hoisted(() => ({ captureError: vi.fn() }))
vi.mock('../monitoring', () => ({ captureError: monitoring.captureError }))

import {
  SETTINGS_DEFAULTS,
  applyRemoteSettings,
  clearRemoteSettings,
  formatHideList,
  getSetting,
  hiddenFromScreen,
  resetSettings,
  setSettingsReadRole,
  validateSetting,
  writeSettings,
} from '../settingsStore'

beforeEach(() => {
  resetSettings()
  clearRemoteSettings()
  setSettingsReadRole(null)
  monitoring.captureError.mockReset()
})

describe('money on a device (Law 6)', () => {
  it('a money-blind role never takes a money setting from this device', () => {
    writeSettings({ vatRatePercent: 15 })
    setSettingsReadRole('Warehouse')
    expect(getSetting('vatRatePercent')).toBe(SETTINGS_DEFAULTS.vatRatePercent)
    setSettingsReadRole('Technician')
    expect(getSetting('vatRatePercent')).toBe(SETTINGS_DEFAULTS.vatRatePercent)
    setSettingsReadRole('Driver')
    expect(getSetting('vatRatePercent')).toBe(SETTINGS_DEFAULTS.vatRatePercent)
  })

  it('a money-visible role keeps its device copy until the database answers, as before', () => {
    writeSettings({ vatRatePercent: 15 })
    setSettingsReadRole('Manager')
    expect(getSetting('vatRatePercent')).toBe(15)
  })
})

describe('shared values between users', () => {
  it('a different signed-in user never inherits the previous user\'s database values', () => {
    setSettingsReadRole('Owner')
    applyRemoteSettings([{ key: 'organisationName', value: 'Owner-only value', scope: 'org', location_id: null }])
    expect(getSetting('organisationName')).toBe('Owner-only value')
    setSettingsReadRole('Accounts')
    expect(getSetting('organisationName')).not.toBe('Owner-only value')
  })

  it('a database value is shown as the database sent it, for every role', () => {
    setSettingsReadRole('Admin')
    applyRemoteSettings([{ key: 'organisationName', value: 'Babin Rentals Ltd', scope: 'org', location_id: null }])
    expect(getSetting('organisationName')).toBe('Babin Rentals Ltd')
  })

  it('a stored value that no longer validates is reported, and the default applies', () => {
    applyRemoteSettings([{ key: 'managerApprovalRouting', value: 'renamed_option', scope: 'org', location_id: null }])
    expect(getSetting('managerApprovalRouting')).toBe(SETTINGS_DEFAULTS.managerApprovalRouting)
    expect(monitoring.captureError).toHaveBeenCalledTimes(1)
  })
})

describe('the Settings lists each role does not see (R-12-04-C)', () => {
  it('the Owner and roles without a list hide nothing', () => {
    expect(hiddenFromScreen('Owner').size).toBe(0)
    expect(hiddenFromScreen('Warehouse').size).toBe(0)
    expect(hiddenFromScreen(null).size).toBe(0)
  })

  it('a list names the settings to hide', () => {
    writeSettings({ hiddenFromAccounts: 'ownerWhatsappNumber,vatNumber' })
    expect([...hiddenFromScreen('Accounts')].sort()).toEqual(['ownerWhatsappNumber', 'vatNumber'])
  })

  it('a list that names any setting that cannot be hidden is refused as a whole, not saved in part', () => {
    expect(() => writeSettings({ hiddenFromAccounts: 'ownerWhatsappNumber,vatRatePercent,not_a_key' })).toThrow(
      /Not a setting that can be hidden/,
    )
    expect(hiddenFromScreen('Accounts').size).toBe(0)
  })

  it('an empty list hides nothing', () => {
    writeSettings({ hiddenFromManager: '' })
    expect(hiddenFromScreen('Manager').size).toBe(0)
  })

  it('a list may not name a money setting, a device-local setting or another list', () => {
    expect(validateSetting('hiddenFromAdmin', 'vatRatePercent')).toMatch(/Not a setting that can be hidden/)
    expect(validateSetting('hiddenFromAdmin', 'density')).toMatch(/Not a setting that can be hidden/)
    expect(validateSetting('hiddenFromAdmin', 'hiddenFromManager')).toMatch(/Not a setting that can be hidden/)
    expect(validateSetting('hiddenFromAdmin', 'businessPhone,vatNumber')).toBeNull()
  })

  it('formatHideList sorts and removes repeats', () => {
    expect(formatHideList(['vatNumber', 'businessPhone', 'vatNumber'] as never)).toBe('businessPhone,vatNumber')
  })
})

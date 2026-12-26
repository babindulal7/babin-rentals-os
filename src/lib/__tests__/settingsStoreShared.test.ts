// @vitest-environment jsdom
/** G1 (0158): shared settings overlay the device's own copy; device-local keys never leave the device. */
import { describe, it, expect, beforeEach } from 'vitest'
import {
  writeSettings,
  getSetting,
  getSettingForLocation,
  applyRemoteSettings,
  clearRemoteSettings,
  resetSettings,
  isDeviceLocalKey,
  getSettingRevision,
  noteSettingRevision,
} from '../settingsStore'

beforeEach(() => {
  resetSettings()
  clearRemoteSettings()
})

describe('shared settings overlay', () => {
  it('a database value beats this device\'s old local copy', () => {
    writeSettings({ operationalDayStart: '07:00' })
    applyRemoteSettings([{ key: 'operationalDayStart', value: '05:30', scope: 'org', location_id: null }])
    expect(getSetting('operationalDayStart')).toBe('05:30')
  })

  it('a key the database has no row for keeps the local value — nothing reverts on rollout', () => {
    writeSettings({ vatRatePercent: 10 })
    applyRemoteSettings([{ key: 'operationalDayStart', value: '05:30', scope: 'org', location_id: null }])
    expect(getSetting('vatRatePercent')).toBe(10)
  })

  it('coerces numbers and drops values that no longer validate', () => {
    applyRemoteSettings([
      { key: 'vatRatePercent', value: '15', scope: 'org', location_id: null },
      { key: 'paymentTermsDays', value: 'abc', scope: 'org', location_id: null },
    ])
    expect(getSetting('vatRatePercent')).toBe(15)
    expect(typeof getSetting('paymentTermsDays')).toBe('number')
  })

  it('device-local keys ignore the database', () => {
    expect(isDeviceLocalKey('density')).toBe(true)
    applyRemoteSettings([{ key: 'density', value: 'Compact', scope: 'org', location_id: null }])
    expect(getSetting('density')).not.toBe('Compact')
  })

  it('resolves location → org → default', () => {
    expect(getSettingForLocation('operationalDayStart', 'loc-1')).toBe('06:00')
    applyRemoteSettings([
      { key: 'operationalDayStart', value: '05:00', scope: 'org', location_id: null },
      { key: 'operationalDayStart', value: '07:00', scope: 'location', location_id: 'loc-1' },
    ])
    expect(getSettingForLocation('operationalDayStart', 'loc-1')).toBe('07:00')
    expect(getSettingForLocation('operationalDayStart', 'loc-2')).toBe('05:00')
    expect(getSettingForLocation('operationalDayStart', null)).toBe('05:00')
  })
})

// CFG-01 F-5: for a key the database reads itself, an answered database with no
// row means the server default — the device's old local copy must not win, or
// the screen prices or gates under a value the server does not use.
describe('server-read keys follow the server default once hydrated', () => {
  it('an old local rental-day start is ignored after the database answers', () => {
    writeSettings({ operationalDayStart: '07:00' })
    expect(getSetting('operationalDayStart')).toBe('07:00') // offline: local copy still used
    applyRemoteSettings([])
    expect(getSetting('operationalDayStart')).toBe('06:00')
  })

  it('approval routing defaults to standard (off) when the database has no row', () => {
    writeSettings({ managerApprovalsToOwner: 'false' })
    applyRemoteSettings([])
    expect(getSetting('managerApprovalsToOwner')).toBe('false')
  })

  it('reads a boolean database value as its select option', () => {
    applyRemoteSettings([{ key: 'managerApprovalsToOwner', value: false, scope: 'org', location_id: null }])
    expect(getSetting('managerApprovalsToOwner')).toBe('false')
  })

  it('other shared keys keep the G1 rollout rule', () => {
    writeSettings({ vatRatePercent: 10 })
    applyRemoteSettings([])
    expect(getSetting('vatRatePercent')).toBe(10)
  })
})

// CFG-03 (0297): the store remembers each row's revision so a save can say what it replaces.
describe('setting revisions', () => {
  it('knows a revision only when the database supplied revisions', () => {
    applyRemoteSettings([{ key: 'organisationName', value: 'Babin', scope: 'org', location_id: null, revision: 4 }])
    expect(getSettingRevision('organisationName')).toBeUndefined()

    applyRemoteSettings([{ key: 'organisationName', value: 'Babin', scope: 'org', location_id: null, revision: 4 }], { revisions: true })
    expect(getSettingRevision('organisationName')).toBe(4)
    expect(getSettingRevision('vatRatePercent')).toBe(0) // no row yet: the first save expects 0
  })

  it('moves to the revision the database returns after a save', () => {
    applyRemoteSettings([{ key: 'organisationName', value: 'Babin', scope: 'org', location_id: null, revision: 4 }], { revisions: true })
    noteSettingRevision('organisationName', 5)
    expect(getSettingRevision('organisationName')).toBe(5)
    clearRemoteSettings()
    expect(getSettingRevision('organisationName')).toBeUndefined()
  })
})

/**
 * CFG-02 — the registry metadata is checked against its real sources, so it can
 * only describe what the code and the database actually do.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SETTING_SPECS,
  SERVER_READ_KEYS,
  isDeviceLocalKey,
  isUserPreferenceKey,
  type SettingKey,
} from '../settingsStore'
import { SETTING_HELPERS, SETTING_META, inactiveSettingKeys } from '../settingsRegistry'

const ROOT = process.cwd()
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const keys = Object.keys(SETTING_SPECS) as SettingKey[]

/** The body of the LAST migration (in apply order) that defines `name`. */
function latestSqlFunction(name: string): string {
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  let body = ''
  for (const f of files) {
    const sql = readFileSync(join(MIGRATIONS, f), 'utf8')
    const at = sql.search(new RegExp(`create or replace function (public\\.)?${name}\\(`))
    if (at >= 0) body = sql.slice(at, sql.indexOf('$$;', at))
  }
  return body
}
const quoted = (sql: string) => new Set([...sql.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map((m) => m[1]))

describe('settings registry metadata', () => {
  it('describes every registry key and nothing else', () => {
    expect(Object.keys(SETTING_META).sort()).toEqual([...keys].sort())
  })

  it('money flags match settings_is_money_key() in the database', () => {
    const sqlMoney = quoted(latestSqlFunction('settings_is_money_key'))
    expect(sqlMoney.size).toBeGreaterThan(0)
    for (const k of keys) expect(SETTING_META[k].money, k).toBe(sqlMoney.has(k))
  })

  it('per-branch scope matches settings_location_overridable() in the database', () => {
    const sqlOverridable = quoted(latestSqlFunction('settings_location_overridable'))
    for (const k of keys) expect(SETTING_META[k].scope === 'org+location', k).toBe(sqlOverridable.has(k))
  })

  it('device and user scopes match the store', () => {
    for (const k of keys) {
      expect(SETTING_META[k].scope === 'device', k).toBe(isDeviceLocalKey(k))
      expect(SETTING_META[k].scope === 'user', k).toBe(isUserPreferenceKey(k))
    }
  })

  it('server-read flags match SERVER_READ_KEYS and a migration that reads the key', () => {
    const all = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).map((f) => readFileSync(join(MIGRATIONS, f), 'utf8')).join('\n')
    for (const k of keys) {
      expect(SETTING_META[k].serverRead, k).toBe(SERVER_READ_KEYS.includes(k))
      if (SETTING_META[k].serverRead) expect(all, `${k} is not read by any migration`).toMatch(new RegExp(`key\\s*=\\s*'${k}'`))
    }
  })

  it('every listed consumer exists and names the key or its helper', () => {
    for (const k of keys) {
      const helper = SETTING_HELPERS[k]
      for (const rel of SETTING_META[k].consumers) {
        const file = join(ROOT, 'src', rel)
        expect(existsSync(file), `${k}: ${rel} does not exist`).toBe(true)
        const src = readFileSync(file, 'utf8')
        const names = new RegExp(`\\b${k}\\b`).test(src) || (helper !== undefined && new RegExp(`\\b${helper}\\(`).test(src))
        expect(names, `${k}: ${rel} does not read it`).toBe(true)
      }
    }
  })

  it('records exactly the nine settings that are stored but not active (audit §4.1, CFG-D6)', () => {
    expect(inactiveSettingKeys().sort()).toEqual(
      [
        'crewCoordinationFeeRupees', 'dateFormat', 'decimalPlaces', 'evidenceRetentionDays',
        'latePaymentPercentPerMonth', 'packingPhotosRequired', 'packingTreeGrouping', 'passwordPolicy', 'paymentTermsDays',
      ].sort(),
    )
  })
})

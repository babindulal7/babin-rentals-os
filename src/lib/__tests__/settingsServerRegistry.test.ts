/**
 * CFG-01 F-1 — "one source, two mirrors". The database allowlist written by
 * 0293 (`settings_registry_key`) must hold exactly the registry's shared keys:
 * a key missing there makes Save fail for the owner; an extra key lets a direct
 * RPC call store a value no screen validates.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SETTING_SPECS, isDeviceLocalKey, isUserPreferenceKey, type SettingKey } from '../settingsStore'

// RULING 2026-12-22 R-1222.15: read the NEWEST migration that redefines the allowlist (0342 added
// crewPayoutTdsPercentStaff), not only 0293, so a later redefinition is what gets checked.
const migrationsDir = join(process.cwd(), 'supabase', 'migrations')
const newestAllowlist = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .filter((f) => readFileSync(join(migrationsDir, f), 'utf8').includes('create or replace function public.settings_registry_key'))
  .pop()!
const sql = readFileSync(join(migrationsDir, newestAllowlist), 'utf8')
const body = sql.slice(sql.indexOf('create or replace function public.settings_registry_key'), sql.indexOf('comment on function public.settings_registry_key'))
const sqlKeys = new Set([...body.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map((m) => m[1]))

const sharedKeys = (Object.keys(SETTING_SPECS) as SettingKey[]).filter((k) => !isDeviceLocalKey(k) && !isUserPreferenceKey(k))

describe('server settings allowlist mirrors the registry', () => {
  it('lists every shared registry key', () => {
    for (const k of sharedKeys) expect(sqlKeys.has(k), `${k} missing from ${newestAllowlist}`).toBe(true)
  })
  it('lists no key the registry does not know', () => {
    for (const k of sqlKeys) expect(sharedKeys.includes(k as SettingKey), `${k} is not a shared registry key`).toBe(true)
  })
  it('boolean-wired keys are validated as JSON booleans on the server', () => {
    for (const k of sharedKeys.filter((key) => SETTING_SPECS[key].wire === 'boolean')) {
      expect(sql).toContain(`if p_key = '${k}' then\n    if v_type <> 'boolean'`)
    }
  })
})

describe('newest allowlist migration', () => {
  it('is the 0342 staff-rate redefinition (R-1222.15)', () => {
    expect(newestAllowlist).toBe('0342_settings_crew_tds_staff_rate.sql')
    expect(sql).toContain("p_key in ('crewPayoutTdsPercent', 'crewPayoutTdsPercentStaff')")
  })
})

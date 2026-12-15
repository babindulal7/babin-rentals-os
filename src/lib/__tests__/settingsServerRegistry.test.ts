/**
 * CFG-01 F-1 — "one source, two mirrors". The database allowlist written by
 * 0293 (`settings_registry_key`) must hold exactly the registry's shared keys:
 * a key missing there makes Save fail for the owner; an extra key lets a direct
 * RPC call store a value no screen validates.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SETTING_SPECS, isDeviceLocalKey, isUserPreferenceKey, type SettingKey } from '../settingsStore'

const sql = readFileSync(join(process.cwd(), 'supabase', 'migrations', '0293_settings_server_contract.sql'), 'utf8')
const body = sql.slice(sql.indexOf('create or replace function public.settings_registry_key'), sql.indexOf('comment on function public.settings_registry_key'))
const sqlKeys = new Set([...body.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map((m) => m[1]))

const sharedKeys = (Object.keys(SETTING_SPECS) as SettingKey[]).filter((k) => !isDeviceLocalKey(k) && !isUserPreferenceKey(k))

describe('server settings allowlist mirrors the registry', () => {
  it('lists every shared registry key', () => {
    for (const k of sharedKeys) expect(sqlKeys.has(k), `${k} missing from 0293`).toBe(true)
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

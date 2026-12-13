import { newClientUuid, supabase } from './supabase'
import { captureError } from './monitoring'
import {
  SETTING_SPECS,
  SETTINGS_DEFAULTS,
  applyRemoteSettingPatch,
  applyRemoteSettings,
  getSetting,
  getSettingRevision,
  noteSettingRevision,
  isDeviceLocalKey,
  isUserPreferenceKey,
  writeSettings,
  validateSetting,
  type RemoteSettingRow,
  type SettingKey,
  type SettingValue,
  type SettingsRecord,
} from './settingsStore'
import { saveUserLanguage } from './languagePreferences'

/**
 * Database side of the settings store (0158, G1). Kept apart from `settingsStore.ts` so the many modules
 * and tests that only READ a setting never import the Supabase client.
 *
 * RULING 2026-10-07: reads are best-effort — if the network is down the device keeps the last values it
 * had and its old local copy. Writes are NOT best-effort: a failed or refused `set_setting` throws, so the
 * screen never shows "saved" for a value no other device will see (P3).
 */
export async function hydrateSharedSettings(): Promise<void> {
  /* CFG-03: read row revisions too (0296). A database without 0296 refuses the
     column; read the old shape then, and saves send no revision — exactly the
     behaviour before 0296, so nothing breaks while the migration waits. */
  const withRevision = await supabase.from('settings').select('key, value, scope, location_id, revision')
  if (!withRevision.error) {
    applyRemoteSettings((withRevision.data ?? []) as unknown as RemoteSettingRow[], { revisions: true })
    return
  }
  const missingColumn =
    (withRevision.error as { code?: string }).code === '42703' || /revision/i.test(withRevision.error.message ?? '')
  if (!missingColumn) {
    captureError(withRevision.error, { where: 'settingsSync.hydrate' })
    return
  }
  const { data, error } = await supabase.from('settings').select('key, value, scope, location_id')
  if (error) {
    captureError(error, { where: 'settingsSync.hydrate' })
    return
  }
  applyRemoteSettings((data ?? []) as unknown as RemoteSettingRow[])
}

/**
 * Someone else saved this setting after this screen read it (0296). The save
 * was refused rather than overwriting their change; the values have been
 * re-read, so the screen can show the current value.
 */
// RULING 2026-12-13 (engineering E-7): a stale save is refused by the server and surfaced here, never retried over the newer value.
export class SettingsConflictError extends Error {
  readonly key: SettingKey
  constructor(key: SettingKey, message: string) {
    super(message)
    this.name = 'SettingsConflictError'
    this.key = key
  }
}

export interface SaveSettingsOptions {
  /** Why the change is made. Recorded in the settings history (0296). Optional. */
  reason?: string
}

async function setShared(key: SettingKey, value: SettingValue, options: SaveSettingsOptions = {}): Promise<void> {
  const expected = getSettingRevision(key)
  const reason = options.reason?.trim()
  const { data, error } = await supabase.rpc('set_setting', {
    p_client_uuid: newClientUuid(),
    p_key: key,
    // A boolean-wired key is stored as a JSON boolean, never the string "true".
    p_value: SETTING_SPECS[key].wire === 'boolean' ? value === 'true' : value,
    p_scope: 'org',
    p_location_id: null,
    // CFG-03 (0296): sent only when the database gave us revisions, so a
    // database without 0296 never sees parameters it does not have.
    ...(expected !== undefined ? { p_expected_revision: expected } : {}),
    ...(expected !== undefined && reason ? { p_reason: reason } : {}),
  })
  if (error) {
    const message = error.message.replace(/^GATE:[^|]*\|/, '')
    if (/gate\.settings\.stale/.test(error.message)) {
      await hydrateSharedSettings()
      throw new SettingsConflictError(key, message)
    }
    throw new Error(message)
  }
  const row = Array.isArray(data) ? (data[0] as { setting_revision?: number } | undefined) : undefined
  noteSettingRevision(key, row?.setting_revision)
}

/** Saves a patch: shared keys go to the database, device-local keys stay on this device. */
export async function saveSettings(patch: Partial<SettingsRecord>, options: SaveSettingsOptions = {}): Promise<void> {
  if (patch.language !== undefined) {
    const problem = validateSetting('language', patch.language)
    if (problem) throw new Error(problem)
    await saveUserLanguage(patch.language === 'नेपाली' ? 'ne' : 'en')
  }
  const shared: Partial<SettingsRecord> = {}
  const local: Partial<SettingsRecord> = {}
  for (const [k, v] of Object.entries(patch) as Array<[SettingKey, SettingValue]>) {
    if (isUserPreferenceKey(k)) continue
    ;(isDeviceLocalKey(k) ? local : shared)[k] = v
  }
  if (Object.keys(local).length) writeSettings(local)
  for (const [k, v] of Object.entries(shared) as Array<[SettingKey, SettingValue]>) {
    await setShared(k, v, options)
    applyRemoteSettingPatch({ [k]: v })
  }
}

/** "Reset to defaults": writes each differing shared value back to its default — history keeps the old one. */
export async function resetSharedSettings(): Promise<void> {
  const back: Partial<SettingsRecord> = {}
  for (const k of Object.keys(SETTING_SPECS) as SettingKey[]) {
    if (!isDeviceLocalKey(k) && !isUserPreferenceKey(k) && getSetting(k) !== SETTINGS_DEFAULTS[k]) back[k] = SETTINGS_DEFAULTS[k]
  }
  await saveSettings(back)
}

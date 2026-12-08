import { useEffect, useMemo, useReducer, useState } from 'react'
import { useToast } from '../../../components/ui/Toast'
import {
  HIDE_LIST_KEY,
  MONEY_SETTING_KEYS,
  formatHideList,
  hiddenFromScreen,
  isDeviceLocalKey,
  isUserPreferenceKey,
  subscribeSettings,
  type SettingKey,
  type SettingsRecord,
  type SettingsScreenRole,
} from '../../../lib/settingsStore'
import { saveSettings } from '../../../lib/settingsSync'
import { FINANCIAL_SECTIONS } from './Financial'
import { ORGANISATION_SECTIONS } from './Organisation'
import { SYSTEM_SECTIONS } from './System'
import type { Section } from './shared'

/*
 * RULING 2026-12-04 (R-12-04-C, owner 8 Dec 2026; revised after review): the Owner decides which settings each role
 * does not see on its Settings screen. Hiding a setting changes that screen and nothing else: every device keeps
 * using the Owner's value, so the app's behaviour, documents and messages do not change. Who may read a setting in
 * the database is not changed here (open decision O-35).
 */

/** The roles that open Settings and can therefore be given a list. Floor roles do not open Settings (R-12-04-A). */
export const SETTINGS_SCREEN_ROLE_ORDER: readonly SettingsScreenRole[] = ['Admin', 'Manager', 'Coordinator', 'Accounts']

/**
 * The settings a list can hide: every non-money setting a Settings screen shows, once each. The first label
 * wins when two screens show the same key. Money settings are fixed by law (Law 6); device-local and user-preference
 * settings never reach the database. Manager-level approvals have their own card, so their row is added here.
 */
export function hideableRows(
  sections: readonly Section[] = [...ORGANISATION_SECTIONS, ...SYSTEM_SECTIONS, ...FINANCIAL_SECTIONS],
): Array<{ key: SettingKey; label: string }> {
  const rows = new Map<SettingKey, string>()
  for (const section of sections) {
    for (const field of section.fields) {
      const key = field.settingKey
      if (!key || MONEY_SETTING_KEYS.includes(key) || isDeviceLocalKey(key) || isUserPreferenceKey(key)) continue
      if (!rows.has(key)) rows.set(key, field.label)
    }
  }
  if (!rows.has('managerApprovalRouting')) rows.set('managerApprovalRouting', 'Manager-Level Approvals Routing')
  return [...rows].map(([key, label]) => ({ key, label }))
}

export function StaffSettingsAccessCard() {
  const rows = useMemo(() => hideableRows(), [])
  const { showSuccessToast } = useToast()
  // Re-render whenever the stored settings change, so the boxes always show what was saved.
  const [, refresh] = useReducer((n: number) => n + 1, 0)
  useEffect(() => subscribeSettings(() => refresh()), [])
  // One save per role at a time: a second change to the same list would otherwise overwrite the first.
  const [busyRoles, setBusyRoles] = useState<ReadonlySet<SettingsScreenRole>>(() => new Set())
  const [failure, setFailure] = useState<string | null>(null)

  const hiddenBy = Object.fromEntries(
    SETTINGS_SCREEN_ROLE_ORDER.map((role) => [role, hiddenFromScreen(role)]),
  ) as Record<SettingsScreenRole, ReadonlySet<SettingKey>>

  async function toggle(role: SettingsScreenRole, key: SettingKey, label: string): Promise<void> {
    if (busyRoles.has(role)) return
    const next = new Set(hiddenBy[role])
    const nowHidden = !next.has(key)
    if (nowHidden) next.add(key)
    else next.delete(key)
    setBusyRoles((prev) => new Set(prev).add(role))
    setFailure(null)
    try {
      await saveSettings({ [HIDE_LIST_KEY[role]]: formatHideList(next) } as Partial<SettingsRecord>)
      showSuccessToast(`${label} is ${nowHidden ? 'hidden from' : 'shown to'} ${role} on its Settings screen.`)
    } catch (e) {
      setFailure(`${label} for ${role} was not changed: ${e instanceof Error ? e.message : 'the change could not be saved.'}`)
    } finally {
      setBusyRoles((prev) => {
        const after = new Set(prev)
        after.delete(role)
        return after
      })
    }
  }

  return (
    <section className="card" aria-labelledby="staff-settings-access-heading">
      <h3 id="staff-settings-access-heading">Settings each role does not see</h3>
      <p>
        Choose the settings each role does not see on its Settings screen. Hiding a setting changes only that screen.
        Every device keeps using your value, so the app&apos;s behaviour, its documents and its messages do not change.
        Money settings are not listed: the law fixes them (Law 6). Warehouse, Technician and Driver do not open
        Settings, so they have no column.
      </p>
      {failure ? <p role="alert">{failure}</p> : null}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ fontSize: 12, borderCollapse: 'collapse' }}>
          <caption>Settings by role. Each box shows or hides one setting on that role&apos;s Settings screen.</caption>
          <thead>
            <tr>
              <th scope="col" style={{ textAlign: 'left', padding: '4px 6px 4px 0' }}>Setting</th>
              {SETTINGS_SCREEN_ROLE_ORDER.map((role) => (
                <th key={role} scope="col" style={{ padding: '4px 2px' }}>
                  {role}
                  {busyRoles.has(role) ? <span> (saving…)</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row" style={{ position: 'sticky', left: 0, background: 'var(--card, #ffffff)', textAlign: 'left', padding: '4px 6px 4px 0', fontWeight: 600 }}>
                  {label}
                </th>
                {SETTINGS_SCREEN_ROLE_ORDER.map((role) => {
                  const shown = !hiddenBy[role].has(key)
                  const busy = busyRoles.has(role)
                  return (
                    <td key={role} style={{ textAlign: 'center', padding: '4px 2px' }}>
                      <label style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                        <input
                          type="checkbox"
                          checked={shown}
                          aria-busy={busy}
                          aria-disabled={busy}
                          aria-label={`${label}, ${role}: ${shown ? 'shown' : 'hidden'}`}
                          onChange={() => {
                            void toggle(role, key, label)
                          }}
                        />
                        <span>{shown ? 'Shown' : 'Hidden'}</span>
                      </label>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

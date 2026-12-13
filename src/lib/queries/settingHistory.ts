import { supabase } from '../supabase'
import { castRows } from './queryTypes'
import type { SettingKey } from '../settingsStore'

/**
 * # One setting's change history — CFG-03
 *
 * Reads `settings_history` (0158, append-only; `reason` and `revision` from
 * 0296). RLS decides who sees what: Owner, Admin and Manager, and money keys
 * only for money-visible roles. The screen shows the link to the Owner only
 * (`canManageSettings`), which is stricter than the policy (B-1).
 *
 * Before 0296 is applied the `reason` column does not exist; the read falls
 * back to the older columns so the history still shows.
 */
export interface SettingChange {
  id: string
  oldValue: unknown
  newValue: unknown
  changedBy: string
  changedAt: string
  reason: string | null
}

interface Row {
  id: string
  old_value: unknown
  new_value: unknown
  changed_by: string | null
  changed_at: string
  reason?: string | null
}

const BASE = 'id, old_value, new_value, changed_by, changed_at'

export async function readSettingHistory(key: SettingKey, limit = 10): Promise<SettingChange[]> {
  const query = (cols: string) =>
    supabase.from('settings_history').select(cols).eq('key', key).eq('scope', 'org').order('changed_at', { ascending: false }).limit(limit)

  let res = await query(`${BASE}, reason`)
  if (res.error && ((res.error as { code?: string }).code === '42703' || /reason/i.test(res.error.message ?? ''))) {
    res = await query(BASE)
  }
  if (res.error) throw new Error(`Could not read this setting's history: ${res.error.message}`)

  const rows = castRows<Row>(res.data)
  const ids = [...new Set(rows.map((r) => r.changed_by).filter((v): v is string => !!v))]
  const names = new Map<string, string>()
  if (ids.length > 0) {
    /* Names are a courtesy: if this read is refused the history still shows. */
    const u = await supabase.from('users').select('id, full_name').in('id', ids)
    if (!u.error) {
      for (const n of castRows<{ id: string; full_name: string | null }>(u.data)) {
        if (n.full_name) names.set(n.id, n.full_name)
      }
    }
  }

  return rows.map((r) => ({
    id: r.id,
    oldValue: r.old_value,
    newValue: r.new_value,
    changedBy: (r.changed_by && names.get(r.changed_by)) || (r.changed_by ? 'A staff member' : 'System'),
    changedAt: r.changed_at,
    reason: r.reason ?? null,
  }))
}

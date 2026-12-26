import { useCallback, useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { IS_MOCK } from '../../../lib/supabase'
import { canSwitchPermissions } from '../../../lib/rbac'
import { SWITCHABLE_ACTIONS, SWITCHABLE_ROLES, type SwitchRow, type SwitchableAction } from '../../../lib/permissionSwitches'
import { fetchPermissionSwitches } from '../../../lib/queries/permissionSwitches'
import { fetchStaffDirectory, type StaffDirectoryRow } from '../../../lib/queries/staff'
import { setPermissionSwitch } from '../../../actions/settings/setPermissionSwitch'
import type { SystemRole } from '../../../types/database'

/**
 * RULING 2026-12-22 (R-1222.20): the Owner switches actions off for a role or a person.
 * A switch only removes access. The database enforces it (0355); this card records it.
 */
export function PermissionSwitchesCard() {
  const { user } = useAuth()
  const [target, setTarget] = useState<string>(`role:${SWITCHABLE_ROLES[0]}`)
  const [rows, setRows] = useState<SwitchRow[] | null>(null)
  const [staff, setStaff] = useState<StaffDirectoryRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<SwitchableAction | null>(null)
  const allowed = !IS_MOCK && !!user && canSwitchPermissions(user.role)

  const load = useCallback(async () => {
    try {
      setRows(await fetchPermissionSwitches())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the switches.')
    }
  }, [])

  useEffect(() => {
    if (!allowed) return
    void load()
    void fetchStaffDirectory().then(result => {
      if (result.kind === 'ok') {
        setStaff(result.rows.filter(r => r.isActive && SWITCHABLE_ROLES.includes(r.primaryRole)))
      }
    })
  }, [allowed, load])

  if (!allowed || !user) return null

  const [kind, id] = target.split(':')
  const role = kind === 'role' ? (id as SystemRole) : null
  const userId = kind === 'user' ? (id ?? null) : null
  const isOff = (action: SwitchableAction) =>
    !!rows?.some(r => r.action === action && r.off && r.role === role && r.userId === userId)

  const change = async (action: SwitchableAction, off: boolean) => {
    setBusy(action)
    setError(null)
    try {
      await setPermissionSwitch(
        { clientUuid: crypto.randomUUID(), action, role, userId, off },
        { userId: user.id, role: user.role },
      )
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The switch was not saved.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Switch actions off">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)' }}>
        <p style={{ margin: 0, fontSize: 'var(--t-th)', color: 'var(--text2)' }}>
          A switch only removes access. The Owner is never limited.
        </p>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-xs)', fontSize: 'var(--t-th)' }}>
          Who
          <select value={target} onChange={e => setTarget(e.target.value)} style={{ minHeight: 44 }}>
            <optgroup label="Role">
              {SWITCHABLE_ROLES.map(r => <option key={r} value={`role:${r}`}>Everyone who is {r}</option>)}
            </optgroup>
            {staff.length > 0 && (
              <optgroup label="One person">
                {staff.map(s => <option key={s.id} value={`user:${s.id}`}>{s.fullName || s.employeeCode} ({s.primaryRole})</option>)}
              </optgroup>
            )}
          </select>
        </label>
        {SWITCHABLE_ACTIONS.map(a => (
          <label key={a.key} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-sm)', minHeight: 44 }}>
            <input
              type="checkbox"
              checked={!isOff(a.key)}
              disabled={rows === null || busy !== null}
              onChange={e => void change(a.key, !e.target.checked)}
            />
            <span style={{ flex: 1, fontSize: 'var(--t-meta)' }}>{a.label}</span>
            {/* Law 11: the state is a word, not only the tick. */}
            <span style={{ fontSize: 'var(--t-th)', fontWeight: 700 }}>
              {rows === null ? 'Loading' : isOff(a.key) ? 'Switched off' : 'As role allows'}
            </span>
          </label>
        ))}
        {error && <p role="alert" style={{ margin: 0, color: 'var(--danger-text)', fontSize: 'var(--t-th)' }}>{error}</p>}
      </div>
    </Card>
  )
}

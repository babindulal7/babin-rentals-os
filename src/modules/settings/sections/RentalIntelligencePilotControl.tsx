import { useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { canSwitchRentalIntelligencePilot } from '../../../lib/rbac'
import { getSetting, subscribeSettings } from '../../../lib/settingsStore'
import { saveSettings } from '../../../lib/settingsSync'

type PilotValue = 'On' | 'Off'

/**
 * The Rental Intelligence pilot switch (R-1219.23, O-75; R-1219.24, O-74).
 *
 * A standalone control, not a field in the page's Edit mode: Edit mode is Owner-only
 * (canManageSettings), and the switch is Owner and Admin. The value is read from the
 * server only (SERVER_ONLY_KEYS in settingsStore.ts). The screen shows the new value only
 * after set_setting accepts it. The database enforces the role (B26, migration 0297), and
 * a refusal is shown inline, with the picker put back on the server value.
 */
export function RentalIntelligencePilotControl() {
  const { user } = useAuth()
  const allowed = canSwitchRentalIntelligencePilot(user?.role)
  const current = useSyncExternalStore(
    subscribeSettings,
    () => getSetting('rentalIntelligenceEnabled'),
    () => 'Off',
  )
  const value: PilotValue = current === 'On' ? 'On' : 'Off'
  const [selected, setSelected] = useState<PilotValue>(value)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setSelected(value)
  }, [value])

  if (!allowed) return null

  const save = async () => {
    if (saving || selected === value) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await saveSettings({ rentalIntelligenceEnabled: selected })
      setNotice(`Saved. The pilot is ${selected}.`)
    } catch (err: unknown) {
      setSelected(value)
      setError(err instanceof Error ? err.message : 'Could not save the pilot switch.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <label htmlFor="rental-intelligence-pilot">Pilot switch</label>
        <select
          id="rental-intelligence-pilot"
          value={selected}
          disabled={saving}
          onChange={(e) => setSelected(e.target.value === 'On' ? 'On' : 'Off')}
        >
          <option value="Off">Off</option>
          <option value="On">On</option>
        </select>
        <Button onClick={() => void save()} disabled={saving || selected === value}>
          Save pilot switch
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}

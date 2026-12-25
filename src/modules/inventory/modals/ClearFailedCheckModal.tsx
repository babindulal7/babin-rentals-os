import { useRef, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { Input } from '../../../components/ui/Input'
import { useToast } from '../../../components/ui/Toast'
import { useAuth } from '../../../lib/auth'
import { useNetwork } from '../../../lib/network'
import { newClientUuid } from '../../../lib/supabase'
import { clearFailedCheck } from '../../../actions/inventory/clearFailedCheck'

/** RULING 2026-12-23 (R-1223.6, O-111): the Owner, an Admin or a Manager clears a failed check, with a reason. */
export function ClearFailedCheckModal({ unit, failure, onClose, onCleared }: {
  unit: { id: string; assetTag: string }
  failure: string
  onClose: () => void
  onCleared: () => void
}) {
  const { user } = useAuth()
  const online = useNetwork()
  const { showSuccessToast } = useToast()
  const [clientUuid] = useState(newClientUuid)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)

  const submit = async () => {
    if (busy.current || !user) return
    busy.current = true
    setSaving(true)
    setError(null)
    try {
      await clearFailedCheck({ unitId: unit.id, reason, clientUuid }, { userId: user.id, role: user.role, isOnline: online })
      showSuccessToast('Failed check cleared', `${unit.assetTag} can be booked again.`)
      onCleared()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Clear Failed Check: ${unit.assetTag}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={saving}>{saving ? 'Clearing…' : 'Clear Failed Check'}</Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
        <p style={{ margin: 0 }}><strong>Failed because:</strong> {failure}</p>
        <Input label="What was checked or fixed" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        <p style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>Your name, this reason and the old failure stay in the audit log.</p>
        {error && <p role="alert" style={{ margin: 0, color: 'var(--danger-text)' }}>{error}</p>}
      </div>
    </Modal>
  )
}

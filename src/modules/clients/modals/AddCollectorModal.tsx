import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Page'
import { Input } from '../../../components/ui/Input'
import { useAuth } from '../../../lib/auth'
import { useNetwork } from '../../../lib/network'
import { canManageClientCollectors, canViewUnmaskedId } from '../../../lib/rbac'
import { newClientUuid } from '../../../lib/supabase'
import { uploadClientIdentityPhoto } from '../../../lib/clientIdentityStorage'
import { createClientCollector } from '../../../actions/clients/manageCollector'

export interface AddCollectorModalProps {
  isOpen: boolean
  onClose: () => void
  clientId: string
  clientName: string
  bookingId?: string | undefined
  onSuccess: (collector: { id: string; name: string; phone: string; roleTitle: string | null }) => void
}

export function AddCollectorModal({ isOpen, onClose, clientId, clientName, onSuccess }: AddCollectorModalProps) {
  const { user } = useAuth()
  const online = useNetwork()
  const allowed = user !== null && canManageClientCollectors(user.role)
  const canPreview = user !== null && canViewUnmaskedId(user.role)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [roleTitle, setRoleTitle] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const retry = useRef({ record: newClientUuid(), photo: newClientUuid() })
  const scope = useRef(0)
  const errorRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scope.current += 1
    if (!isOpen) return
    setName('')
    setPhone('')
    setRoleTitle('')
    setPhotoFile(null)
    setError(null)
    setSubmitting(false)
    retry.current = { record: newClientUuid(), photo: newClientUuid() }
    return () => { scope.current += 1 }
  }, [isOpen, clientId])

  useEffect(() => {
    if (!photoFile || !canPreview) { setPreview(null); return }
    const url = URL.createObjectURL(photoFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photoFile, canPreview])

  useEffect(() => { if (error) errorRef.current?.focus() }, [error])

  const save = async () => {
    if (submitting) return
    if (!user || !allowed) { setError('Your role cannot manage client collectors.'); return }
    if (!online) { setError('Connect to the internet to save a collector.'); return }
    if (!name.trim()) { setError('Enter the collector’s full name.'); return }
    if (!phone.trim()) { setError('Enter the collector’s phone number.'); return }
    if (!photoFile) { setError('Add a photo of the collector’s ID.'); return }
    const startedFor = scope.current
    setSubmitting(true)
    setError(null)
    try {
      const photo = await uploadClientIdentityPhoto({ file: photoFile, clientId, userId: user.id, clientUuid: retry.current.photo })
      const result = await createClientCollector({ clientId, clientUuid: retry.current.record, name: name.trim(), phone: phone.trim(), roleTitle: roleTitle.trim() || null, evidenceFileId: photo.id }, { userId: user.id, role: user.role })
      if (startedFor !== scope.current) return
      onSuccess({ id: result.collectorId, name: result.name, phone: phone.trim(), roleTitle: roleTitle.trim() || null })
      onClose()
    } catch (err: unknown) {
      if (startedFor === scope.current) setError(err instanceof Error ? err.message : 'The collector could not be saved. Please retry.')
    } finally {
      if (startedFor === scope.current) setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!submitting) onClose() }} title="Add authorized collector" subtitle={clientName}
      footer={<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button variant="primary" onClick={() => void save()} disabled={submitting || !allowed || !online}>{submitting ? 'Adding collector…' : 'Add collector'}</Button>
      </div>}>
      <div style={{ display: 'grid', gap: 16 }}>
        <p style={{ margin: 0, color: 'var(--text2)' }}>Save someone authorized to collect gear for this client. They can be selected at the next handover.</p>
        {!allowed && <p role="status">Your role can view collectors but cannot add them.</p>}
        {!online && <p role="status">Connect to the internet to save. Your selections stay here while this form is open.</p>}
        {error && <div ref={errorRef} tabIndex={-1} role="alert" style={{ color: 'var(--danger-text)' }}>{error}</div>}
        <label htmlFor="collector-name">Full name
          <Input id="collector-name" aria-label="Collector full name" value={name} onChange={(e) => setName(e.target.value)} disabled={submitting || !allowed} />
        </label>
        <label htmlFor="collector-phone">Phone number
          <Input id="collector-phone" aria-label="Collector phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={submitting || !allowed} />
        </label>
        <label htmlFor="collector-role">Role or relation (optional)
          <Input id="collector-role" value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder="e.g. Assistant, AC or driver" disabled={submitting || !allowed} />
        </label>
        <label htmlFor="collector-id-photo">Collector ID photo (required)
          <input id="collector-id-photo" aria-label="Collector ID photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={submitting || !allowed}
            onChange={(e) => { setPhotoFile(e.target.files?.[0] ?? null); retry.current.photo = newClientUuid(); retry.current.record = newClientUuid() }} style={{ display: 'block', minHeight: 44, maxWidth: '100%', paddingTop: 8 }} />
        </label>
        {photoFile && <p role="status" style={{ margin: 0 }}>Photo selected.</p>}
        {preview && <img src={preview} alt="Selected collector ID" style={{ width: '100%', maxWidth: 300, maxHeight: 180, objectFit: 'contain' }} />}
      </div>
    </Modal>
  )
}

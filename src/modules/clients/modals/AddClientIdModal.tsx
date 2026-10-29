import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Page'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { useAuth } from '../../../lib/auth'
import { useNetwork } from '../../../lib/network'
import { canManageClientCollectors, canViewUnmaskedId } from '../../../lib/rbac'
import { newClientUuid } from '../../../lib/supabase'
import { uploadClientIdentityPhoto } from '../../../lib/clientIdentityStorage'
import { recordIdDocument } from '../../../actions/clients/recordIdDocument'
import type { ClientIdDocumentType } from '../../../types/database'

export interface AddClientIdModalProps {
  isOpen: boolean
  onClose: () => void
  clientId: string
  clientName: string
  bookingId?: string | undefined
  onSuccess: (doc: { id: string; idType: ClientIdDocumentType }) => void
}

const ID_TYPE_OPTIONS: Array<{ value: ClientIdDocumentType; label: string }> = [
  { value: 'citizenship_card', label: 'Citizenship card' },
  { value: 'passport', label: 'Passport' },
  { value: 'driving_licence', label: 'Driving licence' },
  { value: 'pan_card', label: 'PAN card' },
  { value: 'voter_id', label: 'Voter ID' },
  { value: 'other', label: 'Other government ID' },
]

export function AddClientIdModal({ isOpen, onClose, clientId, clientName, onSuccess }: AddClientIdModalProps) {
  const { user } = useAuth()
  const online = useNetwork()
  const allowed = user !== null && canManageClientCollectors(user.role)
  const canPreview = user !== null && canViewUnmaskedId(user.role)
  const [idType, setIdType] = useState<ClientIdDocumentType>('citizenship_card')
  const [idNumber, setIdNumber] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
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
    setIdType('citizenship_card')
    setIdNumber('')
    setExpiryDate('')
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
    if (!user || !allowed) { setError('Your role cannot record client identity documents.'); return }
    if (!online) { setError('Connect to the internet to save an ID document.'); return }
    if (!idNumber.trim()) { setError('Enter the document number.'); return }
    if (!photoFile) { setError('Add a photo of the ID document.'); return }
    const startedFor = scope.current
    setSubmitting(true)
    setError(null)
    try {
      const photo = await uploadClientIdentityPhoto({ file: photoFile, clientId, userId: user.id, clientUuid: retry.current.photo })
      const result = await recordIdDocument({
        clientId,
        clientUuid: retry.current.record,
        idType,
        idNumber: idNumber.trim(),
        evidenceFileId: photo.id,
        expiryDate: idType === 'citizenship_card' ? null : expiryDate || null,
      }, { userId: user.id, role: user.role })
      if (startedFor !== scope.current) return
      setIdNumber('')
      setPhotoFile(null)
      onSuccess({ id: result.documentId, idType: result.idType })
      onClose()
    } catch (err: unknown) {
      if (startedFor === scope.current) setError(err instanceof Error ? err.message : 'The ID could not be saved. Please retry.')
    } finally {
      if (startedFor === scope.current) setSubmitting(false)
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={() => { if (!submitting) onClose() }} title="Record client ID" subtitle={clientName}
      footer={<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button variant="primary" onClick={() => void save()} disabled={submitting || !allowed || !online}>{submitting ? 'Saving ID…' : 'Save ID on file'}</Button>
      </div>}>
      <div style={{ display: 'grid', gap: 16 }}>
        <p style={{ margin: 0, color: 'var(--text2)' }}>Record one government ID before handover. It can be reused for later rentals.</p>
        {!allowed && <p role="status">Your role can view this record but cannot add an ID.</p>}
        {!online && <p role="status">Connect to the internet to save. Your selections stay here while this form is open.</p>}
        {error && <div ref={errorRef} tabIndex={-1} role="alert" style={{ color: 'var(--danger-text)' }}>{error}</div>}
        <label htmlFor="client-id-type">Document type
          <Select id="client-id-type" aria-label="Document type" value={idType} onChange={(e) => setIdType(e.target.value as ClientIdDocumentType)} options={ID_TYPE_OPTIONS} disabled={submitting || !allowed} />
        </label>
        <label htmlFor="client-id-number">Document number
          <Input id="client-id-number" aria-label="ID document number" type="password" autoComplete="off" value={idNumber} onChange={(e) => setIdNumber(e.target.value)} disabled={submitting || !allowed} />
        </label>
        {idType === 'citizenship_card' ? <p style={{ margin: 0, color: 'var(--text2)' }}>Citizenship cards have no expiry date.</p> :
          <label htmlFor="client-id-expiry">Expiry date, if shown on the document
            <Input id="client-id-expiry" type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} disabled={submitting || !allowed} />
          </label>}
        <label htmlFor="client-id-photo">ID document photo (required)
          <input id="client-id-photo" aria-label="ID document photo" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={submitting || !allowed}
            onChange={(e) => { setPhotoFile(e.target.files?.[0] ?? null); retry.current.photo = newClientUuid(); retry.current.record = newClientUuid() }} style={{ display: 'block', minHeight: 44, maxWidth: '100%', paddingTop: 8 }} />
        </label>
        {photoFile && <p role="status" style={{ margin: 0 }}>Photo selected.</p>}
        {preview && <img src={preview} alt="Selected ID document" style={{ width: '100%', maxWidth: 300, maxHeight: 180, objectFit: 'contain' }} />}
        <p style={{ margin: 0, color: 'var(--text2)' }}>Saved ID numbers and photos are protected by role permissions.</p>
      </div>
    </Modal>
  )
}

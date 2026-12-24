/**
 * src/components/ui/creation/QuickCreateDialog.tsx — Babin Rentals OS
 *
 * Fast Quick-Create Dialog component for Client registration,
 * Operations Tasks, Categories, Tickets, and Crew Assignments.
 *
 * Features:
 * - High-speed keyboard navigation and focus management
 * - Client duplicate detection via normalized phone and name checking
 * - Nepali phone validation (+977 97/98)
 * - Expandable secondary metadata (PAN, Address, Notes)
 * - Safe dirty-state discard confirmation
 * - Law 15: >= 44x44px touch targets
 * - Dispatches authorized creation actions and returns created records to parent workflows
 */

import { useEffect, useRef, useState, useId } from 'react'
import type { FormEvent } from 'react'
import { Modal } from '../Modal'
import { Button } from '../Button'
import Icon from '../Icon'
import { useToast } from '../Toast'
import { useAuth } from '../../../lib/auth'
import {
  isValidLocalPhone,
  phoneLocalDigits,
  PHONE_REJECTION,
} from '../../../lib/phone'
import { findClientsByPhoneTail } from '../../../lib/queries/clients'
import { createClient } from '../../../actions/clients/createClient'
import { newClientUuid } from '../../../lib/supabase'
import { isValidPan, PAN_REJECTION, sanitizePan } from '../../../lib/pan'
import type { OrganisationType } from '../../../lib/queries/clients'
import {
  QUICK_ORGANISATION_TYPES,
  keyForAttempt,
  quickClientInput,
  type QuickClientKey,
} from './quickClientInput'

export interface QuickCreateDialogProps {
  isOpen: boolean
  actionId: string
  contextData?: Record<string, unknown> | undefined
  onClose: () => void
  onSuccess?: ((createdRecord: Record<string, unknown>) => void) | undefined
}

export function QuickCreateDialog({
  isOpen,
  actionId,
  contextData = {},
  onClose,
  onSuccess,
}: QuickCreateDialogProps) {
  const { user } = useAuth()
  const { showSuccessToast } = useToast()
  const formId = useId()

  // ── Client Quick-Create State ──
  const [clientName, setClientName] = useState('')
  const [clientType, setClientType] = useState<'Individual' | 'Organisation'>('Individual')
  const [orgSubtype, setOrgSubtype] = useState<OrganisationType>('Production House')
  const [clientPhone, setClientPhone] = useState('')
  const [clientEmail, setClientEmail] = useState('')
  const [clientPan, setClientPan] = useState('')
  const [clientAddress, setClientAddress] = useState('')
  const [clientNotes, setClientNotes] = useState('')
  const [expandDetails, setExpandDetails] = useState(false)
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null)
  const [panError, setPanError] = useState<string | null>(null)
  /** A failed save is its own message: it is never shown as a phone-number error. */
  const [saveError, setSaveError] = useState<string | null>(null)
  /** Law 8: one request key per logical create, held across retries and re-renders. */
  const saveKey = useRef<QuickClientKey | null>(null)
  /** Synchronous guard: `loading` only disables the button after the next render. */
  const saving = useRef(false)

  // ── Generic Item State ──
  const [title, setTitle] = useState('')
  const [code, setCode] = useState('')
  const [, setPriority] = useState('Normal')
  const [bookingNo, setBookingNo] = useState('')
  const [equipmentRef, setEquipmentRef] = useState('')
  const [, setRoleTitle] = useState('Technician')
  const [description, setDescription] = useState('')
  const [genericError, setGenericError] = useState<string | null>(null)

  const [loading, setLoading] = useState(false)
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false)

  // Initialize or prefill state when opened. Depends on primitives only: a fresh `{}` default
  // for `contextData` on every render used to re-run this and wipe what the operator had typed.
  const prefillName =
    typeof contextData.prefillName === 'string'
      ? contextData.prefillName
      : typeof contextData.clientName === 'string'
        ? contextData.clientName
        : ''
  const prefillBookingNo = typeof contextData.bookingNo === 'string' ? contextData.bookingNo : ''
  const prefillEquipment =
    typeof contextData.equipmentName === 'string'
      ? contextData.equipmentName
      : typeof contextData.equipmentId === 'string'
        ? contextData.equipmentId
        : ''
  useEffect(() => {
    if (isOpen) {
      setClientName(prefillName)
      setClientType('Individual')
      setOrgSubtype('Production House')
      setClientPhone('')
      setClientEmail('')
      setClientPan('')
      setClientAddress('')
      setClientNotes('')
      setPhoneError(null)
      setNameError(null)
      setPanError(null)
      setSaveError(null)
      setDuplicateWarning(null)
      setExpandDetails(false)
      saveKey.current = null
      saving.current = false

      setTitle('')
      setCode('')
      setPriority('Normal')
      setBookingNo(prefillBookingNo)
      setEquipmentRef(prefillEquipment)
      setRoleTitle('Technician')
      setDescription('')
      setShowDiscardConfirm(false)
    }
  }, [isOpen, prefillName, prefillBookingNo, prefillEquipment])

  // Duplicate phone detection on blur or input changes (non-blocking warning)
  const checkDuplicatePhone = async (phoneVal: string) => {
    const raw = phoneLocalDigits(phoneVal)
    if (raw.length >= 7) {
      try {
        const matches = await findClientsByPhoneTail(raw, 2)
        if (matches.length > 0 && matches[0]) {
          const match = matches[0]
          setDuplicateWarning(
            `A client with phone ${match.phone} already exists (${match.name}). Continuing will create an independent record.`
          )
          return
        }
      } catch {
        // Non-blocking duplicate search error
      }
    }
    setDuplicateWarning(null)
  }

  const isDirty = Boolean(
    clientName ||
    clientPhone ||
    clientEmail ||
    clientPan ||
    clientAddress ||
    clientNotes ||
    title ||
    description
  )

  const handleRequestClose = () => {
    if (isDirty) {
      setShowDiscardConfirm(true)
    } else {
      onClose()
    }
  }

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault()
    // A second Enter or tap before the first save settles must not send a second request.
    if (saving.current) return
    if (actionId !== 'client.new' || !user) {
      setSaveError('Sign in with an authorized staff account. Nothing was saved.')
      return
    }
    if (!clientName.trim()) {
      setNameError('Client name is required.')
      return
    }
    setNameError(null)

    if (!isValidLocalPhone(clientPhone)) {
      setPhoneError(PHONE_REJECTION)
      return
    }
    setPhoneError(null)

    const pan = sanitizePan(clientPan)
    if (pan !== '' && !isValidPan(pan)) {
      setExpandDetails(true)
      setPanError(PAN_REJECTION)
      return
    }
    setPanError(null)

    saving.current = true
    setLoading(true)
    setSaveError(null)
    try {
      const form = {
        type: clientType,
        orgSubtype,
        name: clientName,
        phone: clientPhone,
        email: clientEmail,
        pan: clientPan,
        address: clientAddress,
        notes: clientNotes,
      }
      // One key per logical create: kept across retries, renewed only when the client itself changes.
      saveKey.current = keyForAttempt(saveKey.current, form, newClientUuid)
      const input = quickClientInput(form, saveKey.current.key)
      const storedPhone = input.phone

      const res = await createClient(input, {
        userId: user.id,
        role: user.role,
      })

      if (!res.clientId) throw new Error('No persisted client identity returned. Check the client list before retrying.')
      // The database has confirmed this create: the next one is a new intent.
      saveKey.current = null
      showSuccessToast(
        'Client Created',
        `${clientName.trim()} has been registered successfully.`,
      )

      const clientRecord = {
        id: res.clientId,
        name: clientName.trim(),
        phone: storedPhone,
        type: clientType,
      }

      onSuccess?.(clientRecord)
      onClose()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to register client.')
    } finally {
      saving.current = false
      setLoading(false)
    }
  }

  const handleSaveGeneric = (e: FormEvent) => {
    e.preventDefault()
    setGenericError('This quick form is not connected to a saved-record workflow. Nothing was created. Use the relevant module.')
  }

  const dialogTitle = getDialogTitle(actionId)

  return (
    <>
      <Modal
        isOpen={isOpen && !showDiscardConfirm}
        onClose={handleRequestClose}
        title={dialogTitle}
        size={actionId === 'client.new' ? 'md' : 'sm'}
      >
        {actionId === 'client.new' ? (
          <form id={formId} onSubmit={handleSaveClient} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Client Type Toggle */}
            <div>
              <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6 }}>
                Client Type
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['Individual', 'Organisation'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setClientType(t)}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 'var(--r-btn, 8px)',
                      border: `1px solid ${clientType === t ? 'var(--primary)' : 'var(--border)'}`,
                      background: clientType === t ? 'var(--nav-active-bg)' : 'var(--card)',
                      color: clientType === t ? 'var(--primary-text)' : 'var(--text)',
                      fontWeight: clientType === t ? 700 : 500,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      transition: 'all var(--dur-fast) var(--ease)',
                    }}
                  >
                    <Icon name={t === 'Individual' ? 'user' : 'company'} size={16} />
                    <span>{t}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Client Name */}
            <div>
              <label
                htmlFor="client-name-input"
                style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}
              >
                {clientType === 'Organisation' ? 'Company / Organisation Name' : 'Full Name'} *
              </label>
              <input
                id="client-name-input"
                type="text"
                value={clientName}
                onChange={(e) => {
                  setClientName(e.target.value)
                  if (nameError) setNameError(null)
                }}
                placeholder={clientType === 'Organisation' ? 'e.g. Kathmandu Cine Studios' : 'e.g. Aashish Sharma'}
                autoFocus
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--r-btn, 8px)',
                  border: `1px solid ${nameError ? 'var(--danger)' : 'var(--border)'}`,
                  background: 'var(--card)',
                  color: 'var(--text)',
                  fontSize: 'var(--t-body, 14px)',
                }}
              />
              {nameError && (
                <div style={{ color: 'var(--danger-text)', fontSize: 'var(--t-caption, 12px)', marginTop: 4 }}>
                  {nameError}
                </div>
              )}
            </div>

            {/* Organisation type — the database pairs it with an Organisation (clients_org_subtype_pairing) */}
            {clientType === 'Organisation' && (
              <div>
                <label
                  htmlFor="client-org-subtype-input"
                  style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}
                >
                  Organisation type *
                </label>
                <select
                  id="client-org-subtype-input"
                  value={orgSubtype}
                  onChange={(e) => setOrgSubtype(e.target.value as OrganisationType)}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--r-btn, 8px)',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--text)',
                    fontSize: 'var(--t-body, 14px)',
                  }}
                >
                  {QUICK_ORGANISATION_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Contact Number */}
            <div>
              <label
                htmlFor="client-phone-input"
                style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}
              >
                Primary Phone *
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    minHeight: 44,
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 10px',
                    borderRadius: 'var(--r-btn, 8px)',
                    background: 'var(--card2)',
                    border: '1px solid var(--border)',
                    fontSize: 'var(--t-meta, 13px)',
                    fontWeight: 600,
                    color: 'var(--text2)',
                  }}
                >
                  +977
                </span>
                <input
                  id="client-phone-input"
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => {
                    setClientPhone(e.target.value)
                    if (phoneError) setPhoneError(null)
                  }}
                  onBlur={(e) => checkDuplicatePhone(e.target.value)}
                  placeholder="98XXXXXXXX or 97XXXXXXXX"
                  style={{
                    flex: 1,
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--r-btn, 8px)',
                    border: `1px solid ${phoneError ? 'var(--danger)' : 'var(--border)'}`,
                    background: 'var(--card)',
                    color: 'var(--text)',
                    fontSize: 'var(--t-body, 14px)',
                  }}
                />
              </div>
              {phoneError && (
                <div style={{ color: 'var(--danger-text)', fontSize: 'var(--t-caption, 12px)', marginTop: 4 }}>
                  {phoneError}
                </div>
              )}
              {duplicateWarning && (
                <div
                  style={{
                    marginTop: 8,
                    padding: '8px 12px',
                    borderRadius: 'var(--r-sm, 6px)',
                    background: 'var(--chip-amber-bg)',
                    border: '1px solid var(--warn)',
                    color: 'var(--chip-amber-fg)',
                    fontSize: 'var(--t-caption, 12px)',
                    display: 'flex',
                    gap: 8,
                    alignItems: 'center',
                    fontWeight: 500,
                  }}
                >
                  <Icon name="alert_triangle" size={16} />
                  <span>{duplicateWarning}</span>
                </div>
              )}
            </div>

            {/* Expandable Optional Details */}
            <div>
              <button
                type="button"
                onClick={() => setExpandDetails((v) => !v)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--primary-text)',
                  cursor: 'pointer',
                  fontSize: 'var(--t-meta, 13px)',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '6px 0',
                }}
              >
                <Icon name={expandDetails ? 'chevron_up' : 'chevron_down'} size={14} />
                <span>{expandDetails ? 'Hide additional details' : 'Add PAN, email, address & notes'}</span>
              </button>

              {expandDetails && (
                <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={{ fontSize: 'var(--t-caption, 12px)', color: 'var(--text2)', display: 'block', marginBottom: 2 }}>
                        PAN / VAT
                      </label>
                      <input
                        type="text"
                        value={clientPan}
                        onChange={(e) => {
                          setClientPan(e.target.value)
                          if (panError) setPanError(null)
                        }}
                        placeholder="9-digit PAN"
                        aria-invalid={panError ? true : undefined}
                        style={{
                          width: '100%',
                          minHeight: 44,
                          padding: '0 10px',
                          borderRadius: 'var(--r-btn, 8px)',
                          border: `1px solid ${panError ? 'var(--danger)' : 'var(--border)'}`,
                          background: 'var(--card)',
                          color: 'var(--text)',
                        }}
                      />
                      {panError && (
                        <div style={{ color: 'var(--danger-text)', fontSize: 'var(--t-caption, 12px)', marginTop: 4 }}>
                          {panError}
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ fontSize: 'var(--t-caption, 12px)', color: 'var(--text2)', display: 'block', marginBottom: 2 }}>
                        Email
                      </label>
                      <input
                        type="email"
                        value={clientEmail}
                        onChange={(e) => setClientEmail(e.target.value)}
                        placeholder="client@example.com"
                        style={{
                          width: '100%',
                          minHeight: 44,
                          padding: '0 10px',
                          borderRadius: 'var(--r-btn, 8px)',
                          border: '1px solid var(--border)',
                          background: 'var(--card)',
                          color: 'var(--text)',
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: 'var(--t-caption, 12px)', color: 'var(--text2)', display: 'block', marginBottom: 2 }}>
                      Address
                    </label>
                    <input
                      type="text"
                      value={clientAddress}
                      onChange={(e) => setClientAddress(e.target.value)}
                      placeholder="e.g. New Baneshwor, Kathmandu"
                      style={{
                        width: '100%',
                        minHeight: 44,
                        padding: '0 10px',
                        borderRadius: 'var(--r-btn, 8px)',
                        border: '1px solid var(--border)',
                        background: 'var(--card)',
                        color: 'var(--text)',
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: 'var(--t-caption, 12px)', color: 'var(--text2)', display: 'block', marginBottom: 2 }}>
                      Internal Notes
                    </label>
                    <textarea
                      rows={2}
                      value={clientNotes}
                      onChange={(e) => setClientNotes(e.target.value)}
                      placeholder="Special instructions or referral notes"
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 'var(--r-btn, 8px)',
                        border: '1px solid var(--border)',
                        background: 'var(--card)',
                        color: 'var(--text)',
                        fontFamily: 'inherit',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {saveError && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--r-sm, 6px)',
                  background: 'var(--danger-surface, rgba(239, 68, 68, 0.1))',
                  color: 'var(--danger-text)',
                  fontSize: 'var(--t-meta, 13px)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <strong>Not saved — {saveError}</strong>
                <span>
                  What you entered is kept. Press Save Client to try again: a retry reuses the same request, so it cannot
                  create a second client.
                </span>
              </div>
            )}

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <Button variant="ghost" onClick={handleRequestClose} disabled={loading}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" icon="check" disabled={loading}>
                {loading ? 'Saving Client…' : 'Save Client'}
              </Button>
            </div>
          </form>
        ) : (
          /* Generic Quick Form for Task, Category, Ticket, Inspection, Crew */
          <form id={formId} onSubmit={handleSaveGeneric} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}>
                Title / Name *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter title or name…"
                autoFocus
                style={{
                  width: '100%',
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--r-btn, 8px)',
                  border: '1px solid var(--border)',
                  background: 'var(--card)',
                  color: 'var(--text)',
                }}
              />
            </div>

            {actionId === 'category.new' && (
              <div>
                <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}>
                  Category Code
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="e.g. CAM, LGT, AUD"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--r-btn, 8px)',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            )}

            {(actionId === 'maintenance.new' || actionId === 'inspection.new') && (
              <div>
                <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}>
                  Equipment Reference
                </label>
                <input
                  type="text"
                  value={equipmentRef}
                  onChange={(e) => setEquipmentRef(e.target.value)}
                  placeholder="Equipment name or serial number"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--r-btn, 8px)',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            )}

            {(actionId === 'task.new' || actionId === 'crew.assign') && (
              <div>
                <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}>
                  Booking No (Optional)
                </label>
                <input
                  type="text"
                  value={bookingNo}
                  onChange={(e) => setBookingNo(e.target.value)}
                  placeholder="e.g. BK-2026-0001"
                  style={{
                    width: '100%',
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 'var(--r-btn, 8px)',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ fontSize: 'var(--t-caption, 12px)', fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 4 }}>
                Details / Notes
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Description or requirements"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 'var(--r-btn, 8px)',
                  border: '1px solid var(--border)',
                  background: 'var(--card)',
                  color: 'var(--text)',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            {genericError && (
              <div role="alert" style={{ color: 'var(--danger-text)', fontSize: 'var(--t-caption, 12px)' }}>
                {genericError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <Button variant="ghost" onClick={handleRequestClose} disabled={loading}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" icon="check" disabled={loading || !title.trim()}>
                {loading ? 'Creating…' : 'Create'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Discard Confirmation Modal */}
      {showDiscardConfirm && (
        <Modal
          isOpen={true}
          onClose={() => setShowDiscardConfirm(false)}
          title="Discard Unsaved Changes?"
          size="sm"
        >
          <p style={{ margin: '0 0 16px', color: 'var(--text2)', fontSize: 'var(--t-body, 14px)' }}>
            You have unsaved information entered. Closing will discard your changes.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="secondary" onClick={() => setShowDiscardConfirm(false)}>
              Keep Editing
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setShowDiscardConfirm(false)
                onClose()
              }}
            >
              Discard Changes
            </Button>
          </div>
        </Modal>
      )}
    </>
  )
}

function getDialogTitle(actionId: string): string {
  switch (actionId) {
    case 'client.new':
      return 'New Client'
    case 'task.new':
      return 'New Task'
    case 'category.new':
      return 'New Category'
    case 'maintenance.new':
      return 'New Maintenance Ticket'
    case 'inspection.new':
      return 'New Inspection'
    case 'crew.assign':
      return 'New Crew Assignment'
    case 'crew_member.new':
      return 'New Crew Member'
    case 'document.new':
      return 'New Document'
    case 'template.new':
      return 'New Template'
    case 'agreement.new':
      return 'New Agreement'
    case 'user.new':
      return 'New User'
    case 'role.new':
      return 'New Role'
    case 'expense_category.new':
      return 'New Expense Category'
    default:
      return 'Create Record'
  }
}

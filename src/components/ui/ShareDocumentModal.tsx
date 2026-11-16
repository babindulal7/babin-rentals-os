/**
 * src/components/ui/ShareDocumentModal.tsx — Babin Rentals OS
 *
 * Shared one-tap document sharing UI (T3-16, W19, W20).
 *
 * Provides four channels on every quote, invoice, receipt, agreement, and
 * booking confirmation:
 * - WhatsApp (PDF via native share sheet when supported, or `wa.me` summary)
 * - Email (via T5-03 `sendEmail`, from `@babinrentals.com`)
 * - Print (A4)
 * - Copy text
 *
 * Law 6: Money-blind roles cannot share priced documents.
 * Law 12: Errors inline and persistent; toasts for successes only.
 */

import { useMemo, useState } from 'react'
import { Modal } from './Modal'
import { Button } from './Button'
import { useToast } from './Toast'
import { useAuth } from '../../lib/auth'
import { canViewMoney } from '../../lib/rbac'
import { formatBookingNo } from '../../lib/format'
import {
  buildDocumentShareSummary,
  copySharedDocumentText,
  documentTypeLabel,
  getShareChannelsAvailability,
  printSharedDocument,
  shareDocumentViaEmail,
  shareDocumentViaWhatsApp,
  type ShareableDocumentInput,
} from '../../lib/shareDocument'

export interface ShareDocumentActionsProps {
  doc: ShareableDocumentInput
  /** Optional lazy PDF generator for native mobile WhatsApp file share. */
  onPreparePdf?: (() => Promise<Uint8Array | undefined>) | undefined
  /** Optional network state override (defaults to `navigator.onLine`). */
  isOnline?: boolean | undefined
  /** When true, highlights Email first (W20 booking confirmation). */
  emailFirst?: boolean | undefined
  onActionDone?: ((channel: 'whatsapp' | 'email' | 'print' | 'copy') => void) | undefined
}

export function ShareDocumentActions({
  doc,
  onPreparePdf,
  isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true,
  emailFirst = doc.docType === 'booking_confirmation',
  onActionDone,
}: ShareDocumentActionsProps) {
  const { user } = useAuth()
  const { showSuccessToast } = useToast()
  const [busyChannel, setBusyChannel] = useState<'whatsapp' | 'email' | null>(null)
  const [inlineError, setInlineError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const role = user?.role
  const allowMoney = role ? canViewMoney(role) : false

  const availability = useMemo(
    () =>
      getShareChannelsAvailability({
        doc,
        role,
        isOnline,
      }),
    [doc, role, isOnline],
  )

  const summaryPreview = useMemo(
    () => (availability.allowed ? buildDocumentShareSummary(doc, allowMoney) : ''),
    [availability.allowed, doc, allowMoney],
  )

  if (!availability.allowed) {
    return (
      <div
        role="alert"
        style={{
          padding: 12,
          borderRadius: 'var(--r-card, 8px)',
          background: 'var(--danger-bg, #fef2f2)',
          border: '1px solid var(--danger-border, #fecaca)',
          color: 'var(--danger, #b91c1c)',
          fontSize: 'var(--t-meta, 13px)',
        }}
      >
        {availability.restrictedReason}
      </div>
    )
  }

  const handleWhatsApp = async () => {
    setInlineError(null)
    setBusyChannel('whatsapp')
    try {
      let pdfBytes = doc.pdfBytes
      if (!pdfBytes && availability.whatsapp.mode === 'file' && onPreparePdf) {
        pdfBytes = await onPreparePdf()
      }
      const outcome = await shareDocumentViaWhatsApp({ doc, role, pdfBytes })
      if (!outcome.ok) {
        setInlineError(outcome.message)
        return
      }
      showSuccessToast('WhatsApp Ready', outcome.message)
      onActionDone?.('whatsapp')
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'WhatsApp share failed.')
    } finally {
      setBusyChannel(null)
    }
  }

  const handleEmail = async () => {
    setInlineError(null)
    setBusyChannel('email')
    try {
      const outcome = await shareDocumentViaEmail({ doc, role })
      if (!outcome.ok) {
        setInlineError(outcome.message)
        return
      }
      showSuccessToast('Email Sent', outcome.message)
      onActionDone?.('email')
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Email could not be sent.')
    } finally {
      setBusyChannel(null)
    }
  }

  const handlePrint = () => {
    setInlineError(null)
    const outcome = printSharedDocument({ doc, role })
    if (!outcome.ok) {
      setInlineError(outcome.message)
      return
    }
    onActionDone?.('print')
  }

  const handleCopy = async () => {
    setInlineError(null)
    const outcome = await copySharedDocumentText({ doc, role })
    if (!outcome.ok) {
      setInlineError(outcome.message)
      return
    }
    setCopied(true)
    showSuccessToast('Copied', outcome.message)
    onActionDone?.('copy')
    setTimeout(() => setCopied(false), 2500)
  }

  const whatsappButton = (
    <Button
      key="whatsapp"
      variant={emailFirst ? 'secondary' : 'primary'}
      icon="message"
      disabled={!availability.whatsapp.enabled || busyChannel !== null}
      title={availability.whatsapp.reason}
      onClick={() => void handleWhatsApp()}
      style={{ minHeight: 44 }}
    >
      {busyChannel === 'whatsapp'
        ? 'Preparing…'
        : availability.whatsapp.mode === 'file'
          ? 'WhatsApp PDF'
          : 'WhatsApp'}
    </Button>
  )

  const emailButton = (
    <Button
      key="email"
      variant={emailFirst ? 'primary' : 'secondary'}
      icon="mail"
      disabled={!availability.email.enabled || busyChannel !== null}
      title={availability.email.reason}
      onClick={() => void handleEmail()}
      style={{ minHeight: 44 }}
    >
      {busyChannel === 'email' ? 'Sending…' : 'Email'}
    </Button>
  )

  const printButton = (
    <Button
      key="print"
      variant="secondary"
      icon="file"
      disabled={!availability.print.enabled || busyChannel !== null}
      onClick={handlePrint}
      style={{ minHeight: 44 }}
    >
      Print (A4)
    </Button>
  )

  const copyButton = (
    <Button
      key="copy"
      variant="secondary"
      icon={copied ? 'check' : 'copy'}
      disabled={!availability.copy.enabled || busyChannel !== null}
      onClick={() => void handleCopy()}
      style={{ minHeight: 44 }}
    >
      {copied ? 'Copied' : 'Copy text'}
    </Button>
  )

  const buttons = emailFirst
    ? [emailButton, whatsappButton, printButton, copyButton]
    : [whatsappButton, emailButton, printButton, copyButton]

  const disabledHints = [
    availability.whatsapp.reason,
    availability.email.reason,
  ].filter((r): r is string => Boolean(r))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          padding: 12,
          borderRadius: 'var(--r-card, 8px)',
          background: 'var(--card2, #f8fafc)',
          border: '1px solid var(--border, #e2e8f0)',
          fontSize: 'var(--t-meta, 13px)',
          color: 'var(--text2)',
          whiteSpace: 'pre-wrap',
          fontFamily: 'var(--font-sans, inherit)',
          maxHeight: 180,
          overflowY: 'auto',
        }}
        aria-label="Document summary preview"
      >
        {summaryPreview}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: 8,
        }}
      >
        {buttons}
      </div>

      {disabledHints.length > 0 && (
        <div style={{ fontSize: 'var(--t-caption, 12px)', color: 'var(--muted)' }}>
          {disabledHints.map((hint, idx) => (
            <div key={idx}>{hint}</div>
          ))}
        </div>
      )}

      {inlineError && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--r-card, 8px)',
            background: 'var(--danger-bg, #fef2f2)',
            border: '1px solid var(--danger-border, #fecaca)',
            color: 'var(--danger, #b91c1c)',
            fontSize: 'var(--t-meta, 13px)',
          }}
        >
          {inlineError}
        </div>
      )}
    </div>
  )
}

export interface ShareDocumentModalProps {
  isOpen: boolean
  onClose: () => void
  doc: ShareableDocumentInput
  onPreparePdf?: (() => Promise<Uint8Array | undefined>) | undefined
  isOnline?: boolean | undefined
  emailFirst?: boolean | undefined
}

export function ShareDocumentModal({
  isOpen,
  onClose,
  doc,
  onPreparePdf,
  isOnline,
  emailFirst,
}: ShareDocumentModalProps) {
  const title = `Share ${documentTypeLabel(doc.docType)} · ${doc.documentNo || formatBookingNo(doc.bookingNo)}`

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--text2)' }}>
          <div>
            Client: <strong>{doc.clientName || 'Client'}</strong>
          </div>
          {doc.clientPhone && <div>Phone: {doc.clientPhone}</div>}
          {doc.clientEmail && <div>Email: {doc.clientEmail}</div>}
        </div>

        <ShareDocumentActions
          doc={doc}
          onPreparePdf={onPreparePdf}
          isOnline={isOnline}
          emailFirst={emailFirst}
        />

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
          <Button variant="secondary" onClick={onClose} style={{ minHeight: 44 }}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}

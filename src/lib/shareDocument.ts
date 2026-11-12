/**
 * src/lib/shareDocument.ts — Babin Rentals OS
 *
 * Pure document sharing engine (T3-16, W19, W20).
 *
 * Supports four channels on every quote, invoice, receipt, agreement, and
 * booking confirmation:
 * 1. WhatsApp — native Web Share API with PDF file when supported (iPhone/mobile),
 *    or `wa.me` compose link with formatted text summary on desktop/fallback.
 * 2. Email — dispatched via T5-03 `sendEmail` (`@babinrentals.com`).
 * 3. Print — A4 print trigger.
 * 4. Copy text — formatted summary copied to clipboard.
 *
 * Law 6: Warehouse, Technician, Driver and Client cannot share priced documents
 * (`quote`, `invoice`, `receipt`) and never receive money figures in summaries.
 */

import { formatBookingNo } from './format'
import { formatMoney, type Paisa } from './money'
import { canViewMoney } from './rbac'
import { buildWaLink, NO_PHONE_REASON, normalisePhone, openWaLink } from './whatsapp'
import { adBs } from './whatsappTemplates'
import { sendEmail, type SendEmailResult } from './email/client'
import type { SystemRole } from '../types/database'

export type ShareableDocumentType =
  | 'quote'
  | 'invoice'
  | 'receipt'
  | 'agreement'
  | 'booking_confirmation'

export interface ShareableDocumentInput {
  docType: ShareableDocumentType
  documentNo: string
  bookingId?: string | undefined
  bookingNo: string
  entityId?: string | undefined
  clientName: string
  clientPhone?: string | null | undefined
  clientEmail?: string | null | undefined
  pickupDate?: string | undefined
  returnDate?: string | undefined
  itemCount?: number | undefined
  /** Money figures in Paisa — must be omitted or null for money-blind roles. */
  totalAmount?: Paisa | null | undefined
  paidAmount?: Paisa | null | undefined
  outstandingAmount?: Paisa | null | undefined
  businessName?: string | undefined
  /** Optional pre-generated PDF bytes for native file share / download. */
  pdfBytes?: Uint8Array | undefined
  /** Optional filename override for shared PDF. */
  filename?: string | undefined
}

export interface ChannelAvailability {
  enabled: boolean
  reason?: string | undefined
}

export interface ShareChannelsAvailability {
  allowed: boolean
  restrictedReason?: string | undefined
  whatsapp: ChannelAvailability & { mode: 'file' | 'link' | 'disabled' }
  email: ChannelAvailability
  print: ChannelAvailability
  copy: ChannelAvailability
}

export const NO_EMAIL_REASON = 'No email on this client — add one on the client record first.'
export const OFFLINE_EMAIL_REASON = 'Cannot send email while offline.'
export const PRICED_DOC_RESTRICTED_REASON = 'Your role cannot share priced documents.'

const PRICED_DOC_TYPES: ReadonlySet<ShareableDocumentType> = new Set([
  'quote',
  'invoice',
  'receipt',
])

export function isPricedDocumentType(docType: ShareableDocumentType): boolean {
  return PRICED_DOC_TYPES.has(docType)
}

/**
 * Checks whether a role may share the given document type.
 * Warehouse, Technician, Driver, and Client cannot share priced documents (Law 6).
 */
export function canShareDocument(
  docType: ShareableDocumentType,
  role: SystemRole | undefined,
): boolean {
  if (!role) return false
  if (isPricedDocumentType(docType)) {
    return canViewMoney(role)
  }
  return role !== 'Client'
}

/**
 * Checks whether the current browser supports sharing PDF files via Web Share API.
 */
export function supportsWebFileShare(): boolean {
  if (typeof navigator === 'undefined') return false
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') {
    return false
  }
  try {
    const probe = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'probe.pdf', {
      type: 'application/pdf',
    })
    return navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

export function documentTypeLabel(docType: ShareableDocumentType): string {
  switch (docType) {
    case 'quote':
      return 'Quotation'
    case 'invoice':
      return 'Invoice'
    case 'receipt':
      return 'Payment Receipt'
    case 'agreement':
      return 'Rental Agreement'
    case 'booking_confirmation':
      return 'Booking Confirmation'
  }
}

export function emailTemplateForDocType(docType: ShareableDocumentType): string {
  switch (docType) {
    case 'quote':
      return 'quote_document'
    case 'invoice':
      return 'invoice_document'
    case 'receipt':
      return 'payment_receipt'
    case 'agreement':
      return 'rental_agreement'
    case 'booking_confirmation':
      return 'booking_confirmation'
  }
}

/**
 * Pure text summary formatter for WhatsApp fallback & Copy text.
 * Never outputs money figures when `canViewMoney` is false (Law 6).
 */
export function buildDocumentShareSummary(
  doc: ShareableDocumentInput,
  allowMoney: boolean,
): string {
  const business = doc.businessName || 'Babin Rentals'
  const ref = formatBookingNo(doc.bookingNo)
  const label = documentTypeLabel(doc.docType)
  const firstName = doc.clientName.trim().split(/\s+/)[0] || doc.clientName.trim() || 'Client'

  const lines: string[] = [
    `Namaste ${firstName},`,
    '',
    `${label}: ${doc.documentNo || ref}`,
    `Booking: ${ref}`,
  ]

  if (doc.pickupDate && doc.returnDate) {
    lines.push(`Dates: ${adBs(doc.pickupDate)} → ${adBs(doc.returnDate)}`)
  } else if (doc.pickupDate) {
    lines.push(`Pickup: ${adBs(doc.pickupDate)}`)
  }

  if (typeof doc.itemCount === 'number' && doc.itemCount > 0) {
    lines.push(`Equipment: ${doc.itemCount} item(s)`)
  }

  if (allowMoney) {
    if (doc.docType === 'receipt' && typeof doc.paidAmount === 'number') {
      lines.push(`Amount Received: ${formatMoney(doc.paidAmount)}`)
    } else if (typeof doc.totalAmount === 'number') {
      lines.push(`Total: ${formatMoney(doc.totalAmount)}`)
    }
    if (
      doc.docType !== 'quote' &&
      typeof doc.outstandingAmount === 'number' &&
      doc.outstandingAmount > 0
    ) {
      lines.push(`Balance Due: ${formatMoney(doc.outstandingAmount)}`)
    }
  }

  lines.push('', 'Dhanyabad,', business)
  return lines.join('\n')
}

/**
 * Computes availability and honest inline reasons for each share channel (Law 12).
 */
export function getShareChannelsAvailability(args: {
  doc: ShareableDocumentInput
  role: SystemRole | undefined
  isOnline?: boolean | undefined
  fileShareSupported?: boolean | undefined
}): ShareChannelsAvailability {
  const { doc, role, isOnline = true } = args
  const allowed = canShareDocument(doc.docType, role)

  if (!allowed) {
    return {
      allowed: false,
      restrictedReason: PRICED_DOC_RESTRICTED_REASON,
      whatsapp: { enabled: false, mode: 'disabled', reason: PRICED_DOC_RESTRICTED_REASON },
      email: { enabled: false, reason: PRICED_DOC_RESTRICTED_REASON },
      print: { enabled: false, reason: PRICED_DOC_RESTRICTED_REASON },
      copy: { enabled: false, reason: PRICED_DOC_RESTRICTED_REASON },
    }
  }

  const canFileShare = args.fileShareSupported ?? supportsWebFileShare()
  const hasPhone = normalisePhone(doc.clientPhone) !== null
  const hasEmail = Boolean(doc.clientEmail && doc.clientEmail.trim().includes('@'))

  let whatsapp: ShareChannelsAvailability['whatsapp']
  if (canFileShare && doc.pdfBytes) {
    whatsapp = { enabled: true, mode: 'file' }
  } else if (hasPhone) {
    whatsapp = { enabled: true, mode: 'link' }
  } else {
    whatsapp = { enabled: false, mode: 'disabled', reason: NO_PHONE_REASON }
  }

  let email: ChannelAvailability
  if (!isOnline) {
    email = { enabled: false, reason: OFFLINE_EMAIL_REASON }
  } else if (!hasEmail) {
    email = { enabled: false, reason: NO_EMAIL_REASON }
  } else {
    email = { enabled: true }
  }

  return {
    allowed: true,
    whatsapp,
    email,
    print: { enabled: true },
    copy: { enabled: true },
  }
}

export interface ShareActionOutcome {
  ok: boolean
  channel: 'whatsapp' | 'email' | 'print' | 'copy'
  message: string
  error?: string | undefined
}

/**
 * Shares a document on WhatsApp:
 * - Uses native Web Share API with the PDF file when supported.
 * - Falls back to `wa.me` compose link with text summary on desktop.
 */
export async function shareDocumentViaWhatsApp(args: {
  doc: ShareableDocumentInput
  role: SystemRole | undefined
  pdfBytes?: Uint8Array | undefined
}): Promise<ShareActionOutcome> {
  const { doc, role } = args
  if (!canShareDocument(doc.docType, role)) {
    return { ok: false, channel: 'whatsapp', message: PRICED_DOC_RESTRICTED_REASON, error: PRICED_DOC_RESTRICTED_REASON }
  }

  const allowMoney = role ? canViewMoney(role) : false
  const summary = buildDocumentShareSummary(doc, allowMoney)
  const pdfBytes = args.pdfBytes ?? doc.pdfBytes
  const filename = doc.filename || `${(doc.documentNo || doc.bookingNo).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`

  if (pdfBytes && supportsWebFileShare()) {
    try {
      const file = new File([pdfBytes as unknown as BlobPart], filename, { type: 'application/pdf' })
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${documentTypeLabel(doc.docType)} · ${doc.documentNo || formatBookingNo(doc.bookingNo)}`,
          text: summary,
          files: [file],
        })
        return { ok: true, channel: 'whatsapp', message: 'Share sheet opened with PDF.' }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, channel: 'whatsapp', message: 'Share cancelled.' }
      }
      // Fall through to wa.me text link if native file share fails
    }
  }

  const waUrl = buildWaLink(doc.clientPhone, summary)
  if (!waUrl) {
    return { ok: false, channel: 'whatsapp', message: NO_PHONE_REASON, error: NO_PHONE_REASON }
  }

  const opened = openWaLink(waUrl)
  if (!opened) {
    return {
      ok: false,
      channel: 'whatsapp',
      message: 'Pop-up was blocked — allow pop-ups for this site and try again.',
      error: 'Popup blocked',
    }
  }

  return { ok: true, channel: 'whatsapp', message: 'WhatsApp compose opened — tap Send in WhatsApp.' }
}

/**
 * Sends a document via email through T5-03 `sendEmail` (`@babinrentals.com`).
 */
export async function shareDocumentViaEmail(args: {
  doc: ShareableDocumentInput
  role: SystemRole | undefined
}): Promise<ShareActionOutcome> {
  const { doc, role } = args
  if (!canShareDocument(doc.docType, role)) {
    return { ok: false, channel: 'email', message: PRICED_DOC_RESTRICTED_REASON, error: PRICED_DOC_RESTRICTED_REASON }
  }

  const email = doc.clientEmail?.trim()
  if (!email || !email.includes('@')) {
    return { ok: false, channel: 'email', message: NO_EMAIL_REASON, error: NO_EMAIL_REASON }
  }

  const result: SendEmailResult = await sendEmail({
    templateId: emailTemplateForDocType(doc.docType),
    recipientEmail: email,
    entityType: doc.docType === 'invoice' ? 'invoice' : 'booking',
    entityId: doc.entityId ?? doc.bookingId ?? doc.bookingNo,
    language: 'en',
  })

  if (!result.success) {
    const errMsg = result.error || 'Email could not be sent. Please retry.'
    return { ok: false, channel: 'email', message: errMsg, error: errMsg }
  }

  return {
    ok: true,
    channel: 'email',
    message: `Email sent to ${email} from @babinrentals.com.`,
  }
}

/**
 * Triggers A4 printing for a document.
 */
export function printSharedDocument(args: {
  doc: ShareableDocumentInput
  role: SystemRole | undefined
}): ShareActionOutcome {
  const { doc, role } = args
  if (!canShareDocument(doc.docType, role)) {
    return { ok: false, channel: 'print', message: PRICED_DOC_RESTRICTED_REASON, error: PRICED_DOC_RESTRICTED_REASON }
  }

  if (typeof window !== 'undefined' && typeof window.print === 'function') {
    window.print()
  }
  return { ok: true, channel: 'print', message: 'Print dialog opened.' }
}

/**
 * Copies the formatted document summary to the clipboard.
 */
export async function copySharedDocumentText(args: {
  doc: ShareableDocumentInput
  role: SystemRole | undefined
}): Promise<ShareActionOutcome> {
  const { doc, role } = args
  if (!canShareDocument(doc.docType, role)) {
    return { ok: false, channel: 'copy', message: PRICED_DOC_RESTRICTED_REASON, error: PRICED_DOC_RESTRICTED_REASON }
  }

  const allowMoney = role ? canViewMoney(role) : false
  const text = buildDocumentShareSummary(doc, allowMoney)

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return { ok: true, channel: 'copy', message: 'Document summary copied to clipboard.' }
    }
  } catch {
    // Fallback below
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    if (copied) {
      return { ok: true, channel: 'copy', message: 'Document summary copied to clipboard.' }
    }
  }

  return { ok: false, channel: 'copy', message: 'Clipboard is unavailable in this browser.', error: 'Clipboard unavailable' }
}

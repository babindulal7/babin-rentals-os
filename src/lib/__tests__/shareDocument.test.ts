import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  buildDocumentShareSummary,
  canShareDocument,
  getShareChannelsAvailability,
  NO_EMAIL_REASON,
  OFFLINE_EMAIL_REASON,
  PRICED_DOC_RESTRICTED_REASON,
  shareDocumentViaEmail,
  shareDocumentViaWhatsApp,
  type ShareableDocumentInput,
} from '../shareDocument'
import { rupees } from '../money'
import { _resetMockEmailLogs, getMockEmailLogs } from '../email/client'
import { NO_PHONE_REASON } from '../whatsapp'

const sampleInvoice: ShareableDocumentInput = {
  docType: 'invoice',
  documentNo: 'INV-2026-0042',
  bookingId: 'bk-123',
  bookingNo: 'BK-2026-0042',
  entityId: 'inv-123',
  clientName: 'Sagarmatha Pictures',
  clientPhone: '9841234567',
  clientEmail: 'accounts@sagarmatha.np',
  pickupDate: '2026-09-12T06:00:00.000Z',
  returnDate: '2026-09-14T06:00:00.000Z',
  itemCount: 4,
  totalAmount: rupees(15000),
  paidAmount: rupees(5000),
  outstandingAmount: rupees(10000),
}

describe('shareDocument engine (T3-16)', () => {
  beforeEach(() => {
    _resetMockEmailLogs()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('blocks money-blind roles from sharing priced documents (Law 6)', () => {
    expect(canShareDocument('quote', 'Warehouse')).toBe(false)
    expect(canShareDocument('invoice', 'Warehouse')).toBe(false)
    expect(canShareDocument('receipt', 'Warehouse')).toBe(false)
    expect(canShareDocument('invoice', 'Technician')).toBe(false)
    expect(canShareDocument('invoice', 'Driver')).toBe(false)
    expect(canShareDocument('invoice', 'Client')).toBe(false)

    expect(canShareDocument('quote', 'Owner')).toBe(true)
    expect(canShareDocument('invoice', 'Coordinator')).toBe(true)
    expect(canShareDocument('receipt', 'Accounts')).toBe(true)
    expect(canShareDocument('agreement', 'Warehouse')).toBe(true)
  })

  it('never includes money figures when allowMoney is false (Law 6)', () => {
    const text = buildDocumentShareSummary(sampleInvoice, false)
    expect(text).toContain('Namaste Sagarmatha,')
    expect(text).toContain('Invoice: INV-2026-0042')
    expect(text).not.toContain('15,000')
    expect(text).not.toContain('10,000')
    expect(text).not.toContain('Rs')
  })

  it('formats money and dates when allowMoney is true', () => {
    const text = buildDocumentShareSummary(sampleInvoice, true)
    expect(text).toContain('Total: Rs 15,000')
    expect(text).toContain('Balance Due: Rs 10,000')
    expect(text).toContain('Dhanyabad,\nBabin Rentals')
  })

  it('computes honest channel availability and inline reasons', () => {
    const restricted = getShareChannelsAvailability({
      doc: sampleInvoice,
      role: 'Warehouse',
      isOnline: true,
    })
    expect(restricted.allowed).toBe(false)
    expect(restricted.restrictedReason).toBe(PRICED_DOC_RESTRICTED_REASON)
    expect(restricted.whatsapp.enabled).toBe(false)
    expect(restricted.email.enabled).toBe(false)

    const missingContacts = getShareChannelsAvailability({
      doc: { ...sampleInvoice, clientPhone: null, clientEmail: null },
      role: 'Owner',
      isOnline: true,
      fileShareSupported: false,
    })
    expect(missingContacts.allowed).toBe(true)
    expect(missingContacts.whatsapp.enabled).toBe(false)
    expect(missingContacts.whatsapp.reason).toBe(NO_PHONE_REASON)
    expect(missingContacts.email.enabled).toBe(false)
    expect(missingContacts.email.reason).toBe(NO_EMAIL_REASON)

    const offline = getShareChannelsAvailability({
      doc: sampleInvoice,
      role: 'Owner',
      isOnline: false,
      fileShareSupported: false,
    })
    expect(offline.email.enabled).toBe(false)
    expect(offline.email.reason).toBe(OFFLINE_EMAIL_REASON)
    expect(offline.whatsapp.enabled).toBe(true)
    expect(offline.whatsapp.mode).toBe('link')
  })

  it('selects native file share mode when browser supports PDF sharing', () => {
    const avail = getShareChannelsAvailability({
      doc: { ...sampleInvoice, pdfBytes: new Uint8Array([1, 2, 3]) },
      role: 'Coordinator',
      isOnline: true,
      fileShareSupported: true,
    })
    expect(avail.whatsapp.enabled).toBe(true)
    expect(avail.whatsapp.mode).toBe('file')
  })

  it('opens wa.me link on desktop fallback', async () => {
    const openSpy = vi.fn((_url?: string) => ({}))
    vi.stubGlobal('window', { open: openSpy })

    const res = await shareDocumentViaWhatsApp({
      doc: sampleInvoice,
      role: 'Owner',
    })

    expect(res.ok).toBe(true)
    expect(openSpy).toHaveBeenCalledTimes(1)
    const calledUrl = String(openSpy.mock.calls[0]?.[0] ?? '')
    expect(calledUrl).toContain('https://wa.me/9779841234567?text=')
    vi.unstubAllGlobals()
  })

  it('sends email via T5-03 sendEmail in mock mode', async () => {
    const res = await shareDocumentViaEmail({
      doc: sampleInvoice,
      role: 'Owner',
    })

    expect(res.ok).toBe(true)
    expect(res.message).toContain('@babinrentals.com')
    const logs = getMockEmailLogs()
    expect(logs).toHaveLength(1)
    expect(logs[0]?.templateId).toBe('invoice_document')
    expect(logs[0]?.recipientEmail).toBe('accounts@sagarmatha.np')
  })
})

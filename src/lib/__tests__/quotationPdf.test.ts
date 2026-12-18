import { describe, it, expect, vi, beforeEach } from 'vitest'
import { rupees } from '../money'
import { buildQuotationPdfData, QuotationPdfRefused } from '../quotationPdf'
import { fetchCanonicalBooking } from '../bookingQuery'
import { previewInvoiceForBooking } from '../queries/invoicePreview'
import { getSetting } from '../settingsStore'

vi.mock('../bookingQuery', () => ({
  fetchCanonicalBooking: vi.fn(),
}))

vi.mock('../queries/invoicePreview', () => ({
  previewInvoiceForBooking: vi.fn(),
}))

vi.mock('../settingsStore', () => ({
  getSetting: vi.fn(() => 13),
}))

const canonical = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  bookingNo: 'B-2026-0001',
  project: 'Kathmandu Diaries',
  isCancelled: false,
  quoteExpiresAtAd: '2026-12-21T00:00:00.000Z',
  depositRequired: rupees(35000),
  client: { name: 'Annapurna Pictures', phone: '+977 9800000000' },
  linesPresence: 'present',
  lines: [],
}

const preview = {
  kind: 'preview' as const,
  bookingNo: 'B-2026-0001',
  bookingId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  clientName: 'Annapurna Pictures',
  dueDateAd: '2026-12-21',
  paymentTerms: 'Immediate',
  discountPercent: 0,
  transportKnown: true,
  lines: [
    {
      key: 'line-1',
      kind: 'Equipment Rental' as const,
      description: 'RED KOMODO 6K',
      qty: 1,
      days: 2,
      ratePaisa: rupees(9000),
      discountPaisa: rupees(0),
      netPaisa: rupees(18000),
      sortOrder: 1,
    },
  ],
  buckets: {
    equipment: rupees(18000),
    subRental: rupees(0),
    services: rupees(0),
    crew: rupees(0),
    transport: rupees(0),
  },
}

describe('buildQuotationPdfData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchCanonicalBooking).mockResolvedValue(canonical as never)
    vi.mocked(previewInvoiceForBooking).mockResolvedValue(preview as never)
    vi.mocked(getSetting).mockReturnValue(13)
  })

  it('builds every line and every canonical total from one engine calculation', async () => {
    const doc = await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator', now: new Date('2026-12-14T00:00:00Z') })

    expect(doc.lines).toEqual([
      {
        description: 'RED KOMODO 6K',
        quantity: 1,
        rentalDays: 2,
        ratePaisa: rupees(9000),
        totalPaisa: rupees(18000),
      },
    ])
    expect(doc.totals).toEqual({
      subtotalPaisa: rupees(18000),
      discountPaisa: rupees(0),
      discountPercent: 0,
      taxablePaisa: rupees(18000),
      vatPercent: 13,
      vatPaisa: rupees(2340),
      totalPaisa: rupees(20340),
      depositPaisa: rupees(35000),
    })
    expect(doc.clientName).toBe('Annapurna Pictures')
    expect(doc.project).toBe('Kathmandu Diaries')
    expect(doc.validUntilAd).toBe('2026-12-21T00:00:00.000Z')
  })

  it('refuses a money-blind role before reading any priced data (Law 6)', async () => {
    await expect(buildQuotationPdfData('B-2026-0001', { role: 'Warehouse' })).rejects.toBeInstanceOf(QuotationPdfRefused)
    expect(fetchCanonicalBooking).not.toHaveBeenCalled()
    expect(previewInvoiceForBooking).not.toHaveBeenCalled()
  })

  it('refuses instead of building a total the role cannot see all of', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue({ ...preview, transportKnown: false } as never)

    await expect(buildQuotationPdfData('B-2026-0001', { role: 'Manager' })).rejects.toThrow(
      /Transport charges are not readable/,
    )
  })

  it('carries the invoice-preview refusal sentence through unchanged', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue({
      kind: 'refused',
      bookingNo: 'B-2026-0001',
      reason: 'B-2026-0001 has no billable lines, so a quotation would quote nothing.',
    } as never)

    await expect(buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })).rejects.toThrow(
      /no billable lines/,
    )
  })

  it('refuses an unknown booking or a cancelled booking', async () => {
    vi.mocked(fetchCanonicalBooking).mockResolvedValueOnce(null)
    await expect(buildQuotationPdfData('B-404', { role: 'Coordinator' })).rejects.toThrow(/No booking/)

    vi.mocked(fetchCanonicalBooking).mockResolvedValueOnce({ ...canonical, isCancelled: true } as never)
    await expect(buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })).rejects.toThrow(/cancelled/)
  })

  it('omits the deposit row when no deposit was read, rather than printing Rs 0', async () => {
    vi.mocked(fetchCanonicalBooking).mockResolvedValue({ ...canonical, depositRequired: null } as never)

    const doc = await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })
    expect(doc.totals).not.toHaveProperty('depositPaisa')
  })
})

describe('buildQuotationPdfData follows the booking (sweep 2026-12-18 #2 and #6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(fetchCanonicalBooking).mockResolvedValue(canonical as never)
    vi.mocked(getSetting).mockReturnValue(13)
  })

  it('quotes at the VAT rate stored on the booking, as the invoice will bill it', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue({ ...preview, bookingVatPercent: 0 } as never)
    const doc = await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })
    expect(doc.totals?.vatPercent).toBe(0)
    expect(doc.totals?.vatPaisa).toBe(rupees(0))
    expect(doc.totals?.totalPaisa).toBe(rupees(18000))
  })

  it('falls back to the Settings rate when the booking stores none', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue({ ...preview, bookingVatPercent: null } as never)
    const doc = await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })
    expect(doc.totals?.vatPercent).toBe(13)
  })

  it('heads a pro forma as a pro forma', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue(preview as never)
    const doc = await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator', docType: 'Pro Forma' })
    expect(doc.docType).toBe('Pro Forma')
    expect(doc.title).toBe('Pro Forma · #B-2026-0001')
  })

  it('asks the preview to allow a draft invoice only for a pro forma (ruling 2026-12-18)', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue(preview as never)
    await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator', docType: 'Pro Forma' })
    expect(vi.mocked(previewInvoiceForBooking).mock.calls[0]?.[3]).toEqual({ allowDraftInvoice: true })

    vi.mocked(previewInvoiceForBooking).mockClear()
    await buildQuotationPdfData('B-2026-0001', { role: 'Coordinator' })
    expect(vi.mocked(previewInvoiceForBooking).mock.calls[0]?.[3]).toEqual({ allowDraftInvoice: false })
  })

  it('still refuses a pro forma once the invoice is issued', async () => {
    vi.mocked(previewInvoiceForBooking).mockResolvedValue({
      kind: 'already-invoiced',
      bookingNo: 'B-2026-0001',
      clientName: 'Annapurna Pictures',
      existing: { id: 'i1', invoiceNo: 'INV-1', status: 'Issued', isVoid: false },
    } as never)
    await expect(
      buildQuotationPdfData('B-2026-0001', { role: 'Coordinator', docType: 'Pro Forma' }),
    ).rejects.toThrow(/already has INV-1/)
  })
})

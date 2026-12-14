// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QuotePreviewModal } from '../QuoteActionsMenu'
import type { SelectedRentalBookingFacts } from '../../../../lib/rentalMoreActionsRegistry'
import { rupees } from '../../../../lib/money'

const mockExportDocumentPdf = vi.fn()
const mockShowSuccessToast = vi.fn()
const mockBuildQuotationPdfData = vi.fn()

vi.mock('../../../../lib/pdf/exportPdf', () => ({
  exportDocumentPdf: (...args: unknown[]) => mockExportDocumentPdf(...args),
}))

vi.mock('../../../../lib/quotationPdf', () => ({
  buildQuotationPdfData: (...args: unknown[]) => mockBuildQuotationPdfData(...args),
}))

vi.mock('../../../../components/ui/Toast', () => ({
  useToast: () => ({
    showSuccessToast: (...args: unknown[]) => mockShowSuccessToast(...args),
    showErrorToast: vi.fn(),
  }),
}))

let container: HTMLDivElement
let root: Root

async function flush(rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function mountModal(props: Parameters<typeof QuotePreviewModal>[0]) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<QuotePreviewModal {...props} />)
  })
  await flush()
}

function downloadButton(): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll('button')).find((b) =>
    b.textContent?.includes('Download PDF'),
  ) as HTMLButtonElement | undefined
}

describe('QuoteActionsMenu - QuotePreviewModal (T3-06)', () => {
  const sampleBooking: SelectedRentalBookingFacts = {
    id: 'booking-uuid-q1',
    bookingNo: 'BK-2026-0042',
    clientName: 'Annapurna Pictures',
    pickupDate: '2026-09-20',
    returnDate: '2026-09-22',
    itemCount: 4,
    totalAmount: 4500000, // Rs 45,000 — the list projection, NOT the quotation source
    stage: 'Draft',
  }

  const quotationSnapshot = {
    documentNo: 'quote-booking-uuid-q1',
    title: 'Quotation · #BK-2026-0042',
    docType: 'Quotation',
    clientName: 'Annapurna Pictures',
    bookingNo: 'BK-2026-0042',
    project: null,
    dateAd: '2026-09-18T00:00:00.000Z',
    lines: [
      { description: 'RED KOMODO 6K', quantity: 1, rentalDays: 2, ratePaisa: rupees(9000), totalPaisa: rupees(18000) },
    ],
    totals: {
      subtotalPaisa: rupees(18000),
      discountPaisa: rupees(0),
      discountPercent: 0,
      taxablePaisa: rupees(18000),
      vatPercent: 13,
      vatPaisa: rupees(2340),
      totalPaisa: rupees(45000),
      depositPaisa: rupees(35000),
    },
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockExportDocumentPdf.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      signedUrl: 'https://example.com/quote.pdf',
      filename: 'quote.pdf',
    })
    mockBuildQuotationPdfData.mockResolvedValue(quotationSnapshot)
  })

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root.unmount()
      })
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container)
    }
  })

  it('renders quotation details and enforces Law 6 money blindness', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: false, // Money-blind role (Warehouse/Technician)
      role: 'Warehouse',
    })

    expect(container.textContent).toContain('Commercial Quotation')
    expect(container.textContent).toContain('Annapurna Pictures')
    expect(container.textContent).toContain('BK-2026-0042')
    expect(container.textContent).not.toContain('Quotation Total')
    expect(container.textContent).not.toContain('Rs 45,000')
    expect(mockBuildQuotationPdfData).not.toHaveBeenCalled()
  })

  it('shows the computed snapshot total, never the list projection', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: true,
      role: 'Coordinator',
    })

    expect(mockBuildQuotationPdfData).toHaveBeenCalledWith('booking-uuid-q1', { role: 'Coordinator' })
    expect(container.textContent).toContain('Quotation Total (incl. VAT):')
    expect(container.textContent).toContain('Rs 45,000')
    expect(container.textContent).toContain('Refundable security deposit (not in total):')
    expect(container.textContent).toContain('Rs 35,000')
  })

  it('exports exactly the loaded snapshot when Download PDF is clicked', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: true,
      role: 'Coordinator',
    })

    const downloadBtn = downloadButton()
    expect(downloadBtn).toBeDefined()
    expect(downloadBtn?.disabled).toBe(false)

    await act(async () => {
      downloadBtn?.click()
    })
    await flush(6)

    expect(mockExportDocumentPdf).toHaveBeenCalledTimes(1)
    expect(mockExportDocumentPdf).toHaveBeenCalledWith(quotationSnapshot)
    expect(mockShowSuccessToast).toHaveBeenCalledWith('Quote PDF Ready', expect.anything())
  })

  it('keeps a refusal inline and does not export or print a partial quote', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})
    mockBuildQuotationPdfData.mockRejectedValueOnce(
      new Error('Transport charges are not readable by your role, so the quotation total would be short.'),
    )

    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: true,
      role: 'Manager',
    })

    expect(container.textContent).toContain('Transport charges are not readable by your role')
    expect(downloadButton()?.disabled).toBe(true)

    await act(async () => {
      downloadButton()?.click()
    })
    await flush(6)

    expect(mockExportDocumentPdf).not.toHaveBeenCalled()
    expect(mockShowSuccessToast).not.toHaveBeenCalled()
    expect(printSpy).not.toHaveBeenCalled()
    printSpy.mockRestore()
  })

  it('sends no money rows to the PDF for a money-blind role', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: false,
      role: 'Warehouse',
    })

    await act(async () => {
      downloadButton()?.click()
    })
    await flush(6)

    const payload = mockExportDocumentPdf.mock.calls[0]?.[0] as Record<string, unknown>
    expect(payload).not.toHaveProperty('lines')
    expect(payload).not.toHaveProperty('totals')
    expect(mockBuildQuotationPdfData).not.toHaveBeenCalled()
  })
})

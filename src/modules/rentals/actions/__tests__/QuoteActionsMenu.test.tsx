// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QuotePreviewModal } from '../QuoteActionsMenu'
import type { SelectedRentalBookingFacts } from '../../../../lib/rentalMoreActionsRegistry'
import { rupees } from '../../../../lib/money'

const mockExportDocumentPdf = vi.fn()
const mockShowSuccessToast = vi.fn()
const mockFetchCanonicalBooking = vi.fn()

vi.mock('../../../../lib/pdf/exportPdf', () => ({
  exportDocumentPdf: (...args: unknown[]) => mockExportDocumentPdf(...args),
}))

vi.mock('../../../../lib/bookingQuery', () => ({
  fetchCanonicalBooking: (...args: unknown[]) => mockFetchCanonicalBooking(...args),
}))

vi.mock('../../../../components/ui/Toast', () => ({
  useToast: () => ({
    showSuccessToast: (...args: unknown[]) => mockShowSuccessToast(...args),
    showErrorToast: vi.fn(),
  }),
}))

let container: HTMLDivElement
let root: Root

async function flush(rounds = 3) {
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

describe('QuoteActionsMenu - QuotePreviewModal (T3-06)', () => {
  const sampleBooking: SelectedRentalBookingFacts = {
    id: 'booking-uuid-q1',
    bookingNo: 'BK-2026-0042',
    clientName: 'Annapurna Pictures',
    pickupDate: '2026-09-20',
    returnDate: '2026-09-22',
    itemCount: 4,
    totalAmount: 4500000, // Rs 45,000
    stage: 'Draft',
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockExportDocumentPdf.mockResolvedValue({
      bytes: new Uint8Array([1, 2, 3]),
      signedUrl: 'https://example.com/quote.pdf',
      filename: 'quote.pdf',
    })
    mockFetchCanonicalBooking.mockResolvedValue({
      linesPresence: 'present',
      lines: [
        { description: 'RED KOMODO 6K', qty: 1, days: 2, rate: 900000, netTotal: 1800000, isIncluded: false },
      ],
      engineInput: { linesSubtotal: 1800000 },
    })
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
    })

    expect(container.textContent).toContain('Commercial Quotation')
    expect(container.textContent).toContain('Annapurna Pictures')
    expect(container.textContent).toContain('BK-2026-0042')
    // No money figures displayed for money-blind roles
    expect(container.textContent).not.toContain('Estimated Total')
    expect(container.textContent).not.toContain('Rs 45,000')
  })

  it('renders estimated total when user has money permission', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: true, // Money role (Coordinator/Manager)
    })

    expect(container.textContent).toContain('Estimated Total (incl. 13% VAT):')
    expect(container.textContent).toContain('Rs 45,000')
  })

  it('triggers exportDocumentPdf when Download PDF is clicked', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: true,
    })

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Download PDF'),
    )
    expect(downloadBtn).toBeDefined()

    await act(async () => {
      downloadBtn?.click()
    })
    await flush()

    expect(mockExportDocumentPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        documentNo: 'quote-booking-uuid-q1',
        title: expect.stringContaining('BK-2026-0042'),
        clientName: 'Annapurna Pictures',
        bookingNo: 'BK-2026-0042',
      }),
    )
    expect(mockShowSuccessToast).toHaveBeenCalledWith('Quote PDF Ready', expect.anything())
  })

  it('carries the booking line items and the money summary into the PDF', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: { ...sampleBooking, depositRequired: rupees(35000) },
      canViewMoney: true,
    })

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Download PDF'),
    )
    await act(async () => {
      downloadBtn?.click()
    })
    await flush(6)

    const payload = mockExportDocumentPdf.mock.calls[0]?.[0] as Record<string, unknown>
    expect(payload['lines']).toEqual([
      expect.objectContaining({ description: 'RED KOMODO 6K', quantity: 1, rentalDays: 2, totalPaisa: 1800000 }),
    ])
    expect(payload['totals']).toEqual({
      subtotalPaisa: 1800000,
      totalPaisa: 4500000,
      depositPaisa: 3500000,
    })
    expect(payload['contentParagraphs']).toEqual([])
  })

  it('sends no money rows to the PDF for a money-blind role', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      booking: sampleBooking,
      canViewMoney: false,
    })

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Download PDF'),
    )
    await act(async () => {
      downloadBtn?.click()
    })
    await flush(6)

    const payload = mockExportDocumentPdf.mock.calls[0]?.[0] as Record<string, unknown>
    expect(payload).not.toHaveProperty('lines')
    expect(payload).not.toHaveProperty('totals')
    expect(mockFetchCanonicalBooking).not.toHaveBeenCalled()
  })
})

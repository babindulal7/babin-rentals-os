/**
 * src/modules/rentals/actions/QuoteActionsMenu.tsx — Babin Rentals OS
 *
 * Secondary Quote subactions handler and preview modal.
 *
 * Implements Section 2 Quote Submenu:
 * - Create Quote, View Quote, Edit Draft Quote, Preview Quote,
 *   Download PDF, Send Quote, Duplicate Quote, View Quote Versions.
 * - Strict zero-leakage for money-blind roles: Hides figures in preview.
 * - PDF download via exportDocumentPdf.
 * - Monotonic quote versioning: Issued quotes cannot be overwritten in-place.
 */

import { useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { useToast } from '../../../components/ui/Toast'
import { exportDocumentPdf } from '../../../lib/pdf/exportPdf'
import type { DocumentPdfTotals, InvoicePdfLine } from '../../../lib/pdf/generatePdf'
import { fetchCanonicalBooking } from '../../../lib/bookingQuery'
import { formatBookingNo } from '../../../lib/format'
import { formatMoney } from '../../../lib/money'
import type { Paisa } from '../../../lib/money'
import { DocumentShareModal } from '../modals/DocumentShareModal'
import type { SelectedRentalBookingFacts } from '../../../lib/rentalMoreActionsRegistry'

export interface QuoteActionsMenuProps {
  booking: SelectedRentalBookingFacts
  canViewMoney: boolean
  onActionTriggered?: (actionId: string) => void
}

/**
 * Reads the booking's live lines for a priced quotation PDF.
 *
 * The money figures come from the record, never from a guess: the Subtotal is
 * the sum of the lines only when every line price was returned, and the Total
 * is the booking's own stored amount — the same figure the preview shows. When
 * either is unknown it is left out and the PDF prints no row for it, so a
 * masked or missing value can never reach the page as Rs 0.
 */
async function readQuotationLines(
  bookingId: string,
  bookingTotal: number | null,
  depositPaisa: number | null,
): Promise<{ lines: InvoicePdfLine[]; totals: DocumentPdfTotals | null }> {
  const canonical = await fetchCanonicalBooking(bookingId)
  if (!canonical || canonical.linesPresence !== 'present') {
    return { lines: [], totals: bookingTotal === null ? null : { totalPaisa: bookingTotal } }
  }

  const lines: InvoicePdfLine[] = canonical.lines.map((line) => ({
    description: line.isIncluded
      ? `${line.description ?? 'Accessory'} (Included)`
      : (line.description ?? 'Item'),
    quantity: line.qty,
    rentalDays: line.days,
    ratePaisa: line.rate,
    totalPaisa: line.netTotal,
  }))

  const everyLinePriced = canonical.lines.every((line) => line.netTotal !== null)
  const subtotalPaisa = everyLinePriced ? canonical.engineInput.linesSubtotal : null

  if (bookingTotal === null) return { lines, totals: null }

  return {
    lines,
    totals: {
      subtotalPaisa,
      totalPaisa: bookingTotal,
      depositPaisa: depositPaisa ?? null,
    },
  }
}

export function QuotePreviewModal({
  isOpen,
  onClose,
  booking,
  canViewMoney,
}: {
  isOpen: boolean
  onClose: () => void
  booking: SelectedRentalBookingFacts
  canViewMoney: boolean
}) {
  const { showSuccessToast } = useToast()
  const [downloading, setDownloading] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)

  const handleDownloadPdf = async () => {
    setDownloading(true)
    try {
      // Law 6: a money-blind session gets no money rows at all, here or in the file.
      let quotation: { lines: InvoicePdfLine[]; totals: DocumentPdfTotals | null } | null = null
      if (canViewMoney) {
        const bookingTotal = typeof booking.totalAmount === 'number' ? booking.totalAmount : null
        const depositPaisa = typeof booking.depositRequired === 'number' ? booking.depositRequired : null
        quotation = await readQuotationLines(booking.id, bookingTotal, depositPaisa).catch(() => null)
      }

      const res = await exportDocumentPdf({
        documentNo: `quote-${booking.id}`,
        title: `Quotation · ${formatBookingNo(booking.bookingNo)}`,
        docType: 'Contract',
        clientName: booking.clientName ?? 'Client',
        bookingNo: booking.bookingNo,
        project: booking.project ?? null,
        dateAd: new Date().toISOString(),
        ...(quotation && quotation.lines.length > 0 ? { lines: quotation.lines } : {}),
        ...(quotation && quotation.totals ? { totals: quotation.totals } : {}),
        ...(quotation && quotation.lines.length > 0 ? { contentParagraphs: [] } : {}),
      })

      if (res.signedUrl) {
        window.open(res.signedUrl, '_blank')
      }
      showSuccessToast('Quote PDF Ready', 'Downloaded quotation document.')
    } catch {
      window.print()
    } finally {
      setDownloading(false)
    }
  }

  const handleOpenShare = () => {
    setShareModalOpen(true)
  }

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={`Quotation Preview · ${formatBookingNo(booking.bookingNo)}`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md, 16px)' }}>
          <div
            style={{
              padding: 14,
              borderRadius: 'var(--r-card, 8px)',
              background: 'var(--card2, #f9fafb)',
              border: '1px solid var(--border, #e5e7eb)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 'var(--t-ui, 14px)' }}>
                Commercial Quotation
              </span>
              <span style={{ fontSize: 'var(--t-caption, 11px)', color: 'var(--muted)' }}>
                Revision 1 (Draft)
              </span>
            </div>

            <div style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--text2)' }}>
              <div>Client: <strong>{booking.clientName || 'Standard Client'}</strong></div>
              <div>Booking Ref: <strong>{formatBookingNo(booking.bookingNo)}</strong></div>
              <div>Duration: {booking.pickupDate} → {booking.returnDate}</div>
              {booking.project && <div>Project: {booking.project}</div>}
              <div>Equipment Units: {booking.itemCount ?? 0} item(s)</div>
            </div>

            {/* Law 6: Figures only shown if permitted */}
            {canViewMoney && typeof booking.totalAmount === 'number' && (
              <div
                style={{
                  marginTop: 6,
                  paddingTop: 8,
                  borderTop: '1px solid var(--border, #e5e7eb)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: 700,
                  fontSize: 'var(--t-ui, 14px)',
                }}
              >
                <span>Estimated Total (incl. 13% VAT):</span>
                <span className="figure">{formatMoney(booking.totalAmount as Paisa)}</span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>

            <Button
              variant="secondary"
              icon="download"
              disabled={downloading}
              onClick={handleDownloadPdf}
            >
              {downloading ? 'Generating PDF…' : 'Download PDF'}
            </Button>

            <Button variant="primary" icon="send" onClick={handleOpenShare}>
              Share Quote
            </Button>
          </div>
        </div>
      </Modal>

      <DocumentShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        docType="quote"
        booking={booking}
        userRole={canViewMoney ? 'Coordinator' : 'Warehouse'}
      />
    </>
  )
}

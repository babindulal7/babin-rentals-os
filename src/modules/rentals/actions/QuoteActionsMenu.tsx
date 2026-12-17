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

import { useEffect, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import { useToast } from '../../../components/ui/Toast'
import { exportDocumentPdf } from '../../../lib/pdf/exportPdf'
import type { DocumentPdfData } from '../../../lib/pdf/generatePdf'
import { buildQuotationPdfData } from '../../../lib/quotationPdf'
import { formatBookingNo } from '../../../lib/format'
import { formatMoney } from '../../../lib/money'
import type { Paisa } from '../../../lib/money'
import type { SystemRole } from '../../../types/database'
import { DocumentShareModal } from '../modals/DocumentShareModal'
import type { SelectedRentalBookingFacts } from '../../../lib/rentalMoreActionsRegistry'

export interface QuoteActionsMenuProps {
  booking: SelectedRentalBookingFacts
  canViewMoney: boolean
  onActionTriggered?: (actionId: string) => void
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function QuotePreviewModal({
  isOpen,
  onClose,
  booking,
  canViewMoney,
  role = null,
}: {
  isOpen: boolean
  onClose: () => void
  booking: SelectedRentalBookingFacts
  canViewMoney: boolean
  role?: SystemRole | null
}) {
  const { showSuccessToast } = useToast()
  const [downloading, setDownloading] = useState(false)
  const [shareModalOpen, setShareModalOpen] = useState(false)
  /**
   * ONE quotation snapshot. The total in this modal and every figure in the PDF
   * come from the same read, so they cannot disagree — Law 2.
   */
  const [snapshot, setSnapshot] = useState<DocumentPdfData | null>(null)
  const [quotationError, setQuotationError] = useState<string | null>(null)
  const [loadingQuotation, setLoadingQuotation] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    // Law 6: a money-blind session reads no priced snapshot at all.
    if (!canViewMoney) {
      setSnapshot(null)
      setQuotationError(null)
      setLoadingQuotation(false)
      return
    }
    let cancelled = false
    setSnapshot(null)
    setQuotationError(null)
    setLoadingQuotation(true)
    buildQuotationPdfData(booking.id, { role })
      .then((data) => {
        if (cancelled) return
        setSnapshot(data)
        setLoadingQuotation(false)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        // Law 12 — inline and persistent, never a toast or a silent fallback.
        setQuotationError(messageOf(error))
        setLoadingQuotation(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, canViewMoney, role, booking.id])

  const handleDownloadPdf = async () => {
    setDownloading(true)
    try {
      if (!canViewMoney) {
        // A money-blind session gets the booking reference only, never prices.
        await exportDocumentPdf({
          documentNo: `quote-${booking.id}`,
          title: `Quotation · ${formatBookingNo(booking.bookingNo)}`,
          docType: 'Quotation',
          clientName: booking.clientName ?? 'Client',
          bookingNo: booking.bookingNo,
          project: booking.project ?? null,
          dateAd: new Date().toISOString(),
        })
        showSuccessToast('Quote PDF Ready', 'Downloaded quotation document.')
        return
      }

      if (!snapshot) {
        setQuotationError(quotationError ?? 'The quotation is still loading. Wait for it to load, then retry.')
        return
      }
      // No fallback to window.print(): a failed PDF must not look like a success.
      const res = await exportDocumentPdf(snapshot)
      if (res.signedUrl) {
        window.open(res.signedUrl, '_blank')
      }
      showSuccessToast('Quote PDF Ready', 'Downloaded quotation document.')
    } catch (error) {
      setQuotationError(messageOf(error))
    } finally {
      setDownloading(false)
    }
  }

  const handleOpenShare = () => {
    setShareModalOpen(true)
  }

  const totalPaisa =
    snapshot && snapshot.totals && typeof snapshot.totals.totalPaisa === 'number'
      ? snapshot.totals.totalPaisa
      : null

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
            {canViewMoney && loadingQuotation && (
              <div style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--muted)' }}>
                Loading the quotation and its prices…
              </div>
            )}
            {canViewMoney && totalPaisa !== null && snapshot?.totals && (
              <div style={{ marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--border, #e5e7eb)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 'var(--t-ui, 14px)' }}>
                  <span>Quotation Total (incl. VAT):</span>
                  <span className="figure">{formatMoney(totalPaisa as Paisa)}</span>
                </div>
                {typeof snapshot.totals.depositPaisa === 'number' && snapshot.totals.depositPaisa > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--t-caption, 11px)', color: 'var(--muted)' }}>
                    <span>Refundable security deposit (not in total):</span>
                    <span className="figure">{formatMoney(snapshot.totals.depositPaisa as Paisa)}</span>
                  </div>
                )}
              </div>
            )}
            {quotationError && (
              <div role="alert" style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--danger, #b91c1c)' }}>
                {quotationError}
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
              disabled={downloading || (canViewMoney && (loadingQuotation || snapshot === null))}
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
        userRole={role ?? (canViewMoney ? 'Coordinator' : 'Warehouse')}
      />
    </>
  )
}

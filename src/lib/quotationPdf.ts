/**
 * src/lib/quotationPdf.ts — Babin Rentals OS
 *
 * # The one quotation snapshot both the download and the stored document use
 *
 * A quotation PDF must agree with the booking record and with itself. The
 * previous caller read the itemised lines from `fetchCanonicalBooking` but
 * printed the modal's list total beside them — two reads, two moments — and the
 * stored document path (`CREATE_DOCUMENT` → `generateDocumentPdfBlob`) used a
 * third, plain-text renderer that printed `0` for an unknown rate. A client
 * could receive three different answers for one quote.
 *
 * So this module builds the whole document in ONE authorized read:
 *
 *  - `previewInvoiceForBooking` — the same read the invoice screen trusts — for
 *    the priced lines (equipment, crew, transport) and the booking discount;
 *  - that snapshot's own buckets, priced by `lib/money.price()` (Law 1), for
 *    Subtotal / Discount / Taxable / VAT / Total;
 *  - `fetchCanonicalBooking(..., { withDeposit: true })` for the refundable
 *    deposit, the project name, the client's contact details and the quote
 *    expiry. The deposit is a liability and never enters the total (Law 5).
 *
 * ## Refusals, not quietly short totals
 *
 * `lib/queries/invoicePreview` reports `transportKnown`. `booking_transport_v`
 * excludes Manager and Accounts, so for those roles an empty transport read
 * means "not visible", not "no charge". Averaging that into Rs 0 would print a
 * total the client is not owed. It is refused here with the reason, and the
 * caller renders that reason inline (Law 12).
 *
 * A money-blind role gets a refusal, not a priced document: `documentShare.ts`
 * already refuses to share a priced document from Warehouse, Technician, Driver
 * or Client, and a PDF is the same disclosure by another route (Law 6).
 */

import { fetchCanonicalBooking } from './bookingQuery'
import { previewInvoiceForBooking } from './queries/invoicePreview'
import { price, rupees } from './money'
import { getSetting } from './settingsStore'
import { canViewMoney } from './rbac'
import { formatBookingNo } from './format'
import type { SystemRole } from '../types/database'
import type { DocumentPdfData, DocumentPdfTotals, InvoicePdfLine } from './pdf/generatePdf'

/** A quotation that cannot be built honestly. The message is for inline display. */
export class QuotationPdfRefused extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QuotationPdfRefused'
  }
}

export interface QuotationPdfOptions {
  role: SystemRole | string | null
  /** Injectable for a deterministic `Date:` line in tests. */
  now?: Date
  /** The heading the stored PDF carries; a pro forma is built from the same snapshot. */
  docType?: 'Quotation' | 'Pro Forma'
}

/**
 * Builds the complete quotation document for one booking, or throws a
 * `QuotationPdfRefused` carrying the sentence the operator must read.
 */
export async function buildQuotationPdfData(
  bookingIdOrNo: string,
  options: QuotationPdfOptions,
): Promise<DocumentPdfData> {
  const role = (options.role ?? 'Client') as SystemRole

  // Law 6 — a priced document is not assembled for a role that cannot see money.
  if (!canViewMoney(role)) {
    throw new QuotationPdfRefused(
      'Your role cannot view financial documents, so a priced quotation cannot be produced. ' +
        'Ask an Owner, Admin, Manager, Coordinator or Accounts user to issue it.',
    )
  }

  const now = options.now ?? new Date()
  const docType = options.docType ?? 'Quotation'
  const canonical = await fetchCanonicalBooking(bookingIdOrNo, { withDeposit: true })
  if (!canonical) {
    throw new QuotationPdfRefused(
      `No booking numbered ${bookingIdOrNo} exists, so there is no quotation to produce.`,
    )
  }
  if (canonical.isCancelled) {
    throw new QuotationPdfRefused(
      `${canonical.bookingNo} was cancelled. A cancellation charge is not defined, so no quotation can be issued for it.`,
    )
  }

  // RULING 2026-12-18: a pro forma is allowed while the booking's only invoice is a Draft.
  const preview = await previewInvoiceForBooking(canonical.bookingNo, role, now, {
    allowDraftInvoice: docType === 'Pro Forma',
  })
  if (preview.kind === 'refused') {
    throw new QuotationPdfRefused(preview.reason)
  }
  if (preview.kind === 'already-invoiced') {
    throw new QuotationPdfRefused(
      `${preview.bookingNo} already has ${preview.existing.invoiceNo ?? 'a draft invoice'}. ` +
        'The issued invoice is the financial record; a second priced quotation is not produced from it.',
    )
  }
  if (!preview.transportKnown) {
    throw new QuotationPdfRefused(
      'Transport charges are not readable by your role, so the quotation total would be short by an amount ' +
        'this screen cannot see. Ask an Owner, Admin or Coordinator to issue this quotation.',
    )
  }

  // The invoice bills at the booking's own stored rate (create_invoice prefers
  // bookings.vat_rate), so the quotation must too; Settings is only the fallback
  // for a booking that carries none (sweep 2026-12-18 #2).
  const storedVatPercent = preview.bookingVatPercent ?? null
  const vatPercent = storedVatPercent ?? Number(getSetting('vatRatePercent'))
  if (!Number.isFinite(vatPercent) || vatPercent < 0 || vatPercent > 100) {
    throw new QuotationPdfRefused(
      storedVatPercent !== null
        ? `The VAT rate stored on ${preview.bookingNo} is not a valid percentage, so no total can be shown.`
        : 'The VAT rate in Settings ▸ Finance is not a valid percentage, so no total can be shown. Correct it and retry.',
    )
  }

  // Law 1 — the engine alone owns the calculation order. No figure is recomputed here.
  const breakdown = price({
    equipment: preview.buckets.equipment,
    subRental: preview.buckets.subRental,
    services: preview.buckets.services,
    crew: preview.buckets.crew,
    transport: preview.buckets.transport,
    discountPercent: preview.discountPercent,
    vatPercent,
    payments: rupees(0),
  })

  const lines: InvoicePdfLine[] = preview.lines.map((line) => ({
    description: line.description,
    quantity: line.qty,
    rentalDays: line.days,
    ratePaisa: line.ratePaisa,
    totalPaisa: line.netPaisa,
  }))

  const totals: DocumentPdfTotals = {
    subtotalPaisa: breakdown.subtotal,
    discountPaisa: breakdown.discount,
    discountPercent: preview.discountPercent,
    taxablePaisa: breakdown.taxable,
    vatPercent,
    vatPaisa: breakdown.vat,
    totalPaisa: breakdown.rentalTotal,
    // Law 5 — the refundable deposit is its own line and never part of the total.
    ...(canonical.depositRequired === null ? {} : { depositPaisa: canonical.depositRequired }),
  }

  return {
    documentNo: `quote-${canonical.id}`,
    title: `${docType} · ${formatBookingNo(canonical.bookingNo)}`,
    docType,
    clientName: canonical.client.name,
    bookingNo: canonical.bookingNo,
    project: canonical.project,
    dateAd: now.toISOString(),
    validUntilAd: canonical.quoteExpiresAtAd,
    lines,
    totals,
  }
}

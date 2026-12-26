import { formatMoney } from '../money'
import type { DepositMovementRow } from '../queries/deposits'
import { fetchInvoiceCompany } from '../queries/invoiceCompany'
import { exportDocumentPdf } from './exportPdf'
import type { DocumentPdfData, InvoicePdfCompany } from './generatePdf'

export interface DepositReceiptBooking {
  id: string
  bookingNo: string
  clientName: string
}

/** The receipt for one stored movement. Its number is the movement's own, so a reprint is the same receipt. */
export function depositReceiptData(booking: DepositReceiptBooking, movement: DepositMovementRow, company?: InvoicePdfCompany): DocumentPdfData {
  const refund = movement.type === 'Released'
  return {
    documentNo: movement.movementNo,
    title: refund ? 'Security deposit returned' : 'Refundable security deposit received',
    docType: refund ? 'Refund' : 'Receipt',
    clientName: booking.clientName,
    bookingNo: booking.bookingNo,
    dateAd: movement.createdAt,
    ...(company ? { company } : {}),
    contentParagraphs: [
      `${refund ? 'Amount returned' : 'Amount received'}: ${formatMoney(movement.amount)}`,
      ...(movement.method ? [`Paid by: ${movement.method}`] : []),
      ...(movement.reference ? [`Reference: ${movement.reference}`] : []),
      refund
        ? `This amount was returned to the client from the security deposit held for rental ${booking.bookingNo}.`
        : `This is a refundable security deposit held for rental ${booking.bookingNo}. It is not a rental payment, is not part of the invoice and carries no VAT.`,
    ],
  }
}

export async function downloadDepositReceipt(booking: DepositReceiptBooking, movement: DepositMovementRow): Promise<void> {
  const company = await fetchInvoiceCompany(booking.id).catch(() => undefined)
  await exportDocumentPdf(depositReceiptData(booking, movement, company), { uploadToStorage: false, download: true })
}

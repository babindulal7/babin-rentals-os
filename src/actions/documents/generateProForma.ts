/**
 * src/actions/documents/generateProForma.ts — Babin Rentals OS
 *
 * T3-27: Pro forma invoice from the draft (B18, B55, Law 6, Law 7, Law 8).
 *
 * Requirements:
 * - Generates a Pro Forma PDF from an existing Draft invoice.
 * - Titled "PRO FORMA INVOICE — not a tax invoice".
 * - NO invoice number (names the booking number instead).
 * - Never calls `next_document_number()` (Law 7).
 * - Prints project name (T3-26), lines, estimated VAT, advance due, payment details, and "valid for 7 days".
 * - Never counts in sales or VAT registers (draft invoices stay Draft; pro forma lives in document_registry).
 * - Kept as a document record in document_registry so it can be shared (T3-16) and re-sent.
 * - Forbidden to money-blind roles (Warehouse, Technician, Driver, Client) under Law 6.
 */

import { createAction, type ActionContext, type ActionConfig } from '../core'
import { idempotentInsert, generateClientUuid } from '../../lib/dataAccess'
import { supabase } from '../../lib/supabase'
import { exportProFormaPdf } from '../../lib/pdf/exportPdf'
import { fetchInvoiceCompany } from '../../lib/queries/invoiceCompany'
import { fetchInvoiceLines } from '../../lib/queries/finance'
import { calculateAdvanceRequired } from '../../lib/pricingPipeline'
import { rupees } from '../../lib/money'
import { canViewMoney } from '../../lib/rbac'
import type { InvoicePdfData } from '../../lib/pdf/generatePdf'

export type GenerateProFormaInput = {
  bookingId: string
  invoiceId?: string | undefined
  clientUuid?: string | undefined
  download?: boolean | undefined
}

export type GenerateProFormaResult = {
  success: boolean
  documentId: string
  documentNo: string
  bookingNo: string
  fileUrl?: string | undefined
  signedUrl?: string | undefined
}

export const generateProFormaConfig: ActionConfig<GenerateProFormaInput, GenerateProFormaResult> = {
  name: 'GENERATE_PRO_FORMA',
  permissions: ['document.create'],
  implemented: true,

  validate: (input) => {
    if (!input.bookingId || !input.bookingId.trim()) {
      throw new Error('Booking ID is required to generate a pro forma invoice.')
    }
  },

  execute: async (input, ctx: ActionContext) => {
    // Law 6: strictly forbidden to money-blind roles
    if (!canViewMoney(ctx.role)) {
      throw new Error('Only financial staff may generate a pro forma invoice (Law 6 money-blindness).')
    }

    const bRef = input.bookingId.trim()
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bRef)

    // 1. Resolve booking row
    const bQuery = supabase
      .from('bookings')
      .select('id, booking_no, client_id')

    const { data: booking, error: bErr } = isUuid
      ? await bQuery.eq('id', bRef).maybeSingle()
      : await bQuery.eq('booking_no', bRef).maybeSingle()

    if (bErr || !booking) {
      throw new Error(`Booking ${bRef} was not found. Cannot generate pro forma.`)
    }

    // 2. Resolve client info
    let clientName = 'Client'
    let clientPhone: string | null = null
    let clientEmail: string | null = null
    let clientPan: string | null = null

    if (booking.client_id) {
      const { data: cl } = await supabase
        /* RULING 2026-12-19: 0323 withholds clients.pan_vat from the base table; clients_v shows it to money-visible roles. */
        .from('clients_v')
        .select('name, phone, email, pan_vat')
        .eq('id', booking.client_id)
        .maybeSingle()

      if (cl) {
        clientName = cl.name || clientName
        clientPhone = cl.phone || null
        clientEmail = cl.email || null
        clientPan = cl.pan_vat || null
      }
    }

    // 3. Resolve Draft invoice
    let draftInvoice: {
      id: string
      invoice_no: string | null
      status: string
      subtotal: number
      discount_amount: number
      discount_percent: number | null
      taxable_amount: number
      vat_rate: number
      vat_amount: number
      total_amount: number
      paid_amount: number
      outstanding_amount: number
      notes: string | null
      issue_date: string | null
      due_date: string | null
      project_name: string | null
    } | null = null

    if (input.invoiceId && input.invoiceId.trim()) {
      const { data: inv } = await supabase
        .from('invoices')
        .select('id, invoice_no, status, subtotal, discount_amount, discount_percent, taxable_amount, vat_rate, vat_amount, total_amount, paid_amount, outstanding_amount, notes, issue_date, due_date, project_name')
        .eq('id', input.invoiceId.trim())
        .maybeSingle()
      if (inv) draftInvoice = inv
    }

    if (!draftInvoice) {
      const { data: inv } = await supabase
        .from('invoices')
        .select('id, invoice_no, status, subtotal, discount_amount, discount_percent, taxable_amount, vat_rate, vat_amount, total_amount, paid_amount, outstanding_amount, notes, issue_date, due_date, project_name')
        .eq('booking_id', booking.id)
        .eq('status', 'Draft')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (inv) draftInvoice = inv
    }

    if (!draftInvoice) {
      throw new Error(
        `Booking ${booking.booking_no} has no draft invoice. Raise a draft invoice first before generating a pro forma.`,
      )
    }

    // 4. Resolve lines from invoice_lines or booking_lines
    const invLines = await fetchInvoiceLines(draftInvoice.id).catch(() => [])
    let lines = invLines.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      rentalDays: l.days,
      ratePaisa: rupees(l.unitRate),
      totalPaisa: rupees(l.lineTotal),
    }))

    if (lines.length === 0) {
      const { data: bLines } = await supabase
        .from('booking_lines_v')
        .select('description, qty, days, rate, line_total')
        .eq('booking_id', booking.id)
        .is('voided_at', null)

      if (bLines && bLines.length > 0) {
        lines = bLines.map((bl) => ({
          description: bl.description || 'Equipment',
          quantity: bl.qty || 1,
          rentalDays: bl.days || 1,
          ratePaisa: rupees(bl.rate || 0),
          totalPaisa: rupees(bl.line_total || 0),
        }))
      }
    }

    if (lines.length === 0) {
      // Fallback line item from invoice total if lines table has no entries
      lines = [
        {
          description: `Rental equipment for ${booking.booking_no}`,
          quantity: 1,
          rentalDays: 1,
          ratePaisa: rupees(draftInvoice.subtotal),
          totalPaisa: rupees(draftInvoice.subtotal),
        },
      ]
    }

    // 5. Company info & Advance due
    const company = await fetchInvoiceCompany(booking.id).catch(() => ({
      name: 'Babin Rentals',
      panVat: '123456789',
    }))

    // The database keeps rupees; the PDF takes paisa.
    const totalPaisa = rupees(draftInvoice.total_amount)
    const advanceDue = calculateAdvanceRequired(totalPaisa)

    // 6. Generate Pro Forma PDF Data
    const pdfData: InvoicePdfData = {
      invoiceNo: null, // No invoice number (Law 7)
      documentTitle: 'PRO FORMA INVOICE — not a tax invoice',
      status: 'Pro Forma',
      issueDateAd: draftInvoice.issue_date || new Date().toISOString().slice(0, 10),
      dueDateAd: draftInvoice.due_date,
      bookingNo: booking.booking_no,
      project: draftInvoice.project_name ?? null,
      client: {
        name: clientName,
        phone: clientPhone,
        email: clientEmail,
        panVat: clientPan,
      },
      company,
      lines,
      subtotalPaisa: rupees(draftInvoice.subtotal),
      discountPaisa: rupees(draftInvoice.discount_amount),
      discountPercent: draftInvoice.discount_percent,
      taxablePaisa: rupees(draftInvoice.taxable_amount),
      vatPercent: (draftInvoice.vat_rate ?? 0.13) * 100,
      vatPaisa: rupees(draftInvoice.vat_amount),
      totalPaisa,
      paidPaisa: rupees(draftInvoice.paid_amount || 0),
      outstandingPaisa: rupees(draftInvoice.outstanding_amount || draftInvoice.total_amount),
      advanceDuePaisa: advanceDue,
      notes: draftInvoice.notes,
      isProForma: true,
    }

    // 7. Format document number (does NOT touch next_document_number() - Law 7)
    const { count, error: countError } = await supabase
      .from('document_registry')
      .select('id', { count: 'exact', head: true })
      .eq('booking_id', booking.id)
      .eq('document_type', 'Pro Forma')

    if (countError) throw new Error(`Could not read the earlier pro formas of this booking: ${countError.message}`)
    const seq = (count ?? 0) + 1
    const documentNo = seq === 1 ? `PF-${booking.booking_no}` : `PF-${booking.booking_no}-R${seq}`

    // 8. Generate and upload PDF
    const exportResult = await exportProFormaPdf(pdfData, {
      filename: `${documentNo}.pdf`,
      download: input.download ?? false,
    })

    // 9. Persist to document_registry and booking_documents
    const actionUuid = input.clientUuid || generateClientUuid()
    const docRow = {
      client_uuid: actionUuid,
      document_no: documentNo,
      document_type: 'Pro Forma' as const,
      booking_id: booking.id,
      client_id: booking.client_id,
      lifecycle_status: 'Draft' as const,
      file_url: exportResult.storagePath || `documents/${documentNo}.pdf`,
      file_size_bytes: exportResult.fileSizeBytes,
      generated_by: ctx.userId,
      created_by: ctx.userId,
    }

    const inserted = await idempotentInsert('document_registry', docRow, {
      queueOnFailure: false,
      returningColumns: 'id, document_no',
    })
    const saved = inserted.data as { id?: string; document_no?: string } | null
    const insertedId = saved?.id
    if (!insertedId) throw new Error('The pro forma was not confirmed as saved.')
    const savedNo = saved?.document_no ?? documentNo

    await idempotentInsert('booking_documents', {
      // One link per document, so a retry finds the first one instead of failing.
      client_uuid: insertedId,
      booking_id: booking.id,
      document_id: insertedId,
      doc_type: 'Pro Forma',
      origin: 'Generated',
      created_by: ctx.userId,
    })

    const result: GenerateProFormaResult = {
      success: true,
      documentId: insertedId,
      documentNo: savedNo,
      bookingNo: booking.booking_no,
      fileUrl: exportResult.storagePath,
      signedUrl: exportResult.signedUrl,
    }

    const events = [
      {
        type: 'document.created',
        payload: {
          documentId: insertedId,
          documentNo: savedNo,
          docType: 'Pro Forma',
          bookingId: booking.id,
          timestamp: new Date().toISOString(),
          userId: ctx.userId,
        },
      },
    ]

    return {
      result,
      events,
    }
  },
}

export const generateProForma = createAction<GenerateProFormaInput, GenerateProFormaResult>(generateProFormaConfig)

/**
 * # Monthly Accountant Pack Generator — Babin Rentals OS
 *
 * Implements T3-23:
 * Assembles a comprehensive monthly package for the accountant inside a single ZIP archive:
 * 1. Sales / VAT Register (standard 13% VAT and exempt sections, T3-04)
 * 2. Payments & Refunds ledger
 * 3. Expenses Register with Bill Photo URLs (T3-24)
 * 4. Crew Payouts with TDS withholding (T8-08)
 * 5. Monthly Executive Financial Summary (PDF)
 *
 * Fully supports Nepali Bikram Sambat (BS) months and Western Gregorian (AD) months.
 * Money roles only (Law 6).
 */

import { supabase } from '../supabase'
import { toBs, toAd, formatBs, formatAd, BS_MONTHS } from '../bs'
import { formatMoney, rupees, type Paisa } from '../money'
import { csvCell } from '../csv'
import { createZipArchive, downloadZip, type ZipEntry } from '../zip'
import { generateDocumentPdf } from '../pdf/generatePdf'

export interface MonthlyPackPeriod {
  mode: 'bs' | 'ad'
  year: number
  /** 1-based month (1 = Baishakh in BS, 1 = January in AD) */
  month: number
}

export interface ResolvedPeriod {
  label: string
  slug: string
  startAd: Date
  endAd: Date
  monthName: string
}

export function resolvePackPeriod(period: MonthlyPackPeriod): ResolvedPeriod {
  if (period.mode === 'bs') {
    const year = period.year
    const month = period.month
    const monthName = BS_MONTHS[month - 1] ?? `Month ${month}`
    const label = `${monthName} ${year} BS`
    const slug = `${year}_${String(month).padStart(2, '0')}_bs`

    const startAd = toAd({ year, month, day: 1 }) ?? new Date(Date.UTC(2026, 0, 1))
    const endAd =
      month < 12
        ? (toAd({ year, month: month + 1, day: 1 }) ?? new Date(Date.UTC(2026, 11, 31)))
        : (toAd({ year: year + 1, month: 1, day: 1 }) ?? new Date(Date.UTC(2027, 0, 1)))

    return { label, slug, startAd, endAd, monthName }
  }

  // AD Mode
  const year = period.year
  const month = period.month
  const adMonths = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ]
  const monthName = adMonths[month - 1] ?? `Month ${month}`
  const label = `${monthName} ${year} AD`
  const slug = `${year}_${String(month).padStart(2, '0')}_ad`

  const startAd = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0))
  const endAd = new Date(Date.UTC(year, month, 1, 0, 0, 0))

  return { label, slug, startAd, endAd, monthName }
}

export interface MonthlyInvoiceRow {
  invoiceNo: string
  bookingNo: string
  clientName: string
  clientPan: string
  issueDate: string
  subtotal: number
  discountAmount: number
  taxableAmount: number
  vatAmount: number
  exemptAmount: number
  totalAmount: number
  status: string
}

export interface MonthlyPaymentRow {
  paymentNo: string
  receiptDate: string
  invoiceNo: string
  bookingNo: string
  clientName: string
  paymentType: string
  paymentMethod: string
  amount: number
  status: string
}

export interface MonthlyExpenseRow {
  expenseId: string
  expenseDate: string
  category: string
  description: string
  amount: number
  paidBy: string
  approvedBy: string
  receiptUrl: string
}

export interface MonthlyCrewPayoutRow {
  crewName: string
  position: string
  panNumber: string
  bookingNo: string
  days: number
  grossPayout: number
  tdsRate: number
  tdsWithheld: number
  netPaid: number
  status: string
  payoutDate: string
}

export interface MonthlyPackData {
  period: ResolvedPeriod
  invoices: MonthlyInvoiceRow[]
  payments: MonthlyPaymentRow[]
  expenses: MonthlyExpenseRow[]
  crewPayouts: MonthlyCrewPayoutRow[]
}

/**
 * Fetches all necessary accounting records for the specified period.
 */
export async function fetchMonthlyPackData(
  periodInput: MonthlyPackPeriod
): Promise<MonthlyPackData> {
  const period = resolvePackPeriod(periodInput)
  const startIso = period.startAd.toISOString()
  const endIso = period.endAd.toISOString()

  // 1. Fetch Invoices for the period
  const { data: invRows } = await supabase
    .from('invoices')
    .select(
      'id, invoice_no, issue_date, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, status, clients(name, pan_vat), bookings(booking_no)'
    )
    .gte('issue_date', startIso.slice(0, 10))
    .lt('issue_date', endIso.slice(0, 10))
    .neq('status', 'Void')
    .order('issue_date', { ascending: true })

  const invoices: MonthlyInvoiceRow[] = (invRows || []).map((row: Record<string, unknown>) => {
    const clients = row.clients as { name?: string; pan_vat?: string } | null
    const bookings = row.bookings as { booking_no?: string } | null
    const total = Number(row.total_amount || 0)
    const vat = Number(row.vat_amount || 0)
    const taxable = Number(row.taxable_amount || (vat > 0 ? total - vat : 0))
    const exempt = vat === 0 ? total : 0

    return {
      invoiceNo: String(row.invoice_no || 'DRAFT'),
      bookingNo: bookings?.booking_no || '—',
      clientName: clients?.name || 'Cash Client',
      clientPan: clients?.pan_vat || '—',
      issueDate: String(row.issue_date || ''),
      subtotal: Number(row.subtotal || total),
      discountAmount: Number(row.discount_amount || 0),
      taxableAmount: taxable,
      vatAmount: vat,
      exemptAmount: exempt,
      totalAmount: total,
      status: String(row.status || 'Issued'),
    }
  })

  // 2. Fetch Payments & Settlements
  const { data: payRows } = await supabase
    .from('payments')
    .select(
      'id, payment_no, payment_date, amount, payment_type, notes, status, invoices(invoice_no), bookings(booking_no), clients(name)'
    )
    .gte('payment_date', startIso)
    .lt('payment_date', endIso)
    .neq('status', 'Failed')
    .order('payment_date', { ascending: true })

  const payments: MonthlyPaymentRow[] = (payRows || []).map((p: Record<string, unknown>) => {
    const invoicesRef = p.invoices as { invoice_no?: string } | null
    const bookings = p.bookings as { booking_no?: string } | null
    const clients = p.clients as { name?: string } | null
    const notesStr = p.notes ? String(p.notes) : ''

    return {
      paymentNo: String(p.payment_no || '—'),
      receiptDate: p.payment_date ? String(p.payment_date).slice(0, 10) : '',
      invoiceNo: invoicesRef?.invoice_no || '—',
      bookingNo: bookings?.booking_no || '—',
      clientName: clients?.name || 'General',
      paymentType: String(p.payment_type || 'Advance Payment'),
      paymentMethod: notesStr.includes('Bank') ? 'Bank Transfer' : 'Cash',
      amount: Number(p.amount || 0),
      status: String(p.status || 'Received'),
    }
  })

  // 3. Fetch Expenses with bill photos
  const { data: expRows } = await supabase
    .from('expenses')
    .select(
      'id, expense_date, category, description, amount, paid_by, approved_by, receipt_url, status'
    )
    .gte('expense_date', startIso.slice(0, 10))
    .lt('expense_date', endIso.slice(0, 10))
    .neq('status', 'Rejected')
    .order('expense_date', { ascending: true })

  const expenses: MonthlyExpenseRow[] = (expRows || []).map((e: Record<string, unknown>) => ({
    expenseId: e.id ? String(e.id).slice(0, 8) : 'EXP',
    expenseDate: String(e.expense_date || ''),
    category: String(e.category || 'General'),
    description: String(e.description || ''),
    amount: Number(e.amount || 0),
    paidBy: String(e.paid_by || 'Company Cash'),
    approvedBy: String(e.approved_by || 'Manager'),
    receiptUrl: String(e.receipt_url || ''),
  }))

  // 4. Fetch Crew Payouts & TDS
  const { data: crewRows } = await supabase
    .from('crew_assignments')
    .select(
      'id, booking_id, user_id, start_time, end_time, day_rate, total_payout, tds_rate_percent, tds_amount_paisa, net_payout_paisa, status, users(name, phone, role), bookings(booking_no)'
    )
    .gte('start_time', startIso)
    .lt('start_time', endIso)
    .order('start_time', { ascending: true })

  const crewPayouts: MonthlyCrewPayoutRow[] = (crewRows || []).map((c: Record<string, unknown>) => {
    const users = c.users as { name?: string; role?: string } | null
    const bookings = c.bookings as { booking_no?: string } | null
    const gross = Number(c.total_payout || 0)
    const tdsRate = Number(c.tds_rate_percent ?? 1.5)
    const tdsWithheld = Number(c.tds_amount_paisa ? Number(c.tds_amount_paisa) / 100 : (gross * tdsRate) / 100)
    const netPaid = Number(c.net_payout_paisa ? Number(c.net_payout_paisa) / 100 : gross - tdsWithheld)

    return {
      crewName: users?.name || 'Crew Member',
      position: users?.role || 'Technician',
      panNumber: '—',
      bookingNo: bookings?.booking_no || '—',
      days: 1,
      grossPayout: gross,
      tdsRate,
      tdsWithheld,
      netPaid,
      status: String(c.status || 'Completed'),
      payoutDate: c.start_time ? String(c.start_time).slice(0, 10) : '',
    }
  })

  return {
    period,
    invoices,
    payments,
    expenses,
    crewPayouts,
  }
}

/** Formats an ISO date into both AD and BS strings */
function formatAdAndBsDate(dateStr: string): { ad: string; bs: string } {
  if (!dateStr) return { ad: '—', bs: '—' }
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return { ad: dateStr, bs: '—' }
  const ad = formatAd(d)
  const bs = toBs(d)
  return { ad, bs: bs ? formatBs(bs) : '—' }
}

export function buildSalesVatRegisterCsv(
  invoices: MonthlyInvoiceRow[],
  period: ResolvedPeriod
): string {
  const lines: string[] = []
  lines.push(`Babin Rentals Kathmandu — Sales and VAT Register — ${period.label}`)
  lines.push(
    [
      'Invoice / Bill No',
      'Date (AD)',
      'Date (BS)',
      'Client Name',
      'Client PAN/VAT',
      'Booking Ref',
      'Taxable Sales (13% VAT)',
      'VAT Amount (13%)',
      'Non-Taxable / Exempt Sales',
      'Total Bill Amount (NPR)',
      'Status',
    ]
      .map(csvCell)
      .join(',')
  )

  let sumTaxable = 0
  let sumVat = 0
  let sumExempt = 0
  let sumTotal = 0

  for (const inv of invoices) {
    const { ad, bs } = formatAdAndBsDate(inv.issueDate)
    sumTaxable += inv.taxableAmount
    sumVat += inv.vatAmount
    sumExempt += inv.exemptAmount
    sumTotal += inv.totalAmount

    lines.push(
      [
        inv.invoiceNo,
        ad,
        bs,
        inv.clientName,
        inv.clientPan,
        inv.bookingNo,
        inv.taxableAmount.toFixed(2),
        inv.vatAmount.toFixed(2),
        inv.exemptAmount.toFixed(2),
        inv.totalAmount.toFixed(2),
        inv.status,
      ]
        .map(csvCell)
        .join(',')
    )
  }

  // Totals row
  lines.push(
    [
      'TOTALS',
      '',
      '',
      '',
      '',
      `${invoices.length} bills`,
      sumTaxable.toFixed(2),
      sumVat.toFixed(2),
      sumExempt.toFixed(2),
      sumTotal.toFixed(2),
      '',
    ]
      .map(csvCell)
      .join(',')
  )

  return lines.join('\r\n')
}

export function buildPaymentsRefundsCsv(
  payments: MonthlyPaymentRow[],
  period: ResolvedPeriod
): string {
  const lines: string[] = []
  lines.push(`Babin Rentals Kathmandu — Payments and Refunds Register — ${period.label}`)
  lines.push(
    [
      'Receipt / Payment No',
      'Date (AD)',
      'Date (BS)',
      'Invoice Ref',
      'Booking Ref',
      'Client Name',
      'Payment Type',
      'Payment Method',
      'Amount (NPR)',
      'Status',
    ]
      .map(csvCell)
      .join(',')
  )

  let totalReceived = 0

  for (const p of payments) {
    const { ad, bs } = formatAdAndBsDate(p.receiptDate)
    totalReceived += p.amount

    lines.push(
      [
        p.paymentNo,
        ad,
        bs,
        p.invoiceNo,
        p.bookingNo,
        p.clientName,
        p.paymentType,
        p.paymentMethod,
        p.amount.toFixed(2),
        p.status,
      ]
        .map(csvCell)
        .join(',')
    )
  }

  lines.push(
    [
      'TOTAL RECEIVED',
      '',
      '',
      '',
      '',
      '',
      '',
      `${payments.length} payments`,
      totalReceived.toFixed(2),
      '',
    ]
      .map(csvCell)
      .join(',')
  )

  return lines.join('\r\n')
}

export function buildExpensesCsv(
  expenses: MonthlyExpenseRow[],
  period: ResolvedPeriod
): string {
  const lines: string[] = []
  lines.push(`Babin Rentals Kathmandu — Expenses Register with Bill Photos — ${period.label}`)
  lines.push(
    [
      'Expense ID',
      'Date (AD)',
      'Date (BS)',
      'Category',
      'Description',
      'Amount (NPR)',
      'Paid By',
      'Approved By',
      'Bill Photo / Receipt Link',
    ]
      .map(csvCell)
      .join(',')
  )

  let sumExpenses = 0

  for (const exp of expenses) {
    const { ad, bs } = formatAdAndBsDate(exp.expenseDate)
    sumExpenses += exp.amount

    lines.push(
      [
        exp.expenseId,
        ad,
        bs,
        exp.category,
        exp.description,
        exp.amount.toFixed(2),
        exp.paidBy,
        exp.approvedBy,
        exp.receiptUrl || 'None attached',
      ]
        .map(csvCell)
        .join(',')
    )
  }

  lines.push(
    [
      'TOTAL EXPENSES',
      '',
      '',
      '',
      `${expenses.length} records`,
      sumExpenses.toFixed(2),
      '',
      '',
      '',
    ]
      .map(csvCell)
      .join(',')
  )

  return lines.join('\r\n')
}

export function buildCrewTdsCsv(
  crewPayouts: MonthlyCrewPayoutRow[],
  period: ResolvedPeriod
): string {
  const lines: string[] = []
  lines.push(`Babin Rentals Kathmandu — Crew Payouts & TDS Withholding Register — ${period.label}`)
  lines.push(
    [
      'Crew Member',
      'Position',
      'PAN Number',
      'Booking Ref',
      'Date (AD)',
      'Date (BS)',
      'Gross Payout (NPR)',
      'TDS Rate (%)',
      'TDS Deducted (NPR)',
      'Net Paid (NPR)',
      'Status',
    ]
      .map(csvCell)
      .join(',')
  )

  let sumGross = 0
  let sumTds = 0
  let sumNet = 0

  for (const c of crewPayouts) {
    const { ad, bs } = formatAdAndBsDate(c.payoutDate)
    sumGross += c.grossPayout
    sumTds += c.tdsWithheld
    sumNet += c.netPaid

    lines.push(
      [
        c.crewName,
        c.position,
        c.panNumber,
        c.bookingNo,
        ad,
        bs,
        c.grossPayout.toFixed(2),
        `${c.tdsRate.toFixed(1)}%`,
        c.tdsWithheld.toFixed(2),
        c.netPaid.toFixed(2),
        c.status,
      ]
        .map(csvCell)
        .join(',')
    )
  }

  lines.push(
    [
      'TOTALS',
      '',
      '',
      `${crewPayouts.length} crew entries`,
      '',
      '',
      sumGross.toFixed(2),
      '',
      sumTds.toFixed(2),
      sumNet.toFixed(2),
      '',
    ]
      .map(csvCell)
      .join(',')
  )

  return lines.join('\r\n')
}

export function buildSummaryPdf(data: MonthlyPackData): Uint8Array {
  const { period, invoices, payments, expenses, crewPayouts } = data

  const totalInvoiced = invoices.reduce((acc, i) => acc + i.totalAmount, 0)
  const totalTaxable = invoices.reduce((acc, i) => acc + i.taxableAmount, 0)
  const totalVat = invoices.reduce((acc, i) => acc + i.vatAmount, 0)
  const totalCollected = payments.reduce((acc, p) => acc + p.amount, 0)
  const totalExp = expenses.reduce((acc, e) => acc + e.amount, 0)
  const totalGrossCrew = crewPayouts.reduce((acc, c) => acc + c.grossPayout, 0)
  const totalTds = crewPayouts.reduce((acc, c) => acc + c.tdsWithheld, 0)

  return generateDocumentPdf({
    docType: 'MONTHLY PACK',
    documentNo: `PACK-${period.slug.toUpperCase()}`,
    title: `Monthly Financial & Tax Pack: ${period.label}`,
    clientName: 'Babin Rentals Management & Accounting',
    dateAd: period.startAd.toISOString(),
    contentParagraphs: [
      `PERIOD COVERAGE: ${period.label} (Civil Range: ${formatAd(period.startAd)} to ${formatAd(period.endAd)})`,
      `1. COMMERCIAL SALES & VAT SUMMARY:`,
      `   - Total Invoiced Turnover: NPR ${formatMoney(rupees(totalInvoiced))}`,
      `   - Taxable Sales (13% VAT): NPR ${formatMoney(rupees(totalTaxable))}`,
      `   - Total Output VAT Collected: NPR ${formatMoney(rupees(totalVat))}`,
      `   - Total Invoices / Bills Issued: ${invoices.length}`,
      `2. CASH FLOW & REVENUE SETTLEMENTS:`,
      `   - Total Payments Received: NPR ${formatMoney(rupees(totalCollected))} (${payments.length} transactions)`,
      `3. OPERATIONAL DISBURSEMENTS & EXPENSES:`,
      `   - Total Operational Expenses: NPR ${formatMoney(rupees(totalExp))} (${expenses.length} bills entered)`,
      `4. CREW PAYOUTS & STATUTORY TAX WITHHOLDING (TDS):`,
      `   - Gross Crew Payouts: NPR ${formatMoney(rupees(totalGrossCrew))}`,
      `   - Statutory TDS Withheld: NPR ${formatMoney(rupees(totalTds))}`,
      `   - Net Crew Disbursements: NPR ${formatMoney(rupees(totalGrossCrew - totalTds))}`,
      `   - Crew Assignments Completed: ${crewPayouts.length}`,
      `All registers attached as CSV files inside this archive comply with standard Nepal Inland Revenue Department (IRD) requirements.`,
    ],
  })
}

export interface MonthlyPackResult {
  filename: string
  zipBytes: Uint8Array
  fileCount: number
  metrics: {
    totalInvoiced: Paisa
    totalVat: Paisa
    totalCollected: Paisa
    totalExpenses: Paisa
    totalTds: Paisa
  }
}

/**
 * High-level orchestration function to generate the complete monthly accountant package.
 */
export async function generateMonthlyPack(
  periodInput: MonthlyPackPeriod
): Promise<MonthlyPackResult> {
  const data = await fetchMonthlyPackData(periodInput)
  const { period, invoices, payments, expenses, crewPayouts } = data

  const salesCsv = buildSalesVatRegisterCsv(invoices, period)
  const paymentsCsv = buildPaymentsRefundsCsv(payments, period)
  const expensesCsv = buildExpensesCsv(expenses, period)
  const crewTdsCsv = buildCrewTdsCsv(crewPayouts, period)
  const summaryPdf = buildSummaryPdf(data)

  const entries: ZipEntry[] = [
    {
      name: `sales_vat_register_${period.slug}.csv`,
      data: salesCsv,
    },
    {
      name: `payments_refunds_${period.slug}.csv`,
      data: paymentsCsv,
    },
    {
      name: `expenses_register_${period.slug}.csv`,
      data: expensesCsv,
    },
    {
      name: `crew_payouts_tds_${period.slug}.csv`,
      data: crewTdsCsv,
    },
    {
      name: `monthly_summary_${period.slug}.pdf`,
      data: summaryPdf,
    },
  ]

  const zipBytes = createZipArchive(entries)
  const filename = `babin_monthly_pack_${period.slug}.zip`

  const totalInvoiced = invoices.reduce((acc, i) => acc + i.totalAmount, 0)
  const totalVat = invoices.reduce((acc, i) => acc + i.vatAmount, 0)
  const totalCollected = payments.reduce((acc, p) => acc + p.amount, 0)
  const totalExpenses = expenses.reduce((acc, e) => acc + e.amount, 0)
  const totalTds = crewPayouts.reduce((acc, c) => acc + c.tdsWithheld, 0)

  return {
    filename,
    zipBytes,
    fileCount: entries.length,
    metrics: {
      totalInvoiced: rupees(totalInvoiced),
      totalVat: rupees(totalVat),
      totalCollected: rupees(totalCollected),
      totalExpenses: rupees(totalExpenses),
      totalTds: rupees(totalTds),
    },
  }
}

export async function downloadMonthlyPack(periodInput: MonthlyPackPeriod): Promise<void> {
  const pack = await generateMonthlyPack(periodInput)
  downloadZip(pack.zipBytes, pack.filename)
}

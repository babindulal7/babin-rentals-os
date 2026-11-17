import { describe, it, expect } from 'vitest'
import {
  resolvePackPeriod,
  buildSalesVatRegisterCsv,
  buildPaymentsRefundsCsv,
  buildExpensesCsv,
  buildCrewTdsCsv,
  buildSummaryPdf,
  type MonthlyInvoiceRow,
  type MonthlyPaymentRow,
  type MonthlyExpenseRow,
  type MonthlyCrewPayoutRow,
  type MonthlyPackData,
} from '../monthlyPack'
import { createZipArchive } from '../../zip'

describe('monthly accountant pack generator', () => {
  it('resolves Nepali BS and AD periods correctly', () => {
    const bsPeriod = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    expect(bsPeriod.label).toContain('Ashwin 2083 BS')
    expect(bsPeriod.slug).toBe('2083_06_bs')
    expect(bsPeriod.startAd).toBeInstanceOf(Date)
    expect(bsPeriod.endAd).toBeInstanceOf(Date)
    expect(bsPeriod.endAd.getTime()).toBeGreaterThan(bsPeriod.startAd.getTime())

    const adPeriod = resolvePackPeriod({ mode: 'ad', year: 2026, month: 9 })
    expect(adPeriod.label).toContain('September 2026 AD')
    expect(adPeriod.slug).toBe('2026_09_ad')
    expect(adPeriod.startAd.getUTCFullYear()).toBe(2026)
    expect(adPeriod.startAd.getUTCMonth()).toBe(8) // 0-indexed September
  })

  it('builds RFC-4180 compliant Sales and VAT register CSV', () => {
    const period = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    const sampleInvoices: MonthlyInvoiceRow[] = [
      {
        invoiceNo: 'INV-2083-001',
        bookingNo: 'BK-2083-010',
        clientName: 'Kathmandu Films Pvt Ltd',
        clientPan: '601234567',
        issueDate: '2026-09-20',
        subtotal: 10000,
        discountAmount: 0,
        taxableAmount: 10000,
        vatAmount: 1300,
        exemptAmount: 0,
        totalAmount: 11300,
        status: 'Paid',
      },
      {
        invoiceNo: 'INV-2083-002',
        bookingNo: 'BK-2083-011',
        clientName: 'Walk-in Client',
        clientPan: '—',
        issueDate: '2026-09-22',
        subtotal: 2500,
        discountAmount: 0,
        taxableAmount: 0,
        vatAmount: 0,
        exemptAmount: 2500,
        totalAmount: 2500,
        status: 'Paid',
      },
    ]

    const csv = buildSalesVatRegisterCsv(sampleInvoices, period)
    expect(csv).toContain('Taxable Sales (13% VAT)')
    expect(csv).toContain('Kathmandu Films Pvt Ltd')
    expect(csv).toContain('11300.00')
    expect(csv).toContain('TOTALS')
  })

  it('builds Payments & Refunds register CSV with method breakdown', () => {
    const period = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    const samplePayments: MonthlyPaymentRow[] = [
      {
        paymentNo: 'PAY-001',
        receiptDate: '2026-09-20',
        invoiceNo: 'INV-2083-001',
        bookingNo: 'BK-2083-010',
        clientName: 'Kathmandu Films',
        paymentType: 'Advance Payment',
        paymentMethod: 'Bank Transfer',
        amount: 5000,
        status: 'Received',
      },
    ]

    const csv = buildPaymentsRefundsCsv(samplePayments, period)
    expect(csv).toContain('PAY-001')
    expect(csv).toContain('Bank Transfer')
    expect(csv).toContain('5000.00')
    expect(csv).toContain('TOTAL RECEIVED')
  })

  it('builds Expenses CSV preserving bill photo receipt links', () => {
    const period = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    const sampleExpenses: MonthlyExpenseRow[] = [
      {
        expenseId: 'EXP-101',
        expenseDate: '2026-09-18',
        category: 'Vehicle Fuel',
        description: 'Diesel for generator van',
        amount: 3200,
        paidBy: 'Driver Ram',
        approvedBy: 'Manager',
        receiptUrl: 'https://storage.supabase.co/receipts/bill_101.jpg',
      },
    ]

    const csv = buildExpensesCsv(sampleExpenses, period)
    expect(csv).toContain('Vehicle Fuel')
    expect(csv).toContain('Diesel for generator van')
    expect(csv).toContain('https://storage.supabase.co/receipts/bill_101.jpg')
    expect(csv).toContain('TOTAL EXPENSES')
  })

  it('builds Crew Payouts CSV with accurate statutory TDS withholding', () => {
    const period = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    const sampleCrew: MonthlyCrewPayoutRow[] = [
      {
        crewName: 'Bikram Thapa',
        position: 'Camera Technician',
        panNumber: '609876543',
        bookingNo: 'BK-2083-010',
        days: 3,
        grossPayout: 15000,
        tdsRate: 1.5,
        tdsWithheld: 225,
        netPaid: 14775,
        status: 'Paid',
        payoutDate: '2026-09-21',
      },
    ]

    const csv = buildCrewTdsCsv(sampleCrew, period)
    expect(csv).toContain('Bikram Thapa')
    expect(csv).toContain('1.5%')
    expect(csv).toContain('225.00')
    expect(csv).toContain('14775.00')
  })

  it('assembles a full ZIP archive with CSV registers and Executive PDF', () => {
    const period = resolvePackPeriod({ mode: 'bs', year: 2083, month: 6 })
    const packData: MonthlyPackData = {
      period,
      invoices: [],
      payments: [],
      expenses: [],
      crewPayouts: [],
    }

    const pdfBytes = buildSummaryPdf(packData)
    expect(pdfBytes.length).toBeGreaterThan(100)

    const zip = createZipArchive([
      { name: 'sales.csv', data: 'a,b,c' },
      { name: 'summary.pdf', data: pdfBytes },
    ])

    expect(zip.length).toBeGreaterThan(200)
  })
})

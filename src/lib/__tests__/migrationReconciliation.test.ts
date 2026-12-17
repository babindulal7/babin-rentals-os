import { describe, expect, it } from 'vitest'
import {
  APPROVED_RATE_DISPOSITIONS,
  computeOpeningReceivables,
  reconcileMigration,
  type MigrationDataset,
  type MigrationDefect,
} from '../migrationReconciliation'
import { formatMoney, rupees, type Paisa } from '../money'

const AS_OF = '2026-12-15T06:00:00Z'

const P = {
  fx3: '11111111-1111-4111-8111-111111111111',
  blazar: '22222222-2222-4222-8222-222222222222',
  nisi: '33333333-3333-4333-8333-333333333333',
  meike: '44444444-4444-4444-8444-444444444444',
  bundle: '55555555-5555-4555-8555-555555555555',
  bulk: '66666666-6666-4666-8666-666666666666',
}
const C = { himalaya: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ktm: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }
const B = { one: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', two: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' }

function baseDataset(): MigrationDataset {
  return {
    equipment: [
      { externalId: 'eq-fx3', name: 'Sony FX3 Cinema Line', sku: 'CAM-FX3', productType: 'rental', trackingType: 'serial', archived: false, baseRatePaisa: rupees(5000) },
      { externalId: 'eq-blazar', name: 'Blazar Great Joy 60W', sku: 'LGT-BGJ', productType: 'rental', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(5000) },
      { externalId: 'eq-nisi', name: 'NiSi ATHENA Prime', sku: 'LENS-NA', productType: 'rental', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(5000) },
      { externalId: 'eq-meike', name: 'Meike 35mm', sku: 'LENS-MK', productType: 'rental', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(4000) },
      { externalId: 'eq-bulk', name: 'Aputure 600d', sku: 'LGT-AP', productType: 'rental', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(3000), quantityOnHand: 2 },
      { externalId: 'eq-bundle', name: 'Indie Kit', sku: 'PKG-INDIE', productType: 'bundle', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(12000) },
      { externalId: 'eq-old', name: 'Retired Light', sku: 'LGT-OLD', productType: 'rental', trackingType: 'bulk', archived: true, baseRatePaisa: rupees(1000) },
    ],
    clients: [
      { externalId: 'cl-himalaya', name: 'Himalayan Films', email: 'accounts@himalayan.test', phone: '+977-9800000001', archived: false },
      { externalId: 'cl-ktm', name: 'Kathmandu Ads', email: 'billing@ktmads.test', phone: '+977-9800000002', archived: false },
      { externalId: 'cl-archived', name: 'Old Client', email: null, phone: null, archived: true },
    ],
    stockItems: [
      { externalId: 'st-1', productExternalId: 'eq-fx3', identifier: 'SN-FX3-001', status: 'available', archived: false },
      { externalId: 'st-2', productExternalId: 'eq-fx3', identifier: 'SN-FX3-002', status: 'available', archived: false },
    ],
    bookings: [
      {
        externalId: 'ord-1', orderNo: 'ORD-1001', status: 'stopped', startsAt: '2026-11-01T04:00:00Z', stopsAt: '2026-11-03T04:00:00Z',
        clientExternalId: 'cl-himalaya',
        lines: [{ productExternalId: 'eq-fx3', qty: 1, days: 2, ratePaisa: rupees(5000) }],
      },
      {
        externalId: 'ord-2', orderNo: 'ORD-1002', status: 'started', startsAt: '2026-12-14T04:00:00Z', stopsAt: '2026-12-16T04:00:00Z',
        clientExternalId: 'cl-ktm',
        lines: [{ productExternalId: 'eq-fx3', qty: 1, days: 2, ratePaisa: rupees(5000) }],
      },
    ],
    invoices: [
      {
        externalId: 'inv-1', bookingExternalId: 'ord-1', number: 'INV-1001', issuedAt: '2026-11-01T04:00:00Z', status: 'issued',
        subtotalPaisa: rupees(10000), taxPaisa: rupees(1300), totalPaisa: rupees(11300), taxablePaisa: rupees(10000), linesTotalPaisa: rupees(10000),
      },
      {
        externalId: 'inv-2', bookingExternalId: 'ord-2', number: 'INV-1002', issuedAt: '2026-12-14T04:00:00Z', status: 'issued',
        subtotalPaisa: rupees(10000), taxPaisa: rupees(1300), totalPaisa: rupees(11300), taxablePaisa: rupees(10000),
      },
    ],
    payments: [
      { externalId: 'pay-1', invoiceExternalId: 'inv-1', amountPaisa: rupees(7000), paidAt: '2026-11-01T05:00:00Z', kind: 'payment' },
      { externalId: 'pay-2', invoiceExternalId: 'inv-2', amountPaisa: rupees(4000), paidAt: '2026-12-14T05:00:00Z', kind: 'payment' },
    ],
    creditNotes: [],
    deposits: [
      { externalId: 'dep-1', bookingExternalId: 'ord-1', requiredPaisa: rupees(5000), heldPaisa: rupees(5000), refundedPaisa: rupees(2000) },
    ],
    reservations: [
      { externalId: 'plan-1', bookingExternalId: 'ord-1', productExternalId: 'eq-fx3', unitIdentifier: 'SN-FX3-001', qty: 1, startsAt: '2026-11-01T04:00:00Z', stopsAt: '2026-11-03T04:00:00Z', status: 'released' },
      { externalId: 'plan-2', bookingExternalId: 'ord-2', productExternalId: 'eq-fx3', unitIdentifier: 'SN-FX3-001', qty: 1, startsAt: '2026-12-14T04:00:00Z', stopsAt: '2026-12-16T04:00:00Z', status: 'active' },
    ],
    target: {
      products: [
        { id: P.fx3, name: 'Sony FX3 Cinema Line', sku: 'CAM-FX3', ratePaisa: rupees(5000), trackingMode: 'Quantity' },
        { id: P.blazar, name: 'Blazar Great Joy 60W', sku: 'LGT-BGJ', ratePaisa: rupees(4500), trackingMode: 'Quantity' },
        { id: P.nisi, name: 'NiSi ATHENA Prime', sku: 'LENS-NA', ratePaisa: rupees(9000), trackingMode: 'Quantity' },
        { id: P.meike, name: 'Meike 35mm', sku: 'LENS-MK', ratePaisa: rupees(3500), trackingMode: 'Quantity' },
        { id: P.bulk, name: 'Aputure 600d', sku: 'LGT-AP', ratePaisa: rupees(3000), trackingMode: 'Quantity' },
      ],
      clients: [
        { id: C.himalaya, name: 'Himalayan Films' },
        { id: C.ktm, name: 'Kathmandu Ads' },
      ],
      bookings: [
        { id: B.one, bookingNo: 'BK-1001', clientId: C.himalaya },
        { id: B.two, bookingNo: 'BK-1002', clientId: C.ktm },
      ],
      refs: [
        { entity: 'product', externalId: 'eq-fx3', localId: P.fx3 },
        { entity: 'product', externalId: 'eq-blazar', localId: P.blazar },
        { entity: 'product', externalId: 'eq-nisi', localId: P.nisi },
        { entity: 'product', externalId: 'eq-meike', localId: P.meike },
        { entity: 'product', externalId: 'eq-bulk', localId: P.bulk },
        { entity: 'bundle', externalId: 'eq-bundle', localId: P.bundle },
        { entity: 'client', externalId: 'cl-himalaya', localId: C.himalaya },
        { entity: 'client', externalId: 'cl-ktm', localId: C.ktm },
        { entity: 'booking', externalId: 'ord-1', localId: B.one },
        { entity: 'booking', externalId: 'ord-2', localId: B.two },
      ],
      units: [
        { id: 'unit-1', productId: P.fx3, identifier: 'SN-FX3-001' },
        { id: 'unit-2', productId: P.fx3, identifier: 'SN-FX3-002' },
      ],
    },
  }
}

function codes(defects: readonly MigrationDefect[]): string[] {
  return defects.map(d => d.code)
}

function has(defects: readonly MigrationDefect[], code: string): boolean {
  return defects.some(d => d.code === code)
}

describe('migration reconciliation — clean baseline', () => {
  it('reports no blockers on the baseline and preserves the four approved rate dispositions', () => {
    const report = reconcileMigration(baseDataset(), AS_OF)
    const blockers = report.defects.filter(d => d.severity === 'blocker')
    expect(blockers).toEqual([])
    // Two adoptions are still pending; NiSi retention and the applied Meike rate are already at target.
    expect(codes(report.defects)).toContain('APPROVED_RATE_PENDING')
    expect(codes(report.defects)).toContain('APPROVED_RATE_APPLIED')
    expect(APPROVED_RATE_DISPOSITIONS.map(d => [d.sourceName, d.targetRatePaisa, d.decision])).toEqual([
      ['Blazar Great Joy', 500000, 'adopt-booqable'],
      ['BLAZAR MANTIS', 700000, 'adopt-booqable'],
      ['Meike', 400000, 'adopt-booqable'],
      ['NiSi ATHENA', 900000, 'retain-os'],
    ])
    expect(report.summary.byClass['pricing-difference']).toBeGreaterThan(0)
    expect(report.summary.blockers).toBe(0)
  })

  it('computes exact integer-paisa opening balances with deposits as a separate liability', () => {
    const report = reconcileMigration(baseDataset(), AS_OF)
    const ord1 = report.openingReceivables.bookings.find(b => b.bookingExternalId === 'ord-1')
    const ord2 = report.openingReceivables.bookings.find(b => b.bookingExternalId === 'ord-2')
    expect(ord1).toMatchObject({
      invoiceTotalPaisa: 1130000,
      paidPaisa: 700000,
      outstandingPaisa: 430000,
      depositHeldPaisa: 500000,
      depositRefundedPaisa: 200000,
      depositLiabilityPaisa: 300000,
    })
    expect(ord2).toMatchObject({ invoiceTotalPaisa: 1130000, paidPaisa: 400000, outstandingPaisa: 730000 })
    expect(report.openingReceivables.totals).toMatchObject({
      invoiceTotalPaisa: 2260000,
      paidPaisa: 1100000,
      outstandingPaisa: 1160000,
      depositLiabilityPaisa: 300000,
    })
    // Excess deposit/outstanding never mix: 300000 deposit liability does not reduce 1160000 outstanding.
    expect(report.openingReceivables.formatted.outstanding).toBe('Rs 11,600')
    expect(report.openingReceivables.formatted.depositLiability).toBe('Rs 3,000')
    expect(report.openingReceivables.clients.map(c => [c.clientExternalId, c.outstandingPaisa])).toEqual([
      ['cl-himalaya', 430000],
      ['cl-ktm', 730000],
    ])
  })

  it('is deterministic and returns the same fingerprint for an equal input', () => {
    const first = reconcileMigration(baseDataset(), AS_OF)
    const second = reconcileMigration(baseDataset(), AS_OF)
    expect(first.fingerprint).toBe(second.fingerprint)
    expect(first.fingerprint).toMatch(/^[0-9a-f]{16}$/)
    const mutated = baseDataset()
    mutated.payments = [...mutated.payments, { externalId: 'pay-extra', invoiceExternalId: 'inv-2', amountPaisa: 100, paidAt: '2026-12-15T01:00:00Z', kind: 'payment' }]
    expect(reconcileMigration(mutated, AS_OF).fingerprint).not.toBe(first.fingerprint)
  })

  it('never mutates its input', () => {
    const dataset = baseDataset()
    const before = JSON.stringify(dataset)
    reconcileMigration(dataset, AS_OF)
    expect(JSON.stringify(dataset)).toBe(before)
  })

  it('throws on malformed structural input or an invalid asOf', () => {
    const broken = baseDataset()
    ;(broken.clients as unknown as Array<{ externalId: string }>).push({ externalId: '' })
    expect(() => reconcileMigration(broken, AS_OF)).toThrow(/Invalid clients\.externalId/)
    expect(() => reconcileMigration(baseDataset(), 'not-a-timestamp')).toThrow(/Invalid asOf/)
  })
})

describe('migration reconciliation — defect classes', () => {
  it('detects duplicate equipment identities, client identities and duplicate SKUs', () => {
    const d = baseDataset()
    d.equipment = [...d.equipment, { ...d.equipment[0]!, externalId: 'eq-fx3-dup' }]
    d.clients = [...d.clients, { externalId: 'cl-dup', name: '  Himalayan   Films ', email: 'ACCOUNTS@himalayan.test', phone: null, archived: false }]
    d.equipment = [...d.equipment, { ...d.equipment[0]!, name: 'FX3 second unit', sku: 'CAM-FX3-B' }]
    const report = reconcileMigration(d, AS_OF)
    expect(has(report.defects, 'DUPLICATE_EQUIPMENT_ID')).toBe(true)
    expect(has(report.defects, 'DUPLICATE_EQUIPMENT_NAME')).toBe(true)
    expect(has(report.defects, 'DUPLICATE_EQUIPMENT_SKU')).toBe(true)
    expect(has(report.defects, 'DUPLICATE_CLIENT_IDENTITY')).toBe(true)
  })

  it('detects wrong quantities and quantity overlap beyond stock', () => {
    const d = baseDataset()
    d.bookings = d.bookings.map((b, i) => (i === 0 ? { ...b, lines: [{ productExternalId: 'eq-fx3', qty: 0, days: 2, ratePaisa: rupees(5000) }] } : b))
    d.reservations = [
      ...d.reservations,
      { externalId: 'plan-overlap-a', bookingExternalId: 'ord-1', productExternalId: 'eq-bulk', unitIdentifier: null, qty: 2, startsAt: '2026-12-14T04:00:00Z', stopsAt: '2026-12-16T04:00:00Z', status: 'active' },
      { externalId: 'plan-overlap-b', bookingExternalId: 'ord-2', productExternalId: 'eq-bulk', unitIdentifier: null, qty: 1, startsAt: '2026-12-15T04:00:00Z', stopsAt: '2026-12-17T04:00:00Z', status: 'active' },
    ]
    const report = reconcileMigration(d, AS_OF)
    expect(has(report.defects, 'WRONG_BOOKING_QUANTITY')).toBe(true)
    expect(has(report.defects, 'QUANTITY_OVERLAP')).toBe(true)
  })

  it('detects missing booking references on invoices, payments, deposits and reservations', () => {
    const d = baseDataset()
    d.invoices = [...d.invoices, { ...d.invoices[0]!, externalId: 'inv-orphan', number: 'INV-ORPHAN', bookingExternalId: 'ord-missing' }]
    d.payments = [...d.payments, { externalId: 'pay-orphan', invoiceExternalId: 'inv-missing', amountPaisa: 100, paidAt: '2026-12-15T01:00:00Z', kind: 'payment' }]
    d.deposits = [...d.deposits, { externalId: 'dep-orphan', bookingExternalId: 'ord-missing', requiredPaisa: 0, heldPaisa: 0, refundedPaisa: 0 }]
    d.reservations = [...d.reservations, { externalId: 'plan-orphan', bookingExternalId: 'ord-missing', productExternalId: 'eq-fx3', unitIdentifier: null, qty: 1, startsAt: '2026-12-20T04:00:00Z', stopsAt: '2026-12-21T04:00:00Z', status: 'active' }]
    const report = reconcileMigration(d, AS_OF)
    expect(codes(report.defects).filter(c => c === 'INVOICE_BOOKING_MISSING')).toHaveLength(1)
    expect(has(report.defects, 'PAYMENT_INVOICE_MISSING')).toBe(true)
    expect(has(report.defects, 'DEPOSIT_BOOKING_MISSING')).toBe(true)
    expect(has(report.defects, 'RESERVATION_BOOKING_MISSING')).toBe(true)
  })

  it('detects pricing differences but treats the four approved dispositions as owner decisions, not defects', () => {
    const d = baseDataset()
    d.equipment = d.equipment.map(row => row.externalId === 'eq-fx3' ? { ...row, baseRatePaisa: rupees(5500) } : row)
    const report = reconcileMigration(d, AS_OF)
    const diff = report.defects.find(x => x.code === 'PRICE_DIFFERENCE')
    expect(diff?.defectClass).toBe('pricing-difference')
    expect(diff?.row).toBe('eq-fx3')
    expect(diff?.detail).toContain('Rs 5,500 source / Rs 5,000 OS')
    expect(report.defects.filter(x => x.code === 'APPROVED_RATE_PENDING').map(x => x.row).sort()).toEqual([
      'eq-blazar', 'eq-meike',
    ])
  })

  it('never treats a historical booking rate as a pricing difference', () => {
    const d = baseDataset()
    d.bookings = d.bookings.map((b, i) => (i === 0 ? { ...b, lines: [{ productExternalId: 'eq-fx3', qty: 1, days: 2, ratePaisa: rupees(9999) }] } : b))
    const report = reconcileMigration(d, AS_OF)
    expect(report.defects.filter(x => x.code === 'PRICE_DIFFERENCE')).toEqual([])
    expect(report.defects.filter(x => x.defectClass === 'pricing-difference' && x.dataset === 'Orders')).toEqual([])
  })

  it('detects conflicting serialised reservations, invalid periods and unverified serial allocation', () => {
    const d = baseDataset()
    d.reservations = [
      ...d.reservations,
      { externalId: 'plan-serial-b', bookingExternalId: 'ord-2', productExternalId: 'eq-fx3', unitIdentifier: 'sn-fx3-001', qty: 1, startsAt: '2026-12-15T04:00:00Z', stopsAt: '2026-12-17T04:00:00Z', status: 'active' },
      { externalId: 'plan-bad-period', bookingExternalId: 'ord-1', productExternalId: 'eq-fx3', unitIdentifier: 'SN-FX3-002', qty: 1, startsAt: '2026-12-17T04:00:00Z', stopsAt: '2026-12-16T04:00:00Z', status: 'active' },
      { externalId: 'plan-no-unit', bookingExternalId: 'ord-1', productExternalId: 'eq-fx3', unitIdentifier: null, qty: 1, startsAt: '2026-12-20T04:00:00Z', stopsAt: '2026-12-21T04:00:00Z', status: 'active' },
    ]
    const report = reconcileMigration(d, AS_OF)
    expect(has(report.defects, 'SERIAL_OVERLAP')).toBe(true)
    expect(has(report.defects, 'RESERVATION_PERIOD')).toBe(true)
    expect(has(report.defects, 'SERIAL_ASSIGNMENT_UNVERIFIED')).toBe(true)
  })

  it('detects unmapped equipment on booking lines, live products and dangling mappings', () => {
    const d = baseDataset()
    d.bookings = d.bookings.map((b, i) =>
      i === 0 ? { ...b, lines: [{ productExternalId: 'eq-unknown', qty: 1, days: 2, ratePaisa: rupees(100) }] } : b,
    )
    d.equipment = [...d.equipment, { externalId: 'eq-new-rental', name: 'New Rental', sku: 'NEW-1', productType: 'rental', trackingType: 'bulk', archived: false, baseRatePaisa: rupees(100) }]
    d.target = {
      ...d.target,
      refs: [...d.target.refs, { entity: 'client', externalId: 'cl-ghost', localId: '99999999-9999-4999-8999-999999999999' }],
    }
    const report = reconcileMigration(d, AS_OF)
    expect(has(report.defects, 'UNMAPPED_BOOKING_LINE')).toBe(true)
    expect(has(report.defects, 'UNMAPPED_EQUIPMENT')).toBe(true)
    expect(has(report.defects, 'DANGLING_MAPPING')).toBe(true)
  })

  it('detects invalid financial records without repairing any amount', () => {
    const d = baseDataset()
    d.invoices = [
      // Total does not equal subtotal + tax, and VAT is wrong.
      { externalId: 'inv-1', bookingExternalId: 'ord-1', number: 'INV-1001', issuedAt: '2026-11-01T04:00:00Z', status: 'issued', subtotalPaisa: 1000000, taxPaisa: 100000, totalPaisa: 1130000, taxablePaisa: 1000000, linesTotalPaisa: 900000 },
      // Non-integer paisa is an invalid record, never rounded.
      { externalId: 'inv-2', bookingExternalId: 'ord-2', number: 'INV-1002', issuedAt: 'not-a-date', status: 'issued', subtotalPaisa: 1000.5, taxPaisa: 130, totalPaisa: 1130.5 },
    ]
    d.payments = [
      { externalId: 'pay-bad', invoiceExternalId: 'inv-1', amountPaisa: -500, paidAt: '2026-11-01T05:00:00Z', kind: 'payment' },
      { externalId: 'pay-bad-kind', invoiceExternalId: 'inv-1', amountPaisa: 100, paidAt: '2026-11-01T05:00:00Z', kind: 'mystery' as 'payment' },
      { externalId: 'pay-over', invoiceExternalId: 'inv-1', amountPaisa: 2000000, paidAt: '2026-11-01T05:00:00Z', kind: 'payment' },
    ]
    d.creditNotes = [{ externalId: 'cn-1', invoiceExternalId: 'inv-1', amountPaisa: 5000000, issuedAt: '2026-11-02T05:00:00Z' }]
    d.deposits = [{ externalId: 'dep-bad', bookingExternalId: 'ord-1', requiredPaisa: 1000, heldPaisa: 1000, refundedPaisa: 1500 }]
    const report = reconcileMigration(d, AS_OF)
    expect(has(report.defects, 'INVOICE_ARITHMETIC')).toBe(true)
    expect(has(report.defects, 'INVOICE_VAT')).toBe(true)
    expect(has(report.defects, 'INVOICE_LINES_MISMATCH')).toBe(true)
    expect(has(report.defects, 'INVOICE_AMOUNT')).toBe(true)
    expect(has(report.defects, 'INVOICE_DATE')).toBe(true)
    expect(has(report.defects, 'PAYMENT_AMOUNT')).toBe(true)
    expect(has(report.defects, 'PAYMENT_KIND')).toBe(true)
    expect(has(report.defects, 'OVERPAID_INVOICE')).toBe(true)
    expect(has(report.defects, 'CREDIT_EXCEEDS_INVOICE')).toBe(true)
    expect(has(report.defects, 'DEPOSIT_REFUND_EXCEEDS_HELD')).toBe(true)
    // The input amount is still exactly what was passed in; nothing was rounded.
    expect(d.invoices[1]?.subtotalPaisa).toBe(1000.5)
  })
})

describe('opening-balance reconciliation — edge cases', () => {
  it('handles partial payments, refunds, credit notes, voids and overpayment exactly', () => {
    const d = baseDataset()
    d.invoices = [
      { externalId: 'inv-paid', bookingExternalId: 'ord-1', number: 'INV-1', issuedAt: '2026-11-01T04:00:00Z', status: 'issued', subtotalPaisa: 100000, taxPaisa: 13000, totalPaisa: 113000 },
      { externalId: 'inv-void', bookingExternalId: 'ord-1', number: 'INV-2', issuedAt: '2026-11-02T04:00:00Z', status: 'void', subtotalPaisa: 50000, taxPaisa: 6500, totalPaisa: 56500 },
      { externalId: 'inv-credit', bookingExternalId: 'ord-2', number: 'INV-3', issuedAt: '2026-12-14T04:00:00Z', status: 'issued', subtotalPaisa: 200000, taxPaisa: 26000, totalPaisa: 226000 },
    ]
    d.payments = [
      { externalId: 'p1', invoiceExternalId: 'inv-paid', amountPaisa: 50000, paidAt: '2026-11-01T05:00:00Z', kind: 'payment' },
      { externalId: 'p2', invoiceExternalId: 'inv-paid', amountPaisa: 10000, paidAt: '2026-11-03T05:00:00Z', kind: 'refund' },
      { externalId: 'p3', invoiceExternalId: 'inv-void', amountPaisa: 56500, paidAt: '2026-11-02T05:00:00Z', kind: 'payment' },
      { externalId: 'p4', invoiceExternalId: 'inv-void', amountPaisa: 56500, paidAt: '2026-11-03T05:00:00Z', kind: 'refund' },
      { externalId: 'p5', invoiceExternalId: 'inv-credit', amountPaisa: 300000, paidAt: '2026-12-14T05:00:00Z', kind: 'payment' },
    ]
    d.creditNotes = [{ externalId: 'cn-1', invoiceExternalId: 'inv-credit', amountPaisa: 50000, issuedAt: '2026-12-14T06:00:00Z' }]
    d.deposits = []
    const report = reconcileMigration(d, AS_OF)
    const ord1 = report.openingReceivables.bookings.find(b => b.bookingExternalId === 'ord-1')
    const ord2 = report.openingReceivables.bookings.find(b => b.bookingExternalId === 'ord-2')
    // ord-1: 113000 - 50000 + 10000 = 73000; void invoice excluded.
    expect(ord1?.outstandingPaisa).toBe(73000)
    expect(ord1?.invoiceTotalPaisa).toBe(113000)
    // ord-2: 226000 - 300000 - 50000 = -124000 overpaid.
    expect(ord2?.outstandingPaisa).toBe(-124000)
    expect(report.openingReceivables.totals.overpaidPaisa).toBe(124000)
    expect(has(report.defects, 'OPENING_OVERPAID')).toBe(true)
    // Void invoice had matched payment and refund, so no unsettled-void blocker.
    expect(has(report.defects, 'VOID_INVOICE_UNSETTLED')).toBe(false)
    // Void activity is reported for the accountant.
    expect(has(report.defects, 'OPENING_VOID_INVOICE_ACTIVITY')).toBe(true)
  })

  it('never invents a payment for an unpaid invoice and flags unallocated money', () => {
    const d = baseDataset()
    d.invoices = d.invoices.map((inv, i) => (i === 0 ? { ...inv, status: 'issued' as const } : inv))
    d.payments = d.payments.filter(p => p.invoiceExternalId !== 'inv-1')
    d.payments = [...d.payments, { externalId: 'pay-loose', invoiceExternalId: 'inv-ghost', amountPaisa: 9999, paidAt: '2026-12-15T01:00:00Z', kind: 'payment' }]
    const report = reconcileMigration(d, AS_OF)
    const ord1 = report.openingReceivables.bookings.find(b => b.bookingExternalId === 'ord-1')
    expect(ord1?.paidPaisa).toBe(0)
    expect(ord1?.outstandingPaisa).toBe(1130000)
    expect(has(report.defects, 'OPENING_PAYMENT_UNALLOCATED')).toBe(true)
    expect(has(report.defects, 'PAYMENT_INVOICE_MISSING')).toBe(true)
  })

  it('exposes computeOpeningReceivables independently for the dry-run script', () => {
    const result = computeOpeningReceivables(baseDataset())
    expect(result.totals.outstandingPaisa).toBe(1160000)
    expect(formatMoney(result.totals.depositLiabilityPaisa as Paisa)).toBe('Rs 3,000')
    expect(result.discrepancies).toEqual([])
  })
})

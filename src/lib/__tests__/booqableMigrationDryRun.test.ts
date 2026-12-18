import { describe, expect, it } from 'vitest'
import { auditMigration } from '../booqableMigration'
import { quoteUnitPrice, type PricingStructure } from '../pricingStructures'

/**
 * DS-02 — synthetic Booqable migration dry-run.
 *
 * Issue #546 asks the lane to prove, without a live import, that the read-only
 * Migration Center matcher handles external-ID uniqueness, duplicate imports,
 * reruns, mismatches, orphan records, ambiguous mappings, active/upcoming holds,
 * and that unresolved records fall to manual review instead of deletion. The
 * corpus below is synthetic — no client data — and every case mutates a clean
 * baseline so a failure names one rule, not twenty.
 *
 * Issue #546 also asks for payments and historical balances. The Migration
 * Center is a catalogue/client/hold matcher and deliberately has no payments
 * tab; payments are proven on the database in `scripts/booqable-dry-run.mjs`
 * (external refs, reruns, invoices, deposits, outstanding). This suite does not
 * invent a payments field the product does not have.
 */

const NOW = Date.parse('2026-12-14T08:00:00Z')
const SYNCED = '2026-12-14 12:00:00'
const PERIOD_A = ['2027-01-02T04:00:00Z', '2027-01-05T04:00:00Z'] as const
const PERIOD_B = ['2027-02-10T04:00:00Z', '2027-02-12T04:00:00Z'] as const

const CATALOGUE = 'Product ID,Name,SKU,Product Type,Tracking Type,Archived,Base Price NPR (provisional)'
const CLIENTS = 'Customer ID,Name,Archived'
const STOCK = 'Stock Item ID,Product ID,Identifier,Status,Archived'
const ORDERS = 'Order ID,Order #,Status,Starts at (ISO),Stops at (ISO),Customer ID'
const PLANNINGS = 'Planning ID,Order ID,Item ID,Planning Type,Quantity,Status,Reserved From (ISO),Reserved Till (ISO)'
const SYNC = 'Dataset,Last success (NPT),Rows,Status'

type Source = {
  Equipment_Catalog: string
  Customers_Secure: string
  Stock_Items: string
  Orders: string
  Rental_Plannings: string
  Sync_Status: string
}
type Target = {
  asOf: string
  environment: string
  products: Array<Record<string, string>>
  bundles: Array<Record<string, string>>
  clients: Array<Record<string, string>>
  units: Array<Record<string, string>>
  bookings: Array<Record<string, string>>
  refs: Array<Record<string, string>>
  holds: Array<Record<string, string>>
}

function source(): Source {
  return {
    Equipment_Catalog: [
      CATALOGUE,
      'p1,Alpha Camera,ALPHA,rental,bulk,false,1000',
      'p2,Beta Lens,BETA,rental,bulk,false,2000',
      'p3,Gamma Kit,GAMMA,bundle,bulk,false,5000',
      'p4,Spare Battery,BATT,consumable,bulk,false,300',
    ].join('\n'),
    Customers_Secure: [CLIENTS, 'c1,Client One,false', 'c2,Client Two,false'].join('\n'),
    Stock_Items: [STOCK, 'u1,p1,ALPHA-1,in_stock,false', 'u2,p2,BETA-1,in_stock,false'].join('\n'),
    Orders: [ORDERS, `o1,1001,reserved,${PERIOD_A[0]},${PERIOD_A[1]},c1`].join('\n'),
    Rental_Plannings: [
      PLANNINGS,
      `plan1,o1,p1,order,1,reserved,${PERIOD_A[0]},${PERIOD_A[1]}`,
      `plan2,o1,p2,order,2,reserved,${PERIOD_A[0]},${PERIOD_A[1]}`,
    ].join('\n'),
    Sync_Status: [
      SYNC,
      `Equipment_Catalog,${SYNCED},4,OK`,
      `Customers_Secure,${SYNCED},2,OK`,
      `Stock_Items,${SYNCED},2,OK`,
      `Orders,${SYNCED},1,OK`,
      `Rental_Plannings,${SYNCED},2,OK`,
    ].join('\n'),
  }
}

function target(): Target {
  return {
    asOf: '2026-12-14T07:00:00Z',
    environment: 'disposable',
    products: [
      { id: 'os-p1', name: 'Alpha Camera', asset_code: 'ALPHA', daily_rate: '1000.00', tracking_mode: 'Quantity' },
      { id: 'os-p2', name: 'Beta Lens', asset_code: 'BETA', daily_rate: '2000.00', tracking_mode: 'Quantity' },
      { id: 'os-p3', name: 'Gamma Kit', asset_code: 'GAMMA', daily_rate: '5000.00', tracking_mode: 'Quantity' },
      { id: 'os-p4', name: 'Spare Battery', asset_code: 'BATT', daily_rate: '300.00', tracking_mode: 'Quantity' },
    ],
    bundles: [{ id: 'os-b3', name: 'Gamma Kit', bundle_code: 'GAMMA' }],
    clients: [
      { id: 'os-c1', name: 'Client One' },
      { id: 'os-c2', name: 'Client Two' },
    ],
    units: [
      { id: 'os-u1', product_id: 'os-p1', serial_no: 'ALPHA-1', asset_tag: '', barcode: '' },
      { id: 'os-u2', product_id: 'os-p2', serial_no: 'BETA-1', asset_tag: '', barcode: '' },
    ],
    bookings: [{ id: 'os-o1', booking_no: '1001' }],
    refs: [
      { provider: 'booqable', entity: 'product', external_id: 'p1', local_id: 'os-p1' },
      { provider: 'booqable', entity: 'product', external_id: 'p2', local_id: 'os-p2' },
      { provider: 'booqable', entity: 'bundle', external_id: 'p3', local_id: 'os-b3' },
      { provider: 'booqable', entity: 'client', external_id: 'c1', local_id: 'os-c1' },
      { provider: 'booqable', entity: 'client', external_id: 'c2', local_id: 'os-c2' },
      { provider: 'booqable', entity: 'unit', external_id: 'u1', local_id: 'os-u1' },
      { provider: 'booqable', entity: 'unit', external_id: 'u2', local_id: 'os-u2' },
      { provider: 'booqable', entity: 'booking', external_id: 'o1', local_id: 'os-o1' },
    ],
    holds: [
      { id: 'hold1', booqable_order_id: 'o1', product_id: 'os-p1', asset_id: '', qty: '1', start: PERIOD_A[0], end: PERIOD_A[1], status: 'active' },
      { id: 'hold2', booqable_order_id: 'o1', product_id: 'os-p2', asset_id: '', qty: '2', start: PERIOD_A[0], end: PERIOD_A[1], status: 'active' },
    ],
  }
}

const run = (s: Source = source(), t: Target = target()) => auditMigration(s, JSON.stringify(t), NOW)
const codes = (report: ReturnType<typeof run>) => report.exceptions.map((e) => e.code)
const rowsFor = (report: ReturnType<typeof run>, code: string) =>
  report.exceptions.filter((e) => e.code === code)

/** Removes one sync row so a fixture that adds a dataset is not reported as stale. */
function syncFor(s: Source, rows: Record<string, number>) {
  s.Sync_Status = [SYNC, ...Object.entries(rows).map(([tab, n]) => `${tab},${SYNCED},${n},OK`)].join('\n')
}

describe('DS-02 synthetic Booqable dry-run', () => {
  it('matches a clean corpus and counts every dataset without mutating the input', () => {
    const s = source()
    const t = target()
    const first = run(s, t)
    const second = run(s, t)

    // A rerun is the same audit, not a second import: byte-identical report.
    expect(second).toEqual(first)

    expect(first.counts).toMatchObject({
      Equipment_Catalog: 4,
      Customers_Secure: 2,
      Stock_Items: 2,
      Orders: 1,
      Rental_Plannings: 2,
      'OS products': 4,
      'OS bundles': 1,
      'OS clients': 2,
      'OS units': 2,
      'OS bookings': 1,
      'OS external refs': 8,
      'Archived products (not compared)': 0,
      'Consumable or service products (not compared)': 1,
    })
    expect(first.matching.Equipment_Catalog).toEqual({ mapped: 3, candidate: 0, ambiguous: 0, unmatched: 0 })
    expect(first.matching.Customers_Secure).toEqual({ mapped: 2, candidate: 0, ambiguous: 0, unmatched: 0 })
    expect(first.matching.Stock_Items).toEqual({ mapped: 2, candidate: 0, ambiguous: 0, unmatched: 0 })
    expect(first.matching.Orders).toEqual({ mapped: 1, candidate: 0, ambiguous: 0, unmatched: 0 })
    expect(first.activeOrders).toBe(1)
    expect(first.activePlans).toBe(2)
    expect(first.exactHoldMatches).toBe(2)
    // The consumable is reported once, for a human, and nothing is deleted.
    expect(codes(first)).toEqual(['OTHER_PRODUCT_TYPES'])
    expect(codes(first).some((c) => /delete/i.test(c))).toBe(false)
  })

  it('blocks a duplicate source external ID instead of merging the rows', () => {
    const s = source()
    s.Equipment_Catalog += '\np1,Alpha Camera Copy,ALPHA2,rental,bulk,false,1000'
    syncFor(s, { Equipment_Catalog: 5, Customers_Secure: 2, Stock_Items: 2, Orders: 1, Rental_Plannings: 2 })

    const report = run(s)
    expect(codes(report)).toContain('SOURCE_DUPLICATE_ID')
    expect(report.matching.Equipment_Catalog?.ambiguous).toBeGreaterThanOrEqual(2)
    expect(report.counts.Equipment_Catalog).toBe(5)
  })

  it('blocks a duplicate source ID even when one copy is archived', () => {
    const s = source()
    s.Equipment_Catalog += '\np1,Archived Alpha Copy,ALPHA3,rental,bulk,true,1000'
    syncFor(s, { Equipment_Catalog: 5, Customers_Secure: 2, Stock_Items: 2, Orders: 1, Rental_Plannings: 2 })

    expect(codes(run(s))).toContain('SOURCE_DUPLICATE_ID')
  })

  it('defaults an unmatched product to manual review and keeps its source row', () => {
    const s = source()
    s.Equipment_Catalog = s.Equipment_Catalog.replace('p2,Beta Lens,BETA,', 'p2,Mystery Lens,,')
    const t = target()
    t.refs = t.refs.filter((r) => r.external_id !== 'p2')

    const report = run(s, t)
    expect(report.matching.Equipment_Catalog).toMatchObject({ unmatched: 1 })
    const unmatched = rowsFor(report, 'UNMATCHED')
    expect(unmatched).toHaveLength(1)
    expect(unmatched[0]).toMatchObject({ severity: 'review', dataset: 'Equipment_Catalog' })
    expect(unmatched[0]?.detail).toMatch(/do not create automatically/i)
    expect(report.counts.Equipment_Catalog).toBe(4)
  })

  it('blocks an ambiguous name match and lists the candidate IDs for a human', () => {
    const s = source()
    const t = target()
    t.refs = t.refs.filter((r) => r.external_id !== 'p1')
    t.products.push({ id: 'os-p1b', name: 'Alpha Camera', asset_code: 'ALPHA-B', daily_rate: '1000.00', tracking_mode: 'Quantity' })

    const report = run(s, t)
    expect(report.matching.Equipment_Catalog?.ambiguous).toBe(1)
    const ambiguous = rowsFor(report, 'AMBIGUOUS_MATCH')
    expect(ambiguous).toHaveLength(1)
    expect(ambiguous[0]).toMatchObject({ severity: 'blocker' })
    expect(ambiguous[0]?.detail).toContain('"os-p1"')
    expect(ambiguous[0]?.detail).toContain('"os-p1b"')
  })

  it('reports a unique candidate for explicit approval, never as a match', () => {
    const t = target()
    t.refs = t.refs.filter((r) => r.external_id !== 'p2')

    const report = run(source(), t)
    expect(report.matching.Equipment_Catalog).toMatchObject({ candidate: 1, mapped: 2 })
    expect(rowsFor(report, 'CANDIDATE_ONLY')).toHaveLength(1)
    expect(rowsFor(report, 'CANDIDATE_ONLY')[0]).toMatchObject({ severity: 'review' })
  })

  it('reports the four previously flagged rates with both values and writes no rate', () => {
    const s = source()
    s.Equipment_Catalog = [
      CATALOGUE,
      'p1,Blazar Great Joy,BLZ,rental,bulk,false,5000',
      'p2,Blazar Mantis,MAN,rental,bulk,false,7000',
      'p3,Meike Full Frame,MEI,rental,bulk,false,4000',
      'p4,NiSi Athena,NIS,rental,bulk,false,5000',
    ].join('\n')
    // The two stock rows now point at products that no longer exist; that is a separate,
    // intended blocker, so drop them to keep this assertion about prices only.
    s.Stock_Items = STOCK
    syncFor(s, { Equipment_Catalog: 4, Customers_Secure: 2, Stock_Items: 0, Orders: 1, Rental_Plannings: 2 })

    const t = target()
    t.products = [
      { id: 'os-p1', name: 'Blazar Great Joy', asset_code: 'BLZ', daily_rate: '10000.00', tracking_mode: 'Quantity' },
      { id: 'os-p2', name: 'Blazar Mantis', asset_code: 'MAN', daily_rate: '14000.00', tracking_mode: 'Quantity' },
      { id: 'os-p3', name: 'Meike Full Frame', asset_code: 'MEI', daily_rate: '7500.00', tracking_mode: 'Quantity' },
      { id: 'os-p4', name: 'NiSi Athena', asset_code: 'NIS', daily_rate: '9000.00', tracking_mode: 'Quantity' },
    ]
    t.bundles = []
    t.units = []
    t.refs = [
      { provider: 'booqable', entity: 'product', external_id: 'p1', local_id: 'os-p1' },
      { provider: 'booqable', entity: 'product', external_id: 'p2', local_id: 'os-p2' },
      { provider: 'booqable', entity: 'product', external_id: 'p3', local_id: 'os-p3' },
      { provider: 'booqable', entity: 'product', external_id: 'p4', local_id: 'os-p4' },
    ]
    t.holds = []

    const report = run(s, t)
    const differences = rowsFor(report, 'PRICE_DIFFERENCE')
    expect(differences).toHaveLength(4)
    expect(differences.every((e) => e.severity === 'review')).toBe(true)
    expect(differences.map((e) => e.detail)).toEqual([
      expect.stringMatching(/Rs 5,000 source \/ Rs 10,000 OS/),
      expect.stringMatching(/Rs 7,000 source \/ Rs 14,000 OS/),
      expect.stringMatching(/Rs 4,000 source \/ Rs 7,500 OS/),
      expect.stringMatching(/Rs 5,000 source \/ Rs 9,000 OS/),
    ])
    // A difference is disclosed, never imported over the OS rate.
    expect(codes(report).some((c) => /write|update/i.test(c))).toBe(false)
  })

  it('flags a missing or invalid price as unverified', () => {
    const s = source()
    s.Equipment_Catalog = s.Equipment_Catalog.replace('p1,Alpha Camera,ALPHA,rental,bulk,false,1000', 'p1,Alpha Camera,ALPHA,rental,bulk,false,')

    const report = run(s)
    expect(rowsFor(report, 'PRICE_UNVERIFIED')).toHaveLength(1)
  })

  it('blocks orphan stock parents, orphan planning parents and flags an orphan client reference', () => {
    const s = source()
    s.Stock_Items += '\nu9,p404,GHOST-1,in_stock,false'
    s.Orders += `\no2,1002,draft,${PERIOD_B[0]},${PERIOD_B[1]},c404`
    s.Rental_Plannings += `\nplan9,o404,p1,order,1,reserved,${PERIOD_B[0]},${PERIOD_B[1]}`
    syncFor(s, { Equipment_Catalog: 4, Customers_Secure: 2, Stock_Items: 3, Orders: 2, Rental_Plannings: 3 })

    const report = run(s)
    expect(codes(report)).toContain('STOCK_PARENT')
    expect(codes(report)).toContain('ORDER_CLIENT')
    expect(codes(report)).toContain('PLANNING_PARENT')
    expect(report.matching.Stock_Items).toMatchObject({ unmatched: 1 })
  })

  it('requires one distinct exact active hold per active plan', () => {
    const noHolds = target()
    noHolds.holds = []
    const missing = run(source(), noHolds)
    expect(missing.exactHoldMatches).toBe(0)
    expect(rowsFor(missing, 'HOLD_NOT_VERIFIED')).toHaveLength(2)

    const wrongQty = target()
    wrongQty.holds[1]!.qty = '3'
    const qty = run(source(), wrongQty)
    expect(qty.exactHoldMatches).toBe(1)
    expect(rowsFor(qty, 'HOLD_NOT_VERIFIED')).toHaveLength(1)

    const s = source()
    s.Rental_Plannings += `\nplan1b,o1,p1,order,1,reserved,${PERIOD_A[0]},${PERIOD_A[1]}`
    syncFor(s, { Equipment_Catalog: 4, Customers_Secure: 2, Stock_Items: 2, Orders: 1, Rental_Plannings: 3 })
    const reused = run(s)
    expect(reused.exactHoldMatches).toBe(2)
    expect(rowsFor(reused, 'HOLD_NOT_VERIFIED')).toHaveLength(1)
  })

  it('refuses a zero, fractional or non-numeric planning quantity', () => {
    const s = source()
    s.Rental_Plannings = s.Rental_Plannings
      .replace('plan1,o1,p1,order,1,', 'plan1,o1,p1,order,0,')
      .replace('plan2,o1,p2,order,2,', 'plan2,o1,p2,order,1.5,')

    const report = run(s)
    expect(rowsFor(report, 'ACTIVE_PLAN_INVALID')).toHaveLength(2)
  })

  it('blocks serialized allocation this planning export cannot prove', () => {
    const s = source()
    s.Equipment_Catalog += '\np5,Delta Body,BODY,rental,serialised,false,4000'
    s.Stock_Items += '\nu5,p5,BODY-1,in_stock,false'
    s.Orders += `\no2,1002,reserved,${PERIOD_B[0]},${PERIOD_B[1]},c1`
    s.Rental_Plannings += `\nplan5,o2,p5,order,1,reserved,${PERIOD_B[0]},${PERIOD_B[1]}`
    syncFor(s, { Equipment_Catalog: 5, Customers_Secure: 2, Stock_Items: 3, Orders: 2, Rental_Plannings: 3 })

    const t = target()
    t.products.push({ id: 'os-p5', name: 'Delta Body', asset_code: 'BODY', daily_rate: '4000.00', tracking_mode: 'Serialised' })
    t.units.push({ id: 'os-u5', product_id: 'os-p5', serial_no: 'BODY-1', asset_tag: '', barcode: '' })
    t.refs.push(
      { provider: 'booqable', entity: 'product', external_id: 'p5', local_id: 'os-p5' },
      { provider: 'booqable', entity: 'unit', external_id: 'u5', local_id: 'os-u5' },
      { provider: 'booqable', entity: 'booking', external_id: 'o2', local_id: 'os-o2' },
    )
    t.bookings.push({ id: 'os-o2', booking_no: '1002' })

    const report = run(s, t)
    expect(codes(report)).toContain('SERIAL_ASSIGNMENT_UNVERIFIED')
    expect(report.exactHoldMatches).toBe(2)
  })

  it('blocks an unknown or missing order status and a past order with live planning', () => {
    const s = source()
    s.Orders += [
      `\no2,1002,mystery,${PERIOD_B[0]},${PERIOD_B[1]},c1`,
      `\no3,1003,,${PERIOD_B[0]},${PERIOD_B[1]},c1`,
      `\no4,1004,stopped,${PERIOD_B[0]},${PERIOD_B[1]},c1`,
    ].join('')
    s.Rental_Plannings += [
      `\nplan3,o2,p1,order,1,reserved,${PERIOD_B[0]},${PERIOD_B[1]}`,
      `\nplan4,o4,p1,order,1,reserved,${PERIOD_B[0]},${PERIOD_B[1]}`,
    ].join('')
    syncFor(s, { Equipment_Catalog: 4, Customers_Secure: 2, Stock_Items: 2, Orders: 4, Rental_Plannings: 4 })

    const report = run(s)
    expect(codes(report)).toContain('ORDER_STATUS_UNRECOGNIZED')
    expect(codes(report)).toContain('ORDER_STATUS_MISSING')
    expect(codes(report)).toContain('ORDER_PLANNING_STATUS_CONFLICT')
    // A past order is counted, not compared or deleted.
    expect(report.counts['Past orders (not compared)']).toBe(1)
  })

  it('blocks an invalid external ref and a duplicate local ID', () => {
    const t = target()
    t.refs.push({ provider: 'booqable', entity: 'product', external_id: 'p1', local_id: 'os-p1' })
    const duplicate = run(source(), t)
    expect(rowsFor(duplicate, 'INVALID_MAPPING').length).toBeGreaterThanOrEqual(1)

    const g = target()
    g.refs.push({ provider: 'booqable', entity: 'product', external_id: 'p9', local_id: 'os-ghost' })
    expect(codes(run(source(), g))).toContain('INVALID_MAPPING')

    const d = target()
    d.products.push({ id: 'os-p1', name: 'Duplicate Local', asset_code: 'DUP', daily_rate: '1.00', tracking_mode: 'Quantity' })
    expect(codes(run(source(), d))).toContain('TARGET_DUPLICATE_ID')
  })

  it('counts archived rows without comparing or deleting them', () => {
    const s = source()
    s.Equipment_Catalog += '\np6,Old Camera,OLD,rental,bulk,true,100'
    s.Customers_Secure += '\nc6,Old Client,true'
    s.Stock_Items += '\nu6,p1,OLD-1,retired,true'
    syncFor(s, { Equipment_Catalog: 5, Customers_Secure: 3, Stock_Items: 3, Orders: 1, Rental_Plannings: 2 })

    const report = run(s)
    expect(report.counts['Archived products (not compared)']).toBe(1)
    expect(report.counts['Archived clients (not compared)']).toBe(1)
    expect(report.counts['Archived stock items (not compared)']).toBe(1)
    expect(report.matching.Equipment_Catalog?.mapped).toBe(3)
    expect(report.matching.Customers_Secure?.mapped).toBe(2)
    // Still present in the source count — archived is not deletion.
    expect(report.counts.Equipment_Catalog).toBe(5)
    expect(report.counts.Customers_Secure).toBe(3)
    expect(report.exceptions.some((e) => /delete/i.test(e.detail))).toBe(false)
  })

  it('blocks stale sync evidence and a stale OS export', () => {
    const s = source()
    s.Sync_Status = s.Sync_Status.replace('Equipment_Catalog,2026-12-14 12:00:00,4,OK', 'Equipment_Catalog,2026-12-10 12:00:00,4,OK')
    const staleSync = run(s)
    expect(staleSync.exceptions.some((e) => e.code === 'SOURCE_FRESHNESS' && e.dataset === 'Equipment_Catalog')).toBe(true)

    const t = target()
    t.asOf = '2026-12-01T07:00:00Z'
    expect(codes(run(source(), t))).toContain('TARGET_FRESHNESS')
  })

  it('keeps downtime in review instead of guessing a reservation', () => {
    const s = source()
    s.Rental_Plannings += `\nplan8,o1,p1,downtime,1,reserved,${PERIOD_B[0]},${PERIOD_B[1]}`
    syncFor(s, { Equipment_Catalog: 4, Customers_Secure: 2, Stock_Items: 2, Orders: 1, Rental_Plannings: 3 })

    const report = run(s)
    expect(rowsFor(report, 'DOWNTIME_REVIEW')).toHaveLength(1)
    expect(rowsFor(report, 'DOWNTIME_REVIEW')[0]).toMatchObject({ severity: 'review' })
  })
})

describe('DS-02 seasonal pricing arithmetic', () => {
  // The four seasonal rulesets the T9-01 report lists, exercised as pure arithmetic.
  // The Migration Center never applies a rate; these assertions prove the OS engine
  // prices a dated rule and then stops applying it after `valid_to`, which is the
  // property the report claims for the imported rulesets.
  const structure: PricingStructure = {
    extraDayPaisa: 200000,
    tiles: [
      { days: 1, pricePaisa: 500000 },
      { days: 2, pricePaisa: 750000 },
      { days: 3, pricePaisa: 950000 },
    ],
  }

  it('applies SUMMER25 inside its date range and not after it', () => {
    const inside = quoteUnitPrice({
      base: { method: 'structure', structure },
      days: 3,
      pickupDay: '2027-06-15',
      rules: [{ kind: 'price', name: 'SUMMER25', percent: -10, from: '2027-06-01', to: '2027-08-31', applyWhen: 'overlaps', stack: false }],
    })
    expect(inside.baseTotalPaisa).toBe(950000)
    expect(inside.unitTotalPaisa).toBe(855000)

    const after = quoteUnitPrice({
      base: { method: 'structure', structure },
      days: 3,
      pickupDay: '2027-09-01',
      rules: [{ kind: 'price', name: 'SUMMER25', percent: -10, from: '2027-06-01', to: '2027-08-31', applyWhen: 'overlaps', stack: false }],
    })
    expect(after.unitTotalPaisa).toBe(950000)
    expect(after.notes.join(' ')).toMatch(/no charged day falls in its period/i)
  })

  it('prices the New Year, Christmas A and Christmas B ranges only on their own days', () => {
    const festive = (pickupDay: string) =>
      quoteUnitPrice({
        base: { method: 'structure', structure },
        days: 3,
        pickupDay,
        rules: [
          { kind: 'price', name: 'New Year 2084 Special', percent: -15, from: '2027-04-10', to: '2027-04-20', applyWhen: 'overlaps', stack: false },
          { kind: 'price', name: 'Christmas Festive Tier A', percent: -12, from: '2027-12-20', to: '2027-12-27', applyWhen: 'overlaps', stack: false },
          { kind: 'price', name: 'Christmas Festive Tier B', percent: -8, from: '2027-12-28', to: '2028-01-05', applyWhen: 'overlaps', stack: false },
        ],
      })

    expect(festive('2027-04-12').unitTotalPaisa).toBe(807500) // 950000 − 15%
    expect(festive('2027-12-22').unitTotalPaisa).toBe(836000) // 950000 − 12%
    expect(festive('2027-12-30').unitTotalPaisa).toBe(874000) // 950000 − 8%
    expect(festive('2027-11-01').unitTotalPaisa).toBe(950000)
  })

  it('rounds once at the end and never yields a negative price', () => {
    const quote = quoteUnitPrice({
      base: { method: 'structure', structure },
      days: 3,
      pickupDay: '2027-06-15',
      rules: [{ kind: 'price', name: 'Impossible', percent: -1000, from: '2027-06-01', to: '2027-08-31', applyWhen: 'spans', stack: true }],
    })
    expect(quote.unitTotalPaisa).toBe(0)
  })
})

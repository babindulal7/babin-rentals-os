/**
 * **Historical migration reconciliation — read-only, integer paisa.**
 *
 * `booqableMigration.ts` answers one question: *can this live snapshot be
 * matched to the OS catalogue without inventing an identity?* It compares the
 * six cutover CSVs against a target manifest and never looks at money beyond a
 * provisional rate hint.
 *
 * This module answers the other question issue #546 asks: *what does the
 * historical ledger owe, and does every row in it survive arithmetic?* It takes
 * a sanitized/synthetic dataset of Booqable equipment, clients, stock, orders,
 * invoices, payments, credit notes, deposits and reservations, plus the target
 * OS state, and returns:
 *
 *   - defects in the eight classes the migration lane must detect
 *     (duplicate identities, duplicate SKUs, wrong quantities, missing booking
 *     refs, pricing differences, conflicting reservations, unmapped equipment,
 *     invalid financial records);
 *   - an opening-receivable reconciliation per booking and per client, in
 *     integer paisa, with refundable deposits kept as a liability and never
 *     netted against what a client owes;
 *
 * ## Two different things are called "opening balance"
 *
 * `public.opening_balances` (migrations 0214/0236) is the **cash-drawer float**:
 * one row per cash/bank account and date, so a daily closing can start from it.
 * Its amount is `numeric(14,2)` and it is Owner-written.
 *
 * This module reconciles the **migration opening receivables**: what Booqable
 * history says each client still owes, derived from invoices, payments, credit
 * notes and deposits. Those figures must arrive as invoices + payments +
 * credit notes so the OS derives `outstanding_amount` itself. They must never
 * be posted into `public.opening_balances`: that table is cash in a drawer, not
 * a receivable, and putting the same rupees in both would double-count money.
 * The identifiers here are deliberately `...Receivable...` for that reason.
 *   - a deterministic run fingerprint so a rerun over the same input is
 *     provably the same report.
 *
 * ## Hard rules this file encodes
 *
 * - **Nothing is written.** The function is pure: no I/O, no clock, no random.
 *   `asOf` is passed in and only used for staleness evidence.
 * - **Historical prices are immutable.** Booking-line rates are reported, never
 *   compared to today's catalogue rate and never rewritten. Only invoices are
 *   checked for internal arithmetic.
 * - **Deposits are liabilities** (Law 5): they never appear in Rental Total and
 *   never reduce Outstanding.
 * - **A discrepancy is flagged, not repaired.** The engine never invents a
 *   missing payment, a missing invoice or a conversion rate. Anything it cannot
 *   prove is a `review` row for the accountant.
 * - **The four approved rate dispositions** (owner ruling, 14 Dec 2026) are the
 *   only rate differences that are not owner decisions: they are applied as
 *   expectations, and the historical booking prices are still untouched.
 *
 * Amounts are integer paisa (`money.ts`). A non-integer amount is itself an
 * invalid financial record, never silently rounded.
 */

import { formatMoney, roundHalfUp, rupees, type Paisa } from './money'

/* ── Defect vocabulary ───────────────────────────────────────────────────── */

/** The eight classes the migration lane is required to detect. */
export type DefectClass =
  | 'duplicate-identity'
  | 'duplicate-sku'
  | 'wrong-quantity'
  | 'missing-booking-ref'
  | 'pricing-difference'
  | 'conflicting-reservation'
  | 'unmapped-equipment'
  | 'invalid-financial-record'

export type Severity = 'blocker' | 'review'

export interface MigrationDefect {
  severity: Severity
  defectClass: DefectClass
  /** Stable machine code, e.g. `DUPLICATE_EQUIPMENT_SKU`. */
  code: string
  /** Source dataset the row came from, or `OS` for target-side evidence. */
  dataset: string
  /** Row identifier a human can find: external ID, invoice number, or `summary`. */
  row: string
  detail: string
}

export interface MigrationSummary {
  equipment: number
  clients: number
  stockItems: number
  bookings: number
  invoices: number
  payments: number
  creditNotes: number
  deposits: number
  reservations: number
  mappedProducts: number
  mappedClients: number
  mappedBookings: number
  blockers: number
  reviews: number
  byClass: Record<DefectClass, number>
}

/* ── Input shape (sanitized or synthetic only) ───────────────────────────── */

export interface SourceEquipment {
  externalId: string
  name: string
  sku: string
  productType: 'rental' | 'bundle' | 'consumable' | 'service'
  trackingType: 'bulk' | 'serial'
  archived: boolean
  /** Booqable's provisional base price. `null` when the export has no figure. */
  baseRatePaisa: number | null
  /** Bulk-tracked products: units on hand. Serialised products use `stockItems`. */
  quantityOnHand?: number
}

export interface SourceClient {
  externalId: string
  name: string
  email: string | null
  phone: string | null
  archived: boolean
}

export interface SourceStockItem {
  externalId: string
  productExternalId: string
  identifier: string
  status: string
  archived: boolean
}

export interface SourceBookingLine {
  productExternalId: string
  qty: number
  days: number
  /** Historical rate, integer paisa. Reported, never rewritten. */
  ratePaisa: number
}

export interface SourceBooking {
  externalId: string
  orderNo: string
  status: string
  startsAt: string
  stopsAt: string
  clientExternalId: string
  lines: readonly SourceBookingLine[]
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void'

export interface SourceInvoice {
  externalId: string
  bookingExternalId: string
  number: string
  issuedAt: string
  status: InvoiceStatus
  subtotalPaisa: number
  taxPaisa: number
  totalPaisa: number
  /** Optional: sum of the invoice's own lines, when the export carries it. */
  linesTotalPaisa?: number
  /** Optional: amount VAT was charged on. When absent, VAT is not recomputed. */
  taxablePaisa?: number
}

export interface SourcePayment {
  externalId: string
  invoiceExternalId: string
  amountPaisa: number
  paidAt: string
  kind: 'payment' | 'refund'
}

export interface SourceCreditNote {
  externalId: string
  invoiceExternalId: string
  amountPaisa: number
  issuedAt: string
}

export interface SourceDeposit {
  externalId: string
  bookingExternalId: string
  requiredPaisa: number
  heldPaisa: number
  refundedPaisa: number
}

export interface SourceReservation {
  externalId: string
  bookingExternalId: string
  productExternalId: string
  /** Serialised stock only; empty for quantity-tracked products. */
  unitIdentifier: string | null
  qty: number
  startsAt: string
  stopsAt: string
  status: 'active' | 'released' | 'cancelled'
}

export interface TargetProduct {
  id: string
  name: string
  sku: string
  ratePaisa: number
  trackingMode: 'Quantity' | 'Serialised'
}

export interface TargetClient {
  id: string
  name: string
}

export interface TargetBooking {
  id: string
  bookingNo: string
  clientId: string
}

export type RefEntity = 'product' | 'bundle' | 'client' | 'booking' | 'unit'

export interface TargetRef {
  entity: RefEntity
  externalId: string
  localId: string
}

export interface TargetUnit {
  id: string
  productId: string
  identifier: string
}

export interface TargetState {
  products: readonly TargetProduct[]
  clients: readonly TargetClient[]
  bookings: readonly TargetBooking[]
  refs: readonly TargetRef[]
  units: readonly TargetUnit[]
  /** Units physically available per target product; `undefined` means unknown. */
  stockOnHand?: Readonly<Record<string, number>>
}

export interface MigrationDataset {
  equipment: readonly SourceEquipment[]
  clients: readonly SourceClient[]
  stockItems: readonly SourceStockItem[]
  bookings: readonly SourceBooking[]
  invoices: readonly SourceInvoice[]
  payments: readonly SourcePayment[]
  creditNotes: readonly SourceCreditNote[]
  deposits: readonly SourceDeposit[]
  reservations: readonly SourceReservation[]
  target: TargetState
}

/* ── Approved rate dispositions (owner ruling 14 Dec 2026) ───────────────── */

export interface ApprovedRateDisposition {
  /** Folded-name fragment used to find the product in the source export. */
  sourceName: string
  /** The rate the OS catalogue must carry after the ruling, in paisa. */
  targetRatePaisa: number
  decision: 'adopt-booqable' | 'retain-os'
  authority: string
}

/**
 * The four rate decisions Babin approved on 14 Dec 2026. This table is
 * evidence, not policy: changing a number here without a new ruling is exactly
 * the kind of silent price edit the lane forbids.
 */
export const APPROVED_RATE_DISPOSITIONS: readonly ApprovedRateDisposition[] = [
  { sourceName: 'Blazar Great Joy', targetRatePaisa: rupees(5000), decision: 'adopt-booqable', authority: 'Owner ruling 2026-12-14' },
  { sourceName: 'BLAZAR MANTIS', targetRatePaisa: rupees(7000), decision: 'adopt-booqable', authority: 'Owner ruling 2026-12-14' },
  { sourceName: 'Meike', targetRatePaisa: rupees(4000), decision: 'adopt-booqable', authority: 'Owner ruling 2026-12-14' },
  { sourceName: 'NiSi ATHENA', targetRatePaisa: rupees(9000), decision: 'retain-os', authority: 'Owner ruling 2026-12-14' },
] as const

/* ── Opening balances ────────────────────────────────────────────────────── */

export interface BookingReceivable {
  bookingExternalId: string
  invoiceTotalPaisa: number
  paidPaisa: number
  refundedPaisa: number
  creditPaisa: number
  /** Exact: `invoiceTotal - paid + refunded - credit`. Negative means overpaid. */
  outstandingPaisa: number
  depositRequiredPaisa: number
  depositHeldPaisa: number
  depositRefundedPaisa: number
  /** `held - refunded`; a liability, never netted against outstanding. */
  depositLiabilityPaisa: number
}

export interface ClientReceivable {
  clientExternalId: string
  bookingCount: number
  outstandingPaisa: number
  overpaidPaisa: number
  depositLiabilityPaisa: number
}

export interface OpeningReceivableTotals {
  invoiceTotalPaisa: number
  paidPaisa: number
  refundedPaisa: number
  creditPaisa: number
  outstandingPaisa: number
  overpaidPaisa: number
  depositRequiredPaisa: number
  depositHeldPaisa: number
  depositRefundedPaisa: number
  depositLiabilityPaisa: number
}

export interface OpeningReceivableReport {
  bookings: BookingReceivable[]
  clients: ClientReceivable[]
  totals: OpeningReceivableTotals
  /** Amounts are paisa; `formatted` is for the human report only. */
  formatted: {
    outstanding: string
    overpaid: string
    depositLiability: string
  }
}

export interface OpeningReceivableResult extends OpeningReceivableReport {
  discrepancies: MigrationDefect[]
}

export interface MigrationReconciliationReport {
  asOf: string
  summary: MigrationSummary
  defects: MigrationDefect[]
  openingReceivables: OpeningReceivableResult
  /** Deterministic over `{ dataset, defects, openingReceivables }`. */
  fingerprint: string
}

/* ── Validation helpers ──────────────────────────────────────────────────── */

const PAISA_LIMIT = Number.MAX_SAFE_INTEGER
const VAT_RATE_BASIS_POINTS = 1300

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Invalid ${label}: expected a non-empty string`)
  return value
}

function assertArray(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error(`Invalid ${label}: expected an array`)
  return value
}

function assertPaisaLike(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Invalid ${label}: expected a number`)
  return value
}

const isPaisa = (value: number): boolean => Number.isSafeInteger(value) && Math.abs(value) <= PAISA_LIMIT
const fold = (s: string): string => s.normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const normSku = (s: string): string => s.normalize('NFKC').trim().toUpperCase()
const normContact = (s: string): string => s.replace(/[^\d+]/g, '')
const instant = (s: string): number => {
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : NaN
}

function compareDefects(a: MigrationDefect, b: MigrationDefect): number {
  return (
    a.dataset.localeCompare(b.dataset) ||
    a.row.localeCompare(b.row) ||
    a.code.localeCompare(b.code) ||
    a.detail.localeCompare(b.detail)
  )
}

/** Canonical JSON: object keys sorted, arrays kept in order. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']'
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + canonicalJson(v)).join(',') + '}'
}

/** FNV-1a 64-bit. A run fingerprint, not a security primitive. */
function fingerprintOf(value: unknown): string {
  const text = canonicalJson(value)
  let hash = 0xcbf29ce484222325n
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i))
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}

/* ── Structural validation ───────────────────────────────────────────────── */

function validateDataset(dataset: MigrationDataset): void {
  for (const key of ['equipment', 'clients', 'stockItems', 'bookings', 'invoices', 'payments', 'creditNotes', 'deposits', 'reservations'] as const) {
    assertArray(dataset[key], key)
  }
  for (const row of dataset.equipment) {
    assertString(row.externalId, 'equipment.externalId')
    assertString(row.name, 'equipment.name')
    if (typeof row.sku !== 'string') throw new Error('Invalid equipment.sku: expected a string (may be empty)')
    assertPaisaLike(row.baseRatePaisa ?? 0, 'equipment.baseRatePaisa')
    if (row.quantityOnHand !== undefined && (!Number.isSafeInteger(row.quantityOnHand) || row.quantityOnHand < 0)) {
      throw new Error('Invalid equipment.quantityOnHand: expected a non-negative integer')
    }
  }
  for (const row of dataset.clients) assertString(row.externalId, 'clients.externalId')
  for (const row of dataset.stockItems) {
    assertString(row.externalId, 'stockItems.externalId')
    assertString(row.productExternalId, 'stockItems.productExternalId')
  }
  for (const row of dataset.bookings) {
    assertString(row.externalId, 'bookings.externalId')
    assertString(row.clientExternalId, 'bookings.clientExternalId')
    assertArray(row.lines, 'bookings.lines')
    for (const line of row.lines) {
      assertString(line.productExternalId, 'bookings.lines.productExternalId')
      assertPaisaLike(line.ratePaisa, 'bookings.lines.ratePaisa')
    }
  }
  for (const row of dataset.invoices) {
    assertString(row.externalId, 'invoices.externalId')
    assertString(row.bookingExternalId, 'invoices.bookingExternalId')
    assertPaisaLike(row.totalPaisa, 'invoices.totalPaisa')
  }
  for (const row of dataset.payments) {
    assertString(row.externalId, 'payments.externalId')
    assertString(row.invoiceExternalId, 'payments.invoiceExternalId')
    assertPaisaLike(row.amountPaisa, 'payments.amountPaisa')
  }
  for (const row of dataset.creditNotes) {
    assertString(row.externalId, 'creditNotes.externalId')
    assertString(row.invoiceExternalId, 'creditNotes.invoiceExternalId')
    assertPaisaLike(row.amountPaisa, 'creditNotes.amountPaisa')
  }
  for (const row of dataset.deposits) {
    assertString(row.externalId, 'deposits.externalId')
    assertString(row.bookingExternalId, 'deposits.bookingExternalId')
  }
  for (const row of dataset.reservations) {
    assertString(row.externalId, 'reservations.externalId')
    assertString(row.bookingExternalId, 'reservations.bookingExternalId')
    assertString(row.productExternalId, 'reservations.productExternalId')
  }
  const target = dataset.target
  if (!target || typeof target !== 'object') throw new Error('Invalid target state')
  for (const key of ['products', 'clients', 'bookings', 'refs', 'units'] as const) {
    assertArray(target[key], 'target.' + key)
  }
  if (target.stockOnHand !== undefined) {
    if (typeof target.stockOnHand !== 'object' || target.stockOnHand === null) throw new Error('Invalid target.stockOnHand')
    for (const [id, value] of Object.entries(target.stockOnHand)) {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid target.stockOnHand[${id}]: expected a non-negative integer`)
    }
  }
}

/* ── The engine ──────────────────────────────────────────────────────────── */

interface MappedTarget {
  product?: TargetProduct
  bundleId?: string
  client?: TargetClient
  booking?: TargetBooking
}

export function reconcileMigration(dataset: MigrationDataset, asOf: string): MigrationReconciliationReport {
  if (!Number.isFinite(instant(asOf))) throw new Error('Invalid asOf: expected an ISO timestamp with an offset')
  validateDataset(dataset)

  const defects: MigrationDefect[] = []
  const add = (severity: Severity, defectClass: DefectClass, code: string, datasetName: string, row: string, detail: string) => {
    defects.push({ severity, defectClass, code, dataset: datasetName, row, detail })
  }

  /* ── Indices and target maps ─────────────────────────────────────────── */

  const refs = new Map<string, TargetRef[]>()
  for (const ref of dataset.target.refs) {
    const key = ref.entity + ':' + ref.externalId
    const bucket = refs.get(key)
    if (bucket) bucket.push(ref)
    else refs.set(key, [ref])
  }
  const targetProductById = new Map(dataset.target.products.map(p => [p.id, p]))
  const targetClientById = new Map(dataset.target.clients.map(c => [c.id, c]))
  const targetBookingById = new Map(dataset.target.bookings.map(b => [b.id, b]))
  const targetUnitByProductAndIdentifier = new Map<string, TargetUnit>()
  for (const unit of dataset.target.units) {
    targetUnitByProductAndIdentifier.set(unit.productId + ':' + normSku(unit.identifier), unit)
  }

  // Every mapping must be unique and must point at a row that exists. A mapping
  // that points nowhere is worse than no mapping: the matcher would believe it.
  for (const [key, hits] of refs) {
    if (hits.length > 1) {
      add('blocker', 'duplicate-identity', 'DUPLICATE_MAPPING', 'OS', key, `${String(hits.length)} target mappings share this provider/entity/external key.`)
    }
    const ref = hits[0]
    if (!ref) continue
    const exists =
      ref.entity === 'product' ? targetProductById.has(ref.localId)
      : ref.entity === 'client' ? targetClientById.has(ref.localId)
      : ref.entity === 'booking' ? targetBookingById.has(ref.localId)
      : ref.entity === 'unit' ? dataset.target.units.some(u => u.id === ref.localId)
      : dataset.target.refs.some(r => r.entity === 'bundle' && r.localId === ref.localId)
    if (!exists) {
      add('blocker', 'unmapped-equipment', 'DANGLING_MAPPING', 'OS', key, `Mapping points at ${ref.entity} ${ref.localId}, which is absent from the target export.`)
    }
  }

  // A target product with a declared stock-on-hand figure must agree with the
  // units actually exported; otherwise quantity availability is fiction.
  if (dataset.target.stockOnHand) {
    const unitsPerProduct = new Map<string, number>()
    for (const unit of dataset.target.units) {
      unitsPerProduct.set(unit.productId, (unitsPerProduct.get(unit.productId) ?? 0) + 1)
    }
    for (const [productId, declared] of Object.entries(dataset.target.stockOnHand)) {
      const actual = unitsPerProduct.get(productId) ?? 0
      if (declared !== actual) {
        add('review', 'wrong-quantity', 'STOCK_COUNT_MISMATCH', 'OS', productId, `Declared stock on hand ${String(declared)} differs from ${String(actual)} exported units.`)
      }
    }
  }

  function mapped(entity: RefEntity, externalId: string): MappedTarget {
    const hits = refs.get(entity + ':' + externalId) ?? []
    if (hits.length !== 1) return {}
    const ref = hits[0]
    if (!ref) return {}
    if (entity === 'product') {
      const product = targetProductById.get(ref.localId)
      return product ? { product } : {}
    }
    if (entity === 'bundle') return { bundleId: ref.localId }
    if (entity === 'client') {
      const client = targetClientById.get(ref.localId)
      return client ? { client } : {}
    }
    const booking = targetBookingById.get(ref.localId)
    return booking ? { booking } : {}
  }

  /* ── 1. Duplicate identities ─────────────────────────────────────────── */

  const duplicateIds = (rows: readonly { externalId: string }[], datasetName: string, code: string) => {
    const seen = new Map<string, number>()
    for (const row of rows) {
      const id = row.externalId.trim()
      if (!id) {
        add('blocker', 'duplicate-identity', code, datasetName, 'blank', 'Blank external ID.')
        continue
      }
      seen.set(id, (seen.get(id) ?? 0) + 1)
    }
    for (const [id, count] of seen) {
      if (count > 1) add('blocker', 'duplicate-identity', code, datasetName, id, `${String(count)} source rows share this external ID.`)
    }
  }
  duplicateIds(dataset.equipment, 'Equipment_Catalog', 'DUPLICATE_EQUIPMENT_ID')
  duplicateIds(dataset.clients, 'Customers_Secure', 'DUPLICATE_CLIENT_ID')
  duplicateIds(dataset.bookings, 'Orders', 'DUPLICATE_BOOKING_ID')
  duplicateIds(dataset.invoices, 'Invoices', 'DUPLICATE_INVOICE_ID')
  duplicateIds(dataset.payments, 'Payments', 'DUPLICATE_PAYMENT_ID')
  duplicateIds(dataset.creditNotes, 'Credit_Notes', 'DUPLICATE_CREDIT_NOTE_ID')
  duplicateIds(dataset.deposits, 'Deposits', 'DUPLICATE_DEPOSIT_ID')
  duplicateIds(dataset.reservations, 'Rental_Plannings', 'DUPLICATE_RESERVATION_ID')

  const equipmentByName = new Map<string, SourceEquipment[]>()
  for (const row of dataset.equipment) {
    const key = fold(row.name)
    if (!key) continue
    const bucket = equipmentByName.get(key)
    if (bucket) bucket.push(row)
    else equipmentByName.set(key, [row])
  }
  for (const [name, rows] of equipmentByName) {
    if (rows.length > 1) {
      add('blocker', 'duplicate-identity', 'DUPLICATE_EQUIPMENT_NAME', 'Equipment_Catalog', name, `${String(rows.length)} products share this folded name: ${rows.map(r => r.externalId).join(', ')}.`)
    }
  }

  const clientByIdentity = new Map<string, SourceClient[]>()
  for (const row of dataset.clients) {
    const name = fold(row.name)
    const email = (row.email ?? '').trim().toLowerCase()
    const phone = normContact(row.phone ?? '')
    // A name alone is not an identity in Nepal; require a matching contact too.
    const keys = [email ? name + '|e:' + email : '', phone.length >= 7 ? name + '|p:' + phone : ''].filter(Boolean)
    for (const key of new Set(keys)) {
      const bucket = clientByIdentity.get(key)
      if (bucket) bucket.push(row)
      else clientByIdentity.set(key, [row])
    }
  }
  for (const [key, rows] of clientByIdentity) {
    if (rows.length > 1) {
      const ids = [...new Set(rows.map(r => r.externalId))]
      if (ids.length > 1) add('blocker', 'duplicate-identity', 'DUPLICATE_CLIENT_IDENTITY', 'Customers_Secure', key, `${String(ids.length)} client rows share a name and contact: ${ids.join(', ')}.`)
    }
  }

  /* ── 2. Duplicate SKUs ───────────────────────────────────────────────── */

  const bySku = new Map<string, SourceEquipment[]>()
  for (const row of dataset.equipment) {
    const sku = normSku(row.sku)
    if (!sku) continue
    const bucket = bySku.get(sku)
    if (bucket) bucket.push(row)
    else bySku.set(sku, [row])
  }
  for (const [sku, rows] of bySku) {
    if (rows.length > 1) {
      add('blocker', 'duplicate-sku', 'DUPLICATE_EQUIPMENT_SKU', 'Equipment_Catalog', sku, `${String(rows.length)} products share this SKU: ${rows.map(r => r.externalId).join(', ')}.`)
    }
  }

  /* ── 3. Mappings: unmapped equipment and booking references ──────────── */

  const equipmentByExternalId = new Map(dataset.equipment.map(r => [r.externalId, r]))
  const bookingByExternalId = new Map(dataset.bookings.map(r => [r.externalId, r]))
  const invoiceByExternalId = new Map(dataset.invoices.map(r => [r.externalId, r]))

  let mappedProducts = 0
  let mappedClients = 0
  let mappedBookings = 0

  for (const row of dataset.equipment) {
    if (row.archived) continue
    const hit = row.productType === 'bundle' ? mapped('bundle', row.externalId) : mapped('product', row.externalId)
    if (hit.product || hit.bundleId) mappedProducts++
    else if (row.productType === 'rental' || row.productType === 'bundle') {
      add('blocker', 'unmapped-equipment', 'UNMAPPED_EQUIPMENT', 'Equipment_Catalog', row.externalId, `Live ${row.productType} "${row.name}" has no single target mapping.`)
    }
  }
  for (const row of dataset.clients) {
    if (row.archived) continue
    const hit = mapped('client', row.externalId)
    if (hit.client) mappedClients++
    else add('blocker', 'unmapped-equipment', 'UNMAPPED_CLIENT', 'Customers_Secure', row.externalId, `Live client "${row.name}" has no single target mapping.`)
  }
  for (const row of dataset.bookings) {
    const hit = mapped('booking', row.externalId)
    if (hit.booking) mappedBookings++
  }

  const stockIdentifiers = new Map<string, Set<string>>()
  for (const item of dataset.stockItems) {
    const parent = equipmentByExternalId.get(item.productExternalId)
    if (!parent) {
      add('blocker', 'unmapped-equipment', 'UNMAPPED_STOCK_PARENT', 'Stock_Items', item.externalId, `Stock item names unknown product ${item.productExternalId}.`)
      continue
    }
    const key = item.productExternalId
    const set = stockIdentifiers.get(key) ?? new Set<string>()
    set.add(normSku(item.identifier))
    stockIdentifiers.set(key, set)
  }

  /* ── 4. Quantities and reservations ──────────────────────────────────── */

  for (const booking of dataset.bookings) {
    const label = booking.externalId || booking.orderNo || 'row'
    if (!booking.clientExternalId || !dataset.clients.some(c => c.externalId === booking.clientExternalId)) {
      add('blocker', 'missing-booking-ref', 'MISSING_BOOKING_CLIENT', 'Orders', label, `Booking names unknown client ${booking.clientExternalId || '(blank)'}.`)
    }
    if (booking.lines.length === 0) {
      add('review', 'wrong-quantity', 'EMPTY_BOOKING', 'Orders', label, 'Booking has no lines; opening balance cannot be attributed to equipment.')
    }
    for (const line of booking.lines) {
      const product = equipmentByExternalId.get(line.productExternalId)
      if (!product) {
        add('blocker', 'unmapped-equipment', 'UNMAPPED_BOOKING_LINE', 'Orders', label, `Line names unknown product ${line.productExternalId}.`)
        continue
      }
      if (!Number.isSafeInteger(line.qty) || line.qty <= 0) {
        add('blocker', 'wrong-quantity', 'WRONG_BOOKING_QUANTITY', 'Orders', label, `Line ${line.productExternalId} has quantity ${String(line.qty)}; expected a positive integer.`)
      }
      if (!Number.isSafeInteger(line.days) || line.days <= 0) {
        add('blocker', 'wrong-quantity', 'WRONG_BOOKING_DAYS', 'Orders', label, `Line ${line.productExternalId} has ${String(line.days)} days; expected a positive integer.`)
      }
      if (!isPaisa(line.ratePaisa) || line.ratePaisa < 0) {
        add('blocker', 'invalid-financial-record', 'INVALID_HISTORICAL_RATE', 'Orders', label, `Line ${line.productExternalId} carries a non-integer or negative historical rate; it is reported, never rewritten.`)
      }
      if (product.productType === 'bundle') {
        if (!mapped('bundle', product.externalId).bundleId) {
          add('blocker', 'unmapped-equipment', 'UNMAPPED_BUNDLE', 'Orders', label, `Bundle ${product.externalId} has no target bundle mapping.`)
        }
      } else if (product.productType === 'rental' && !mapped('product', product.externalId).product) {
        add('blocker', 'unmapped-equipment', 'UNMAPPED_BOOKING_PRODUCT', 'Orders', label, `Rental product ${product.externalId} has no target product mapping.`)
      }
    }
  }

  for (const reservation of dataset.reservations) {
    const label = reservation.externalId
    if (!bookingByExternalId.has(reservation.bookingExternalId)) {
      add('blocker', 'missing-booking-ref', 'RESERVATION_BOOKING_MISSING', 'Rental_Plannings', label, `Reservation names unknown booking ${reservation.bookingExternalId}.`)
    }
    if (!equipmentByExternalId.has(reservation.productExternalId)) {
      add('blocker', 'unmapped-equipment', 'RESERVATION_PRODUCT_MISSING', 'Rental_Plannings', label, `Reservation names unknown product ${reservation.productExternalId}.`)
    }
    if (!Number.isSafeInteger(reservation.qty) || reservation.qty <= 0) {
      add('blocker', 'wrong-quantity', 'RESERVATION_QUANTITY', 'Rental_Plannings', label, `Reservation quantity ${String(reservation.qty)} is not a positive integer.`)
    }
    if (reservation.unitIdentifier) {
      const product = equipmentByExternalId.get(reservation.productExternalId)
      const targetProduct = product ? mapped('product', product.externalId).product : undefined
      if (targetProduct && !targetUnitByProductAndIdentifier.has(targetProduct.id + ':' + normSku(reservation.unitIdentifier))) {
        add('review', 'unmapped-equipment', 'UNMAPPED_STOCK_UNIT', 'Rental_Plannings', label, `Reserved unit "${reservation.unitIdentifier}" has no target unit on product ${targetProduct.id}.`)
      }
    }
    const start = instant(reservation.startsAt)
    const end = instant(reservation.stopsAt)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      add('blocker', 'conflicting-reservation', 'RESERVATION_PERIOD', 'Rental_Plannings', label, 'Reservation period is missing, invalid or ends before it starts.')
    }
  }

  const activeReservations = dataset.reservations.filter(r => r.status === 'active')
  const serialByUnit = new Map<string, SourceReservation[]>()
  const quantityByProduct = new Map<string, SourceReservation[]>()
  for (const reservation of activeReservations) {
    const product = equipmentByExternalId.get(reservation.productExternalId)
    if (!product) continue
    if (product.trackingType === 'serial') {
      if (!reservation.unitIdentifier) {
        add('review', 'conflicting-reservation', 'SERIAL_ASSIGNMENT_UNVERIFIED', 'Rental_Plannings', reservation.externalId, 'Serialised reservation carries no unit identifier; overlap cannot be proven or ruled out.')
        continue
      }
      const key = product.externalId + ':' + normSku(reservation.unitIdentifier)
      const bucket = serialByUnit.get(key)
      if (bucket) bucket.push(reservation)
      else serialByUnit.set(key, [reservation])
    } else {
      const bucket = quantityByProduct.get(product.externalId)
      if (bucket) bucket.push(reservation)
      else quantityByProduct.set(product.externalId, [reservation])
    }
  }
  for (const [key, rows] of serialByUnit) {
    const sorted = [...rows].sort((a, b) => instant(a.startsAt) - instant(b.startsAt))
    for (let i = 1; i < sorted.length; i++) {
      const previous = sorted[i - 1]
      const current = sorted[i]
      if (!previous || !current) continue
      if (instant(current.startsAt) < instant(previous.stopsAt)) {
        add('blocker', 'conflicting-reservation', 'SERIAL_OVERLAP', 'Rental_Plannings', key, `Unit is reserved by ${previous.bookingExternalId} and ${current.bookingExternalId} over overlapping windows.`)
      }
    }
  }
  for (const [productExternalId, rows] of quantityByProduct) {
    const sorted = [...rows].sort((a, b) => instant(a.startsAt) - instant(b.startsAt))
    const product = equipmentByExternalId.get(productExternalId)
    const stock = product?.quantityOnHand ?? stockIdentifiers.get(productExternalId)?.size
    if (stock === undefined) {
      add('review', 'conflicting-reservation', 'STOCK_COUNT_UNKNOWN', 'Rental_Plannings', productExternalId, 'No stock items in the export; quantity overlap cannot be checked.')
      continue
    }
    // Sweep line: at each start, count reservations whose window still covers it.
    for (const point of sorted) {
      const at = instant(point.startsAt)
      const concurrent = sorted.filter(r => instant(r.startsAt) <= at && instant(r.stopsAt) > at)
      const qty = concurrent.reduce((sum, r) => sum + (Number.isSafeInteger(r.qty) ? r.qty : 0), 0)
      if (qty > stock) {
        add('blocker', 'conflicting-reservation', 'QUANTITY_OVERLAP', 'Rental_Plannings', point.externalId, `${String(qty)} units reserved concurrently against ${String(stock)} stock items on ${point.startsAt}.`)
      }
    }
  }

  /* ── 5. Pricing ──────────────────────────────────────────────────────── */

  const dispositionFor = (name: string): ApprovedRateDisposition | undefined =>
    APPROVED_RATE_DISPOSITIONS.find(d => fold(name).includes(fold(d.sourceName)))

  for (const row of dataset.equipment) {
    if (row.archived || row.productType !== 'rental') continue
    const hit = mapped('product', row.externalId)
    if (!hit.product) continue
    if (row.baseRatePaisa === null) {
      add('review', 'pricing-difference', 'PRICE_UNVERIFIED', 'Equipment_Catalog', row.externalId, `"${row.name}" has no source base price; the OS rate ${formatMoney(hit.product.ratePaisa as Paisa)} is unverified.`)
      continue
    }
    if (!isPaisa(row.baseRatePaisa)) {
      add('blocker', 'invalid-financial-record', 'INVALID_SOURCE_RATE', 'Equipment_Catalog', row.externalId, `Source base price is not an integer paisa amount: ${String(row.baseRatePaisa)}.`)
      continue
    }
    const disposition = dispositionFor(row.name)
    if (disposition) {
      if (hit.product.ratePaisa === disposition.targetRatePaisa) {
        add('review', 'pricing-difference', 'APPROVED_RATE_APPLIED', 'Equipment_Catalog', row.externalId, `"${row.name}": ${disposition.decision} (${disposition.authority}) is already reflected at ${formatMoney(disposition.targetRatePaisa as Paisa)}.`)
      } else {
        add('review', 'pricing-difference', 'APPROVED_RATE_PENDING', 'Equipment_Catalog', row.externalId, `"${row.name}": ${disposition.decision} (${disposition.authority}) requires ${formatMoney(disposition.targetRatePaisa as Paisa)}; OS carries ${formatMoney(hit.product.ratePaisa as Paisa)}.`)
      }
      continue
    }
    if (row.baseRatePaisa !== hit.product.ratePaisa) {
      add('review', 'pricing-difference', 'PRICE_DIFFERENCE', 'Equipment_Catalog', row.externalId, `${formatMoney(row.baseRatePaisa as Paisa)} source / ${formatMoney(hit.product.ratePaisa as Paisa)} OS; provisional only, owner decision required.`)
    }
  }

  /* ── 6. Financial records ────────────────────────────────────────────── */

  const paymentsByInvoice = new Map<string, SourcePayment[]>()
  for (const payment of dataset.payments) {
    const bucket = paymentsByInvoice.get(payment.invoiceExternalId)
    if (bucket) bucket.push(payment)
    else paymentsByInvoice.set(payment.invoiceExternalId, [payment])
    if (!invoiceByExternalId.has(payment.invoiceExternalId)) {
      add('blocker', 'missing-booking-ref', 'PAYMENT_INVOICE_MISSING', 'Payments', payment.externalId, `Payment names unknown invoice ${payment.invoiceExternalId}.`)
    }
    if (!Number.isSafeInteger(payment.amountPaisa) || payment.amountPaisa <= 0) {
      add('blocker', 'invalid-financial-record', 'PAYMENT_AMOUNT', 'Payments', payment.externalId, `Payment amount ${String(payment.amountPaisa)} is not a positive integer paisa amount.`)
    }
    if (payment.kind !== 'payment' && payment.kind !== 'refund') {
      add('blocker', 'invalid-financial-record', 'PAYMENT_KIND', 'Payments', payment.externalId, `Payment kind "${String(payment.kind)}" is neither a payment nor a refund; it cannot be counted.`)
    }
    if (!Number.isFinite(instant(payment.paidAt))) {
      add('blocker', 'invalid-financial-record', 'PAYMENT_DATE', 'Payments', payment.externalId, 'Payment date is not a valid ISO timestamp.')
    }
  }
  const creditsByInvoice = new Map<string, SourceCreditNote[]>()
  for (const note of dataset.creditNotes) {
    const bucket = creditsByInvoice.get(note.invoiceExternalId)
    if (bucket) bucket.push(note)
    else creditsByInvoice.set(note.invoiceExternalId, [note])
    if (!invoiceByExternalId.has(note.invoiceExternalId)) {
      add('blocker', 'missing-booking-ref', 'CREDIT_INVOICE_MISSING', 'Credit_Notes', note.externalId, `Credit note names unknown invoice ${note.invoiceExternalId}.`)
    }
    if (!Number.isSafeInteger(note.amountPaisa) || note.amountPaisa <= 0) {
      add('blocker', 'invalid-financial-record', 'CREDIT_AMOUNT', 'Credit_Notes', note.externalId, `Credit note amount ${String(note.amountPaisa)} is not a positive integer paisa amount.`)
    }
  }

  for (const invoice of dataset.invoices) {
    const label = invoice.number || invoice.externalId
    if (!bookingByExternalId.has(invoice.bookingExternalId)) {
      add('blocker', 'missing-booking-ref', 'INVOICE_BOOKING_MISSING', 'Invoices', label, `Invoice names unknown booking ${invoice.bookingExternalId}.`)
    }
    for (const [field, value] of [['subtotal', invoice.subtotalPaisa], ['tax', invoice.taxPaisa], ['total', invoice.totalPaisa]] as const) {
      if (!Number.isSafeInteger(value) || value < 0) {
        add('blocker', 'invalid-financial-record', 'INVOICE_AMOUNT', 'Invoices', label, `Invoice ${field} ${String(value)} is not a non-negative integer paisa amount.`)
      }
    }
    if (invoice.status !== 'draft' && invoice.status !== 'issued' && invoice.status !== 'paid' && invoice.status !== 'void') {
      add('blocker', 'invalid-financial-record', 'INVOICE_STATUS', 'Invoices', label, `Invoice status "${String(invoice.status)}" is not recognised.`)
    }
    if (!Number.isFinite(instant(invoice.issuedAt))) {
      add('blocker', 'invalid-financial-record', 'INVOICE_DATE', 'Invoices', label, 'Invoice issue date is not a valid ISO timestamp.')
    }
    if (invoice.totalPaisa !== invoice.subtotalPaisa + invoice.taxPaisa) {
      add('blocker', 'invalid-financial-record', 'INVOICE_ARITHMETIC', 'Invoices', label, `Total ${formatMoney(invoice.totalPaisa as Paisa)} does not equal subtotal ${formatMoney(invoice.subtotalPaisa as Paisa)} + tax ${formatMoney(invoice.taxPaisa as Paisa)}.`)
    }
    if (invoice.taxablePaisa !== undefined) {
      const expected = roundHalfUp(invoice.taxablePaisa * VAT_RATE_BASIS_POINTS / 10_000)
      if (invoice.taxPaisa !== expected) {
        add('review', 'invalid-financial-record', 'INVOICE_VAT', 'Invoices', label, `VAT ${formatMoney(invoice.taxPaisa as Paisa)} does not match 13% of ${formatMoney(invoice.taxablePaisa as Paisa)} (${formatMoney(expected as Paisa)}).`)
      }
    }
    if (invoice.linesTotalPaisa !== undefined && invoice.linesTotalPaisa !== invoice.subtotalPaisa) {
      add('review', 'invalid-financial-record', 'INVOICE_LINES_MISMATCH', 'Invoices', label, `Invoice subtotal ${formatMoney(invoice.subtotalPaisa as Paisa)} differs from its lines ${formatMoney(invoice.linesTotalPaisa as Paisa)}; discount or credit may explain it, accountant must confirm.`)
    }
    const payments = paymentsByInvoice.get(invoice.externalId) ?? []
    const credits = creditsByInvoice.get(invoice.externalId) ?? []
    const paid = payments.filter(p => p.kind === 'payment').reduce((sum, p) => sum + p.amountPaisa, 0)
    const refunded = payments.filter(p => p.kind === 'refund').reduce((sum, p) => sum + p.amountPaisa, 0)
    const credited = credits.reduce((sum, c) => sum + c.amountPaisa, 0)
    if (credited > invoice.totalPaisa) {
      add('blocker', 'invalid-financial-record', 'CREDIT_EXCEEDS_INVOICE', 'Invoices', label, `Credit notes ${formatMoney(credited as Paisa)} exceed the invoice total ${formatMoney(invoice.totalPaisa as Paisa)}.`)
    }
    if (invoice.status === 'void') {
      if (paid - refunded > credited) {
        add('blocker', 'invalid-financial-record', 'VOID_INVOICE_UNSETTLED', 'Invoices', label, `Void invoice still holds ${formatMoney((paid - refunded - credited) as Paisa)} that is neither refunded nor credited.`)
      }
    } else if (paid - refunded > invoice.totalPaisa) {
      add('blocker', 'invalid-financial-record', 'OVERPAID_INVOICE', 'Invoices', label, `Payments net of refunds ${formatMoney((paid - refunded) as Paisa)} exceed the invoice total ${formatMoney(invoice.totalPaisa as Paisa)}.`)
    }
    if (invoice.status === 'draft' && paid > 0) {
      add('review', 'invalid-financial-record', 'PAYMENT_ON_DRAFT', 'Invoices', label, `A draft invoice carries ${formatMoney(paid as Paisa)} in payments; confirm the invoice should have been issued.`)
    }
  }

  for (const deposit of dataset.deposits) {
    if (!bookingByExternalId.has(deposit.bookingExternalId)) {
      add('blocker', 'missing-booking-ref', 'DEPOSIT_BOOKING_MISSING', 'Deposits', deposit.externalId, `Deposit names unknown booking ${deposit.bookingExternalId}.`)
    }
    for (const [field, value] of [['required', deposit.requiredPaisa], ['held', deposit.heldPaisa], ['refunded', deposit.refundedPaisa]] as const) {
      if (!Number.isSafeInteger(value) || value < 0) {
        add('blocker', 'invalid-financial-record', 'DEPOSIT_AMOUNT', 'Deposits', deposit.externalId, `Deposit ${field} ${String(value)} is not a non-negative integer paisa amount.`)
      }
    }
    if (deposit.heldPaisa > deposit.requiredPaisa) {
      add('review', 'invalid-financial-record', 'DEPOSIT_HELD_ABOVE_REQUIRED', 'Deposits', deposit.externalId, `Held ${formatMoney(deposit.heldPaisa as Paisa)} exceeds required ${formatMoney(deposit.requiredPaisa as Paisa)}.`)
    }
    if (deposit.refundedPaisa > deposit.heldPaisa) {
      add('blocker', 'invalid-financial-record', 'DEPOSIT_REFUND_EXCEEDS_HELD', 'Deposits', deposit.externalId, `Refunded ${formatMoney(deposit.refundedPaisa as Paisa)} exceeds held ${formatMoney(deposit.heldPaisa as Paisa)}.`)
    }
  }

  /* ── 7. Opening balances ─────────────────────────────────────────────── */

  const openingReceivables = computeOpeningReceivables(dataset)
  for (const discrepancy of openingReceivables.discrepancies) defects.push(discrepancy)

  /* ── 8. Summary and fingerprint ──────────────────────────────────────── */

  defects.sort(compareDefects)
  const byClass: Record<DefectClass, number> = {
    'duplicate-identity': 0,
    'duplicate-sku': 0,
    'wrong-quantity': 0,
    'missing-booking-ref': 0,
    'pricing-difference': 0,
    'conflicting-reservation': 0,
    'unmapped-equipment': 0,
    'invalid-financial-record': 0,
  }
  let blockers = 0
  let reviews = 0
  for (const defect of defects) {
    byClass[defect.defectClass]++
    if (defect.severity === 'blocker') blockers++
    else reviews++
  }

  const summary: MigrationSummary = {
    equipment: dataset.equipment.length,
    clients: dataset.clients.length,
    stockItems: dataset.stockItems.length,
    bookings: dataset.bookings.length,
    invoices: dataset.invoices.length,
    payments: dataset.payments.length,
    creditNotes: dataset.creditNotes.length,
    deposits: dataset.deposits.length,
    reservations: dataset.reservations.length,
    mappedProducts,
    mappedClients,
    mappedBookings,
    blockers,
    reviews,
    byClass,
  }

  const fingerprint = fingerprintOf({
    asOf,
    summary,
    defects,
    openingReceivables: openingReceivables.bookings,
    clientBalances: openingReceivables.clients,
    totals: openingReceivables.totals,
  })

  return { asOf, summary, defects, openingReceivables, fingerprint }
}

/* ── Opening-balance arithmetic ──────────────────────────────────────────── */

function emptyTotals(): OpeningReceivableTotals {
  return {
    invoiceTotalPaisa: 0,
    paidPaisa: 0,
    refundedPaisa: 0,
    creditPaisa: 0,
    outstandingPaisa: 0,
    overpaidPaisa: 0,
    depositRequiredPaisa: 0,
    depositHeldPaisa: 0,
    depositRefundedPaisa: 0,
    depositLiabilityPaisa: 0,
  }
}

function addDefect(list: MigrationDefect[], code: string, dataset: string, row: string, detail: string): void {
  list.push({ severity: 'review', defectClass: 'invalid-financial-record', code, dataset, row, detail })
}

/**
 * Exact opening balances. Invoices in `void` are excluded from what a client
 * owes, but any money still held against them is flagged (see `INVOICE_...`).
 * Deposits are a separate liability column and are never subtracted here.
 */
export function computeOpeningReceivables(dataset: MigrationDataset): OpeningReceivableResult {
  validateDataset(dataset)
  const discrepancies: MigrationDefect[] = []
  const invoiceByBooking = new Map<string, SourceInvoice[]>()
  for (const invoice of dataset.invoices) {
    const bucket = invoiceByBooking.get(invoice.bookingExternalId)
    if (bucket) bucket.push(invoice)
    else invoiceByBooking.set(invoice.bookingExternalId, [invoice])
  }
  const paymentsByInvoice = new Map<string, SourcePayment[]>()
  for (const payment of dataset.payments) {
    const bucket = paymentsByInvoice.get(payment.invoiceExternalId)
    if (bucket) bucket.push(payment)
    else paymentsByInvoice.set(payment.invoiceExternalId, [payment])
  }
  const creditsByInvoice = new Map<string, SourceCreditNote[]>()
  for (const note of dataset.creditNotes) {
    const bucket = creditsByInvoice.get(note.invoiceExternalId)
    if (bucket) bucket.push(note)
    else creditsByInvoice.set(note.invoiceExternalId, [note])
  }
  const depositsByBooking = new Map<string, SourceDeposit[]>()
  for (const deposit of dataset.deposits) {
    const bucket = depositsByBooking.get(deposit.bookingExternalId)
    if (bucket) bucket.push(deposit)
    else depositsByBooking.set(deposit.bookingExternalId, [deposit])
  }

  const balances: BookingReceivable[] = []
  const clientTotals = new Map<string, ClientReceivable>()
  const totals = emptyTotals()

  const bookingIds = new Set<string>()
  for (const booking of dataset.bookings) bookingIds.add(booking.externalId)
  // An invoice can name a booking the export omitted; it still belongs in the
  // balance sheet, with a flag, because dropping it would hide money.
  for (const invoice of dataset.invoices) {
    if (!bookingIds.has(invoice.bookingExternalId)) {
      bookingIds.add(invoice.bookingExternalId)
      addDefect(discrepancies, 'OPENING_BOOKING_MISSING', 'Invoices', invoice.number || invoice.externalId, `Invoice belongs to booking ${invoice.bookingExternalId}, which is absent from the order export.`)
    }
  }

  const sortedBookingIds = [...bookingIds].sort((a, b) => a.localeCompare(b))

  for (const bookingExternalId of sortedBookingIds) {
    const booking = dataset.bookings.find(b => b.externalId === bookingExternalId)
    const invoices = invoiceByBooking.get(bookingExternalId) ?? []
    let invoiceTotalPaisa = 0
    let paidPaisa = 0
    let refundedPaisa = 0
    let creditPaisa = 0

    for (const invoice of invoices) {
      const payments = paymentsByInvoice.get(invoice.externalId) ?? []
      const credits = creditsByInvoice.get(invoice.externalId) ?? []
      const paid = payments.filter(p => p.kind === 'payment').reduce((sum, p) => sum + p.amountPaisa, 0)
      const refunded = payments.filter(p => p.kind === 'refund').reduce((sum, p) => sum + p.amountPaisa, 0)
      const credited = credits.reduce((sum, c) => sum + c.amountPaisa, 0)
      if (invoice.status !== 'void') {
        invoiceTotalPaisa += invoice.totalPaisa
        paidPaisa += paid
        refundedPaisa += refunded
        creditPaisa += credited
      } else if (paid > 0 || credited > 0) {
        addDefect(discrepancies, 'OPENING_VOID_INVOICE_ACTIVITY', 'Invoices', invoice.number || invoice.externalId, `Void invoice has ${formatMoney(paid as Paisa)} paid and ${formatMoney(credited as Paisa)} credited; both are excluded from opening balances and must be reviewed.`)
      }
    }

    const deposits = depositsByBooking.get(bookingExternalId) ?? []
    const depositRequiredPaisa = deposits.reduce((sum, d) => sum + d.requiredPaisa, 0)
    const depositHeldPaisa = deposits.reduce((sum, d) => sum + d.heldPaisa, 0)
    const depositRefundedPaisa = deposits.reduce((sum, d) => sum + d.refundedPaisa, 0)
    const depositLiabilityPaisa = depositHeldPaisa - depositRefundedPaisa
    const outstandingPaisa = invoiceTotalPaisa - paidPaisa + refundedPaisa - creditPaisa

    if (outstandingPaisa < 0) {
      addDefect(discrepancies, 'OPENING_OVERPAID', 'Orders', bookingExternalId, `Net position is ${formatMoney(-outstandingPaisa as Paisa)} in the client's favour; confirm whether this is an advance, a refund due, or a data error.`)
    }
    if (invoiceTotalPaisa === 0 && paidPaisa > 0) {
      addDefect(discrepancies, 'OPENING_PAYMENT_WITHOUT_INVOICE', 'Orders', bookingExternalId, `${formatMoney(paidPaisa as Paisa)} is recorded as paid with no issued invoice.`)
    }
    if (depositLiabilityPaisa < 0) {
      addDefect(discrepancies, 'OPENING_DEPOSIT_NEGATIVE', 'Deposits', bookingExternalId, `Deposit liability is negative (${formatMoney(depositLiabilityPaisa as Paisa)}); refunds exceed money held.`)
    }

    const balance: BookingReceivable = {
      bookingExternalId,
      invoiceTotalPaisa,
      paidPaisa,
      refundedPaisa,
      creditPaisa,
      outstandingPaisa,
      depositRequiredPaisa,
      depositHeldPaisa,
      depositRefundedPaisa,
      depositLiabilityPaisa,
    }
    balances.push(balance)

    totals.invoiceTotalPaisa += invoiceTotalPaisa
    totals.paidPaisa += paidPaisa
    totals.refundedPaisa += refundedPaisa
    totals.creditPaisa += creditPaisa
    totals.outstandingPaisa += outstandingPaisa
    if (outstandingPaisa < 0) totals.overpaidPaisa += -outstandingPaisa
    totals.depositRequiredPaisa += depositRequiredPaisa
    totals.depositHeldPaisa += depositHeldPaisa
    totals.depositRefundedPaisa += depositRefundedPaisa
    totals.depositLiabilityPaisa += depositLiabilityPaisa

    const clientExternalId = booking?.clientExternalId ?? '(unknown)'
    const client = clientTotals.get(clientExternalId) ?? {
      clientExternalId,
      bookingCount: 0,
      outstandingPaisa: 0,
      overpaidPaisa: 0,
      depositLiabilityPaisa: 0,
    }
    client.bookingCount++
    client.outstandingPaisa += outstandingPaisa
    if (outstandingPaisa < 0) client.overpaidPaisa += -outstandingPaisa
    client.depositLiabilityPaisa += depositLiabilityPaisa
    clientTotals.set(clientExternalId, client)
  }

  // Cross-check: every payment and credit note must have been counted once.
  const countedInvoices = new Set(
    balances.flatMap(b => (invoiceByBooking.get(b.bookingExternalId) ?? []).filter(i => i.status !== 'void').map(i => i.externalId)),
  )
  for (const payment of dataset.payments) {
    if (!countedInvoices.has(payment.invoiceExternalId)) {
      addDefect(discrepancies, 'OPENING_PAYMENT_UNALLOCATED', 'Payments', payment.externalId, `Payment is not allocated to an issued invoice (${payment.invoiceExternalId}); it is excluded from opening balances.`)
    }
  }
  for (const note of dataset.creditNotes) {
    if (!countedInvoices.has(note.invoiceExternalId)) {
      addDefect(discrepancies, 'OPENING_CREDIT_UNALLOCATED', 'Credit_Notes', note.externalId, `Credit note is not allocated to an issued invoice (${note.invoiceExternalId}); it is excluded from opening balances.`)
    }
  }

  const clients = [...clientTotals.values()].sort((a, b) => a.clientExternalId.localeCompare(b.clientExternalId))

  return {
    bookings: balances,
    clients,
    totals,
    formatted: {
      outstanding: formatMoney(totals.outstandingPaisa as Paisa),
      overpaid: formatMoney(totals.overpaidPaisa as Paisa),
      depositLiability: formatMoney(totals.depositLiabilityPaisa as Paisa),
    },
    discrepancies,
  }
}

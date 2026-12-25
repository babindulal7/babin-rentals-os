/**
 * O-109 — do Booqable and Babin Rentals OS hold the same money for the same order?
 *
 * Read-only. Booqable is the authority until Day X (R-25.2, RULINGS-2026-12-12): a difference is
 * reported, never corrected and never proposed as a correction. Whole paisa, zero tolerance: no
 * ruling allows one, and R-25.7 asks for zero discrepancy.
 *
 * A field either side does not hold is "Not compared", never zero, and one such field is enough to
 * keep the verdict at NOT VERIFIED. A deposit is a liability (Law 5): it has its own field and its
 * own total, and is in no other figure.
 *
 * No imports: `scripts/reconcile-booqable-backup.mjs` bundles this file on its own.
 */

/** Whole paisa; `null` = this side does not hold the field; `'unreadable'` = it holds something that is not an amount. */
export type Amount = number | null | 'unreadable'

export const ORDER_FIELDS = {
  subtotal: 'subtotal',
  discount: 'discount',
  taxable: 'taxable amount',
  tax: 'tax',
  grandTotal: 'grand total',
  paid: 'paid',
  due: 'due',
  deposit: 'deposit',
} as const
export type OrderField = keyof typeof ORDER_FIELDS
const FIELD_KEYS = Object.keys(ORDER_FIELDS) as OrderField[]

export interface LedgerLine {
  /** Booqable's item ID on both sides (the OS side through `external_refs`). `null` = not known. */
  itemId: string | null
  qty: number | null
  unitPrice: Amount
  lineTotal: Amount
}

export interface LedgerOrder {
  /** Booqable's order ID on both sides (the OS side through `external_refs`). `null` = not known. */
  booqableId: string | null
  number: string
  /** `null` = the side does not say. */
  cancelled: boolean | null
  /** `null` = the side does not say. */
  currency: string | null
  amounts: Record<OrderField, Amount>
  /** `null` = the side holds no line data. An empty list means the order has no lines. */
  lines: readonly LedgerLine[] | null
}

/** BRG-05 (Owner policy approved 2026-12-26): maximum permitted reconciliation tolerance in integer paisa (NPR 0.01). */
export const MAX_RECONCILIATION_TOLERANCE_PAISA = 1

export interface Difference {
  field: string
  booqable: number | string
  os: number | string
  deltaPaisa?: number
}

export interface OrderComparison {
  number: string
  result: 'same' | 'different' | 'incomplete' | 'only-booqable' | 'only-os' | 'duplicate'
  differences: Difference[]
  /** BRG-05: exact deltas within approved 1-paisa tolerance, preserved in audit evidence (never auto-adjusted). */
  toleranceDifferences: Difference[]
  notCompared: string[]
}

export interface SetTotal {
  field: OrderField
  label: string
  /** `null` = at least one order on that side has no readable figure, so there is no honest total. */
  booqable: number | null
  os: number | null
}

export interface FinancialReconciliation {
  verdict: 'VERIFIED' | 'NOT VERIFIED'
  orders: OrderComparison[]
  /** Every field that could not be compared, with the number of orders it is missing on. */
  notCompared: Array<{ field: string; orders: number }>
  /** All orders each side holds, cancelled and duplicate ones left out. Deposit is its own row. */
  totals: SetTotal[]
}

/** 1234 · 1,234 · 1,23,456 (lakh) · 123,456 — grouping must be well formed, so "1.234,50" is refused. */
const GROUPED = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d+))?$/

/**
 * Rupees as exported ("1,23,456.50", "Rs 500", "-20.00") to whole paisa, on the digits themselves.
 * Unlike `parseMoney` (which reads what a person types) it never rounds and never drops characters:
 * a third non-zero decimal, another currency or stray text is `'unreadable'`.
 */
export function parseExportedRupees(value: unknown): Amount {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string' && typeof value !== 'number') return 'unreadable'
  const text = String(value).trim()
  if (text === '') return null
  const parts = /^(-?)\s*(?:(?:Rs\.?|NPR)\s*)?(-?)(.*)$/i.exec(text)
  const digits = parts?.[3] ?? ''
  const match = GROUPED.exec(digits)
  const decimals = match?.[1] ?? ''
  if (!parts || !match || (parts[1] && parts[2]) || /[1-9]/.test(decimals.slice(2))) return 'unreadable'
  const paisa = Number(digits.split('.')[0]!.replaceAll(',', '') + decimals.slice(0, 2).padEnd(2, '0'))
  if (!Number.isSafeInteger(paisa)) return 'unreadable'
  return (parts[1] || parts[2]) && paisa !== 0 ? -paisa : paisa
}

/** Booqable's `*_in_cents` fields: already whole paisa. */
function parseExportedPaisa(value: unknown): Amount {
  if (value === null || value === undefined || value === '') return null
  const paisa = typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : value
  return typeof paisa === 'number' && Number.isSafeInteger(paisa) ? paisa : 'unreadable'
}

/**
 * Where each figure is in a raw Booqable order, and where this repository saw that field:
 *  - `*_as_decimal`: the raw `orders.json` export that `reconcile-booqable-backup.mjs` has always read;
 *  - `*_in_cents`: Booqable's order field list, read 22 Dec 2026 (BRIDGE_2026-12-22_DISCREPANCY_REGISTER.md, O-89).
 * No source seen in this repository names a taxable amount or the shape of an order's lines, so neither is
 * mapped: they are "Not compared" until an export that holds them is seen. Do not derive them here.
 */
const BOOQABLE_FIELDS: Record<OrderField, readonly string[]> = {
  subtotal: ['price_as_decimal'],
  discount: ['discount_as_decimal'],
  taxable: [],
  tax: ['tax_as_decimal'],
  grandTotal: ['grand_total_with_tax_as_decimal', 'grand_total_with_tax_in_cents'],
  paid: ['paid_in_cents'],
  due: ['to_be_paid_in_cents'],
  deposit: ['deposit_as_decimal', 'deposit_in_cents'],
}

const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '')

export function booqableLedgerOrder(raw: Readonly<Record<string, unknown>>): LedgerOrder {
  const amounts = {} as Record<OrderField, Amount>
  for (const field of FIELD_KEYS) {
    const key = BOOQABLE_FIELDS[field].find((k) => raw[k] !== undefined && raw[k] !== null && raw[k] !== '')
    amounts[field] = key === undefined ? null : key.endsWith('_in_cents') ? parseExportedPaisa(raw[key]) : parseExportedRupees(raw[key])
  }
  const status = text(raw.status).toLowerCase()
  return {
    booqableId: text(raw.id) || null,
    number: text(raw.number),
    cancelled: status === '' ? null : status === 'canceled' || status === 'cancelled',
    currency: text(raw.currency) || null,
    amounts,
    lines: null,
  }
}

const numberKey = (order: LedgerOrder): string => order.number.trim().replace(/^#/, '').toLowerCase()
const readable = (amount: Amount): amount is number => typeof amount === 'number'

function group<T>(rows: readonly T[], key: (row: T) => string | null): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    if (!k) continue
    const bucket = out.get(k)
    if (bucket) bucket.push(row)
    else out.set(k, [row])
  }
  return out
}

/** Compares one figure in integer paisa using BRG-05 approved tolerance (max NPR 0.01 / 1 paisa). */
function compareAmount(into: OrderComparison, label: string, booqable: Amount, os: Amount): void {
  if (!readable(booqable) || !readable(os)) {
    into.notCompared.push(label)
    return
  }
  const deltaPaisa = os - booqable
  if (deltaPaisa === 0) return
  if (Math.abs(deltaPaisa) <= MAX_RECONCILIATION_TOLERANCE_PAISA) {
    into.toleranceDifferences.push({ field: label, booqable, os, deltaPaisa })
  } else {
    into.differences.push({ field: label, booqable, os, deltaPaisa })
  }
}

function compareLines(into: OrderComparison, booqable: LedgerOrder['lines'], os: LedgerOrder['lines']): void {
  if (booqable === null || os === null) {
    into.notCompared.push('item lines')
    return
  }
  if ([...booqable, ...os].some((line) => !line.itemId)) into.notCompared.push('line identity')
  // The same item can be on an order twice; pair equal-looking lines first so only real differences remain.
  const order = (a: LedgerLine, b: LedgerLine) =>
    Number(a.qty) - Number(b.qty) || Number(a.unitPrice) - Number(b.unitPrice) || Number(a.lineTotal) - Number(b.lineTotal)
  const left = group(booqable, (line) => line.itemId)
  const right = group(os, (line) => line.itemId)
  for (const itemId of new Set([...left.keys(), ...right.keys()])) {
    const a = [...(left.get(itemId) ?? [])].sort(order)
    const b = [...(right.get(itemId) ?? [])].sort(order)
    if (a.length !== b.length) into.differences.push({ field: `item ${itemId} lines`, booqable: `${a.length} lines`, os: `${b.length} lines` })
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const x = a[i]!
      const y = b[i]!
      if (!Number.isSafeInteger(x.qty) || !Number.isSafeInteger(y.qty)) into.notCompared.push(`item ${itemId} quantity`)
      else if (x.qty !== y.qty) into.differences.push({ field: `item ${itemId} quantity`, booqable: `qty ${x.qty}`, os: `qty ${y.qty}` })
      compareAmount(into, `item ${itemId} unit price`, x.unitPrice, y.unitPrice)
      compareAmount(into, `item ${itemId} line total`, x.lineTotal, y.lineTotal)
    }
  }
}

function compareOrder(booqable: LedgerOrder, os: LedgerOrder): OrderComparison {
  const out: OrderComparison = { number: booqable.number || os.number, result: 'same', differences: [], toleranceDifferences: [], notCompared: [] }
  // Both systems hand out plain numbers, so an equal number alone can be two different rentals.
  if (!booqable.booqableId || booqable.booqableId !== os.booqableId) out.notCompared.push('order identity')

  const foreign = [booqable, os].some((o) => o.currency !== null && o.currency.toUpperCase() !== 'NPR')
  if (foreign) {
    out.notCompared.push('currency', ...Object.values(ORDER_FIELDS), 'item lines')
  } else if (booqable.cancelled === null || os.cancelled === null) {
    out.notCompared.push('cancelled or not')
  } else if (booqable.cancelled !== os.cancelled) {
    const say = (cancelled: boolean) => (cancelled ? 'cancelled' : 'not cancelled')
    out.differences.push({ field: 'cancelled', booqable: say(booqable.cancelled), os: say(os.cancelled) })
  }

  if (!foreign) {
    if (booqable.cancelled && os.cancelled) {
      // Booqable writes due = -paid on a cancelled order (audit F-25) and an OS bill may be void, so only the
      // money still held can be compared: what was paid, and the deposit.
      compareAmount(out, ORDER_FIELDS.paid, booqable.amounts.paid, os.amounts.paid)
      compareAmount(out, ORDER_FIELDS.deposit, booqable.amounts.deposit, os.amounts.deposit)
    } else {
      compareLines(out, booqable.lines, os.lines)
      for (const field of FIELD_KEYS) compareAmount(out, ORDER_FIELDS[field], booqable.amounts[field], os.amounts[field])
    }
  }
  if (out.differences.length) out.result = 'different'
  else if (out.notCompared.length) out.result = 'incomplete'
  return out
}

function setTotal(orders: readonly LedgerOrder[], field: OrderField): number | null {
  let sum = 0
  for (const order of orders) {
    const amount = order.amounts[field]
    if (!readable(amount) || (order.currency !== null && order.currency.toUpperCase() !== 'NPR')) return null
    sum += amount
  }
  return Number.isSafeInteger(sum) ? sum : null
}

export function reconcileBooqableFinancials(booqable: readonly LedgerOrder[], os: readonly LedgerOrder[]): FinancialReconciliation {
  const orders: OrderComparison[] = []
  const only = (order: LedgerOrder, result: OrderComparison['result']) =>
    orders.push({ number: order.number || '(no number)', result, differences: [], toleranceDifferences: [], notCompared: [] })

  // A number or Booqable ID held twice on one side cannot be paired safely, so nothing under it is compared.
  const sharedKeys = (side: readonly LedgerOrder[]) => ({
    numbers: new Set([...group(side, numberKey)].filter(([, rows]) => rows.length > 1).map(([k]) => k)),
    ids: new Set([...group(side, (o) => o.booqableId)].filter(([, rows]) => rows.length > 1).map(([k]) => k)),
  })
  const shared = [sharedKeys(booqable), sharedKeys(os)]
  const duplicate = (o: LedgerOrder) =>
    shared.some((s) => s.numbers.has(numberKey(o)) || (o.booqableId !== null && s.ids.has(o.booqableId)))
  const duplicates = new Map([...booqable, ...os].filter(duplicate).map((o) => [numberKey(o), o]))
  for (const order of duplicates.values()) only(order, 'duplicate')

  const left = booqable.filter((o) => !duplicate(o))
  const right = os.filter((o) => !duplicate(o))
  const osById = new Map(right.filter((o) => o.booqableId).map((o) => [o.booqableId!, o]))
  const osByNumber = new Map(right.filter((o) => numberKey(o)).map((o) => [numberKey(o), o]))
  const booqableIds = new Set(left.map((o) => o.booqableId).filter(Boolean))
  const used = new Set<LedgerOrder>()
  for (const order of left) {
    let match = order.booqableId ? osById.get(order.booqableId) : undefined
    if (!match) {
      const sameNumber = osByNumber.get(numberKey(order))
      // Same number, but one of the two is mapped to another order: two different rentals.
      const elsewhere = sameNumber?.booqableId && (order.booqableId || booqableIds.has(sameNumber.booqableId))
      if (sameNumber && !elsewhere) match = sameNumber
    }
    if (!match || used.has(match)) {
      only(order, 'only-booqable')
      continue
    }
    used.add(match)
    orders.push(compareOrder(order, match))
  }
  for (const order of right) if (!used.has(order)) only(order, 'only-os')

  const missing = new Map<string, number>()
  for (const order of orders) {
    // One row per kind of line field, not one per item.
    for (const field of new Set(order.notCompared.map((f) => f.replace(/^item \S+ /, 'item ')))) {
      missing.set(field, (missing.get(field) ?? 0) + 1)
    }
  }

  const live = (side: readonly LedgerOrder[]) => side.filter((o) => o.cancelled !== true)
  return {
    verdict: orders.length > 0 && orders.every((o) => o.result === 'same') ? 'VERIFIED' : 'NOT VERIFIED',
    orders,
    notCompared: [...missing].map(([field, count]) => ({ field, orders: count })),
    totals: FIELD_KEYS.map((field) => ({
      field,
      label: ORDER_FIELDS[field],
      booqable: setTotal(live(left), field),
      os: setTotal(live(right), field),
    })),
  }
}

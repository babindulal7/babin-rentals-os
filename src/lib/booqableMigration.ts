import { parseCsv } from './csv'
import { parseMoney, formatMoney } from './money'
import { ORDER_FIELDS } from './booqableFinancialReconciliation'

export const SOURCE_TABS = ['Equipment_Catalog', 'Customers_Secure', 'Stock_Items', 'Orders', 'Rental_Plannings', 'Sync_Status'] as const
type Tab = typeof SOURCE_TABS[number]

/** Translate provider wire names only at the presentation boundary; CSV names remain unchanged. */
export function migrationDatasetLabel(dataset: string): string {
  return dataset === 'Customers_Secure' ? 'Clients' : dataset.replaceAll('_', ' ')
}

export function migrationSourceFileHint(tab: Tab): string {
  return tab === 'Customers_Secure' ? 'Clients (secure export; keep original filename)' : tab + '.csv'
}
type Row = Record<string, string>
type Severity = 'blocker' | 'review'
export interface MigrationException { severity: Severity; code: string; dataset: string; row: string; detail: string }
export interface MigrationReport {
  counts: Record<string, number>
  exceptions: MigrationException[]
  matching: Record<string, { mapped: number; candidate: number; ambiguous: number; unmatched: number }>
  activeOrders: number
  activePlans: number
  exactHoldMatches: number
}
/** O-109: none of the six exports nor the OS snapshot carries order money, so this preview can never vouch for it. */
export const ORDER_MONEY_NOT_COMPARED = `Not compared: item lines, ${Object.values(ORDER_FIELDS).join(', ')}.`
export type MigrationWorkerResponse = { ok: true; report: MigrationReport } | { ok: false }
export const MAX_SNAPSHOT_BYTES = 20 * 1024 * 1024
const MAX_ROWS = 50_000
const MAX_AGE = 24 * 60 * 60 * 1000
const sourceHeaders: Record<Tab, readonly string[]> = {
  Equipment_Catalog: ['Product ID', 'Name', 'SKU', 'Product Type', 'Tracking Type', 'Archived', 'Base Price NPR (provisional)'],
  Customers_Secure: ['Customer ID', 'Name', 'Archived'],
  Stock_Items: ['Stock Item ID', 'Product ID', 'Identifier', 'Status', 'Archived'],
  Orders: ['Order ID', 'Order #', 'Status', 'Starts at (ISO)', 'Stops at (ISO)', 'Customer ID'],
  Rental_Plannings: ['Planning ID', 'Order ID', 'Item ID', 'Planning Type', 'Quantity', 'Status', 'Reserved From (ISO)', 'Reserved Till (ISO)'],
  Sync_Status: ['Dataset', 'Last success (NPT)', 'Rows', 'Status'],
}
const targetHeaders = {
  products: ['id', 'name', 'asset_code', 'daily_rate', 'tracking_mode'],
  bundles: ['id', 'name', 'bundle_code'],
  clients: ['id', 'name'],
  units: ['id', 'product_id', 'serial_no', 'asset_tag', 'barcode'],
  bookings: ['id', 'booking_no'],
  refs: ['provider', 'entity', 'external_id', 'local_id'],
  holds: ['id', 'booqable_order_id', 'product_id', 'asset_id', 'qty', 'start', 'end', 'status'],
} as const
type TargetKey = keyof typeof targetHeaders
type Target = Record<TargetKey, Row[]> & { asOf: string; environment: string }

const cell = (r: Row, k: string) => r[k] ?? ''
const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase()
const foldedName = (s: string) => norm(s).replace(/[^\p{L}\p{N}]/gu, '')
const archived = (r: Row) => norm(cell(r, 'Archived')) === 'true'
/** Booqable order statuses that hold no stock. `concept` and `new` are Booqable's own names for a draft. */
const PAST_ORDER_STATUSES = ['stopped', 'archived', 'canceled']
const KNOWN_ORDER_STATUSES = ['started', 'reserved', 'draft', 'concept', 'new', ...PAST_ORDER_STATUSES]
/** A past order (returned, archived or canceled) never blocks cutover, so it is counted, not compared. */
const pastOrder = (r: Row) => PAST_ORDER_STATUSES.includes(cell(r, 'Status'))
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const instant = (s: string): number => /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(s) ? Date.parse(s) : NaN
const npt = (s: string): number => instant(s.includes('T') ? s : s.replace(' ', 'T') + '+05:45')
const fresh = (t: number, now: number) => Number.isFinite(t) && t <= now && now - t <= MAX_AGE
function csvRows(tab: Tab, input: string): Row[] {
  const parsed = parseCsv(input.replace(/^\uFEFF/, ''))
  const header = parsed.rows[0]
  if (!parsed.ok || !header || new Set(header).size !== header.length ||
      !sourceHeaders[tab].every(h => header.includes(h)) || parsed.rows.length > MAX_ROWS + 1) {
    throw new Error('Invalid or incomplete CSV: ' + tab)
  }
  return parsed.rows.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}
function targetSnapshot(text: string): Target {
  const data: unknown = JSON.parse(text)
  if (!obj(data) || typeof data.asOf !== 'string' || (data.environment !== 'staging' && data.environment !== 'production' && data.environment !== 'disposable')) {
    throw new Error('Invalid OS snapshot manifest')
  }
  const result = { asOf: data.asOf, environment: data.environment } as Target
  for (const k of Object.keys(targetHeaders) as TargetKey[]) {
    const rows = data[k]
    if (!Array.isArray(rows) || rows.length > MAX_ROWS) throw new Error('Missing or oversized OS dataset: ' + k)
    result[k] = rows.map((r: unknown) => {
      if (!obj(r) || !targetHeaders[k].every(h => typeof r[h] === 'string')) throw new Error('Invalid OS row: ' + k)
      return Object.fromEntries(targetHeaders[k].map(h => [h, String(r[h])]))
    })
  }
  return result
}
function index(rows: Row[], key: (r: Row) => string): Map<string, Row[]> {
  const result = new Map<string, Row[]>()
  for (const row of rows) {
    const k = key(row)
    if (k) {
      const previous = result.get(k)
      if (previous) previous.push(row)
      else result.set(k, [row])
    }
  }
  return result
}
// Bound repeated diagnostic output even when thousands of rows share one identity.
const CANDIDATE_LIMIT = 20
function identityDetail(external: string, hits: Row[]): string {
  const ids = hits.slice(0, CANDIDATE_LIMIT).map(r => cell(r, 'id'))
  return ' Source external ID: ' + JSON.stringify(external) + '; candidate local IDs: ' +
    JSON.stringify(ids) + (hits.length > CANDIDATE_LIMIT ? ' (additional candidates omitted; refine export).' : '.')
}
function uniqueBuckets(rows: Row[], key: (r: Row) => string): Map<string, Row[]> {
  const buckets = index(rows, key)
  for (const [k, values] of buckets) buckets.set(k, [...new Map(values.map(r => [cell(r, 'id'), r])).values()])
  return buckets
}
function combineCandidates(a: Row[], b: Row[]): Row[] {
  // Buckets are pre-deduplicated. One extra identity signals truncation.
  const hits = new Map<string, Row>()
  for (const rows of [a, b]) {
    for (const r of rows) {
      hits.set(cell(r, 'id'), r)
      if (hits.size > CANDIDATE_LIMIT) return [...hits.values()]
    }
  }
  return [...hits.values()]
}
const holdKey = (order: string, product: string, qty: number, start: number, end: number) =>
  JSON.stringify([order, product, qty, start, end])

function rate(value: string) {
  const trimmed = value.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null
  const parsed = parseMoney(trimmed)
  return parsed !== null && Number.isSafeInteger(parsed) ? parsed : null
}
export function auditMigration(files: Readonly<Record<string, string>>, targetText: string, now = Date.now()): MigrationReport {
  if (!Number.isFinite(now)) throw new Error('Invalid audit time')
  const source = {} as Record<Tab, Row[]>
  let size = new TextEncoder().encode(targetText).length
  for (const tab of SOURCE_TABS) {
    const text = files[tab]
    if (typeof text !== 'string') throw new Error('Missing CSV: ' + tab)
    size += new TextEncoder().encode(text).length
    if (size > MAX_SNAPSHOT_BYTES) throw new Error('Snapshot exceeds size limit')
    source[tab] = csvRows(tab, text)
  }
  const target = targetSnapshot(targetText)
  const exceptions: MigrationException[] = []
  const add = (severity: Severity, code: string, dataset: string, row: string, detail: string) =>
    exceptions.push({ severity, code, dataset, row, detail })
  const counts: Record<string, number> = {}
  const matching: MigrationReport['matching'] = {}
  const sync = index(source.Sync_Status, r => cell(r, 'Dataset'))
  for (const tab of SOURCE_TABS) {
    counts[tab] = source[tab].length
    if (tab === 'Sync_Status') continue
    const evidence = sync.get(tab) ?? []
    const e = evidence[0]
    if (evidence.length !== 1 || !e || cell(e, 'Status') !== 'OK' ||
        cell(e, 'Rows') !== String(source[tab].length) || !fresh(npt(cell(e, 'Last success (NPT)')), now)) {
      add('blocker', 'SOURCE_FRESHNESS', tab, 'snapshot', 'Missing, stale, failed or count-mismatched sync evidence.')
    }
  }
  if (!fresh(instant(target.asOf), now)) add('blocker', 'TARGET_FRESHNESS', 'OS', 'snapshot', 'OS export is stale or has no valid offset timestamp.')
  const productIds = index(source.Equipment_Catalog, r => cell(r, 'Product ID'))
  const clientIds = index(source.Customers_Secure, r => cell(r, 'Customer ID'))
  const orderIds = index(source.Orders, r => cell(r, 'Order ID'))
  // Rows left out of matching (archived, past) still count here, so a duplicate ID across them is not missed.
  for (const [dataset, ids] of [['Equipment_Catalog', productIds], ['Customers_Secure', clientIds], ['Orders', orderIds]] as const) {
    if ([...ids.entries()].some(([id, rows]) => id && rows.length > 1)) add('blocker', 'SOURCE_DUPLICATE_ID', dataset, 'all rows', 'Duplicate source ID across all rows, archived and past ones included.')
  }
  // The import centres write 'products' and 'clients'; older rows and this file use the singular. One entity either way.
  const singular: Record<string, string> = { products: 'product', bundles: 'bundle', clients: 'client', units: 'unit', bookings: 'booking' }
  const refs = target.refs.filter(r => cell(r, 'provider') === 'booqable')
    .map(r => ({ ...r, entity: singular[cell(r, 'entity')] ?? cell(r, 'entity') }))
  const refIndex = index(refs, r => cell(r, 'entity') + ':' + cell(r, 'external_id'))
  const localRefIndex = index(refs, r => cell(r, 'entity') + ':' + cell(r, 'local_id'))
  const targetIds = new Map<TargetKey, Map<string, Row[]>>()
  for (const k of ['products', 'bundles', 'clients', 'units', 'bookings', 'holds'] as const) {
    counts['OS ' + k] = target[k].length
    const ids = index(target[k], r => cell(r, 'id'))
    targetIds.set(k, ids)
    if (target[k].some(r => !cell(r, 'id')) || [...ids.values()].some(rows => rows.length !== 1)) {
      add('blocker', 'TARGET_DUPLICATE_ID', 'OS ' + k, 'snapshot', 'Blank or duplicate local IDs.')
    }
  }
  counts['OS external refs'] = refs.length
  const entityTable: Record<string, TargetKey> = { product: 'products', bundle: 'bundles', client: 'clients', unit: 'units', booking: 'bookings' }
  for (const r of refs) {
    const key = cell(r, 'entity')
    const table = entityTable[key]
    if (!table || !cell(r, 'external_id') || (targetIds.get(table)?.get(cell(r, 'local_id')) ?? []).length !== 1 ||
        (refIndex.get(key + ':' + cell(r, 'external_id')) ?? []).length !== 1 ||
        (localRefIndex.get(key + ':' + cell(r, 'local_id')) ?? []).length !== 1) {
      add('blocker', 'INVALID_MAPPING', 'OS external refs', 'mapping', 'Unknown entity, missing target or non-unique mapping.')
    }
  }
  function mapped(entity: string, external: string): Row | undefined {
    const refsForId = refIndex.get(entity + ':' + external) ?? []
    const ref = refsForId[0]
    const table = entityTable[entity]
    if (!external || !table || !ref || refsForId.length !== 1 || (localRefIndex.get(entity + ':' + cell(ref, 'local_id')) ?? []).length !== 1) return
    const matches = targetIds.get(table)?.get(cell(ref, 'local_id')) ?? []
    return matches.length === 1 ? matches[0] : undefined
  }
  function compare(dataset: string, rows: Row[], idKey: string, entity: (r: Row) => string, candidates: (r: Row) => Row[]) {
    const result = { mapped: 0, candidate: 0, ambiguous: 0, unmatched: 0 }
    const ids = index(rows, r => cell(r, idKey))
    const used = new Map<string, number>()
    rows.forEach((row, i) => {
      const label = String(i + 2)
      const external = cell(row, idKey)
      if (!external || (ids.get(external) ?? []).length !== 1) {
        result.ambiguous++
        add('blocker', 'SOURCE_DUPLICATE_ID', dataset, label, 'Blank or duplicate source ID.')
        return
      }
      const kind = entity(row)
      const existing = mapped(kind, external)
      const hits = existing ? [existing] : candidates(row)
      const hit = hits[0]
      if (existing) result.mapped++
      else if (hits.length === 1) {
        result.candidate++
        add('review', 'CANDIDATE_ONLY', dataset, label, 'Unique candidate; explicit identity approval required.' + identityDetail(external, hits))
      } else if (hits.length > 1) {
        result.ambiguous++
        add('blocker', 'AMBIGUOUS_MATCH', dataset, label, 'Multiple possible identities.' + identityDetail(external, hits))
      } else {
        result.unmatched++
        add('review', 'UNMATCHED', dataset, label, 'No safe match; do not create automatically.')
      }
      if (hits.length === 1 && hit) {
        const key = kind + ':' + cell(hit, 'id')
        used.set(key, (used.get(key) ?? 0) + 1)
        if (dataset === 'Equipment_Catalog' && kind === 'product') {
          const a = rate(cell(row, 'Base Price NPR (provisional)'))
          const b = rate(cell(hit, 'daily_rate'))
          if (a === null || b === null) add('review', 'PRICE_UNVERIFIED', dataset, label, 'Missing or invalid price.')
          else if (a !== b) add('review', 'PRICE_DIFFERENCE', dataset, label, formatMoney(a) + ' source / ' + formatMoney(b) + ' OS; provisional only.')
        }
      }
    })
    if ([...used.values()].some(n => n > 1)) add('blocker', 'MANY_TO_ONE', dataset, 'snapshot', 'Multiple source rows propose the same local record.')
    matching[dataset] = result
  }
  const names = (rows: Row[]) => index(rows, r => foldedName(cell(r, 'name')))
  const productNames = uniqueBuckets(target.products, r => foldedName(cell(r, 'name')))
  const bundleNames = names(target.bundles), clientNames = names(target.clients)
  const codes = uniqueBuckets(target.products, r => norm(cell(r, 'asset_code')))
  const unitIdentifiers = new Map<string, Row[]>()
  for (const unit of target.units) {
    // A unit may carry the same identifier in multiple fields; count it once.
    for (const key of new Set(['serial_no', 'asset_tag', 'barcode'].map(k => norm(cell(unit, k))))) {
      if (!key) continue
      const bucket = unitIdentifiers.get(key)
      if (bucket) bucket.push(unit)
      else unitIdentifiers.set(key, [unit])
    }
  }
  const bookingNumbers = index(target.bookings, r => norm(cell(r, 'booking_no')))
  const liveCatalog = source.Equipment_Catalog.filter(r => !archived(r))
  const comparedCatalog = liveCatalog.filter(r => ['rental', 'bundle'].includes(cell(r, 'Product Type')))
  const otherTypes = liveCatalog.length - comparedCatalog.length
  counts['Archived products (not compared)'] = source.Equipment_Catalog.length - liveCatalog.length
  counts['Consumable or service products (not compared)'] = otherTypes
  if (otherTypes > 0) add('review', 'OTHER_PRODUCT_TYPES', 'Equipment_Catalog', 'summary', otherTypes + ' consumable or service products are not compared; map them by hand if the OS needs them.')
  compare('Equipment_Catalog', comparedCatalog, 'Product ID', r => cell(r, 'Product Type') === 'bundle' ? 'bundle' : cell(r, 'Product Type') === 'rental' ? 'product' : 'unclassified', r => {
    const type = cell(r, 'Product Type')
    const name = foldedName(cell(r, 'Name'))
    if (type === 'bundle') return bundleNames.get(name) ?? []
    if (type !== 'rental') return []
    return combineCandidates(productNames.get(name) ?? [], codes.get(norm(cell(r, 'SKU'))) ?? [])
  })
  counts['Archived clients (not compared)'] = source.Customers_Secure.filter(archived).length
  compare('Customers_Secure', source.Customers_Secure.filter(r => !archived(r)), 'Customer ID', () => 'client', r => clientNames.get(foldedName(cell(r, 'Name'))) ?? [])
  counts['Archived stock items (not compared)'] = source.Stock_Items.filter(archived).length
  compare('Stock_Items', source.Stock_Items.filter(r => !archived(r)), 'Stock Item ID', () => 'unit', r => {
    const id = norm(cell(r, 'Identifier'))
    return unitIdentifiers.get(id) ?? []
  })
  counts['Past orders (not compared)'] = source.Orders.filter(pastOrder).length
  compare('Orders', source.Orders.filter(r => !pastOrder(r)), 'Order ID', () => 'booking', r => {
    const no = norm(cell(r, 'Order #'))
    return bookingNumbers.get(no) ?? []
  })
  source.Stock_Items.forEach((r, i) => {
    if ((productIds.get(cell(r, 'Product ID')) ?? []).length !== 1) add('blocker', 'STOCK_PARENT', 'Stock_Items', String(i + 2), 'Missing or ambiguous product.')
  })
  source.Orders.forEach((r, i) => {
    if (pastOrder(r)) return
    if ((clientIds.get(cell(r, 'Customer ID')) ?? []).length !== 1) add('review', 'ORDER_CLIENT', 'Orders', String(i + 2), 'Missing or ambiguous client reference.')
  })
  const planningIds = index(source.Rental_Plannings, r => cell(r, 'Planning ID'))
  const plansByOrder = index(source.Rental_Plannings.filter(p => cell(p, 'Planning Type') === 'order'), p => cell(p, 'Order ID'))
  const active = new Set(source.Orders.filter(r => ['started', 'reserved'].includes(cell(r, 'Status'))))
  const holdIndex = index(target.holds, h => {
    const qty = Number(cell(h, 'qty')), start = instant(cell(h, 'start')), end = instant(cell(h, 'end'))
    return !cell(h, 'asset_id') && cell(h, 'status') === 'active' &&
      Number.isSafeInteger(qty) && qty > 0 && Number.isFinite(start) && Number.isFinite(end) && end > start
      ? holdKey(cell(h, 'booqable_order_id'), cell(h, 'product_id'), qty, start, end) : ''
  })
  let activePlans = 0
  let exactHoldMatches = 0
  const usedHolds = new Set<string>()
  for (const [i, order] of source.Orders.entries()) {
    const row = String(i + 2)
    const status = cell(order, 'Status')
    if (!status.trim()) add('blocker', 'ORDER_STATUS_MISSING', 'Orders', row, 'Order status is missing; active holds cannot be ruled out.')
    else if (!KNOWN_ORDER_STATUSES.includes(status)) {
      add('blocker', 'ORDER_STATUS_UNRECOGNIZED', 'Orders', row, 'Order status is not recognized; active holds cannot be ruled out.')
    }
    if (!active.has(order)) {
      if ((plansByOrder.get(cell(order, 'Order ID')) ?? []).some(p => ['started', 'reserved'].includes(cell(p, 'Status')))) {
        add('blocker', 'ORDER_PLANNING_STATUS_CONFLICT', 'Orders', row, 'Non-active order has active planning rows; reconcile before trusting availability.')
      }
      continue
    }
    const orderId = cell(order, 'Order ID')
    if (!orderId || (orderIds.get(orderId) ?? []).length !== 1) {
      add('blocker', 'ACTIVE_ORDER_ID', 'Orders', row, 'Active order has invalid identity.')
      continue
    }
    if ((clientIds.get(cell(order, 'Customer ID')) ?? []).length !== 1) add('blocker', 'ACTIVE_CLIENT', 'Orders', row, 'Active order client unresolved.')
    const plans = plansByOrder.get(orderId) ?? []
    if (!plans.length) add('blocker', 'MISSING_ACTIVE_PLANNING', 'Orders', row, 'No order planning rows; do not trust availability.')
    for (const plan of plans) {
      activePlans++
      const planId = cell(plan, 'Planning ID')
      const productId = cell(plan, 'Item ID')
      const product = mapped('product', productId)
      const qty = Number(cell(plan, 'Quantity'))
      const start = instant(cell(plan, 'Reserved From (ISO)'))
      const end = instant(cell(plan, 'Reserved Till (ISO)'))
      if (!planId || (planningIds.get(planId) ?? []).length !== 1 || (productIds.get(productId) ?? []).length !== 1 ||
          !product || !Number.isSafeInteger(qty) || qty <= 0 || !Number.isFinite(start) || !Number.isFinite(end) || end <= start ||
          !['started', 'reserved'].includes(cell(plan, 'Status'))) {
        add('blocker', 'ACTIVE_PLAN_INVALID', 'Orders', row, 'Planning needs a verified product mapping, active status, positive quantity and valid period.')
        continue
      }
      const sourceProduct = productIds.get(productId)?.[0]
      if (!sourceProduct || cell(sourceProduct, 'Product Type') !== 'rental' ||
          norm(cell(sourceProduct, 'Tracking Type')) !== 'bulk' || cell(product, 'tracking_mode') !== 'Quantity') {
        add('blocker', 'SERIAL_ASSIGNMENT_UNVERIFIED', 'Orders', row, 'Serialized allocation is not established by this planning export.')
        continue
      }
      const matches = holdIndex.get(holdKey(orderId, cell(product, 'id'), qty, start, end)) ?? []
      const hold = matches[0]
      if (matches.length !== 1 || !hold || !cell(hold, 'id') || usedHolds.has(cell(hold, 'id'))) {
        add('blocker', 'HOLD_NOT_VERIFIED', 'Orders', row, 'No distinct exact active external hold for this plan.')
      } else {
        usedHolds.add(cell(hold, 'id'))
        exactHoldMatches++
      }
    }
  }
  for (const [i, plan] of source.Rental_Plannings.entries()) {
    const type = cell(plan, 'Planning Type')
    if (type === 'downtime') add('review', 'DOWNTIME_REVIEW', 'Rental_Plannings', String(i + 2), 'Downtime needs separate reservation mapping.')
    else if (type !== 'order' || (orderIds.get(cell(plan, 'Order ID')) ?? []).length !== 1) add('blocker', 'PLANNING_PARENT', 'Rental_Plannings', String(i + 2), 'Unknown type or missing order.')
  }
  return { counts, matching, exceptions, activeOrders: active.size, activePlans, exactHoldMatches }
}

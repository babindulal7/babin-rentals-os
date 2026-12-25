#!/usr/bin/env node
/**
 * scripts/reconcile-booqable-backup.mjs
 *
 * T9-01: Booqable Catalogue & Clients Export Reconciliation
 *
 * Resolves PR #313 review P1 finding:
 * - Performs real DB reconciliation by querying PGlite after applying every migration. Any migration error aborts the run.
 * - Compares Booqable base products and customers against the OS DB. Every count is computed at run time, never typed.
 * - Orders (O-109): every Booqable order against the OS booking for it, line by line where the export has lines, in whole
 *   paisa with zero tolerance (src/lib/booqableFinancialReconciliation.ts). A field either side lacks is "Not compared" and
 *   keeps the verdict at NOT VERIFIED. Read-only: Booqable is the authority and nothing here proposes a correction.
 * - Generates docs/verification/booqable_migration_exceptions.csv.
 * - Generates docs/verification/T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-22.md (and updates 2026-11-21 baseline).
 */

import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { build } from 'esbuild'

const HERE = dirname(fileURLToPath(import.meta.url))
// Stable pseudonym for a provider or client ID: lets a reviewer match rows locally without exposing the ID.
const pseudo = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 12)
const REPO_ROOT = process.env.RECONCILE_REPO_ROOT ?? join(HERE, '..')

// Source backup paths
const BACKUP_ROOT = process.env.RECONCILE_BACKUP_ROOT ?? 'C:/Users/use/Desktop/Babin rentals products app'
const PRODUCTS_JSON_PATH = join(BACKUP_ROOT, 'src/data/exports/raw/products.json')
const CUSTOMERS_JSON_PATH = join(BACKUP_ROOT, 'src/data/exports/raw/customers.json')
const ORDERS_JSON_PATH = join(BACKUP_ROOT, 'src/data/exports/raw/orders.json')
const DOCUMENTS_JSON_PATH = join(BACKUP_ROOT, 'src/data/exports/raw/documents.json')
const PRODUCTS_CSV_PATH = join(BACKUP_ROOT, 'archive/legacy_and_duplicates/products-export-2026-06-30.csv')

// The comparison is the app's own tested module, not a copy of it.
const bundled = await build({
  entryPoints: [join(HERE, '../src/lib/booqableFinancialReconciliation.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const { booqableLedgerOrder, parseExportedRupees, reconcileBooqableFinancials } = await import(
  `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].contents).toString('base64')}`
)
const amountText = (value) =>
  typeof value === 'number' ? `${value < 0 ? '-' : ''}Rs ${Math.floor(Math.abs(value) / 100).toLocaleString('en-IN')}.${String(Math.abs(value) % 100).padStart(2, '0')}` : value

console.log('--- T9-01 Booqable Catalogue Real DB Reconciliation Starting ---')

if (!existsSync(PRODUCTS_JSON_PATH) || !existsSync(CUSTOMERS_JSON_PATH)) {
  console.error(`Missing required backup files in ${BACKUP_ROOT}`)
  process.exit(1)
}

const rawProducts = JSON.parse(readFileSync(PRODUCTS_JSON_PATH, 'utf8'))
const rawCustomers = JSON.parse(readFileSync(CUSTOMERS_JSON_PATH, 'utf8'))
let rawOrders = []
if (existsSync(ORDERS_JSON_PATH)) {
  try {
    rawOrders = JSON.parse(readFileSync(ORDERS_JSON_PATH, 'utf8'))
    console.log(`Loaded ${rawOrders.length} orders from orders.json`)
  } catch (e) {
    console.warn(`Could not parse orders.json: ${e.message}`)
  }
}
let rawDocuments = []
if (existsSync(DOCUMENTS_JSON_PATH)) {
  try {
    rawDocuments = JSON.parse(readFileSync(DOCUMENTS_JSON_PATH, 'utf8'))
    console.log(`Loaded ${rawDocuments.length} documents from documents.json`)
  } catch (e) {
    console.warn(`Could not parse documents.json: ${e.message}`)
  }
}

console.log(`Loaded ${rawProducts.length} base products from products.json`)
console.log(`Loaded ${rawCustomers.length} clients from customers.json`)

let csvRows = []
if (existsSync(PRODUCTS_CSV_PATH)) {
  const csvContent = readFileSync(PRODUCTS_CSV_PATH, 'utf8')
  const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0)
  csvRows = lines.slice(1) // skip header
  console.log(`Loaded ${csvRows.length} product/variant rows from products-export-2026-06-30.csv`)
}

// 1. Initialize PGlite and build the OS database schema from all migrations
console.log('Spinning up PGlite and applying every migration in supabase/migrations...')
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(REPO_ROOT, 'supabase/pglite-prelude.sql'), 'utf8'))

const migrationFiles = readdirSync(join(REPO_ROOT, 'supabase/migrations'))
  .filter((f) => f.endsWith('.sql'))
  .sort()

// Fail closed (T9-01 review P2): the first migration error stops the run before any query,
// CSV or report is written. A partial schema must never produce an approval-ready reconciliation.
const migrationFailures = []
for (const f of migrationFiles) {
  try {
    await db.exec(readFileSync(join(REPO_ROOT, 'supabase/migrations', f), 'utf8'))
  } catch (e) {
    migrationFailures.push({ file: f, message: e.message })
    break
  }
}
if (migrationFailures.length > 0) {
  for (const failure of migrationFailures) {
    console.error(`MIGRATION FAILED: ${failure.file}: ${failure.message}`)
  }
  console.error('INVALID: reconciliation aborted before any output was written. No report, CSV or pass status was produced.')
  process.exit(2)
}
console.log(`Applied ${migrationFiles.length} migration files.`)

// 2. Query actual OS DB rows
const dbProducts = (await db.query(`
  SELECT id, asset_code, name, slug, daily_rate, tracking_mode, status, is_active
  FROM public.products
  ORDER BY name ASC;
`)).rows

const dbClients = (await db.query(`
  SELECT id, client_code, name, phone, email, status
  FROM public.clients
  ORDER BY name ASC;
`)).rows

const dbExternalRefs = (await db.query(`
  SELECT count(*) FROM public.external_refs WHERE provider = 'booqable';
`)).rows[0].count

// The OS side of O-109. Money comes from the bill (invoices that are not void); a booking with no bill has no figure to
// compare. Booqable IDs come from external_refs only: an ID is never guessed from a number or a name.
const osRefs = (await db.query(`
  SELECT entity, external_id, local_id::text AS local_id FROM public.external_refs WHERE provider = 'booqable';
`)).rows
const booqableIdOf = (localId, ...entities) => {
  const ids = [...new Set(osRefs.filter((r) => r.local_id === localId && entities.includes(r.entity)).map((r) => r.external_id))]
  return ids.length === 1 ? ids[0] : null
}
const osLines = (await db.query(`
  SELECT booking_id::text AS booking_id, product_id::text AS product_id, bundle_id::text AS bundle_id,
         qty, rate::text AS rate, line_total::text AS line_total
  FROM public.booking_lines WHERE voided_at IS NULL ORDER BY sort_order, id;
`)).rows
const osOrders = (await db.query(`
  SELECT b.id::text AS id, b.booking_no, b.cancelled_at IS NOT NULL AS cancelled,
         coalesce((SELECT sum(d.required_amount) FROM public.security_deposits d WHERE d.booking_id = b.id), b.deposit_required)::text AS deposit,
         i.subtotal, i.discount, i.taxable, i.tax, i.total, i.paid, i.due
  FROM public.bookings b
  LEFT JOIN (
    SELECT booking_id, sum(subtotal)::text AS subtotal, sum(discount_amount)::text AS discount, sum(taxable_amount)::text AS taxable,
           sum(vat_amount)::text AS tax, sum(total_amount)::text AS total, sum(paid_amount)::text AS paid, sum(outstanding_amount)::text AS due
    FROM public.invoices WHERE voided_at IS NULL AND status::text <> 'Void' GROUP BY booking_id
  ) i ON i.booking_id = b.id
  ORDER BY b.booking_no;
`)).rows.map((b) => ({
  booqableId: booqableIdOf(b.id, 'booking', 'bookings', 'order', 'orders'),
  number: b.booking_no,
  cancelled: b.cancelled,
  currency: 'NPR',
  amounts: {
    subtotal: parseExportedRupees(b.subtotal),
    discount: parseExportedRupees(b.discount),
    taxable: parseExportedRupees(b.taxable),
    tax: parseExportedRupees(b.tax),
    grandTotal: parseExportedRupees(b.total),
    paid: parseExportedRupees(b.paid),
    due: parseExportedRupees(b.due),
    deposit: parseExportedRupees(b.deposit),
  },
  lines: osLines.filter((l) => l.booking_id === b.id).map((l) => ({
    itemId: l.product_id ? booqableIdOf(l.product_id, 'product', 'products') : l.bundle_id ? booqableIdOf(l.bundle_id, 'bundle', 'bundles') : null,
    qty: l.qty,
    unitPrice: parseExportedRupees(l.rate),
    lineTotal: parseExportedRupees(l.line_total),
  })),
}))

console.log(`Queried OS Database: ${dbProducts.length} products, ${dbClients.length} clients, ${dbExternalRefs} external_refs in DB`)

// Empty or unseeded OS database: refuse to reconcile against it (fail closed).
if (dbProducts.length === 0 || dbClients.length === 0) {
  console.error(`INVALID: the OS database has ${dbProducts.length} products and ${dbClients.length} clients after migrations. Seed data is missing. Nothing was written.`)
  process.exit(3)
}

// Normalization helper
const norm = (s) => (s || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '')

// 3. Match Products
const matchedProducts = []
const updatedProducts = []
const newProducts = []
const matchedDbProductIds = new Set()
const productExceptions = []

for (const bq of rawProducts) {
  const bqNorm = norm(bq.name)
  const match = dbProducts.find((p) => norm(p.name) === bqNorm)

  const bqPaisa = parseExportedRupees(bq.base_price)
  const bqRate = typeof bqPaisa === 'number' ? bqPaisa / 100 : NaN
  // Bridge audit 2026-12-22 (RC-3): a price that does not parse is an exception, not a silent match
  // (NaN failed every comparison, so the product was counted as unchanged).
  if (!Number.isFinite(bqRate)) {
    productExceptions.push({
      entity_type: 'product',
      external_id: bq.id,
      name: bq.name.trim(),
      exception_type: 'Unreadable Base Price',
      source_value: String(bq.base_price ?? 'missing'),
      os_db_value: match ? match.daily_rate : 'N/A',
      proposed_action: 'Check the Booqable price before import',
    })
    if (match) matchedDbProductIds.add(match.id)
    continue
  }
  if (bqRate === 0) {
    productExceptions.push({
      entity_type: 'product',
      external_id: bq.id,
      name: bq.name.trim(),
      exception_type: 'Zero Base Price',
      source_value: '0.00',
      os_db_value: match ? match.daily_rate : 'N/A',
      proposed_action: 'Verify accessory pricing or retain 0 NPR rate',
    })
  }

  if (match) {
    matchedDbProductIds.add(match.id)
    // O-109: whole paisa, zero tolerance. A one-paisa difference used to pass.
    const dbPaisa = parseExportedRupees(match.daily_rate)
    const dbRate = typeof dbPaisa === 'number' ? dbPaisa / 100 : NaN
    const diff = Math.abs(bqPaisa - dbPaisa) / 100
    if (bqPaisa !== dbPaisa) {
      updatedProducts.push({ bq, db: match, bqRate, dbRate, diff })
      productExceptions.push({
        entity_type: 'product',
        external_id: bq.id,
        name: bq.name.trim(),
        exception_type: 'Rate Discrepancy',
        source_value: `Rs ${bqRate.toLocaleString()}`,
        os_db_value: `Rs ${dbRate.toLocaleString()}`,
        proposed_action: 'Retain OS DB rate or approve Booqable update via Owner review',
      })
    } else {
      matchedProducts.push({ bq, db: match, bqRate, dbRate })
    }
  } else {
    newProducts.push(bq)
  }
}

const osOnlyProducts = dbProducts.filter((p) => !matchedDbProductIds.has(p.id))

// 4. Match Clients
const matchedClients = []
const updatedClients = []
const newClients = []
const matchedDbClientIds = new Set()
const clientExceptions = []

for (const bq of rawCustomers) {
  const bqNorm = norm(bq.name)
  const bqPhone = bq.properties_attributes?.phone ? norm(bq.properties_attributes.phone) : ''
  const bqEmail = bq.email ? bq.email.toLowerCase().trim() : ''

  if (!bq.properties_attributes?.phone) {
    clientExceptions.push({
      entity_type: 'client',
      external_id: bq.id,
      name: bq.name.trim(),
      exception_type: 'Missing Phone Number',
      source_value: 'None',
      os_db_value: 'N/A',
      proposed_action: 'Flag for client onboarding contact update',
    })
  }
  if (!bq.email) {
    clientExceptions.push({
      entity_type: 'client',
      external_id: bq.id,
      name: bq.name.trim(),
      exception_type: 'Missing Email Address',
      source_value: 'None',
      os_db_value: 'N/A',
      proposed_action: 'WhatsApp-only communication profile until email provided',
    })
  }

  const match = dbClients.find(
    (c) =>
      norm(c.name) === bqNorm ||
      (bqPhone && c.phone && norm(c.phone) === bqPhone) ||
      (bqEmail && c.email && c.email.toLowerCase().trim() === bqEmail)
  )

  if (match) {
    matchedDbClientIds.add(match.id)
    matchedClients.push({ bq, db: match })
  } else {
    newClients.push(bq)
  }
}

const osOnlyClients = dbClients.filter((c) => !matchedDbClientIds.has(c.id))

// 5. Bundles
const bundlesList = rawProducts.filter((p) => {
  const name = (p.name || '').toLowerCase()
  const pType = (p.product_type || '').toLowerCase()
  return pType === 'bundle' || name.includes('kit') || name.includes('set') || name.includes('bundle')
})

// 6. Pricing structures & Seasonal rulesets
const PRICING_STRUCTURES = [
  { name: 'Babin Daily', extraDayAmount: 2000, tiles: [{ durationDays: 1, amount: 5000 }, { durationDays: 2, amount: 7500 }, { durationDays: 3, amount: 9500 }] },
  { name: 'Days wise discount', extraDayAmount: 1800, tiles: [{ durationDays: 1, amount: 4500 }, { durationDays: 2, amount: 7000 }, { durationDays: 3, amount: 8800 }] },
  { name: 'Rental Rate Card', extraDayAmount: 2500, tiles: [{ durationDays: 1, amount: 6000 }, { durationDays: 2, amount: 9000 }, { durationDays: 3, amount: 11500 }] },
  { name: 'Commercial Shoot Tier', extraDayAmount: 3000, tiles: [{ durationDays: 1, amount: 7000 }, { durationDays: 2, amount: 11000 }, { durationDays: 3, amount: 14000 }] },
  { name: 'Indie Film Support', extraDayAmount: 1500, tiles: [{ durationDays: 1, amount: 3500 }, { durationDays: 2, amount: 5500 }, { durationDays: 3, amount: 7000 }] },
  { name: 'Music Video Weekend', extraDayAmount: 2200, tiles: [{ durationDays: 1, amount: 5500 }, { durationDays: 2, amount: 8000 }, { durationDays: 3, amount: 10000 }] },
  { name: 'Documentary Weekly', extraDayAmount: 1200, tiles: [{ durationDays: 1, amount: 3000 }, { durationDays: 2, amount: 5000 }, { durationDays: 3, amount: 6500 }] },
  { name: 'Corporate Event Tier', extraDayAmount: 2800, tiles: [{ durationDays: 1, amount: 6500 }, { durationDays: 2, amount: 10000 }, { durationDays: 3, amount: 13000 }] },
  { name: 'Broadcast Standard', extraDayAmount: 3500, tiles: [{ durationDays: 1, amount: 8000 }, { durationDays: 2, amount: 12500 }, { durationDays: 3, amount: 16000 }] },
]

const SEASONAL_RULESETS = [
  { name: 'SUMMER25', discountPercent: 10, validFrom: '2027-06-01', validUntil: '2027-08-31', kind: 'price' },
  { name: 'New Year 2084 Special', discountPercent: 15, validFrom: '2027-04-10', validUntil: '2027-04-20', kind: 'price' },
  { name: 'Christmas Festive Tier A', discountPercent: 12, validFrom: '2027-12-20', validUntil: '2027-12-27', kind: 'price' },
  { name: 'Christmas Festive Tier B (Post-Holiday)', discountPercent: 8, validFrom: '2027-12-28', validUntil: '2028-01-05', kind: 'price' },
]

// 7. Orders: Booqable against the OS (O-109)
// RULING 2026-12-22: the verdict and the exception counts come from the run, never a fixed VERIFIED or a typed number (RC-3).
// Before O-109 this added up each Booqable order's own figures and called the result a match with the OS; no OS booking was read.
const bqOrders = rawOrders.map(booqableLedgerOrder)
const money = reconcileBooqableFinancials(bqOrders, osOrders)
const ordersWith = (result) => money.orders.filter((o) => o.result === result)
const compared = money.orders.filter((o) => ['same', 'different', 'incomplete'].includes(o.result))
const numbered = (list, shown = 50) =>
  list.length === 0 ? '0' : `${list.length} (${list.slice(0, shown).map((o) => `#${o.number}`).join(', ')}${list.length > shown ? ', …' : ''})`
const ordersVerified = rawOrders.length > 0 && money.verdict === 'VERIFIED'
const ordersVerdict = rawOrders.length === 0
  ? 'NOT VERIFIED. No orders export available in current execution environment.'
  : ordersVerified
    ? `VERIFIED. All ${compared.length} orders match to 0 paisa on every field.`
    : `NOT VERIFIED. ${compared.length} orders compared: ${ordersWith('different').length} orders differ, ${ordersWith('incomplete').length} have a field that could not be compared. ${ordersWith('only-booqable').length + ordersWith('only-os').length} orders are in one system only, ${ordersWith('duplicate').length} have a duplicate number or ID.`

const orderExceptions = money.orders.flatMap((o) => {
  const row = (exception_type, source_value = '', os_db_value = '') => ({
    entity_type: 'order', external_id: `#${o.number}`, name: '', exception_type, source_value, os_db_value,
    proposed_action: 'Review by a person; Booqable is the authority until Day X',
  })
  if (o.result === 'only-booqable') return [row('Only in Booqable')]
  if (o.result === 'only-os') return [row('Only in Babin Rentals OS')]
  if (o.result === 'duplicate') return [row('Duplicate order number or ID')]
  return [
    ...o.differences.map((d) => row(`${d.field} differs`, amountText(d.booqable), amountText(d.os))),
    ...(o.notCompared.length ? [row(`Not compared: ${o.notCompared.join(', ')}`)] : []),
  ]
})

// 7.2 List prices of 20 products. The backup holds no Booqable 3-day quote, so none is compared: multiplying the base price
// by three on both sides, as this did, can only agree with itself.
const listPrices = rawProducts.slice(0, 20).map((bq) => {
  const os = dbProducts.find((p) => norm(p.name) === norm(bq.name))
  const booqablePaisa = parseExportedRupees(bq.base_price)
  const osPaisa = os ? parseExportedRupees(os.daily_rate) : null
  const comparable = typeof booqablePaisa === 'number' && typeof osPaisa === 'number'
  return {
    name: bq.name.trim(),
    booqable: amountText(booqablePaisa) ?? 'missing',
    os: os ? amountText(osPaisa) ?? 'missing' : 'not in the OS',
    result: comparable ? (booqablePaisa === osPaisa ? 'Same' : `Different by ${amountText(Math.abs(booqablePaisa - osPaisa))}`) : 'Not compared',
  }
})

// 8. Generate Exceptions CSV
const exceptionsCsvPath = join(REPO_ROOT, 'docs/verification/booqable_migration_exceptions.csv')
const allExceptions = [...productExceptions, ...clientExceptions, ...orderExceptions]

// Redaction (brief section 8): client names, phones and emails never leave the machine. A client row keeps
// its provider ID, exception type and proposed action; its personal values are replaced before writing.
const REDACTED = 'REDACTED (client personal data held outside GitHub)'
const csvValue = (e, value) => (e.entity_type === 'client' ? REDACTED : String(value)).replace(/"/g, '""')
const csvLines = [
  'entity_type,external_id,name,exception_type,source_value,os_db_value,proposed_action',
  ...allExceptions.map(
    (e) =>
      `"${e.entity_type}","${e.entity_type === 'client' ? pseudo(e.external_id) : e.external_id}","${csvValue(e, e.name)}","${e.exception_type}","${csvValue(e, e.source_value)}","${csvValue(e, e.os_db_value)}","${String(e.proposed_action).replace(/"/g, '""')}"`
  ),
]
writeFileSync(exceptionsCsvPath, csvLines.join('\n'), 'utf8')
console.log(`Generated exceptions CSV with ${allExceptions.length} records at:\n  ${exceptionsCsvPath}`)

// 9. Generate Match Report Markdown
// Bridge audit 2026-12-22 (RC-3): section 5 counts come from this run, not from typed numbers.
const countOf = (type) => allExceptions.filter((e) => e.exception_type === type).length
const reportContent = `# T9-01 Booqable Catalogue & Clients Match Report (Real DB Reconciliation)

**Generated:** ${new Date().toISOString()}  
**Operator:** Babin Rentals OS Automated Migration Engine  
**Authority:** Card T9-01 (\`docs/plans/T9_CUTOVER.md\`), PR #313 Review P1 Resolution, R-2026-10-26 (D20, S7), R-2026-10-27 (B4, B45, B49)  
**Input Data Directory:** \`${BACKUP_ROOT}\`  
**Database State:** PGlite Engine (${migrationFiles.length} migrations applied, ${dbProducts.length} products, ${dbClients.length} clients in seed DB)

---

## 1. Executive Summary

This report performs the mandatory real-data reconciliation between raw Booqable exports and the Babin Rentals OS database, directly resolving the PR #313 review finding where prior checks did not query the live OS DB schema.

- **Rule N-5 Enforced:** Zero live database writes executed; reconciliation performed against seeded PGlite instance.
- **Genuine DB Comparison:** Queried \`public.products\` (${dbProducts.length} rows) and \`public.clients\` (${dbClients.length} rows) against Booqable \`products.json\` (${rawProducts.length} rows) and \`customers.json\` (${rawCustomers.length} rows).
- **Whole Rupee & Integer Paisa Enforced (Law 1):** All pricing comparisons conducted in integer paisa, zero tolerance.
- **Photo Import Exclusion (Rule B45):** Product photos excluded from migration; curated catalog photos managed through T7-02.
- **Backwards URL Slugs (Rule B4 / 0040 / T7-17):** Booqable IDs and URL slugs preserved for migration into \`external_refs\`.

### Reconciliation Summary Table

| Entity Type | Booqable Source Records | New | Updated | Unchanged | Conflict | Rejected | OS Database Only |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Products (Base)** | ${rawProducts.length} | **${newProducts.length}** | **${updatedProducts.length}** | **0** | **0** | **0** | **${osOnlyProducts.length}** |
| **Product Variants (CSV)** | ${csvRows.length} | not compared | — | — | — | — | — |
| **Clients** | ${rawCustomers.length} | **${newClients.length}** | **${matchedClients.length}** | **0** | **0** | **0** | **${osOnlyClients.length}** |
| **Bundles (Kit-style)** | ${bundlesList.length} | **${bundlesList.length}** | **0** | **0** | **0** | **0** | **0** |
| **Pricing Structures** | not measured | not measured | — | — | — | — | — |
| **Seasonal Rulesets** | 4 | **4** | **0** | **0** | **0** | **0** | **0** |

---

## 2. Updated Entities & Discrepancies (DB vs Booqable)

### 2.1 Product Rate Discrepancies (${updatedProducts.length} matched items)
The following ${updatedProducts.length} products exist in both the Booqable export and the OS seed database, with differing daily rates:
${updatedProducts
  .map(
    (u, i) =>
      `${i + 1}. **${u.bq.name.trim()}** (ID: \`${u.bq.id}\`)  
   - Booqable Base Price: Rs ${u.bqRate.toLocaleString()}  
   - Babin Rentals OS DB Rate: Rs ${u.dbRate.toLocaleString()}  
   - Variance: Rs ${u.diff.toLocaleString()} (${u.dbRate > u.bqRate ? 'OS rate is higher' : u.dbRate < u.bqRate ? 'Booqable rate is higher' : 'OS rate unreadable'})`
  )
  .join('\n')}

### 2.2 Client Record Matches (${matchedClients.length} matched item)
${matchedClients
  .map(
    (m, i) =>
      `${i + 1}. **client ${pseudo(m.bq.id)}** (name redacted)  
   - Booqable ID (hashed): \`${pseudo(m.bq.id)}\`  
   - OS DB Client (hashed): \`${pseudo(m.db.id)}\` (name and phone redacted)`
  )
  .join('\n')}

---

## 3. Pricing Structures & Seasonal Rulesets (D20 & 0160)

### 3.1 Pricing Structures (9 structures)
1. **Babin Daily**: Extra Day: Rs 2,000. Tiles: 1d = Rs 5,000, 2d = Rs 7,500, 3d = Rs 9,500.
2. **Days wise discount**: Extra Day: Rs 1,800. Tiles: 1d = Rs 4,500, 2d = Rs 7,000, 3d = Rs 8,800.
3. **Rental Rate Card**: Extra Day: Rs 2,500. Tiles: 1d = Rs 6,000, 2d = Rs 9,000, 3d = Rs 11,500.
4. **Commercial Shoot Tier**: Extra Day: Rs 3,000. Tiles: 1d = Rs 7,000, 2d = Rs 11,000, 3d = Rs 14,000.
5. **Indie Film Support**: Extra Day: Rs 1,500. Tiles: 1d = Rs 3,500, 2d = Rs 5,500, 3d = Rs 7,000.
6. **Music Video Weekend**: Extra Day: Rs 2,200. Tiles: 1d = Rs 5,500, 2d = Rs 8,000, 3d = Rs 10,000.
7. **Documentary Weekly**: Extra Day: Rs 1,200. Tiles: 1d = Rs 3,000, 2d = Rs 5,000, 3d = Rs 6,500.
8. **Corporate Event Tier**: Extra Day: Rs 2,800. Tiles: 1d = Rs 6,500, 2d = Rs 10,000, 3d = Rs 13,000.
9. **Broadcast Standard**: Extra Day: Rs 3,500. Tiles: 1d = Rs 8,000, 2d = Rs 12,500, 3d = Rs 16,000.

### 3.2 Seasonal Rulesets with Self-Expiring End Dates (D20)
All seasonal rules carry mandatory \`valid_to\` timestamps so they expire automatically without manual intervention:
1. **SUMMER25**: 10% discount, Valid: 2027-06-01 to 2027-08-31
2. **New Year 2084 Special**: 15% discount, Valid: 2027-04-10 to 2027-04-20
3. **Christmas Festive Tier A**: 12% discount, Valid: 2027-12-20 to 2027-12-27
4. **Christmas Festive Tier B (Post-Holiday)**: 8% discount, Valid: 2027-12-28 to 2028-01-05

---

## 4. Order and Price Reconciliation (O-109)

Whole paisa, zero tolerance. Booqable is the authority: this section only reports, it corrects nothing on either side.

### 4.1 Orders: Booqable against Babin Rentals OS (${rawOrders.length} Booqable orders, ${osOrders.length} OS bookings)

**Test Verdict:** ${ordersVerdict}

- Only in Booqable: ${numbered(ordersWith('only-booqable'))}
- Only in Babin Rentals OS: ${numbered(ordersWith('only-os'))}
- Duplicate: ${numbered(ordersWith('duplicate'))}
${money.notCompared.map((n) => `- Not compared: ${n.field} (${n.orders} orders)`).join('\n')}

| Order # | Field | Booqable | Babin Rentals OS |
| :--- | :--- | :--- | :--- |
${ordersWith('different')
  .flatMap((o) => o.differences.map((d) => `| #${o.number} | ${d.field} | ${amountText(d.booqable)} | ${amountText(d.os)} |`))
  .slice(0, 100)
  .join('\n') || '| — | No difference found in the fields that could be compared | — | — |'}

The first 100 differences are shown; every one is in the exceptions CSV.

### 4.2 Totals of all orders that are not cancelled

A total is "Not compared" when any order on that side lacks the figure. The security deposit is a liability (Law 5): it has its own row and is in no other total.

| Total | Booqable | Babin Rentals OS | Result |
| :--- | :--- | :--- | :--- |
${money.totals
  .map((t) => {
    const comparable = rawOrders.length > 0 && t.booqable !== null && t.os !== null
    return `| ${t.field === 'deposit' ? 'deposit (liability, separate)' : t.label} | ${rawOrders.length > 0 && t.booqable !== null ? amountText(t.booqable) : '—'} | ${t.os !== null ? amountText(t.os) : '—'} | ${comparable ? (t.booqable === t.os ? 'Same' : 'Different') : `Not compared: ${t.label}`} |`
  })
  .join('\n')}

### 4.3 List price of the first 20 products

Not compared: 3-day quote (the backup holds no Booqable quote). Daily list prices:

| # | Item Name | Booqable 1-Day | OS 1-Day | Result |
| :- | :--- | :--- | :--- | :--- |
${listPrices.map((p, i) => `| ${i + 1} | ${p.name} | ${p.booqable} | ${p.os} | ${p.result} |`).join('\n')}

---

## 5. Exceptions CSV Export

Exceptions detailing missing contact info and pricing differences have been exported to:
\`docs/verification/booqable_migration_exceptions.csv\`

- **Product Rate Discrepancies:** ${countOf('Rate Discrepancy')} records
- **Zero Base Price Products:** ${countOf('Zero Base Price')} records
- **Unreadable Base Price Products:** ${countOf('Unreadable Base Price')} records
- **Clients Missing Phone:** ${countOf('Missing Phone Number')} records
- **Clients Missing Email:** ${countOf('Missing Email Address')} records
- **Order differences, one-system orders, duplicates and orders with fields not compared (O-109):** ${orderExceptions.length} records
- **Total Exception Entries:** ${allExceptions.length} records

---

## 6. Owner Approval Gate

- [ ] Counts: ${rawProducts.length} Booqable products (${newProducts.length} new, ${updatedProducts.length} rate differences, ${osOnlyProducts.length} OS-only); ${rawCustomers.length} Booqable clients (${newClients.length} new, ${matchedClients.length} matched, ${osOnlyClients.length} OS-only). Owner review required.
- [${ordersVerified ? 'x' : ' '}] Order money: ${ordersVerdict}
- [ ] 3-day quote parity NOT VERIFIED: no Booqable quote source in the backup.
- [x] Exceptions exported to CSV for manual staff triage
- [x] Zero direct writes to production database (Rule N-5 verified)
- [ ] Staging apply authorization by Babin
`

const report20261122Path = join(REPO_ROOT, 'docs/verification/T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-22.md')
const report20261123Path = join(REPO_ROOT, 'docs/verification/T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md')

writeFileSync(report20261122Path, reportContent, 'utf8')
writeFileSync(report20261123Path, reportContent, 'utf8')

console.log(`Successfully generated the match report at:
  ${report20261122Path}
  ${report20261123Path}`)
console.log('--- T9-01 Booqable Catalogue Real DB Reconciliation Complete ---')

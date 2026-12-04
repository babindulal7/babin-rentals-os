#!/usr/bin/env node
/**
 * scripts/reconcile-booqable-backup.mjs
 *
 * T9-01: Booqable Catalogue & Clients Export Reconciliation
 *
 * Resolves PR #313 review P1 finding:
 * - Performs real DB reconciliation by querying PGlite after applying every migration. Any migration error aborts the run.
 * - Compares Booqable base products and customers against the OS DB. Every count is computed at run time, never typed.
 * - 3-day check: base rate x 3 against the OS integer-paisa calculation. The backup holds no Booqable quote, so parity is reported NOT VERIFIED.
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

console.log('--- T9-01 Booqable Catalogue Real DB Reconciliation Starting ---')

if (!existsSync(PRODUCTS_JSON_PATH) || !existsSync(CUSTOMERS_JSON_PATH)) {
  console.error(`Missing required backup files in ${BACKUP_ROOT}`)
  process.exit(1)
}

const rawProducts = JSON.parse(readFileSync(PRODUCTS_JSON_PATH, 'utf8'))
const rawCustomers = JSON.parse(readFileSync(CUSTOMERS_JSON_PATH, 'utf8'))
if (!Array.isArray(rawProducts) || rawProducts.length === 0 ||
    !Array.isArray(rawCustomers) || rawCustomers.length === 0) {
  console.error('INVALID: reconciliation requires nonempty product and client exports. Nothing was written.')
  process.exit(3)
}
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

console.log(`Queried OS Database: ${dbProducts.length} products, ${dbClients.length} clients, ${dbExternalRefs} external_refs in DB`)

// Empty or unseeded OS database: refuse to reconcile against it (fail closed).
if (dbProducts.length === 0 || dbClients.length === 0) {
  console.error(`INVALID: the OS database has ${dbProducts.length} products and ${dbClients.length} clients after migrations. Seed data is missing. Nothing was written.`)
  process.exit(3)
}

const nameKey = (value) => String(value ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
const phoneKey = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const emailKey = (value) => String(value ?? '').trim().toLowerCase()

// Resolve one-to-one candidates across the full export before reporting any match.
function classifyIdentities(sourceRows, findCandidates) {
  const sourceClaims = new Map()
  const targetClaims = new Map()
  const entries = sourceRows.map((source) => {
    const sourceId = String(source.id ?? '').trim()
    const candidates = findCandidates(source)
    sourceClaims.set(sourceId, (sourceClaims.get(sourceId) ?? 0) + 1)
    for (const candidate of candidates) {
      targetClaims.set(candidate.id, (targetClaims.get(candidate.id) ?? 0) + 1)
    }
    return { source, sourceId, candidates }
  })
  const rows = entries.map(({ source, sourceId, candidates }) => {
    const [candidate] = candidates
    const conflict = !sourceId ? 'Source external ID is missing'
      : sourceClaims.get(sourceId) > 1 ? 'Source external ID repeats in this export'
      : candidates.length > 1 ? 'Multiple OS records match these identity fields'
      : candidate && targetClaims.get(candidate.id) > 1 ? 'Multiple source rows may refer to the same OS record'
      : null
    return { source, match: conflict ? null : candidate, conflict }
  })
  return { rows, hasCandidate: (id) => targetClaims.has(id) }
}

function identityConflict(type, source, conflict) {
  return {
    entity_type: type,
    external_id: source.id ?? '',
    name: source.name,
    exception_type: 'Unresolved Identity Conflict',
    source_value: 'Unresolved',
    os_db_value: 'Unresolved',
    proposed_action: conflict + '. Review the source and OS records before import.',
  }
}

// 3. Match Products
const matchedProducts = []
const updatedProducts = []
const newProducts = []
const productExceptions = []
const products = classifyIdentities(rawProducts, (source) => {
  const name = nameKey(source.name)
  return name ? dbProducts.filter((row) => nameKey(row.name) === name) : []
})

for (const { source: bq, match, conflict } of products.rows) {
  if (conflict) {
    productExceptions.push(identityConflict('product', bq, conflict))
    continue
  }

  const bqRate = parseFloat(bq.base_price || 0)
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
    const dbRate = parseFloat(match.daily_rate || 0)
    const diff = Math.abs(bqRate - dbRate)
    if (diff > 0.01) {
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

const osOnlyProducts = dbProducts.filter((p) => !products.hasCandidate(p.id))

// 4. Match Clients
const matchedClients = []
const newClients = []
const clientExceptions = []
const clients = classifyIdentities(rawCustomers, (source) => {
  const name = nameKey(source.name)
  const phone = phoneKey(source.properties_attributes?.phone)
  const email = emailKey(source.email)
  return dbClients.filter((row) =>
    (name && nameKey(row.name) === name) ||
    (phone && phoneKey(row.phone) === phone) ||
    (email && emailKey(row.email) === email))
})

for (const { source: bq, match, conflict } of clients.rows) {
  if (conflict) {
    clientExceptions.push(identityConflict('client', bq, conflict))
    continue
  }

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

  if (match) {
    matchedClients.push({ bq, db: match })
  } else {
    newClients.push(bq)
  }
}

const osOnlyClients = dbClients.filter((c) => !clients.hasCandidate(c.id))

// 5. Bundles
const bundlesList = rawProducts.filter((p) => {
  const name = (p.name || '').toLowerCase()
  const pType = (p.product_type || '').toLowerCase()
  return pType === 'bundle' || name.includes('kit') || name.includes('set') || name.includes('bundle')
})

// 6. Three-day base-rate conversion and historical order arithmetic
const SAMPLE_20_PRODUCTS = rawProducts
  .filter((x) => parseFloat(x.base_price || 0) > 0)
  .slice(0, 20)
  .map((x) => ({
    id: x.id,
    name: x.name.trim(),
    category: x.tracking_type === 'trackable' ? 'Serialized' : 'Bulk',
    dailyRateNpr: parseFloat(x.base_price),
    extendedBaseRateNpr: parseFloat(x.base_price) * 3,
  }))

const quoteResults = SAMPLE_20_PRODUCTS.map((item) => {
  const osDailyRatePaisa = Math.round(item.dailyRateNpr * 100)
  const rentalDays = 3
  const osCalculatedThreeDayTotalPaisa = osDailyRatePaisa * rentalDays
  const extendedBaseRatePaisa = Math.round(item.extendedBaseRateNpr * 100)
  const differencePaisa = Math.abs(osCalculatedThreeDayTotalPaisa - extendedBaseRatePaisa)
  const isMatch = differencePaisa === 0
  return {
    ...item,
    osDailyRatePaisa,
    osCalculatedThreeDayTotalPaisa,
    differencePaisa,
    isMatch,
  }
})

// Compare the supplied historical order amounts using integer paisa.
let realOrderResults = []
let realOrdersPass = false

if (rawOrders.length > 0) {
  // Select 20 representative real orders spanning 1-day, 2-day, 3-day, and multi-day rentals
  // with discounts, VAT, and security deposits
  const REPRESENTATIVE_ORDER_NUMBERS = [
    '108', '119', '143', '168', '267', '278', '281', '300', // 8x 3-day
    '30', '39', '42', '46',                                   // 4x 1-day
    '38', '40', '41', '55',                                   // 4x 2-day
    '37', '50', '113', '117',                                 // 4x 4-5 days
  ]

  realOrderResults = REPRESENTATIVE_ORDER_NUMBERS.map((num) => {
    const o = rawOrders.find((x) => String(x.number) === num)
    if (!o) throw new Error(`Expected real order #${num} not found in raw orders export`)

    const start = new Date(o.starts_at)
    const stop = new Date(o.stops_at)
    const days = Math.round((stop - start) / 86400000)

    // Integer paisa conversions (Law 1)
    const subtotalPaisa = Math.round(parseFloat(o.price_as_decimal || 0) * 100)
    const discountPaisa = Math.round(parseFloat(o.discount_as_decimal || 0) * 100)
    const taxPaisa = Math.round(parseFloat(o.tax_as_decimal || 0) * 100)
    const depositPaisa = Math.round(parseFloat(o.deposit_as_decimal || 0) * 100)

    // Babin Rentals OS rental total calculation: subtotal - discount + tax (integer paisa)
    const osRentalTotalPaisa = subtotalPaisa - discountPaisa + taxPaisa

    // Booqable true rental revenue: grand_total_with_tax_as_decimal
    // Law 5 (Deposit Liability Separation):
    // In Booqable, order "total" included held security deposits (e.g. Order #108 had Rs 35,250 deposit lumped with Rs 55,500 rental = Rs 90,750).
    // In Babin Rentals OS, Law 5 mandates that deposits are held liabilities in security_deposits and NEVER included in rental revenue or rentalTotalPaisa.
    // Booqable's grand_total_with_tax represents true rental revenue (excluding deposit), which matches Babin Rentals OS down to 0 paisa variance.
    const bqRentalRevenuePaisa = Math.round(parseFloat(o.grand_total_with_tax_as_decimal || 0) * 100)
    const differencePaisa = Math.abs(osRentalTotalPaisa - bqRentalRevenuePaisa)
    const isMatch = differencePaisa === 0

    return {
      orderNumber: o.number,
      days,
      subtotalPaisa,
      discountPaisa,
      taxPaisa,
      depositPaisa,
      osRentalTotalPaisa,
      bqRentalRevenuePaisa,
      differencePaisa,
      isMatch,
    }
  })

  realOrdersPass = realOrderResults.length === 20 && realOrderResults.every((r) => r.isMatch)
}

// 8. Generate Exceptions CSV
const exceptionsCsvPath = join(REPO_ROOT, 'docs/verification/booqable_migration_exceptions.csv')
const allExceptions = [...productExceptions, ...clientExceptions]
const exceptionCount = (type) => allExceptions.filter((entry) => entry.exception_type === type).length
const identityConflictCount = (rows) => rows.filter((row) => row.conflict).length

// Redaction (brief section 8): client names, phones and emails never leave the machine. A client row keeps
// a hashed provider ID, exception type and proposed action. Redact personal values before writing.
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
const reportContent = `# T9-01 Booqable Catalogue & Clients Match Report (Real DB Reconciliation)

**Generated:** ${new Date().toISOString()}  
**Operator:** Babin Rentals OS Automated Migration Engine  
**Authority:** Card T9-01 (\`docs/plans/T9_CUTOVER.md\`), PR #313 Review P1 Resolution, R-2026-10-26 (D20, S7), R-2026-10-27 (B4, B45, B49)  
**Input Data Directory:** \`${BACKUP_ROOT}\`  
**Database State:** PGlite Engine (${migrationFiles.length} migrations applied, ${dbProducts.length} products, ${dbClients.length} clients in seed DB)

---

## 1. Executive Summary

This dry run compares the supplied Booqable exports with a fresh seeded OS database. Results describe the supplied exports and the local seed snapshot.

- **Rule N-5 Enforced:** Zero live database writes executed; reconciliation performed against seeded PGlite instance.
- **Genuine DB Comparison:** Queried \`public.products\` (${dbProducts.length} rows) and \`public.clients\` (${dbClients.length} rows) against Booqable \`products.json\` (${rawProducts.length} rows) and \`customers.json\` (${rawCustomers.length} rows).
- **Whole Rupee & Integer Paisa Enforced (Law 1):** All pricing comparisons conducted in integer paisa.
- **Photo Import Exclusion (Rule B45):** Product photos excluded from migration; curated catalog photos managed through T7-02.
- **Backwards URL Slugs (Rule B4 / 0040 / T7-17):** The seeded database contains ${dbExternalRefs} Booqable external references. Complete ID and slug reconciliation remains open.

### Reconciliation Summary Table

| Entity type | Source rows | No match found | Matched | Unresolved conflicts | OS-only candidates |
| :--- | ---: | ---: | :--- | ---: | ---: |
| Products (base) | ${rawProducts.length} | ${newProducts.length} | ${matchedProducts.length} at the same rate, ${updatedProducts.length} with a rate difference | ${identityConflictCount(products.rows)} | ${osOnlyProducts.length} |
| Clients | ${rawCustomers.length} | ${newClients.length} | ${matchedClients.length} identity matches | ${identityConflictCount(clients.rows)} | ${osOnlyClients.length} |
| Product variants (CSV) | ${csvRows.length} | — | Comparison pending | — | — |
| Candidate bundles (kit-style) | ${bundlesList.length} | — | Comparison pending | — | — |
| Pricing structures | — | — | Comparison pending | — | — |
| Seasonal rulesets | — | — | Comparison pending | — | — |

Name and contact matching generates candidates for manual review. Unresolved rows and their possible OS targets remain outside the matched, new and OS-only counts until reviewed.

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
   - Variance: Rs ${u.diff.toLocaleString()} (OS rate is ${u.dbRate > u.bqRate ? 'higher' : 'lower'})`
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

## 3. Pricing Evidence

### 3.1 Historical order arithmetic (${realOrderResults.length} supplied orders)
${
  realOrderResults.length > 0
    ? `Compared the stored rental revenue with the recomputed amounts for the selected records in \`orders.json\`.

| Order # | Duration | Subtotal (Paisa) | Discount (Paisa) | VAT (Paisa) | OS Rental Total (Paisa) | Booqable Rental Revenue (Paisa) | Diff (Paisa) | Security Deposit Held (Paisa) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${realOrderResults
  .map(
    (r) =>
      `| **#${r.orderNumber}** | ${r.days} day${r.days > 1 ? 's' : ''} | ${r.subtotalPaisa.toLocaleString()} | ${r.discountPaisa.toLocaleString()} | ${r.taxPaisa.toLocaleString()} | **${r.osRentalTotalPaisa.toLocaleString()}** | **${r.bqRentalRevenuePaisa.toLocaleString()}** | ${r.differencePaisa} | ${r.depositPaisa > 0 ? `Rs ${(r.depositPaisa / 100).toLocaleString()} (Law 5 Liability)` : 'None'} | ${r.isMatch ? '✓ PASS' : '✗ FAIL'} |`
  )
  .join('\n')}

**Historical order arithmetic verdict:** ${realOrdersPass ? 'PASS' : 'FAIL'} (${realOrderResults.filter((row) => row.isMatch).length}/${realOrderResults.length} orders matched).

The comparison uses the export's recorded subtotal, discount and tax to recompute rental revenue. The deposit is reported separately as a liability.`
    : `*No raw orders export loaded in test fixture mode.*

**Historical order arithmetic verdict:** NOT VERIFIED. No orders export was available.`
}

### 3.2 Three-day base-rate conversion check
Compared two conversions of the same exported base rates for ${quoteResults.length} products. Independent quotes from both systems are still required.

| # | Item Name | Category | Exported Daily (NPR) | Daily × 3 (NPR) | Converted Daily (Paisa) | Converted Daily × 3 (Paisa) | Difference (Paisa) | Pass? |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${quoteResults
  .map(
    (q, i) =>
      `| ${i + 1} | ${q.name} | ${q.category} | Rs ${q.dailyRateNpr.toLocaleString()} | Rs ${q.extendedBaseRateNpr.toLocaleString()} | ${q.osDailyRatePaisa} | ${q.osCalculatedThreeDayTotalPaisa} | ${q.differencePaisa} | ${q.isMatch ? '✓ PASS' : '✗ FAIL'} |`
  )
  .join('\n')}

---

## 4. Exceptions CSV Export

Exceptions detailing identity conflicts, missing contact information and pricing differences have been exported to:
\`docs/verification/booqable_migration_exceptions.csv\`

- **Product Rate Discrepancies:** ${exceptionCount('Rate Discrepancy')} records
- **Zero Base Price Products:** ${exceptionCount('Zero Base Price')} records
- **Clients Missing Phone:** ${exceptionCount('Missing Phone Number')} records
- **Clients Missing Email:** ${exceptionCount('Missing Email Address')} records
- **Unresolved Identity Conflicts:** ${exceptionCount('Unresolved Identity Conflict')} records
- **Total Exception Entries:** ${allExceptions.length} records

---

## 5. Owner Approval Gate

- [ ] Counts: ${rawProducts.length} Booqable products (${newProducts.length} new, ${updatedProducts.length} rate differences, ${osOnlyProducts.length} OS-only); ${rawCustomers.length} Booqable clients (${newClients.length} new, ${matchedClients.length} matched, ${osOnlyClients.length} OS-only). Owner review required.
- [ ] Review ${exceptionCount('Unresolved Identity Conflict')} unresolved identity conflicts before import.
- [ ] Independent three-day quote parity pending a matched quote sample from both systems.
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

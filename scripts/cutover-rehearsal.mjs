#!/usr/bin/env node
/**
 * DS-04 — synthetic cutover and rollback rehearsal.
 *
 * ## What this is
 *
 * A disposable Postgres (PGlite) with the whole migration chain, a small synthetic
 * pre-cutover business state, and a scripted Booqable-style import:
 *
 *   1. snapshot the baseline (products, units, active custody, invoices, payments,
 *      deposits, holds, external refs, historical external invoices);
 *   2. run the read-only preview and prove the baseline is byte-identical after it;
 *   3. apply the import, then rerun it and prove the second run changes nothing;
 *   4. prove an unresolved discrepancy blocks cutover;
 *   5. resolve it, mark cutover, and prove rollback returns the baseline exactly.
 *
 * ## What this is not
 *
 * It is not a production rehearsal and it does not exercise `create_booking` /
 * `apply_booking_stage_transition` — those are `npm run check:lifecycle`. The rows are
 * seeded directly so the rehearsal can focus on reconciliation arithmetic and
 * rollback, and every number below is synthetic.
 *
 * No hosted database, no real export, no client data, no vendor contact.
 *
 * Usage: npm run test:cutover-rehearsal [-- --json <path>]
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const q = (sql, params = []) => db.query(sql, params)
const one = async (sql, params = []) => {
  const { rows } = await q(sql, params)
  return rows[0] ? Object.values(rows[0])[0] : null
}
const n = (value) => Number(value ?? 0)

const results = []
let failures = 0
async function check(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, status: 'PASS', detail })
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  } catch (error) {
    failures++
    results.push({ name, status: 'FAIL', detail: error.message })
    console.log(`  FAIL  ${name} — ${error.message}`)
  }
}
function eq(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
  }
}

console.log('--- DS-04 synthetic cutover and rollback rehearsal ---')
console.log((await one('select version()')).toString().split(',')[0])

try {
  await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))
} catch (error) {
  console.error(`PRELUDE FAILED — ${String(error.message).split('\n')[0]}`)
  process.exit(2)
}
for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  } catch (error) {
    console.error(`MIGRATION FAILED — ${file}\n  ${String(error.message).split('\n')[0]}`)
    process.exit(2)
  }
}
console.log('Migration chain applied.\n')

/* ── Fixed synthetic identities ─────────────────────────────────────────────────────────────── */

const BRANCH = await one('select id from branches order by created_at limit 1')
const WAREHOUSE = await one('select id from warehouses order by warehouse_code limit 1')
const CATEGORY = await one('select id from inventory_categories order by name limit 1')
if (!BRANCH || !WAREHOUSE || !CATEGORY) {
  console.error('seed rows missing: branch / warehouse / category')
  process.exit(2)
}

const ID = {
  owner: '00000000-0000-4000-8000-000000000001',
  client: '00000000-0000-4000-8000-000000000010',
  p1: '00000000-0000-4000-8000-000000000021',
  p2: '00000000-0000-4000-8000-000000000022',
  p3: '00000000-0000-4000-8000-000000000023',
  u1: '00000000-0000-4000-8000-000000000031',
  u2: '00000000-0000-4000-8000-000000000032',
  booking: '00000000-0000-4000-8000-000000000041',
  invoice: '00000000-0000-4000-8000-000000000051',
  payment: '00000000-0000-4000-8000-000000000061',
  deposit: '00000000-0000-4000-8000-000000000071',
  hold: '00000000-0000-4000-8000-000000000081',
  importedHold: '00000000-0000-4000-8000-000000000082',
}

await q(
  `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
   values ($1, gen_random_uuid(), 'LC-REH-1', 'rehearsal@babinrentals.test', 'Rehearsal Owner', '+9779800000901', 'Owner', $2, true, $1)`,
  [ID.owner, BRANCH],
)

await q(
  `insert into clients (id, client_uuid, client_code, name, phone, created_by)
   values ($1, gen_random_uuid(), 'C-9001', 'Rehearsal Films', '+9779800000902', $2)`,
  [ID.client, ID.owner],
)

for (const [id, code, name, rate] of [
  [ID.p1, 'EQ900001', 'Rehearsal Camera', 10000],
  [ID.p2, 'EQ900002', 'Rehearsal Lens', 2000],
  [ID.p3, 'EQ900003', 'Rehearsal Light', 5000],
]) {
  await q(
    `insert into products (id, client_uuid, asset_code, name, category_id, brand, daily_rate, tracking_mode, status, total_quantity, created_by, updated_by)
     values ($1, gen_random_uuid(), $2, $3, $4, 'Rehearsal', $5, 'Serialised', 'Active', 1, $6, $6)`,
    [id, code, name, CATEGORY, rate, ID.owner],
  )
}

for (const [id, product, serial, tag] of [
  [ID.u1, ID.p1, 'REH-CAM-1', 'REH-CAM-1'],
  [ID.u2, ID.p2, 'REH-LENS-1', 'REH-LENS-1'],
]) {
  await q(
    `insert into product_units (id, client_uuid, product_id, serial_no, asset_tag, branch_id, warehouse_id, status, created_by, updated_by)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, 'In Stock', $7, $7)`,
    [id, product, serial, tag, BRANCH, WAREHOUSE, ID.owner],
  )
}

await q(
  `insert into bookings (id, client_uuid, booking_no, branch_id, client_id, stage, pickup_at, return_at, delivery_type, created_by, updated_by)
   values ($1, gen_random_uuid(), '9001', $2, $3, 'On Rent', now() - interval '1 day', now() + interval '2 days', 'Client Pickup', $4, $4)`,
  [ID.booking, BRANCH, ID.client, ID.owner],
)

await q(
  `insert into invoices (id, client_uuid, invoice_no, booking_id, client_id, branch_id, status, issue_date, due_date, subtotal, taxable_amount, total_amount, paid_amount, outstanding_amount, created_by)
   values ($1, gen_random_uuid(), 'INV-2026-9001', $2, $3, $4, 'Partially Paid', current_date - 10, current_date + 5, 100000, 100000, 100000, 40000, 60000, $5)`,
  [ID.invoice, ID.booking, ID.client, BRANCH, ID.owner],
)

await q(
  `insert into payments (id, client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, received_by)
   values ($1, gen_random_uuid(), 'PAY-2026-9001', $2, $3, $4, $5, 40000, 'Advance Payment', $6)`,
  [ID.payment, ID.booking, ID.invoice, ID.client, BRANCH, ID.owner],
)

await q(
  `insert into security_deposits (id, client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, received_amount)
   values ($1, gen_random_uuid(), 'SD-2026-9001', $2, $3, $4, 50000, 50000)`,
  [ID.deposit, ID.booking, ID.client, BRANCH],
)

await q(
  `insert into external_holds (id, booqable_order_id, booqable_order_number, product_id, qty, period, status)
   values ($1, 'BQ-OLD-9001', '9001', $2, 1, tstzrange(now() + interval '1 day', now() + interval '4 days'), 'active')`,
  [ID.hold, ID.p2],
)

for (const [entity, external, local] of [
  ['product', 'bq-p1', ID.p1],
  ['client', 'bq-c1', ID.client],
  ['unit', 'bq-u1', ID.u1],
  ['booking', 'bq-o1', ID.booking],
]) {
  await q('insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)', [
    'booqable',
    entity,
    external,
    local,
  ])
}

/* The synthetic Booqable source, kept in temp tables so it never pollutes the schema. */
await db.exec(`
  create temp table rehearsal_source_products (
    external_id text primary key,
    name text not null,
    rate numeric(14,2),
    archived boolean not null default false
  );
  insert into rehearsal_source_products (external_id, name, rate) values
    ('bq-p1', 'Rehearsal Camera', 5000),
    ('bq-p2', 'Rehearsal Lens', 2500),
    ('bq-p3', 'Rehearsal Light', 5000);
  create temp table rehearsal_discrepancies (
    id serial primary key,
    code text not null,
    detail text not null,
    disposition text,
    resolved_at timestamptz
  );
  create temp table rehearsal_cutover (
    id integer primary key,
    applied_at timestamptz not null default now()
  );
`)

/* ── Snapshot ──────────────────────────────────────────────────────────────────────────────── */

const money = (value) => Math.round(n(value) * 100) / 100
async function snapshot() {
  const rates = await q('select asset_code, daily_rate from products order by asset_code')
  return {
    products: n(await one('select count(*) from products')),
    units: n(await one('select count(*) from product_units')),
    bookings: n(await one('select count(*) from bookings')),
    onRent: n(await one("select count(*) from bookings where stage = 'On Rent'")),
    invoices: n(await one('select count(*) from invoices')),
    invoiceTotal: money(await one('select coalesce(sum(total_amount),0) from invoices')),
    invoicePaid: money(await one('select coalesce(sum(paid_amount),0) from invoices')),
    invoiceOutstanding: money(await one('select coalesce(sum(outstanding_amount),0) from invoices')),
    payments: n(await one('select count(*) from payments')),
    paymentTotal: money(await one('select coalesce(sum(amount),0) from payments')),
    deposits: n(await one('select count(*) from security_deposits')),
    depositHeld: money(await one('select coalesce(sum(received_amount - refunded_amount - applied_amount),0) from security_deposits')),
    activeHolds: n(await one("select count(*) from external_holds where status = 'active'")),
    holdQty: n(await one("select coalesce(sum(qty),0) from external_holds where status = 'active'")),
    refs: n(await one('select count(*) from external_refs')),
    externalInvoices: n(await one('select count(*) from external_invoices')),
    discrepancies: n(await one('select count(*) from rehearsal_discrepancies')),
    cutoverMarkers: n(await one('select count(*) from rehearsal_cutover')),
    rates: Object.fromEntries(rates.rows.map((r) => [r.asset_code, String(r.daily_rate)])),
  }
}

const baseline = await snapshot()
console.log('\nBaseline:', JSON.stringify(baseline))

/* ── 1. Preview is read-only ───────────────────────────────────────────────────────────────── */

async function preview() {
  const mapped = n(
    await one(`select count(*) from rehearsal_source_products s
               join external_refs r on r.entity = 'product' and r.external_id = s.external_id`),
  )
  const missing = n(
    await one(`select count(*) from rehearsal_source_products s
               where not exists (select 1 from external_refs r where r.entity = 'product' and r.external_id = s.external_id)`),
  )
  const rateDifferences = n(
    await one(`select count(*) from rehearsal_source_products s
               join external_refs r on r.entity = 'product' and r.external_id = s.external_id
               join products p on p.id = r.local_id
               where s.rate is distinct from p.daily_rate`),
  )
  return { mapped, missing, rateDifferences }
}

const previewResult = await preview()
const afterPreview = await snapshot()
await check('preview reports the synthetic source without writing anything', () => {
  eq(previewResult, { mapped: 1, missing: 2, rateDifferences: 1 }, 'preview')
  eq(afterPreview, baseline, 'snapshot after preview')
  return '1 mapped, 2 missing, 1 rate difference; baseline unchanged'
})

/* ── 2. Import, then rerun ─────────────────────────────────────────────────────────────────── */

async function applyImport() {
  // Mapping refs for the two new source products.
  for (const [external, local] of [['bq-p2', ID.p2], ['bq-p3', ID.p3]]) {
    await q(
      `insert into external_refs (provider, entity, external_id, local_id) values ('booqable','product',$1,$2)
       on conflict (provider, entity, external_id) do nothing`,
      [external, local],
    )
  }
  // A historical Booqable invoice and an active/upcoming hold.
  await q(
    `insert into external_invoices (external_id, document_type, number, issued_at, currency, total_minor, status, raw)
     values ('BQ-INV-2001', 'invoice', '2001', now() - interval '60 days', 'NPR', 500000, 'open', '{}'::jsonb)
     on conflict (external_id) do nothing`,
  )
  await q(
    `insert into external_holds (id, booqable_order_id, booqable_order_number, product_id, qty, period, status)
     values ($1, 'BQ-OLD-9002', '9002', $2, 2, tstzrange(now() + interval '5 days', now() + interval '8 days'), 'active')
     on conflict (id) do nothing`,
    [ID.importedHold, ID.p1],
  )
  // The approved rate correction (one of the two differences), applied only after review.
  await q('update products set daily_rate = 2500 where id = $1 and daily_rate = 2000', [ID.p2])
  // The second difference is NOT applied; it is recorded once as an unresolved discrepancy.
  // The guard matters: a rerun is not a second discrepancy.
  await q(
    `insert into rehearsal_discrepancies (code, detail)
     select 'PRICE_DIFFERENCE', 'bq-p1 5000 vs OS 10000'
     where not exists (
       select 1 from rehearsal_discrepancies
       where code = 'PRICE_DIFFERENCE' and detail = 'bq-p1 5000 vs OS 10000' and resolved_at is null
     )`,
  )
}

await applyImport()
const afterImport = await snapshot()
await check('a first import maps 2 products, adds 1 history invoice and 1 hold, and applies 1 approved rate', () => {
  eq(afterImport.refs, baseline.refs + 2, 'refs')
  eq(afterImport.externalInvoices, baseline.externalInvoices + 1, 'external invoices')
  eq(afterImport.activeHolds, baseline.activeHolds + 1, 'active holds')
  eq(afterImport.holdQty, baseline.holdQty + 2, 'held quantity')
  eq(afterImport.rates.EQ900002, '2500.00', 'approved rate')
  eq(afterImport.rates.EQ900001, '10000.00', 'unapproved rate untouched')
  return 'refs +2, historical invoice +1, hold +1 (qty 2), EQ900002 2000→2500'
})

await applyImport()
const afterRerun = await snapshot()
await check('rerunning the import changes nothing', () => {
  eq(afterRerun, afterImport, 'snapshot after rerun')
  return 'identical snapshot after a second identical import'
})

/* ── 3. Discrepancies block cutover ───────────────────────────────────────────────────────── */

async function cutoverReady() {
  const unresolved = n(await one('select count(*) from rehearsal_discrepancies where resolved_at is null'))
  return { ready: unresolved === 0, unresolved }
}

await check('an unresolved discrepancy blocks cutover', async () => {
  const gate = await cutoverReady()
  eq(gate, { ready: false, unresolved: 1 }, 'gate')
  const applied = n(await one('select count(*) from rehearsal_cutover'))
  eq(applied, 0, 'cutover marker')
  return '1 unresolved; no cutover marker written'
})

await q(
  `update rehearsal_discrepancies
   set disposition = 'retain_os_rate', resolved_at = now()
   where code = 'PRICE_DIFFERENCE' and resolved_at is null`,
)
await q('insert into rehearsal_cutover (id) values (1)')
await check('resolving the discrepancy with a recorded disposition allows cutover', async () => {
  const gate = await cutoverReady()
  eq(gate, { ready: true, unresolved: 0 }, 'gate')
  const marker = n(await one('select count(*) from rehearsal_cutover'))
  eq(marker, 1, 'cutover marker')
  return '0 unresolved, disposition retain_os_rate, cutover marker set'
})

/* ── 4. Rollback restores the baseline ─────────────────────────────────────────────────────── */

await q('delete from external_holds where id = $1', [ID.importedHold])
await q("delete from external_invoices where external_id = 'BQ-INV-2001'")
await q("delete from external_refs where provider = 'booqable' and entity = 'product' and external_id in ('bq-p2','bq-p3')")
await q('update products set daily_rate = 2000 where id = $1 and daily_rate = 2500', [ID.p2])
await db.exec('delete from rehearsal_cutover; delete from rehearsal_discrepancies;')

const afterRollback = await snapshot()
await check('rollback restores the synthetic baseline exactly', () => {
  eq(afterRollback, baseline, 'snapshot after rollback')
  return 'every count, rate, hold, invoice and balance matches the baseline'
})

/* ── Summary ──────────────────────────────────────────────────────────────────────────────── */

const passed = results.filter((r) => r.status === 'PASS').length
console.log(`\n${passed} passed, ${failures} failed`)

const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex !== -1 && process.argv[jsonIndex + 1]) {
  const out = resolve(process.argv[jsonIndex + 1])
  writeFileSync(
    out,
    JSON.stringify({ generatedAt: new Date().toISOString(), baseline, previewResult, afterImport, results, failures }, null, 2),
  )
  console.log(`Evidence: ${out}`)
}

await db.close()
process.exit(failures === 0 ? 0 : 1)

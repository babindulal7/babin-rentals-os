// T9-01 review P2: a failed migration must abort the Booqable reconciliation before any report,
// CSV or pass status is written. Runs the real script against temporary fixtures; no real data is read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPT = process.env.RECONCILE_TEST_SCRIPT ?? join(HERE, 'reconcile-booqable-backup.mjs')
const PRELUDE = join(HERE, '..', 'supabase', 'pglite-prelude.sql')

// The tables the reconciliation queries. A broken migration that comes after these exist is the
// case the original script treated as success.
const OS_TABLES = `
create table public.products (id uuid primary key, asset_code text, name text, slug text, daily_rate numeric, tracking_mode text, status text, is_active boolean);
create table public.clients (id uuid primary key, client_code text, name text, phone text, email text, status text);
create table public.external_refs (id uuid primary key default gen_random_uuid(), provider text, entity text, external_id text, local_id uuid);
create table public.bookings (id uuid primary key, booking_no text, cancelled_at timestamptz, deposit_required numeric(14,2));
create table public.booking_lines (id uuid primary key default gen_random_uuid(), booking_id uuid, product_id uuid, bundle_id uuid, qty integer, rate numeric(14,2), line_total numeric(14,2), voided_at timestamptz, sort_order integer default 0);
create table public.invoices (id uuid primary key default gen_random_uuid(), booking_id uuid, status text default 'Issued', voided_at timestamptz, subtotal numeric(14,2), discount_amount numeric(14,2), taxable_amount numeric(14,2), vat_amount numeric(14,2), total_amount numeric(14,2), paid_amount numeric(14,2), outstanding_amount numeric(14,2));
create table public.security_deposits (id uuid primary key default gen_random_uuid(), booking_id uuid, required_amount numeric(14,2));
`

function fixture(migrations) {
  const root = mkdtempSync(join(tmpdir(), 'reconcile-repo-'))
  mkdirSync(join(root, 'supabase', 'migrations'), { recursive: true })
  mkdirSync(join(root, 'docs', 'verification'), { recursive: true })
  copyFileSync(PRELUDE, join(root, 'supabase', 'pglite-prelude.sql'))
  for (const [name, sql] of Object.entries(migrations)) {
    writeFileSync(join(root, 'supabase', 'migrations', name), sql)
  }
  const backup = mkdtempSync(join(tmpdir(), 'reconcile-backup-'))
  mkdirSync(join(backup, 'src', 'data', 'exports', 'raw'), { recursive: true })
  writeFileSync(join(backup, 'src', 'data', 'exports', 'raw', 'products.json'), '[]')
  writeFileSync(join(backup, 'src', 'data', 'exports', 'raw', 'customers.json'), '[]')
  return { root, backup }
}

function run({ root, backup }) {
  return spawnSync(process.execPath, [SCRIPT], {
    encoding: 'utf8',
    timeout: 120000,
    env: { ...process.env, RECONCILE_REPO_ROOT: root, RECONCILE_BACKUP_ROOT: backup },
  })
}

function cleanup({ root, backup }) {
  rmSync(root, { recursive: true, force: true })
  rmSync(backup, { recursive: true, force: true })
}

test('a failing migration after the OS tables exist aborts before any report or CSV is written', () => {
  const f = fixture({
    '0001_os_tables.sql': OS_TABLES,
    '0002_broken.sql': 'create table public.broken (;',
  })
  try {
    const result = run(f)
    assert.notEqual(result.status, 0, 'a failed migration must exit nonzero')
    assert.match(result.stderr, /MIGRATION FAILED: 0002_broken\.sql/)
    assert.match(result.stderr, /INVALID/)
    assert.deepEqual(readdirSync(join(f.root, 'docs', 'verification')), [], 'no report, CSV or pass status may be written')
  } finally {
    cleanup(f)
  }
})

test('missing OS tables after migrations abort before any report or CSV is written', () => {
  const f = fixture({ '0001_ok.sql': 'create table public.probe (id int);' })
  try {
    const result = run(f)
    assert.notEqual(result.status, 0, 'a reconciliation against missing tables must not pass')
    assert.deepEqual(readdirSync(join(f.root, 'docs', 'verification')), [], 'no report, CSV or pass status may be written')
  } finally {
    cleanup(f)
  }
})

// Bridge audit 2026-12-22 (RC-3): the report's verdict and exception counts must come from the run.
// Synthetic orders and products only; the order numbers are the 20 the script samples.
const SEED_CLIENT = `insert into public.clients (id, client_code, name, phone, email, status) values
  ('00000000-0000-0000-0000-00000000c001', 'C-SYN', 'Synthetic Client', '0000000000', 'synthetic@example.invalid', 'active');`
const SEED_PRODUCT = `insert into public.products (id, name, daily_rate, status, is_active) values
  ('00000000-0000-0000-0000-00000000a009', 'Synthetic Bag', 100, 'active', true);`

const SAMPLE = ['108', '119', '143', '168', '267', '278', '281', '300', '30', '39', '42', '46', '38', '40', '41', '55', '37', '50', '113', '117']

// One synthetic Booqable order in the shape of the raw orders.json export. Fields the export is not known to
// carry (taxable amount, order lines) are left out, as they are in the real file.
const bqOrder = (number, over = {}) => ({
  id: `bq-${number}`,
  number,
  status: 'reserved',
  starts_at: '2100-01-01T04:00:00Z',
  stops_at: '2100-01-04T04:00:00Z',
  price_as_decimal: '1000.00',
  discount_as_decimal: '0.00',
  tax_as_decimal: '130.00',
  deposit_as_decimal: '0.00',
  grand_total_with_tax_as_decimal: '1130.00',
  paid_in_cents: 0,
  to_be_paid_in_cents: 113000,
  ...over,
})

/** The same rentals in the OS. `over` changes the bill of one order, by number. */
function osBookings(over = {}) {
  return SAMPLE.map((number, i) => {
    const id = `00000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`
    const m = { subtotal: 1000, discount: 0, taxable: 1000, vat: 130, total: 1130, paid: 0, due: 1130, ...over[number] }
    return `insert into public.bookings (id, booking_no, deposit_required) values ('${id}', '${number}', 0);
      insert into public.external_refs (provider, entity, external_id, local_id) values ('booqable', 'booking', 'bq-${number}', '${id}');
      insert into public.booking_lines (booking_id, product_id, qty, rate, line_total) values ('${id}', '00000000-0000-0000-0000-00000000a009', 1, ${m.subtotal}, ${m.subtotal});
      insert into public.invoices (booking_id, subtotal, discount_amount, taxable_amount, vat_amount, total_amount, paid_amount, outstanding_amount)
        values ('${id}', ${m.subtotal}, ${m.discount}, ${m.taxable}, ${m.vat}, ${m.total}, ${m.paid}, ${m.due});`
  }).join('\n')
}

function reportOf(f) {
  return readFileSync(join(f.root, 'docs', 'verification', 'T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md'), 'utf8')
}

function runOrders(orders, osSql) {
  const f = fixture({ '0001_os_tables.sql': OS_TABLES, '0002_seed.sql': SEED_CLIENT + SEED_PRODUCT, '0003_bookings.sql': osSql })
  try {
    writeFileSync(join(f.backup, 'src', 'data', 'exports', 'raw', 'orders.json'), JSON.stringify(orders))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    return { report: reportOf(f), csv: readFileSync(join(f.root, 'docs', 'verification', 'booqable_migration_exceptions.csv'), 'utf8') }
  } finally {
    cleanup(f)
  }
}

// O-109: the report compared each Booqable order with itself and never read an OS booking, so it said
// VERIFIED while the OS held another price, discount, tax or total for the same order.
for (const [what, bill, label] of [
  ['item price', { subtotal: 900, taxable: 900, vat: 117, total: 1017, due: 1017 }, 'subtotal'],
  ['discount', { discount: 100, taxable: 900, vat: 117, total: 1017, due: 1017 }, 'discount'],
  ['tax', { vat: 0, total: 1000, due: 1000 }, 'tax'],
  ['grand total', { total: 1131, due: 1131 }, 'grand total'],
]) {
  test(`O-109: an OS booking whose ${what} differs from Booqable is never VERIFIED`, () => {
    const { report, csv } = runOrders(SAMPLE.map((n) => bqOrder(n)), osBookings({ 143: bill }))
    assert.doesNotMatch(report, /\*\*Test Verdict:\*\* VERIFIED/)
    assert.doesNotMatch(report, /parity VERIFIED/)
    assert.match(report, /\*\*Test Verdict:\*\* NOT VERIFIED/)
    assert.match(csv, new RegExp(`"order","#143","","${label} differs"`))
    assert.equal((csv.match(/"#119",.* differs"/g) ?? []).length, 0, 'an order that agrees has no difference row')
  })
}

test('O-109: orders that agree on every exported field are still NOT VERIFIED while fields are missing, and each is named', () => {
  const { report } = runOrders(SAMPLE.map((n) => bqOrder(n)), osBookings())
  assert.match(report, /\*\*Test Verdict:\*\* NOT VERIFIED/)
  assert.match(report, /0 orders differ/)
  assert.match(report, /Not compared: item lines/)
  assert.match(report, /Not compared: taxable amount/)
  assert.doesNotMatch(report, /Not compared: grand total/)
})

test('O-109: an order in one system only and a duplicate order number are listed, not dropped', () => {
  const { report } = runOrders([...SAMPLE.slice(1).map((n) => bqOrder(n)), bqOrder('9001'), bqOrder('119', { id: 'bq-other' })], osBookings())
  assert.match(report, /Only in Booqable: 1 \(#9001\)/)
  assert.match(report, /Only in Babin Rentals OS: 1 \(#108\)/)
  assert.match(report, /Duplicate: 1 \(#119\)/)
})

test('exception counts are counted, an unreadable price is flagged, and the rate wording follows the sign', () => {
  const f = fixture({
    '0001_os_tables.sql': OS_TABLES,
    '0002_seed.sql': `insert into public.products (id, name, daily_rate, status, is_active) values
      ('00000000-0000-0000-0000-00000000a001', 'Synthetic Lens A', 900, 'active', true),
      ('00000000-0000-0000-0000-00000000a002', 'Synthetic Lens B', 1500, 'active', true);` + SEED_CLIENT,
  })
  try {
    writeFileSync(join(f.backup, 'src', 'data', 'exports', 'raw', 'products.json'), JSON.stringify([
      { id: 'p1', name: 'Synthetic Lens A', base_price: '1000' },
      { id: 'p2', name: 'Synthetic Lens B', base_price: '1200' },
      { id: 'p3', name: 'Synthetic Cable', base_price: '0' },
      { id: 'p4', name: 'Synthetic Stand', base_price: 'n/a' },
    ]))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    const report = reportOf(f)
    assert.match(report, /Product Rate Discrepancies:\*\* 2 records/)
    assert.match(report, /Zero Base Price Products:\*\* 1 records/)
    assert.match(report, /Unreadable Base Price Products:\*\* 1 records/)
    assert.match(report, /Clients Missing Phone:\*\* 0 records/)
    assert.match(report, /Booqable rate is higher/)
    assert.match(report, /OS rate is higher/)
  } finally {
    cleanup(f)
  }
})

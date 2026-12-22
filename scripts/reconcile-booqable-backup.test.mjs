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
create table public.external_refs (id uuid primary key, provider text);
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

function syntheticOrders(badNumber) {
  return SAMPLE.map((number) => ({
    number,
    starts_at: '2100-01-01T04:00:00Z',
    stops_at: '2100-01-04T04:00:00Z',
    price_as_decimal: '1000.00',
    discount_as_decimal: '0.00',
    tax_as_decimal: '130.00',
    deposit_as_decimal: '0.00',
    grand_total_with_tax_as_decimal: number === badNumber ? '1200.00' : '1130.00',
  }))
}

function reportOf(f) {
  return readFileSync(join(f.root, 'docs', 'verification', 'T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md'), 'utf8')
}

test('one order that differs makes the verdict NOT VERIFIED (it used to say VERIFIED whenever orders were loaded)', () => {
  const f = fixture({ '0001_os_tables.sql': OS_TABLES, '0002_seed.sql': SEED_CLIENT + SEED_PRODUCT })
  try {
    writeFileSync(join(f.backup, 'src', 'data', 'exports', 'raw', 'orders.json'), JSON.stringify(syntheticOrders('143')))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    const report = reportOf(f)
    assert.match(report, /\*\*Test Verdict:\*\* NOT VERIFIED\. 1 of 20 orders differ/)
    assert.doesNotMatch(report, /\*\*Test Verdict:\*\* VERIFIED\./)
    assert.doesNotMatch(report, /\[x\] Multi-day & 3-day quote parity VERIFIED/)
  } finally {
    cleanup(f)
  }
})

test('twenty matching orders give VERIFIED', () => {
  const f = fixture({ '0001_os_tables.sql': OS_TABLES, '0002_seed.sql': SEED_CLIENT + SEED_PRODUCT })
  try {
    writeFileSync(join(f.backup, 'src', 'data', 'exports', 'raw', 'orders.json'), JSON.stringify(syntheticOrders(null)))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    assert.match(reportOf(f), /\*\*Test Verdict:\*\* VERIFIED\. All 20 orders match/)
  } finally {
    cleanup(f)
  }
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

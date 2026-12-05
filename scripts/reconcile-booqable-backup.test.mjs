// T9-01 review P2: a failed migration must abort the Booqable reconciliation before any report,
// CSV or pass status is written. Runs the real script against temporary fixtures; no real data is read.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
const SEEDED_OS_TABLES = OS_TABLES + `
insert into public.products (id, name, daily_rate) values
  ('00000000-0000-0000-0000-000000000001', 'Synthetic Light', 100),
  ('00000000-0000-0000-0000-000000000002', 'Synthetic Stand', 200);
insert into public.clients (id, name, email) values
  ('00000000-0000-0000-0000-000000000003', 'Synthetic Client', 'pilot@example.invalid');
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
  const raw = join(backup, 'src', 'data', 'exports', 'raw')
  writeFileSync(join(raw, 'products.json'), JSON.stringify([
    { id: 'synthetic-light', name: 'Synthetic Light', base_price: '100.00' },
    { id: 'synthetic-stand', name: 'Synthetic Stand', base_price: '250.00' },
    { id: 'synthetic-case', name: 'Synthetic Case', base_price: '0.00' },
  ]))
  writeFileSync(join(raw, 'customers.json'), JSON.stringify([
    { id: 'private-pilot-reference', name: 'Synthetic Client', email: 'pilot@example.invalid' },
  ]))
  return { root, backup, raw }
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

test('an empty source export aborts before rebuilding or writing approval evidence', () => {
  const f = fixture({ '0001_os_tables.sql': SEEDED_OS_TABLES })
  try {
    writeFileSync(join(f.raw, 'products.json'), '[]')
    const result = run(f)
    assert.equal(result.status, 3, result.stderr)
    assert.match(result.stderr, /requires nonempty product and client exports/)
    assert.doesNotMatch(result.stdout, /Spinning up PGlite/)
    assert.deepEqual(readdirSync(join(f.root, 'docs', 'verification')), [])
  } finally {
    cleanup(f)
  }
})

test('a differing historical order stays failed and measured counts match the synthetic export', () => {
  const f = fixture({ '0001_os_tables.sql': SEEDED_OS_TABLES })
  try {
    const sample = ['108', '119', '143', '168', '267', '278', '281', '300', '30', '39', '42', '46',
      '38', '40', '41', '55', '37', '50', '113', '117']
    const orders = sample.map((number, index) => ({
      number,
      starts_at: '2026-01-01T00:15:00Z',
      stops_at: '2026-01-04T00:15:00Z',
      price_as_decimal: '200.00',
      discount_as_decimal: '10.00',
      tax_as_decimal: '24.70',
      deposit_as_decimal: '100.00',
      grand_total_with_tax_as_decimal: index === 0 ? '214.71' : '214.70',
    }))
    writeFileSync(join(f.raw, 'orders.json'), JSON.stringify(orders))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    const verification = join(f.root, 'docs', 'verification')
    const report = readFileSync(join(verification, 'T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md'), 'utf8')
    const exceptions = readFileSync(join(verification, 'booqable_migration_exceptions.csv'), 'utf8')
    assert(report.includes('Historical order arithmetic verdict:** FAIL (19/20 orders matched).'))
    assert(report.includes('- [ ] Independent three-day quote parity pending'))
    assert(report.includes('| Products (base) | 3 | 1 | 1 at the same rate, 1 with a rate difference | 0 | 0 |'))
    assert(report.includes('| Clients | 1 | 0 | 1 identity matches | 0 | 0 |'))
    assert(report.includes('| Seasonal rulesets | — | — | Comparison pending | — | — |'))
    assert(report.includes('**Product Rate Discrepancies:** 1 records'))
    assert(report.includes('**Zero Base Price Products:** 1 records'))
    assert(report.includes('**Clients Missing Phone:** 1 records'))
    assert(report.includes('**Clients Missing Email:** 0 records'))
    assert(report.includes('(OS rate is lower)'))
    assert.equal(exceptions.trim().split('\n').length, 4, 'header plus three measured exceptions')
    for (const output of [report, exceptions]) {
      assert.doesNotMatch(output, /private-pilot-reference|Synthetic Client|pilot@example\.invalid/)
    }
  } finally {
    cleanup(f)
  }
})

test('ambiguous and duplicate identities remain unresolved without inflating matches or new rows', () => {
  const f = fixture({
    '0001_os_tables.sql': SEEDED_OS_TABLES + `
      insert into public.products (id, name, daily_rate) values
        ('00000000-0000-0000-0000-000000000004', 'Synthetic-Light', 100);
      insert into public.clients (id, name, email) values
        ('00000000-0000-0000-0000-000000000005', 'Another Private Name', 'different@example.invalid'),
        ('00000000-0000-0000-0000-000000000006', 'परीक्षण', 'nepali@example.invalid');
    `,
  })
  try {
    writeFileSync(join(f.raw, 'products.json'), JSON.stringify([
      { id: 'synthetic-one', name: 'Synthetic Light', base_price: '100.00' },
      { id: 'synthetic-two', name: 'Synthetic Stand', base_price: '200.00' },
      { id: 'synthetic-three', name: 'Synthetic Stand', base_price: '200.00' },
      { id: 'synthetic-four', name: 'Synthetic Case', base_price: '100.00' },
    ]))
    writeFileSync(join(f.raw, 'customers.json'), JSON.stringify([
      { id: 'private-cross-name', name: 'Synthetic Client', email: 'different@example.invalid' },
      { id: 'private-repeat-id', name: 'Unmatched Client One' },
      { id: 'private-repeat-id', name: 'Unmatched Client Two' },
      { id: 'private-nepali-id', name: 'परीक्षण' },
      { id: 'private-nepali-new-id', name: 'अर्को' },
    ]))
    const result = run(f)
    assert.equal(result.status, 0, result.stderr)
    const verification = join(f.root, 'docs', 'verification')
    const report = readFileSync(join(verification, 'T9-01_BOOQABLE_CATALOGUE_MATCH_REPORT_2026-11-23.md'), 'utf8')
    const exceptions = readFileSync(join(verification, 'booqable_migration_exceptions.csv'), 'utf8')
    assert(report.includes('| Products (base) | 4 | 1 | 0 at the same rate, 0 with a rate difference | 3 | 0 |'))
    assert(report.includes('| Clients | 5 | 1 | 1 identity matches | 3 | 0 |'))
    assert(report.includes('**Unresolved Identity Conflicts:** 6 records'))
    assert.equal(exceptions.split('\n').filter(line => line.includes('Unresolved Identity Conflict')).length, 6)
    assert.match(exceptions, /Multiple OS records match these identity fields/)
    assert.match(exceptions, /Multiple source rows may refer to the same OS record/)
    assert.match(exceptions, /Source external ID repeats in this export/)
    for (const output of [report, exceptions]) {
      assert.doesNotMatch(output, /private-cross-name|private-repeat-id|private-nepali|Another Private Name|different@example\.invalid|परीक्षण|अर्को/)
    }
  } finally {
    cleanup(f)
  }
})
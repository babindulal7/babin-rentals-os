#!/usr/bin/env node
/**
 * DS-02 — synthetic Booqable migration dry-run against a real Postgres.
 *
 * ## Why this exists
 *
 * `src/lib/booqableMigration.ts` is a read-only matcher: it never writes. That is the right
 * shape for the Migration Center, but it means a matcher test cannot prove the database will
 * refuse a duplicate import, survive a rerun, or keep historical balances distinct. Issue #546
 * DS-02 asks for exactly those proofs on synthetic data.
 *
 * This script builds a throwaway Postgres in-process (PGlite — no Docker, no network), applies
 * the whole migration chain, and then imports a synthetic Booqable snapshot into the two tables
 * that carry migration identity:
 *
 *   - `external_refs`      provider/entity/external_id uniqueness and rerun idempotency;
 *   - `external_invoices`  historical Booqable invoices and opening balances.
 *
 * It asserts the duplicate path raises a unique violation, that a rerun with the same keys
 * inserts nothing, and that the sum of unpaid historical invoices is the number printed.
 *
 * ## What this does NOT prove
 *
 * - It does not import payments into `payments`: the product has no Booqable payments importer.
 *   Payment arithmetic (allocations, reversals, outstanding, deposits as a liability) is proven
 *   by `npm run check:lifecycle` on the real schema; this script only stores historical Booqable
 *   invoices in `external_invoices`.
 * - It does not prove the matcher's hold logic; that is `src/lib/__tests__/booqableMigrationDryRun.test.ts`.
 * - It never touches a hosted database, a real export or a real client.
 *
 * ## Usage
 *
 *   npm run test:booqable-dry-run
 *   node scripts/booqable-dry-run.mjs --json <path>
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')

const results = []
let failures = 0

function pass(name, detail) {
  results.push({ name, status: 'PASS', detail })
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`)
}
function fail(name, error) {
  failures++
  results.push({ name, status: 'FAIL', detail: error.message })
  console.log(`  FAIL  ${name} — ${error.message}`)
}
async function check(name, fn) {
  try {
    const detail = await fn()
    pass(name, detail)
  } catch (error) {
    fail(name, error)
  }
}

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const q = (sql, params = []) => db.query(sql, params)
const one = async (sql, params = []) => {
  const { rows } = await q(sql, params)
  return rows[0] ? Object.values(rows[0])[0] : null
}

/** A unique violation is the pass condition, not an error to swallow. */
async function expectUniqueViolation(sql, params = []) {
  try {
    await q(sql, params)
  } catch (error) {
    const code = String(error?.code ?? '')
    if (code === '23505') return 'unique violation 23505'
    throw new Error(`expected 23505, got ${code || error.message}`)
  }
  throw new Error('the database accepted a duplicate that must be refused')
}

console.log('--- DS-02 synthetic Booqable dry-run ---')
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

/* ── DS-02.1 external refs: uniqueness and rerun ───────────────────────────────────────────── */

const LOCAL = {
  p1: '11111111-1111-4111-8111-111111111111',
  p2: '22222222-2222-4222-8222-222222222222',
  p3: '33333333-3333-4333-8333-333333333333',
  p4: '44444444-4444-4444-8444-444444444444',
  c1: '55555555-5555-4555-8555-555555555555',
  c2: '66666666-6666-4666-8666-666666666666',
  u1: '77777777-7777-4777-8777-777777777777',
  u2: '88888888-8888-4888-8888-888888888888',
  o1: '99999999-9999-4999-8999-999999999999',
}
const REFS = [
  ['product', 'p1', LOCAL.p1],
  ['product', 'p2', LOCAL.p2],
  ['bundle', 'p3', LOCAL.p3],
  ['product', 'p4', LOCAL.p4],
  ['client', 'c1', LOCAL.c1],
  ['client', 'c2', LOCAL.c2],
  ['unit', 'u1', LOCAL.u1],
  ['unit', 'u2', LOCAL.u2],
  ['booking', 'o1', LOCAL.o1],
]

for (const [entity, external, local] of REFS) {
  await q('insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)', [
    'booqable',
    entity,
    external,
    local,
  ])
}

await check('external_refs stores 9 distinct provider/entity/external keys', async () => {
  const count = Number(await one("select count(*) from external_refs where provider = 'booqable'"))
  if (count !== REFS.length) throw new Error(`expected ${REFS.length}, got ${count}`)
  return `${count} rows`
})

await check('a duplicate external_id is refused across the whole provider/entity key', async () => {
  const proof = await expectUniqueViolation(
    'insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)',
    ['booqable', 'product', 'p1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
  )
  return proof
})

await check('a second external_id cannot claim an already-mapped local record', async () => {
  const proof = await expectUniqueViolation(
    'insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)',
    ['booqable', 'product', 'p1-copy', LOCAL.p1],
  )
  return proof
})

await check('rerunning the same import inserts nothing and keeps 9 rows', async () => {
  for (const [entity, external, local] of REFS) {
    await q(
      `insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)
       on conflict (provider, entity, external_id) do nothing`,
      ['booqable', entity, external, local],
    )
  }
  const count = Number(await one("select count(*) from external_refs where provider = 'booqable'"))
  if (count !== REFS.length) throw new Error(`rerun changed the row count to ${count}`)
  return `${count} rows after a second identical import`
})

await check('the same local record can still be mapped once per different entity', async () => {
  await q('insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)', [
    'booqable',
    'client',
    'c1-shared-local',
    LOCAL.p1,
  ])
  const count = Number(
    await one("select count(*) from external_refs where provider = 'booqable' and local_id = $1", [LOCAL.p1]),
  )
  if (count !== 2) throw new Error(`expected product + client mappings on one local id, got ${count}`)
  return 'product and client mappings are scoped independently'
})

/* ── DS-02.2 historical Booqable invoices: uniqueness and opening balance ─────────────────── */

const INVOICES = [
  ['BQ-INV-1001', 5_000_00, 'paid'],
  ['BQ-INV-1002', 8_000_00, 'partially_paid'],
  ['BQ-INV-1003', 12_000_00, 'open'],
]

for (const [externalId, totalMinor, status] of INVOICES) {
  await q(
    `insert into external_invoices (external_id, document_type, number, issued_at, currency, total_minor, status, raw)
     values ($1, 'invoice', $2, '2024-01-15T06:00:00Z', 'NPR', $3, $4, '{}'::jsonb)`,
    [externalId, externalId.replace('BQ-', ''), totalMinor, status],
  )
}

await check('external_invoices stores 3 historical invoices', async () => {
  const count = Number(await one('select count(*) from external_invoices'))
  if (count !== INVOICES.length) throw new Error(`expected ${INVOICES.length}, got ${count}`)
  return `${count} rows`
})

await check('the unpaid historical balance is the sum of the two open invoices', async () => {
  const open = Number(
    await one("select coalesce(sum(total_minor), 0) from external_invoices where status <> 'paid'"),
  )
  if (open !== 20_000_00) throw new Error(`expected 2000000 paisa, got ${open}`)
  return 'Rs 20,000.00 open (Rs 5,000 paid excluded)'
})

await check('a duplicate historical invoice number is refused', async () => {
  const proof = await expectUniqueViolation(
    `insert into external_invoices (external_id, document_type, currency, total_minor, raw)
     values ('BQ-INV-1001', 'invoice', 'NPR', 100, '{}'::jsonb)`,
  )
  return proof
})

await check('rerunning the historical invoice import keeps 3 rows', async () => {
  for (const [externalId, totalMinor, status] of INVOICES) {
    await q(
      `insert into external_invoices (external_id, document_type, number, issued_at, currency, total_minor, status, raw)
       values ($1, 'invoice', $2, '2024-01-15T06:00:00Z', 'NPR', $3, $4, '{}'::jsonb)
       on conflict (external_id) do nothing`,
      [externalId, externalId.replace('BQ-', ''), totalMinor, status],
    )
  }
  const count = Number(await one('select count(*) from external_invoices'))
  if (count !== INVOICES.length) throw new Error(`rerun changed the row count to ${count}`)
  return `${count} rows after a second identical import`
})

await check('a corrected total updates one row instead of adding another', async () => {
  await q(
    `insert into external_invoices (external_id, document_type, currency, total_minor, status, raw)
     values ('BQ-INV-1003', 'invoice', 'NPR', 1250000, 'open', '{}'::jsonb)
     on conflict (external_id) do update set total_minor = excluded.total_minor, synced_at = now()`,
  )
  const row = await q("select count(*)::int as n, max(total_minor) as total from external_invoices where external_id = 'BQ-INV-1003'")
  const n = Number(row.rows[0].n)
  const total = Number(row.rows[0].total)
  if (n !== 1 || total !== 1_250_000) throw new Error(`expected 1 row at 1250000, got ${n} at ${total}`)
  return '1 row, total 1250000 paisa'
})

/* ── DS-02.3 the audit engine's operational gap, recorded, not hidden ─────────────────────── */

results.push({
  name: 'payments importer exists',
  status: 'NOT IMPLEMENTED',
  detail:
    'No Booqable payments importer is in the product. Payment arithmetic is proven by npm run check:lifecycle; historical invoices are stored in external_invoices.',
})
console.log('\n  NOTE  No Booqable payments importer exists; historical invoices are stored in external_invoices.')
console.log('        Payment arithmetic (allocation, reversal, outstanding, deposits) is proven by check:lifecycle.')

/* ── Summary ──────────────────────────────────────────────────────────────────────────────── */

const summary = {
  generatedAt: new Date().toISOString(),
  base: 'synthetic Booqable snapshot (no client data)',
  externalRefs: REFS.length,
  historicalInvoices: INVOICES.length,
  openHistoricalPaisa: 2_000_000,
  results,
  failures,
}
const passed = results.filter((r) => r.status === 'PASS').length
const notImplemented = results.filter((r) => r.status === 'NOT IMPLEMENTED').length
console.log(`\n${passed} passed, ${failures} failed, ${notImplemented} not implemented`)

const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex !== -1 && process.argv[jsonIndex + 1]) {
  const out = resolve(process.argv[jsonIndex + 1])
  writeFileSync(out, JSON.stringify(summary, null, 2))
  console.log(`Evidence: ${out}`)
}

await db.close()
process.exit(failures === 0 ? 0 : 1)

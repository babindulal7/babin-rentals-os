#!/usr/bin/env node
/**
 * DS-R03 — opening-receivable dry run.
 *
 * This is the human/CI entry point to `src/lib/migrationReconciliation.ts`. It
 * never imports a provider, never writes a database, and never rewrites a
 * historical price. It reads one sanitized or synthetic dataset, runs the same
 * engine the UI uses, and prints:
 *
 *   - blockers and review items by required defect class;
 *   - the opening receivable per booking and per client, in integer paisa;
 *   - deposits as a separate liability column;
 *   - a deterministic fingerprint of the exact input and result.
 *
 * ## Input
 *
 * `--input <file.json>` reads a dataset in `MigrationDataset` shape. The file
 * must be synthetic or sanitized: no real customer, payment or invoice data may
 * be committed to this repository. `--demo` runs the committed synthetic
 * fixture and is safe in CI.
 *
 * ## Usage
 *
 *   npm run reconcile:opening-balances -- --demo
 *   npm run reconcile:opening-balances -- --input ./opening-balances.json --as-of 2026-12-15T06:00:00+05:45
 *   npm run reconcile:opening-balances -- --demo --json .reconciliation-report.json
 *   npm run reconcile:opening-balances -- --demo --fail-on-blocker
 *
 * Exit codes: 0 report produced, 1 blockers with `--fail-on-blocker`, 2 bad
 * input/usage. A blocker does not fail by default because the owner needs the
 * report even when the data is dirty.
 */

import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEMO = join(ROOT, 'scripts', 'fixtures', 'opening-receivables-synthetic.json')

const args = process.argv.slice(2)
const option = (name) => {
  const index = args.indexOf(name)
  return index === -1 ? null : args[index + 1] ?? null
}
const flag = (name) => args.includes(name)

if (flag('--help') || flag('-h')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n/, ''))
  process.exit(0)
}

const inputPath = option('--input')
const useDemo = flag('--demo')
const asOf = option('--as-of')
const jsonPath = option('--json')
const failOnBlocker = flag('--fail-on-blocker')

if (!inputPath && !useDemo) {
  console.error('Usage: node scripts/reconcile-opening-receivables.mjs --demo | --input <dataset.json> [--as-of <ISO>] [--json <out>] [--fail-on-blocker]')
  process.exit(2)
}

const sourcePath = useDemo ? DEMO : resolve(inputPath)
let dataset
try {
  dataset = JSON.parse(readFileSync(sourcePath, 'utf8'))
} catch (error) {
  console.error(`Cannot read dataset ${sourcePath}: ${String(error.message).split('\n')[0]}`)
  process.exit(2)
}

const effectiveAsOf = asOf ?? dataset.asOf ?? new Date().toISOString()
if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(effectiveAsOf)) {
  console.error(`Invalid --as-of "${effectiveAsOf}": an ISO timestamp with Z or an offset is required.`)
  process.exit(2)
}

// The engine is TypeScript. Bundle it with the esbuild Vite already ships so
// there is exactly one implementation and no new dependency or runtime.
const tempDir = mkdtempSync(join(tmpdir(), 'babin-opening-receivables-'))
const bundlePath = join(tempDir, 'engine.mjs')
try {
  await build({
    entryPoints: [join(ROOT, 'src', 'lib', 'migrationReconciliation.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    outfile: bundlePath,
    logLevel: 'silent',
  })
} catch (error) {
  console.error(`Cannot bundle the reconciliation engine: ${String(error.message).split('\n')[0]}`)
  rmSync(tempDir, { recursive: true, force: true })
  process.exit(2)
}

let reconcileMigration
try {
  ;({ reconcileMigration } = await import(pathToFileURL(bundlePath).href))
} catch (error) {
  console.error(`Cannot load the reconciliation engine: ${String(error.message).split('\n')[0]}`)
  rmSync(tempDir, { recursive: true, force: true })
  process.exit(2)
}

let report
try {
  report = reconcileMigration(dataset, effectiveAsOf)
} catch (error) {
  console.error(`Reconciliation refused the dataset: ${String(error.message).split('\n')[0]}`)
  rmSync(tempDir, { recursive: true, force: true })
  process.exit(2)
} finally {
  try {
    rmSync(tempDir, { recursive: true, force: true })
  } catch {
    // Windows can hold the module file briefly; the temp directory is disposable.
  }
}

/* ── Presentation ────────────────────────────────────────────────────────── */

const npr = (paisa) => {
  const sign = paisa < 0 ? '−' : ''
  const abs = Math.abs(paisa)
  const rupeesPart = Math.floor(abs / 100)
  const paisePart = abs % 100
  return `${sign}Rs ${rupeesPart.toLocaleString('en-IN')}.${String(paisePart).padStart(2, '0')}`
}

const { summary, defects, openingReceivables } = report
const sourceLabel = relative(ROOT, sourcePath) || sourcePath

console.log('--- Booqable opening-receivable dry run ---')
console.log(`Input       ${sourceLabel}${useDemo ? ' (synthetic fixture)' : ''}`)
console.log(`As of       ${report.asOf}`)
console.log(`Fingerprint ${report.fingerprint}`)
console.log('')
console.log('Source rows')
console.log(`  equipment ${summary.equipment}, clients ${summary.clients}, stock ${summary.stockItems}, bookings ${summary.bookings}`)
console.log(`  invoices ${summary.invoices}, payments ${summary.payments}, credits ${summary.creditNotes}, deposits ${summary.deposits}, reservations ${summary.reservations}`)
console.log(`  mapped products ${summary.mappedProducts}, clients ${summary.mappedClients}, bookings ${summary.mappedBookings}`)
console.log('')

console.log(`Defects: ${summary.blockers} blocker(s), ${summary.reviews} review item(s)`)
for (const [name, count] of Object.entries(summary.byClass)) {
  if (count > 0) console.log(`  ${name.padEnd(24)} ${count}`)
}
if (defects.length > 0) {
  console.log('')
  console.log('First findings')
  for (const defect of defects.slice(0, 12)) {
    console.log(`  [${defect.severity}] ${defect.code} · ${defect.dataset}/${defect.row}: ${defect.detail}`)
  }
  if (defects.length > 12) console.log(`  … ${defects.length - 12} more in the JSON report`)
}
console.log('')

const totals = openingReceivables.totals
console.log('Opening receivables (integer paisa, exact)')
console.log(`  Invoice total      ${npr(totals.invoiceTotalPaisa)}  (${totals.invoiceTotalPaisa} paisa)`)
console.log(`  Paid               ${npr(totals.paidPaisa)}  (${totals.paidPaisa} paisa)`)
console.log(`  Refunded           ${npr(totals.refundedPaisa)}  (${totals.refundedPaisa} paisa)`)
console.log(`  Credit notes       ${npr(totals.creditPaisa)}  (${totals.creditPaisa} paisa)`)
console.log(`  OUTSTANDING        ${npr(totals.outstandingPaisa)}  (${totals.outstandingPaisa} paisa)`)
console.log(`  Overpaid (flagged) ${npr(totals.overpaidPaisa)}  (${totals.overpaidPaisa} paisa)`)
console.log('  Deposits — a liability, never netted against outstanding')
console.log(`    Required         ${npr(totals.depositRequiredPaisa)}  (${totals.depositRequiredPaisa} paisa)`)
console.log(`    Held             ${npr(totals.depositHeldPaisa)}  (${totals.depositHeldPaisa} paisa)`)
console.log(`    Refunded         ${npr(totals.depositRefundedPaisa)}  (${totals.depositRefundedPaisa} paisa)`)
console.log(`    Liability        ${npr(totals.depositLiabilityPaisa)}  (${totals.depositLiabilityPaisa} paisa)`)
console.log('')

if (openingReceivables.clients.length > 0) {
  console.log('Per client')
  for (const client of openingReceivables.clients) {
    console.log(`  ${client.clientExternalId}: ${client.bookingCount} booking(s), outstanding ${npr(client.outstandingPaisa)}, deposit liability ${npr(client.depositLiabilityPaisa)}`)
  }
  console.log('')
}

if (jsonPath) {
  const out = resolve(jsonPath)
  writeFileSync(out, JSON.stringify(report, null, 2))
  console.log(`Report written to ${out}`)
}

if (failOnBlocker && summary.blockers > 0) {
  console.error(`FAILED: ${summary.blockers} blocker(s) must be resolved before cutover.`)
  process.exit(1)
}

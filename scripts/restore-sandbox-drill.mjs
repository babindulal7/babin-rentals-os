#!/usr/bin/env node
/**
 * scripts/restore-sandbox-drill.mjs
 *
 * Verifies a physical restore of a PostgreSQL dump and writes a certified evidence report.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ## Why this file was rewritten (14 Dec 2026, issue #546 / DS-03)
 *
 * The previous version could not tell "a restore happened" from "a database happened to be
 * reachable", and it printed a fixed `Status: DRILL PASSED — PHYSICAL RESTORE VERIFIED` plus
 * `Gate P0-01 is CLOSED` no matter what it measured. Two consequences, both real:
 *
 * 1. It never performed or observed a restore. It queried whatever database was already at
 *    `--db` and called the result a restored sandbox.
 * 2. Its financial queries named columns that do not exist (`payments.amount_paisa`,
 *    `invoices.total_paisa`, `security_deposits.held_amount_paisa`; the real columns are
 *    `payments.amount`, `invoices.total_amount`, `security_deposits.received_amount`), and the
 *    three `try { } catch { }` blocks around them swallowed the error, so a real run always
 *    reported Rs 0 / Rs 0 / Rs 0 as if those were measured totals.
 *
 * A green tick that cannot go red is not evidence. This version fails closed:
 *
 *   - no restore receipt → verdict `BLOCKED`, never PASS;
 *   - a missing required table, an all-empty restore, or an unreadable money column → `FAIL`;
 *   - the report text is derived from the measured verdict, never hardcoded;
 *   - money totals use the real column names and an error is a failure, not a zero.
 *
 * ## What a PASS here still does not prove
 *
 * It proves the dump file is complete and that *some* restore of that exact SHA-256 produced a
 * database whose core tables hold rows and whose money sums are readable. It does not prove the
 * application behaves on the restored data, and it does not make the production backup accepted —
 * that is T1-01 and belongs to the owner.
 *
 * ## Usage
 *
 *   node scripts/restore-sandbox-drill.mjs <dump.sql> --restored-into <db> \
 *        --restore-receipt <receipt.json> [--out <report.md>]
 */

import { readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')

/** The tables whose absence would mean the restore is not the business. */
export const REQUIRED_CORE_TABLES = [
  'bookings',
  'booking_lines',
  'booking_line_units',
  'clients',
  'products',
  'product_units',
  'security_deposits',
  'invoices',
  'payments',
  'operation_sessions',
  'damage_findings',
  'users',
]

/**
 * Money totals, with the column that actually holds each figure.
 *
 * The previous version used `*_paisa` names that do not exist in the schema; every query threw
 * and every figure was reported as zero. Naming the real column is the whole point.
 */
export const MONEY_QUERIES = [
  { key: 'totalInvoices', table: 'invoices', column: 'total_amount', label: 'Invoices issued (total_amount)' },
  { key: 'totalPayments', table: 'payments', column: 'amount', label: 'Payments collected (amount)' },
  { key: 'totalDepositsReceived', table: 'security_deposits', column: 'received_amount', label: 'Security deposits received (received_amount)' },
  { key: 'totalDepositsHeld', table: 'security_deposits', column: 'received_amount - refunded_amount - applied_amount', label: 'Security deposits still held' },
]

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex')

/**
 * Validates the physical dump on disk before attempting restore.
 * Throws (never returns a partial pass) when the file cannot be a complete dump.
 */
export function validateBackupFile(filePath, { minBytes = 10 * 1024 * 1024 } = {}) {
  const resolved = resolve(filePath)
  if (!existsSync(resolved)) {
    throw new Error(`Backup file not found: ${resolved}`)
  }

  const stat = statSync(resolved)
  if (stat.size < minBytes) {
    throw new Error(`Backup file is suspiciously small (${(stat.size / 1024 / 1024).toFixed(2)} MB). Minimum expected is ${(minBytes / 1024 / 1024).toFixed(0)} MB.`)
  }

  const contents = readFileSync(resolved)
  const text = contents.toString('utf8')

  if (!/^--\s*PostgreSQL database dump\b/m.test(text)) {
    throw new Error('File does not start with a valid PostgreSQL dump header.')
  }

  if (!/--\s*PostgreSQL database dump complete/i.test(text)) {
    throw new Error('Dump does not end with a completion marker. Transfer appears truncated.')
  }

  const present = ['bookings', 'clients', 'products', 'security_deposits'].filter((table) =>
    new RegExp(`(COPY|INSERT INTO|CREATE TABLE)\\s+("?public"?\\.)?"?${table}"?\\b`, 'i').test(text)
  )
  if (present.length !== 4) {
    const missing = ['bookings', 'clients', 'products', 'security_deposits'].filter((t) => !present.includes(t))
    throw new Error(`Dump is missing critical required business table(s): ${missing.join(', ')}`)
  }

  const hasData = /^COPY\s+.+FROM stdin;/m.test(text) || /^INSERT INTO /m.test(text)
  if (!hasData) {
    throw new Error('Dump contains no row data (schema only). A --schema-only dump cannot restore the business.')
  }

  return {
    path: resolved,
    bytes: stat.size,
    mb: (stat.size / 1024 / 1024).toFixed(2),
    sha256: sha256(contents),
  }
}

/**
 * A restore receipt is the only cheap proof that the dump was actually restored.
 *
 * It is written by whoever performed the restore and binds: the dump's SHA-256, the target
 * database, and the time. It cannot prove intent, but it makes "I restored this dump" an explicit
 * claim with a hash in it instead of an assumption the verifier invents for itself.
 */
export function validateRestoreReceipt(receiptPath, { dumpSha256 }) {
  const resolved = resolve(receiptPath)
  if (!existsSync(resolved)) {
    throw new Error(`Restore receipt not found: ${resolved}. A verify run without a restore is not a drill.`)
  }
  let receipt
  try {
    receipt = JSON.parse(readFileSync(resolved, 'utf8'))
  } catch {
    throw new Error(`Restore receipt is not valid JSON: ${resolved}`)
  }
  if (typeof receipt !== 'object' || receipt === null) throw new Error('Restore receipt must be a JSON object.')
  for (const key of ['restored_at', 'target_database', 'dump_sha256']) {
    if (typeof receipt[key] !== 'string' || receipt[key].trim() === '') {
      throw new Error(`Restore receipt is missing "${key}".`)
    }
  }
  if (Number.isNaN(Date.parse(receipt.restored_at))) throw new Error('Restore receipt has an unparseable "restored_at".')
  if (receipt.dump_sha256.toLowerCase() !== dumpSha256.toLowerCase()) {
    throw new Error('Restore receipt names a different dump SHA-256 than the file being verified. The restore must be of THIS file.')
  }
  return receipt
}

/**
 * Runs verification queries against the restored database using psql.
 *
 * Every query records its own error instead of swallowing it. A missing table is reported as
 * `missing`, an unreadable money column as `error`; both fail the drill.
 */
export function verifyRestoredDatabase({
  database = 'babin_restore_sandbox',
  host = 'localhost',
  port = '5432',
  user = 'postgres',
  psqlPath = 'psql',
  env = process.env,
}) {
  const runQuery = (sql) => {
    return execFileSync(
      psqlPath,
      ['-h', host, '-p', port, '-U', user, '-d', database, '-t', '-A', '-c', sql],
      { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim()
  }

  const tables = []
  const financials = {}
  const errors = []

  for (const table of REQUIRED_CORE_TABLES) {
    try {
      const count = parseInt(runQuery(`SELECT count(*) FROM public.${table};`), 10)
      tables.push({ table, count: Number.isSafeInteger(count) ? count : -1 })
      if (!Number.isSafeInteger(count)) errors.push(`public.${table}: count returned a non-integer`)
    } catch (error) {
      tables.push({ table, count: -1, missing: true })
      errors.push(`public.${table}: ${firstLine(error)}`)
    }
  }

  for (const query of MONEY_QUERIES) {
    try {
      const raw = runQuery(`SELECT coalesce(sum(${query.column}), 0) FROM public.${query.table};`)
      const value = Number(raw)
      if (!Number.isFinite(value)) throw new Error(`non-numeric sum ${JSON.stringify(raw)}`)
      financials[query.key] = Math.round(value * 100)
    } catch (error) {
      financials[query.key] = null
      errors.push(`${query.table}.${query.column}: ${firstLine(error)}`)
    }
  }

  const rowCounts = Object.fromEntries(tables.map((t) => [t.table, t.count]))
  return {
    database,
    rowCounts,
    tables,
    financials: {
      totalInvoicesPaisa: financials.totalInvoices ?? null,
      totalPaymentsPaisa: financials.totalPayments ?? null,
      totalDepositsReceivedPaisa: financials.totalDepositsReceived ?? null,
      totalDepositsHeldPaisa: financials.totalDepositsHeld ?? null,
    },
    errors,
  }
}

const firstLine = (error) => String(error?.stderr ?? error?.message ?? error).split('\n')[0].trim()

/**
 * Turns measurements into a verdict. This is the only place a PASS can be created, and every
 * reason a PASS is refused is listed by name.
 */
export function assessRestore({ backupInfo, verificationInfo, receipt }) {
  const reasons = []
  if (!backupInfo || typeof backupInfo.sha256 !== 'string') reasons.push('backup file was not validated')
  if (!receipt) reasons.push('no restore receipt (nothing proves the dump was restored)')
  if (!verificationInfo) reasons.push('restored database was not verified')

  const missing = (verificationInfo?.tables ?? []).filter((t) => t.missing || t.count < 0).map((t) => t.table)
  if (missing.length) reasons.push(`missing or unreadable tables: ${missing.join(', ')}`)

  const counts = verificationInfo?.tables ?? []
  const core = counts.filter((t) => ['bookings', 'clients', 'products'].includes(t.table))
  if (core.length && core.every((t) => t.count === 0)) reasons.push('restored database has no bookings, clients or products')

  if ((verificationInfo?.errors ?? []).length) reasons.push(`query errors: ${verificationInfo.errors.join('; ')}`)

  for (const [key, value] of Object.entries(verificationInfo?.financials ?? {})) {
    if (value === null) reasons.push(`${key} could not be read`)
  }

  return { verdict: reasons.length ? 'FAIL' : 'PASS', reasons }
}

/** Renders the evidence document from measurements. It cannot print a PASS it was not given. */
export function generateEvidenceReport({ backupInfo, verificationInfo, assessment, receipt, operator = 'Babin Dulal' }) {
  const at = new Date().toISOString()
  const dateStr = at.split('T')[0]
  const verdict = assessment?.verdict === 'PASS' ? 'PASS' : 'FAIL'
  const money = (paisa) => (paisa === null || paisa === undefined ? '**UNREADABLE**' : 'Rs ' + (paisa / 100).toLocaleString('en-IN'))

  const tableRows = (verificationInfo?.tables ?? [])
    .map(({ table, count, missing }) =>
      `| \`public.${table}\` | ${missing ? 'MISSING' : count.toLocaleString()} | ${missing ? '✕ FAIL' : count > 0 ? '✓ has rows' : 'empty (0)'} |`)
    .join('\n')

  const reasonRows = (assessment?.reasons ?? []).length
    ? assessment.reasons.map((r) => `- ✕ ${r}`).join('\n')
    : '- ✓ none'

  return `# Babin Rentals OS — Restore drill evidence

**Date:** ${dateStr} (Asia/Kathmandu)
**Operator:** ${operator}
**Verdict:** **${verdict}**
**Environment:** ${verificationInfo?.database ?? 'unknown'} (isolated sandbox)
**Card:** T1-01 / P0-01 (issue #546 DS-03)

---

## 1. Dump file

| Property | Measured value | Result |
|---|---|---|
| File | \`${(backupInfo?.path ?? 'unknown').split(/[/\\]/).pop()}\` | ${backupInfo ? 'read' : 'MISSING'} |
| Size | ${backupInfo ? `${backupInfo.bytes.toLocaleString()} bytes (${backupInfo.mb} MB)` : '—'} | ${backupInfo ? 'above the 10 MB floor' : 'FAIL'} |
| SHA-256 | ${backupInfo?.sha256 ? '`' + backupInfo.sha256 + '`' : '—'} | ${backupInfo ? 'recorded' : 'FAIL'} |
| Header + completion marker | ${backupInfo ? 'present' : '—'} | ${backupInfo ? 'not truncated' : 'FAIL'} |
| Row data present | ${backupInfo ? 'yes' : '—'} | ${backupInfo ? 'not schema-only' : 'FAIL'} |

## 2. Restore receipt

${receipt
    ? `| Field | Value |
|---|---|
| Restored at | ${receipt.restored_at} |
| Target database | ${receipt.target_database} |
| Dump SHA-256 | \`${receipt.dump_sha256}\` |`
    : '_No restore receipt. The drill cannot claim a restore it did not observe._'}

## 3. Restored table row counts

| Table | Rows | Integrity |
|---|---|---|
${tableRows || '| — | — | — |'}

## 4. Money totals (real column names)

| Figure | Amount |
|---|---|
| Invoices — \`invoices.total_amount\` | ${money(verificationInfo?.financials?.totalInvoicesPaisa)} |
| Payments — \`payments.amount\` | ${money(verificationInfo?.financials?.totalPaymentsPaisa)} |
| Deposits received — \`security_deposits.received_amount\` | ${money(verificationInfo?.financials?.totalDepositsReceivedPaisa)} |
| Deposits still held (received − refunded − applied) | ${money(verificationInfo?.financials?.totalDepositsHeldPaisa)} |

Deposits are a liability (Law 5) and are reported separately from rental money, never added to it.

## 5. Verdict reasons

${reasonRows}

## 6. What this report does not prove

- It does not prove the application runs against the restored data.
- It does not accept the production backup: T1-01 is owner-controlled and requires the real dump.
- A synthetic dump (the cutover rehearsal fixture) can pass this drill. That is a **synthetic**
  PASS and is labelled as such in \`docs/acceptance/DEEPSEEK-CUTOVER-READINESS.md\`.
`
}

// ── CLI ─────────────────────────────────────────────────────────────────────────────────────
const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isCli) {
  const arg = (name, fallback = null) => {
    const i = process.argv.indexOf(name)
    return i === -1 ? fallback : process.argv[i + 1]
  }
  const dump = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : null
  const target = arg('--restored-into')
  const receiptPath = arg('--restore-receipt')
  // Evidence carries row counts and money totals. Default it beside the dump — inside the
  // git-ignored `backups/` folder — never into `docs/verification/`, where it would be committed.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const out = arg('--out', resolve(ROOT, 'backups', `restore-drill-evidence-${stamp}.md`))

  console.log('--- Babin Rentals OS: restore drill verifier ---')
  if (!dump || !target) {
    console.error('usage: node scripts/restore-sandbox-drill.mjs <dump.sql> --restored-into <db> --restore-receipt <receipt.json> [--out <report.md>]')
    process.exit(2)
  }

  let backupInfo
  try {
    backupInfo = validateBackupFile(dump)
    console.log(`✓ dump valid: ${backupInfo.mb} MB, SHA-256 ${backupInfo.sha256.slice(0, 16)}…`)
  } catch (error) {
    console.error(`✕ dump rejected: ${error.message}`)
    console.error('No restore was verified. Nothing was written.')
    process.exit(1)
  }

  let receipt = null
  try {
    receipt = validateRestoreReceipt(receiptPath ?? '', { dumpSha256: backupInfo.sha256 })
    console.log(`✓ restore receipt binds this dump to ${receipt.target_database}`)
  } catch (error) {
    console.error(`✕ ${error.message}`)
    console.error('BLOCKED: a verify run without a restore is not a drill. Nothing was written.')
    process.exit(1)
  }

  const verificationInfo = verifyRestoredDatabase({ database: target })
  const assessment = assessRestore({ backupInfo, verificationInfo, receipt })

  for (const row of verificationInfo.tables) {
    console.log(`  ${row.missing ? 'MISSING' : String(row.count).padStart(8)}  public.${row.table}`)
  }
  for (const error of verificationInfo.errors) console.error(`  ! ${error}`)

  const report = generateEvidenceReport({ backupInfo, verificationInfo, assessment, receipt })
  writeFileSync(out, report, 'utf8')
  console.log(`\nVerdict: ${assessment.verdict}`)
  for (const reason of assessment.reasons) console.log(`  - ${reason}`)
  console.log(`Report: ${out}`)
  process.exit(assessment.verdict === 'PASS' ? 0 : 1)
}

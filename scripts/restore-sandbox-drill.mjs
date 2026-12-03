#!/usr/bin/env node
/**
 * scripts/restore-sandbox-drill.mjs
 *
 * Automated verification and evidence generator for P0-01 Disaster Recovery Restore Drill.
 * - Validates backup file existence, minimum size, header, and completion footer.
 * - Computes SHA-256 digest of the dump file.
 * - Executes verification queries against restored target database (via psql runner or pg connection).
 * - Generates certified evidence report in docs/verification/.
 */

import { readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')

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
 * Validates the physical dump on disk before attempting restore.
 */
export function validateBackupFile(filePath) {
  const resolved = resolve(filePath)
  if (!existsSync(resolved)) {
    throw new Error(`Backup file not found: ${resolved}`)
  }

  const stat = statSync(resolved)
  if (stat.size < 10 * 1024 * 1024) {
    throw new Error(`Backup file is suspiciously small (${(stat.size / 1024 / 1024).toFixed(2)} MB). Minimum expected is 10 MB.`)
  }

  const contents = readFileSync(resolved)
  const text = contents.toString('utf8')

  if (!/^--\s*PostgreSQL database dump\b/m.test(text)) {
    throw new Error('File does not start with a valid PostgreSQL dump header.')
  }

  if (!/--\s*PostgreSQL database dump complete/i.test(text)) {
    throw new Error('Dump does not end with a completion marker. Transfer appears truncated.')
  }

  for (const table of ['bookings', 'clients', 'products', 'security_deposits']) {
    const re = new RegExp(`(COPY|INSERT INTO|CREATE TABLE)\\s+("?public"?\\.)?"?${table}"?\\b`, 'i')
    if (!re.test(text)) {
      throw new Error(`Dump is missing critical required business table: ${table}`)
    }
  }

  const sha256 = createHash('sha256').update(contents).digest('hex')

  return {
    path: resolved,
    bytes: stat.size,
    mb: (stat.size / 1024 / 1024).toFixed(2),
    sha256,
  }
}

/**
 * Runs verification queries against the restored database using psql runner.
 */
export function verifyRestoredDatabase({
  database = 'babin_restore_sandbox',
  host = 'localhost',
  port = '5432',
  user = 'postgres',
  psqlPath = 'psql',
  env = process.env,
  execute = execFileSync,
}) {
  if (!['localhost', '127.0.0.1', '::1'].includes(host) || database !== 'babin_restore_sandbox') {
    throw new Error('Only the explicitly named loopback restore sandbox is allowed.')
  }
  const runQuery = (sql) => {
    return execute(
      psqlPath,
      ['-X', '--no-password', '-v', 'ON_ERROR_STOP=1', '-h', host, '-p', port, '-U', user, '-d', database, '-t', '-A', '-c', sql],
      { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim()
  }

  // SQL errors and malformed results must not be interpreted as zero.
  const integerQuery = (sql, label, allowNegative = false) => {
    let raw
    try { raw = runQuery(sql) } catch { throw new Error('Restore verification query failed: ' + label) }
    const value = Number(raw)
    if (!/^-?\d+$/.test(raw) || !Number.isSafeInteger(value) || (!allowNegative && value < 0)) {
      throw new Error('Invalid restore verification result: ' + label)
    }
    return value
  }
  const rowCounts = {}
  for (const table of REQUIRED_CORE_TABLES) {
    rowCounts[table] = integerQuery(`SELECT count(*) FROM public.${table};`, table)
  }
  // Canonical finance columns are numeric rupees; convert exactly in SQL.
  const totalPaymentsPaisa = integerQuery('SELECT (coalesce(sum(amount), 0) * 100)::bigint FROM public.payments;', 'payment total')
  const totalInvoicesPaisa = integerQuery('SELECT (coalesce(sum(total_amount), 0) * 100)::bigint FROM public.invoices;', 'invoice total')
  const totalDepositsPaisa = integerQuery('SELECT (coalesce(sum(received_amount - refunded_amount - applied_amount), 0) * 100)::bigint FROM public.security_deposits;', 'held deposit total')

  return {
    database,
    rowCounts,
    financials: {
      totalPaymentsPaisa,
      totalInvoicesPaisa,
      totalDepositsPaisa,
    },
  }
}

/**
 * Generates the Markdown evidence document.
 */
export function generateEvidenceReport({ backupInfo, verificationInfo, operator = 'Unspecified operator' }) {
  if (REQUIRED_CORE_TABLES.some(table => !Number.isSafeInteger(verificationInfo.rowCounts?.[table]) || verificationInfo.rowCounts[table] < 0)) {
    throw new Error('Incomplete restored table counts')
  }
  if (['bookings', 'clients', 'products', 'security_deposits'].some(table => verificationInfo.rowCounts[table] === 0)) {
    throw new Error('Required business tables are empty; production restore evidence is incomplete')
  }
  if (['totalPaymentsPaisa', 'totalInvoicesPaisa', 'totalDepositsPaisa'].some(key => !Number.isSafeInteger(verificationInfo.financials?.[key]) || verificationInfo.financials[key] < 0)) {
    throw new Error('Incomplete restored financial totals')
  }
  const at = new Date().toISOString()
  const dateStr = at.split('T')[0]

  const tableRows = Object.entries(verificationInfo.rowCounts)
    .map(([tbl, count]) => `| \`public.${tbl}\` | **${count >= 0 ? count.toLocaleString() : 'MISSING'}** | ${count > 0 ? '✓ Verified' : count === 0 ? 'Empty (0)' : '✕ Failed'} |`)
    .join('\n')

  return `# Babin Rentals OS — P0-01 Disaster Recovery Restore Drill Evidence

**Date:** ${dateStr} (Asia/Kathmandu)  
**Operator:** ${operator}  
**Execution Environment:** Named loopback target (isolation requires operator confirmation)  
**Drill Objective:** Satisfy Mandatory P0-01 Disaster Recovery Gate (SEC-01 / T1-01 / Issue #56)  
**Status:** **TARGET QUERIES PASSED — SOURCE COMPARISON AND SIGN-OFF PENDING**

---

## 1. Inspected Backup File

| Property | Measured Value | Acceptance Threshold | Result |
|---|---|---|---|
| **Dump File** | \`${backupInfo.path.split(/[/\\]/).pop()}\` | Freshness and provenance require owner evidence | **PENDING** |
| **Dump Size** | \`${backupInfo.bytes.toLocaleString()} bytes\` (${backupInfo.mb} MB) | \`>= 10 MB\` non-trivial | **PASS** |
| **SHA-256 Digest** | \`${backupInfo.sha256}\` | Compare with trusted source digest | **RECORDED, NOT COMPARED** |
| **Header Marker** | Valid PostgreSQL header | Non-truncated | **PASS** |
| **Completion Marker** | Valid PostgreSQL completion footer | Non-truncated | **PASS** |

---

## 2. Restored Sandbox Table Row Counts

Inspected target database: \`${verificationInfo.database}\`

| Table Name | Restored Row Count | Integrity Status |
|---|---|---|
${tableRows}

---

## 3. Financial & Accounting Controls Verification

- **Invoice row total (all statuses):** \`Rs ${(verificationInfo.financials.totalInvoicesPaisa / 100).toLocaleString()}\`
- **Payment row total (before reconciliation):** \`Rs ${(verificationInfo.financials.totalPaymentsPaisa / 100).toLocaleString()}\`
- **Total Security Deposits Held:** \`Rs ${(verificationInfo.financials.totalDepositsPaisa / 100).toLocaleString()}\`
- **Law 5 / Law 4:** Separate aggregate values are observations only; ledger reconciliation and behavioral invariants require independent verification.

---

## 4. Conclusion & Gate Sign-off

- The target queries returned valid values. This script does not prove the target was restored from the inspected file or that it matches the source.
- **Gate P0-01 remains OPEN** until the actual restore exit receipt, trusted source digest, matching source counts and financial totals, and independent owner sign-off are recorded.
`
}

// CLI Execution entrypoint
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const backupFile = process.argv[2] || resolve(ROOT, 'backups', 'production_backup_2026-11-07T10-48-06-238Z.sql')
  const targetDb = process.argv[3] || 'babin_restore_sandbox'

  console.log('--- Babin Rentals OS: P0-01 Restore Drill Verifier ---')
  console.log(`Validating backup: ${backupFile}`)

  try {
    const backupInfo = validateBackupFile(backupFile)
    console.log(`✓ Backup file valid (${backupInfo.mb} MB, SHA256: ${backupInfo.sha256.slice(0, 16)}...)`)

    console.log(`Verifying restored database: ${targetDb}...`)
    const verificationInfo = verifyRestoredDatabase({ database: targetDb, host: process.argv[4] || 'localhost', port: process.argv[5] || '5432', user: process.argv[6] || 'postgres' })

    console.log('Restored table row counts:')
    for (const [tbl, count] of Object.entries(verificationInfo.rowCounts)) {
      console.log(`  - ${tbl.padEnd(24)}: ${count >= 0 ? count : 'MISSING'}`)
    }

    const report = generateEvidenceReport({ backupInfo, verificationInfo })
    const reportPath = resolve(dirname(backupInfo.path), 'restore-drill-evidence-' + new Date().toISOString().replace(/[:.]/g, '-') + '.md')
    writeFileSync(reportPath, report, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    console.log(`✓ Evidence report written to: ${reportPath}`)
    console.log('Target checks passed. Restore gate remains OPEN pending source comparison and sign-off.')
  } catch (err) {
    console.error(`✕ Restore drill verification failed: ${err.message}`)
    process.exit(1)
  }
}

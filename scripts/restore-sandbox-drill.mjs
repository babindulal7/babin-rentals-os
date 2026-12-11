#!/usr/bin/env node
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

export const REQUIRED_CORE_TABLES = [
  'bookings', 'booking_lines', 'booking_line_units', 'clients', 'products',
  'product_units', 'security_deposits', 'invoices', 'payments',
  'operation_sessions', 'damage_findings', 'users',
]

export function validateBackupFile(filePath) {
  const resolved = resolve(filePath)
  if (!existsSync(resolved)) throw new Error('Backup file not found.')
  const stat = statSync(resolved)
  if (!stat.isFile() || stat.size < 10 * 1024 * 1024) {
    throw new Error('Backup file is suspiciously small or is not a regular file. Minimum expected is 10 MB.')
  }

  const contents = readFileSync(resolved)
  const dump = contents.toString('utf8')
  if (!/^--[ \t]*PostgreSQL database dump[ \t]*\r?$/m.test(dump.slice(0, 512))) {
    throw new Error('File does not start with a valid PostgreSQL dump header.')
  }
  // Recent pg_dump versions put the matching \unrestrict command after the footer.
  if (!/^--[ \t]*PostgreSQL database dump complete[ \t]*\r?$(?:\r?\n(?:--[ \t]*|\\unrestrict [A-Za-z0-9]+)?)*\s*$/m.test(dump)) {
    throw new Error('Dump does not end with a completion marker. Transfer appears truncated.')
  }

  for (const table of ['bookings', 'clients', 'products', 'security_deposits']) {
    if (!new RegExp('(COPY|INSERT INTO|CREATE TABLE)\\s+("?public"?\\.)?"?' + table + '"?\\b', 'i').test(dump)) {
      throw new Error('Dump is missing critical required business table: ' + table)
    }
  }
  return {
    path: resolved, bytes: stat.size, mb: (stat.size / 1024 / 1024).toFixed(2),
    sha256: createHash('sha256').update(contents).digest('hex'),
  }
}

export function verifyRestoredDatabase({
  database, host, port, user, psqlPath = 'psql', execute = execFileSync,
}) {
  if (host !== '127.0.0.1' || !/^babin_restore_sandbox(?:_[a-z0-9_]{1,30})?$/.test(database)
    || !/^[0-9]{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535
    || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(user)) {
    throw new Error('Restore verification requires an explicitly named local sandbox, port and role.')
  }
  const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key) || /^PGPASSWORD$/i.test(key)))
  const runScalar = (label, sql, signed = false) => {
    let result
    try {
      result = execute(psqlPath, [
        '-X', '-w', '-h', host, '-p', port, '-U', user, '-d', database,
        '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql,
      ], { env: environment, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    } catch {
      throw new Error('Restore verification query failed: ' + label)
    }
    if (!(signed ? /^-?\d+$/ : /^\d+$/).test(result)) {
      throw new Error('Restore verification returned an invalid result: ' + label)
    }
    return result
  }

  const rowCounts = Object.fromEntries(REQUIRED_CORE_TABLES.map((table) =>
    [table, runScalar(table, 'select count(*) from public.' + table)]))
  for (const table of ['bookings', 'clients', 'products']) {
    if (rowCounts[table] === '0') throw new Error('Expected data is missing from restored ' + table + '.')
  }
  const totalPaymentsPaisa = runScalar('payment amount', 'select coalesce(sum(amount) * 100, 0)::numeric(30,0) from public.payments', true)
  const totalInvoicesPaisa = runScalar('invoice amount', 'select coalesce(sum(total_amount) * 100, 0)::numeric(30,0) from public.invoices', true)
  const totalDepositsPaisa = runScalar('held deposit amount', 'select coalesce(sum(received_amount - refunded_amount - applied_amount) * 100, 0)::numeric(30,0) from public.security_deposits', true)
  return { database, rowCounts, financials: { totalPaymentsPaisa, totalInvoicesPaisa, totalDepositsPaisa } }
}

export function generateEvidenceReport({ backupInfo, verificationInfo }) {
  return [
    '# Babin Rentals OS — Isolated restore observations',
    '',
    'Observed at ' + new Date().toISOString(),
    '',
    '- SHA-256: ' + backupInfo.sha256,
    '- Dump bytes: ' + backupInfo.bytes,
    '- Sandbox database: ' + verificationInfo.database,
    '',
    '| Table | Observed rows |',
    '| --- | ---: |',
    ...Object.entries(verificationInfo.rowCounts).map(([table, count]) => '| public.' + table + ' | ' + count + ' |'),
    '',
    '- Gross payment rows (paisa): ' + verificationInfo.financials.totalPaymentsPaisa,
    '- Gross invoice rows (paisa): ' + verificationInfo.financials.totalInvoicesPaisa,
    '- Held security deposits (paisa): ' + verificationInfo.financials.totalDepositsPaisa,
    '',
    'Compare these observations with the owner-approved source snapshot and confirm the restore target and off-device backup provenance before signing off T1-01. These queries do not certify accounting invariants or authorize release.',
    '',
  ].join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [mode, backupFile, expectedSha, database, host, port, user, reportFile] = process.argv.slice(2)
    if (!['validate', 'verify'].includes(mode) || !backupFile || !/^[0-9a-f]{64}$/i.test(expectedSha)) {
      throw new Error('Supply validate or verify, an explicit backup path and its independently recorded SHA-256.')
    }
    const backupInfo = validateBackupFile(backupFile)
    if (backupInfo.sha256 !== expectedSha.toLowerCase()) throw new Error('Backup SHA-256 does not match the recorded source digest.')
    if (mode === 'verify') {
      if (!reportFile) throw new Error('Supply an explicit private report path.')
      const verificationInfo = verifyRestoredDatabase({ database, host, port, user })
      writeFileSync(reportFile, generateEvidenceReport({ backupInfo, verificationInfo }), { flag: 'wx', mode: 0o600 })
      console.log('Verified restored queries. Compare the private report with the source snapshot.')
    } else {
      console.log('Validated dump SHA-256 and structure for ' + basename(backupFile) + '.')
    }
  } catch (error) {
    console.error(error.code ? 'Could not read the backup or write the private report.' : error.message)
    process.exitCode = 1
  }
}

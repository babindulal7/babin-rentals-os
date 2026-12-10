#!/usr/bin/env node
/** Owner-only local restore reconciliation. A match is evidence, not release approval. */
import { readFileSync, statSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname, basename, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
export const REQUIRED_CORE_TABLES = [
  'bookings', 'booking_lines', 'booking_line_units', 'clients', 'products',
  'product_units', 'security_deposits', 'invoices', 'payments',
  'operation_sessions', 'damage_findings', 'users',
]
// Canonical database columns store rupees, not paisa. Compare exact integer
// paisa strings to avoid floating-point conversion or lost large integers.
export const FINANCIAL_QUERIES = {
  totalPaymentsPaisa: 'SELECT (coalesce(sum(amount), 0) * 100)::numeric(40,0)::text FROM public.payments;',
  totalInvoicesPaisa: 'SELECT (coalesce(sum(total_amount), 0) * 100)::numeric(40,0)::text FROM public.invoices;',
  totalDepositsPaisa: 'SELECT (coalesce(sum(received_amount - refunded_amount - applied_amount), 0) * 100)::numeric(40,0)::text FROM public.security_deposits;',
}

export function validateBackupFile(filePath) {
  const path = resolve(filePath)
  if (!existsSync(path)) throw new Error('Backup file not found')
  const bytes = statSync(path).size
  if (bytes < 10 * 1024 * 1024) throw new Error('Backup file is suspiciously small')
  // Reuse the hardened validator; do not maintain a weaker parallel check.
  try {
    execFileSync(process.execPath, [resolve(HERE, 'check-dump.mjs'), path], {
      env: {}, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
    })
  } catch { throw new Error('Backup structural validation failed') }
  const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex')
  return { path, bytes, mb: (bytes / 1024 / 1024).toFixed(2), sha256 }
}

function integer(value, label, nonnegative = false) {
  if (typeof value !== 'string' || !/^(0|-?[1-9]\d*)$/.test(value) || (nonnegative && value.startsWith('-'))) {
    throw new Error('Missing or invalid integer evidence: ' + label)
  }
  return value
}

function validateMetrics(info) {
  for (const table of REQUIRED_CORE_TABLES) integer(info?.rowCounts?.[table], table, true)
  for (const key of Object.keys(FINANCIAL_QUERIES)) integer(info?.financials?.[key], key)
  for (const table of ['bookings', 'clients', 'products']) {
    if (info.rowCounts[table] === '0') throw new Error('Unexpected empty core table: ' + table)
  }
}

export function validateSourceEvidence(backupInfo, sourceEvidence) {
  if (!/^[a-f0-9]{64}$/.test(backupInfo?.sha256 || '') || sourceEvidence?.dumpSha256 !== backupInfo.sha256) {
    throw new Error('Source evidence missing or dump SHA-256 mismatch')
  }
  validateMetrics(sourceEvidence)
  return sourceEvidence
}

export function validateLocalTarget({ database, host, port, user }) {
  if (host !== '127.0.0.1' || typeof database !== 'string' || database.length > 63 || !/^babin_restore_sandbox(?:_[a-z0-9_]+)?$/.test(database) ||
      !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535 ||
      !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(user)) {
    throw new Error('Only an explicitly named local restore sandbox is permitted')
  }
}

export function verifyRestoredDatabase({ database = 'babin_restore_sandbox', host = '127.0.0.1',
  port = '5432', user = 'postgres', psqlPath = 'psql', env = process.env, execute = execFileSync } = {}) {
  validateLocalTarget({ database, host, port, user })
  const localEnv = Object.fromEntries(Object.entries(env).filter(([key]) => !/^PG/i.test(key)))
  delete localEnv.SUPABASE_DB_URL
  if (env.PGPASSWORD) localEnv.PGPASSWORD = env.PGPASSWORD
  localEnv.PGCONNECT_TIMEOUT = '5'
  localEnv.PGOPTIONS = '-c default_transaction_read_only=on'
  // A single statement sees one PostgreSQL MVCC snapshot. Separate psql
  // invocations could otherwise compare counts and sums from different states.
  const counts = REQUIRED_CORE_TABLES.map(t => "'" + t + "', (SELECT count(*)::text FROM public." + t + ")").join(', ')
  const totals = Object.entries(FINANCIAL_QUERIES).map(([key, sql]) => "'" + key + "', (" + sql.replace(/;$/, '') + ")").join(', ')
  const sql = "SELECT json_build_object('rowCounts', json_build_object(" + counts + "), 'financials', json_build_object(" + totals + "));"
  let output
  try {
    output = execute(psqlPath, ['-X', '-w', '-v', 'ON_ERROR_STOP=1', '-h', host, '-p', port,
      '-U', user, '-d', database, '-t', '-A', '-c', sql], {
      env: localEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000,
    })
  } catch { throw new Error('Restore snapshot query failed') }
  let metrics
  try { metrics = JSON.parse(output) } catch { throw new Error('Invalid restore snapshot response') }
  const result = { database, rowCounts: metrics?.rowCounts, financials: metrics?.financials }
  validateMetrics(result)
  return result
}

export function generateEvidenceReport({ backupInfo, sourceEvidence, verificationInfo }) {
  validateSourceEvidence(backupInfo, sourceEvidence)
  validateMetrics(verificationInfo)
  const rows = []
  for (const table of REQUIRED_CORE_TABLES) {
    if (verificationInfo.rowCounts[table] !== sourceEvidence.rowCounts[table]) throw new Error('Restore count mismatch: ' + table)
    rows.push('| ' + table + ' | ' + sourceEvidence.rowCounts[table] + ' | ' + verificationInfo.rowCounts[table] + ' |')
  }
  for (const key of Object.keys(FINANCIAL_QUERIES)) {
    if (verificationInfo.financials[key] !== sourceEvidence.financials[key]) throw new Error('Restore financial mismatch: ' + key)
    rows.push('| ' + key + ' | ' + sourceEvidence.financials[key] + ' | ' + verificationInfo.financials[key] + ' |')
  }
  return ['# P0-01 Restore Reconciliation Evidence', '',
    '**Status: COUNTS AND TOTALS MATCH — OWNER ACCEPTANCE PENDING**', '',
    'Dump SHA-256: ' + backupInfo.sha256, 'Sandbox: ' + verificationInfo.database,
    'Generated: ' + new Date().toISOString(), '', '| Metric | Source | Restored |', '|---|---:|---:|', ...rows, '',
    'This checks aggregate reconciliation only. It does not prove snapshot provenance, every row, immutability, permission enforcement or successful physical restore execution.',
    'Owner must verify source manifest provenance, clean restore exit, sandbox isolation, and remaining recovery/security checks before closing P0-01. Do not commit private totals.', ''].join('\n')
}

// Resolve parent symlinks/junctions before checking the repository boundary.
// Exclusive creation remains mandatory even after this preflight.
export function privateReportPath(file, repositoryRoot = ROOT) {
  const absolute = resolve(file)
  const target = resolve(realpathSync(dirname(absolute)), basename(absolute))
  const rel = relative(realpathSync(repositoryRoot), target)
  if (rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))) {
    throw new Error('Private restore report must be outside the repository')
  }
  if (existsSync(target)) throw new Error('Report path already exists; choose a new private path')
  return target
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  try {
    const [backupFile, database, sourceFile, reportFile, port = '5432', user = 'postgres', mode] = process.argv.slice(2)
    if (!backupFile || !database || !sourceFile || !reportFile || (mode && mode !== '--preflight')) throw new Error('Explicit backup, sandbox, source manifest and private report path required')
    validateLocalTarget({ database, host: '127.0.0.1', port, user })
    const backupInfo = validateBackupFile(backupFile)
    let source
    try { source = JSON.parse(readFileSync(sourceFile, 'utf8')) } catch { throw new Error('Cannot read valid private source manifest JSON') }
    const sourceEvidence = validateSourceEvidence(backupInfo, source)
    const privatePath = privateReportPath(reportFile)
    if (mode === '--preflight') {
      console.log('Source evidence preflight passed; restore not executed or certified.')
    } else {
      const verificationInfo = verifyRestoredDatabase({ database, port, user })
      const report = generateEvidenceReport({ backupInfo, sourceEvidence, verificationInfo })
      writeFileSync(privatePath, report, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
      console.log('Reconciliation matches; P0-01 owner acceptance remains pending.')
    }
  } catch (error) {
    console.error('Restore verification failed; P0-01 remains open: ' + error.message)
    process.exitCode = 1
  }
}

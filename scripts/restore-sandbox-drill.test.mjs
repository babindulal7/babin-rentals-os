import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  validateBackupFile,
  generateEvidenceReport,
  verifyRestoredDatabase,
  REQUIRED_CORE_TABLES,
} from './restore-sandbox-drill.mjs'

test('restore-sandbox-drill: validateBackupFile rejects missing file', () => {
  assert.throws(
    () => validateBackupFile('non_existent_file.sql'),
    /Backup file not found/
  )
})

test('restore-sandbox-drill: validateBackupFile rejects small files (< 10 MB)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-test-'))
  const file = join(dir, 'tiny.sql')
  writeFileSync(file, 'SELECT 1;\n')
  assert.throws(
    () => validateBackupFile(file),
    /Backup file is suspiciously small/
  )
})

test('restore-sandbox-drill: validateBackupFile rejects files without header or completion marker', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-test-'))
  const file = join(dir, 'truncated.sql')
  // 10MB + 1KB of junk
  const buf = Buffer.alloc(10 * 1024 * 1024 + 1024, 65)
  writeFileSync(file, buf)

  assert.throws(
    () => validateBackupFile(file),
    /File does not start with a valid PostgreSQL dump header/
  )

  const withHeader = Buffer.concat([
    Buffer.from('-- PostgreSQL database dump\n'),
    buf,
  ])
  writeFileSync(file, withHeader)

  assert.throws(
    () => validateBackupFile(file),
    /Dump does not end with a completion marker/
  )
})

test('restore-sandbox-drill: validateBackupFile succeeds on valid synthetic 10MB dump with required tables', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-test-'))
  const file = join(dir, 'valid.sql')

  const header = '-- PostgreSQL database dump\n'
  const tables = `
CREATE TABLE public.bookings (id uuid);
CREATE TABLE public.clients (id uuid);
CREATE TABLE public.products (id uuid);
CREATE TABLE public.security_deposits (id uuid);
`
  const filler = Buffer.alloc(10 * 1024 * 1024, 32) // 10 MB spaces
  const footer = '\n-- PostgreSQL database dump complete\n'

  const content = Buffer.concat([
    Buffer.from(header + tables),
    filler,
    Buffer.from(footer),
  ])
  writeFileSync(file, content)

  const info = validateBackupFile(file)
  assert.equal(info.bytes, content.length)
  assert.equal(info.sha256.length, 64)
  assert.match(info.mb, /^\d+\.\d{2}$/)
})

test('restore-sandbox-drill: generateEvidenceReport produces compliant markdown', () => {
  const report = generateEvidenceReport({
    backupInfo: {
      path: 'backups/production_backup_test.sql',
      bytes: 23497610,
      mb: '22.41',
      sha256: '70d180d6dcac387bef4f7ede7276affdb806cb92d20a81bc3719f47890d276f7',
    },
    verificationInfo: {
      database: 'babin_restore_sandbox',
      rowCounts: {
        ...Object.fromEntries(REQUIRED_CORE_TABLES.map(table => [table, 1])),
        bookings: 246,
        clients: 40,
        products: 70,
        security_deposits: 18,
        invoices: 312,
        payments: 450,
      },
      financials: {
        totalPaymentsPaisa: 845000000,
        totalInvoicesPaisa: 910000000,
        totalDepositsPaisa: 125000000,
      },
    },
  })

  assert.ok(report.includes('Babin Rentals OS — P0-01 Disaster Recovery Restore Drill Evidence'))
  assert.ok(report.includes('TARGET QUERIES PASSED'))
  assert.ok(report.includes('Gate P0-01 remains OPEN'))
  assert.ok(!report.includes('Gate P0-01 is CLOSED'))
  assert.ok(report.includes('`public.bookings` | **246**'))
})


test('restore verification rejects remote or non-sandbox targets before executing', () => {
  const execute = () => { assert.fail('Must not execute') }
  assert.throws(() => verifyRestoredDatabase({ host: 'example.test', execute }), /loopback restore sandbox/)
  assert.throws(() => verifyRestoredDatabase({ database: 'postgres', execute }), /loopback restore sandbox/)
})
test('missing table and failed financial query cannot become a passing result', () => {
  assert.throws(() => verifyRestoredDatabase({ execute: () => { throw Error('simulated SQL error') } }), /query failed: bookings/)
  assert.throws(() => verifyRestoredDatabase({ execute: (_, args) => {
    if (args.at(-1).includes('sum(amount)')) throw Error('simulated SQL error')
    return '1'
  } }), /query failed: payment total/)
})
test('canonical money columns return exact integer paisa and reject malformed totals', () => {
  const queries = []
  const execute = (_, args) => {
    assert.ok(args.includes('ON_ERROR_STOP=1'))
    const sql = args.at(-1)
    queries.push(sql)
    return sql.includes('sum(') ? '12345' : '1'
  }
  const result = verifyRestoredDatabase({ execute })
  assert.equal(result.financials.totalPaymentsPaisa, 12345)
  assert.equal(result.financials.totalInvoicesPaisa, 12345)
  assert.equal(result.financials.totalDepositsPaisa, 12345)
  assert.ok(queries.some(q => q.includes('sum(total_amount)')))
  assert.ok(queries.some(q => q.includes('received_amount - refunded_amount - applied_amount')))
  assert.throws(() => verifyRestoredDatabase({ execute: () => 'NaN' }), /Invalid restore verification result/)
})
test('incomplete evidence refuses to emit a passing report', () => {
  assert.throws(() => generateEvidenceReport({ backupInfo: {}, verificationInfo: { rowCounts: {} } }), /Incomplete restored table counts/)
  const rowCounts = Object.fromEntries(REQUIRED_CORE_TABLES.map(table => [table, 0]))
  assert.throws(() => generateEvidenceReport({ backupInfo: {}, verificationInfo: { rowCounts } }), /Required business tables are empty/)
})

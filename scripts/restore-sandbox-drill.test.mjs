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

test('restore verification uses the requested sandbox and canonical finance columns', () => {
  const connection = { host: '127.0.0.1', port: '55432', user: 'postgres', database: 'babin_restore_sandbox_fixture' }
  const sql = []
  const verification = verifyRestoredDatabase({ ...connection, execute(_command, args, { env }) {
    assert.equal(Object.keys(env).some(key => /^PG/i.test(key) && !/^PGPASSWORD$/i.test(key)), false)
    assert.deepEqual(args.slice(0, 10), ['-X', '-w', '-h', connection.host, '-p', connection.port, '-U', connection.user, '-d', connection.database])
    sql.push(args.at(-1))
    return args.at(-1).includes('sum(') ? '12345' : '1'
  } })
  assert.equal(Object.keys(verification.rowCounts).length, REQUIRED_CORE_TABLES.length)
  assert.match(sql.at(-3), /sum\(amount\)/)
  assert.match(sql.at(-2), /sum\(total_amount\)/)
  assert.match(sql.at(-1), /sum\(received_amount - refunded_amount - applied_amount\)/)
  assert.equal(verification.financials.totalDepositsPaisa, '12345')
})

test('restore verification fails closed for unsafe targets, missing tables and failed financial queries', () => {
  const connection = { host: '127.0.0.1', port: '55432', user: 'postgres', database: 'babin_restore_sandbox' }
  const execute = (_command, args) => {
    if (args.at(-1).includes('public.payments') && args.at(-1).includes('sum(')) throw new Error('private value')
    return '1'
  }
  assert.throws(() => verifyRestoredDatabase({ ...connection, host: 'other-db', execute }), /explicitly named local sandbox/)
  assert.throws(() => verifyRestoredDatabase({ ...connection, execute() { throw new Error('private value') } }), { message: 'Restore verification query failed: bookings' })
  assert.throws(() => verifyRestoredDatabase({ ...connection, execute() { return '0' } }), /Expected data is missing/)
  assert.throws(() => verifyRestoredDatabase({ ...connection, execute }), { message: 'Restore verification query failed: payment amount' })
})

test('restore report records observations without claiming release or accounting acceptance', () => {
  const report = generateEvidenceReport({
    backupInfo: { bytes: 23_497_610, sha256: 'synthetic-fixture-digest' },
    verificationInfo: {
      database: 'babin_restore_sandbox',
      rowCounts: { bookings: '246' },
      financials: { totalPaymentsPaisa: '30000', totalInvoicesPaisa: '50000', totalDepositsPaisa: '10000' },
    },
  })
  assert.match(report, /public\.bookings \| 246/)
  assert.match(report, /Held security deposits \(paisa\): 10000/)
  assert.match(report, /owner-approved source snapshot/)
  assert.doesNotMatch(report, /DRILL PASSED|Gate P0-01 is CLOSED/)
})

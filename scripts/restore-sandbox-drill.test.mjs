import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import {
  validateBackupFile,
  validateRestoreReceipt,
  assessRestore,
  generateEvidenceReport,
  MONEY_QUERIES,
  REQUIRED_CORE_TABLES,
} from './restore-sandbox-drill.mjs'

const sha256 = (b) => createHash('sha256').update(b).digest('hex')

function syntheticDump({ withTables = ['bookings', 'clients', 'products', 'security_deposits'], data = true } = {}) {
  const header = '-- PostgreSQL database dump\n'
  const tables = withTables.map((t) => `CREATE TABLE public.${t} (id uuid);\n`).join('')
  const rows = data ? 'COPY public.bookings (id) FROM stdin;\n1\n\\.\n' : ''
  const filler = Buffer.alloc(10 * 1024 * 1024, 32)
  const footer = '\n-- PostgreSQL database dump complete\n'
  return Buffer.concat([Buffer.from(header + tables + rows), filler, Buffer.from(footer)])
}

function writeDump(content) {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-test-'))
  const file = join(dir, 'dump.sql')
  writeFileSync(file, content)
  return file
}

function receiptFor(sha, overrides = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-receipt-'))
  const file = join(dir, 'receipt.json')
  writeFileSync(file, JSON.stringify({
    restored_at: '2026-12-14T06:00:00Z',
    target_database: 'babin_restore_sandbox',
    dump_sha256: sha,
    ...overrides,
  }))
  return file
}

const cleanVerification = () => ({
  database: 'babin_restore_sandbox',
  rowCounts: { bookings: 12, clients: 4, products: 7 },
  tables: REQUIRED_CORE_TABLES.map((table) => ({ table, count: table === 'bookings' ? 12 : 4 })),
  financials: {
    totalInvoicesPaisa: 100000,
    totalPaymentsPaisa: 90000,
    totalDepositsReceivedPaisa: 25000,
    totalDepositsHeldPaisa: 20000,
  },
  errors: [],
})

test('validateBackupFile rejects a missing file', () => {
  assert.throws(() => validateBackupFile('non_existent_file.sql'), /not found/i)
})

test('validateBackupFile rejects a file below the size floor', () => {
  const file = writeDump(Buffer.from('SELECT 1;\n'))
  assert.throws(() => validateBackupFile(file), /suspiciously small/i)
})

test('validateBackupFile rejects a missing header and a truncated tail', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-restore-test-'))
  const junk = join(dir, 'junk.sql')
  writeFileSync(junk, Buffer.alloc(10 * 1024 * 1024 + 1024, 65))
  assert.throws(() => validateBackupFile(junk), /valid PostgreSQL dump header/i)

  const truncated = join(dir, 'truncated.sql')
  writeFileSync(truncated, Buffer.concat([Buffer.from('-- PostgreSQL database dump\n'), Buffer.alloc(10 * 1024 * 1024 + 1024, 65)]))
  assert.throws(() => validateBackupFile(truncated), /completion marker/i)
})

test('validateBackupFile rejects a schema-only dump and a dump missing a core table', () => {
  assert.throws(() => validateBackupFile(writeDump(syntheticDump({ data: false }))), /no row data/i)
  assert.throws(
    () => validateBackupFile(writeDump(syntheticDump({ withTables: ['bookings', 'clients', 'products'] }))),
    /missing critical required business table\(s\): security_deposits/i
  )
})

test('validateBackupFile returns the measured size and SHA-256', () => {
  const content = syntheticDump()
  const info = validateBackupFile(writeDump(content))
  assert.equal(info.bytes, content.length)
  assert.equal(info.sha256, sha256(content))
  assert.match(info.mb, /^\d+\.\d{2}$/)
})

test('a verify run with no restore receipt is BLOCKED, never PASS', () => {
  const content = syntheticDump()
  const info = validateBackupFile(writeDump(content))
  const assessment = assessRestore({ backupInfo: info, verificationInfo: cleanVerification(), receipt: null })
  assert.equal(assessment.verdict, 'FAIL')
  assert.match(assessment.reasons.join(' | '), /no restore receipt/i)
})

test('a receipt naming a different dump is refused', () => {
  const content = syntheticDump()
  const info = validateBackupFile(writeDump(content))
  assert.throws(
    () => validateRestoreReceipt(receiptFor('0'.repeat(64)), { dumpSha256: info.sha256 }),
    /different dump SHA-256/i
  )
})

test('a receipt missing a required field is refused', () => {
  const content = syntheticDump()
  const info = validateBackupFile(writeDump(content))
  assert.throws(() => validateRestoreReceipt(receiptFor(info.sha256, { target_database: '' }), { dumpSha256: info.sha256 }), /target_database/)
})

test('a matching receipt is accepted', () => {
  const content = syntheticDump()
  const info = validateBackupFile(writeDump(content))
  const receipt = validateRestoreReceipt(receiptFor(info.sha256), { dumpSha256: info.sha256 })
  assert.equal(receipt.target_database, 'babin_restore_sandbox')
})

test('a reconstructed measure passes only when every measured thing passed', () => {
  const content = syntheticDump()
  const backupInfo = validateBackupFile(writeDump(content))
  const receipt = validateRestoreReceipt(receiptFor(backupInfo.sha256), { dumpSha256: backupInfo.sha256 })
  const assessment = assessRestore({ backupInfo, verificationInfo: cleanVerification(), receipt })
  assert.equal(assessment.verdict, 'PASS', assessment.reasons.join(' | '))
  assert.deepEqual(assessment.reasons, [])
})

test('a missing table, an empty restore or an unreadable money column each fail the drill', () => {
  const content = syntheticDump()
  const backupInfo = validateBackupFile(writeDump(content))
  const receipt = validateRestoreReceipt(receiptFor(backupInfo.sha256), { dumpSha256: backupInfo.sha256 })

  const missing = cleanVerification()
  missing.tables = missing.tables.filter((t) => t.table !== 'invoices')
  missing.tables.push({ table: 'invoices', count: -1, missing: true })
  missing.errors = ['public.invoices: relation does not exist']
  assert.equal(assessRestore({ backupInfo, verificationInfo: missing, receipt }).verdict, 'FAIL')

  const empty = cleanVerification()
  empty.tables = empty.tables.map((t) => ({ ...t, count: 0 }))
  assert.equal(assessRestore({ backupInfo, verificationInfo: empty, receipt }).verdict, 'FAIL')

  const unreadable = cleanVerification()
  unreadable.financials.totalPaymentsPaisa = null
  unreadable.errors = ['payments.amount: column does not exist']
  assert.equal(assessRestore({ backupInfo, verificationInfo: unreadable, receipt }).verdict, 'FAIL')
})

test('the report never claims a passing drill it was not given', () => {
  const content = syntheticDump()
  const backupInfo = validateBackupFile(writeDump(content))
  const verificationInfo = cleanVerification()

  const failed = generateEvidenceReport({
    backupInfo,
    verificationInfo,
    receipt: null,
    assessment: assessRestore({ backupInfo, verificationInfo, receipt: null }),
  })
  assert.match(failed, /\*\*Verdict:\*\* \*\*FAIL\*\*/)
  assert.doesNotMatch(failed, /DRILL PASSED/i)
  assert.doesNotMatch(failed, /Gate P0-01 is CLOSED/i)

  const receipt = validateRestoreReceipt(receiptFor(backupInfo.sha256), { dumpSha256: backupInfo.sha256 })
  const passed = generateEvidenceReport({
    backupInfo,
    verificationInfo,
    receipt,
    assessment: assessRestore({ backupInfo, verificationInfo, receipt }),
  })
  assert.match(passed, /\*\*Verdict:\*\* \*\*PASS\*\*/)
  assert.match(passed, /`public\.bookings`/)
})

test('money totals are read from the real schema columns, not invented *_paisa names', () => {
  const columns = MONEY_QUERIES.map((q) => `${q.table}.${q.column}`).join(' ')
  assert.match(columns, /invoices\.total_amount/)
  assert.match(columns, /payments\.amount/)
  assert.match(columns, /security_deposits\.received_amount/)
  assert.doesNotMatch(columns, /amount_paisa|total_paisa|held_amount_paisa/)
})

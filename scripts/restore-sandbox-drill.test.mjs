import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateBackupFile, validateSourceEvidence, verifyRestoredDatabase, generateEvidenceReport,
  REQUIRED_CORE_TABLES, FINANCIAL_QUERIES } from './restore-sandbox-drill.mjs'

const backupInfo = { sha256: 'a'.repeat(64) }
const rowCounts = Object.fromEntries(REQUIRED_CORE_TABLES.map(t => [t, '3']))
const financials = { totalPaymentsPaisa: '9007199254740993', totalInvoicesPaisa: '1200', totalDepositsPaisa: '0' }
const sourceEvidence = { dumpSha256: backupInfo.sha256, rowCounts, financials }
const verificationInfo = { database: 'babin_restore_sandbox', rowCounts, financials }
const report = (source = sourceEvidence, restored = verificationInfo) => generateEvidenceReport({ backupInfo, sourceEvidence: source, verificationInfo: restored })
function fakeExecute(_command, args) {
  const sql = args.at(-1)
  const key = Object.keys(FINANCIAL_QUERIES).find(k => FINANCIAL_QUERIES[k] === sql)
  return key ? financials[key] + '\n' : '3\n'
}
function dump(data) {
  const path = join(mkdtempSync(join(tmpdir(), 'babin-restore-test-')), 'dump.sql')
  writeFileSync(path, ['-- PostgreSQL database dump', '-- '.padEnd(10 * 1024 * 1024, 'x'),
    ...['bookings', 'clients', 'products', 'security_deposits'].map(t => 'CREATE TABLE public.' + t + ' (id uuid);'),
    data, '-- PostgreSQL database dump complete'].join('\n'))
  return path
}
test('reject missing and tiny backup', () => {
  assert.throws(() => validateBackupFile('non_existent_file.sql'), /not found/)
  const path = join(mkdtempSync(join(tmpdir(), 'babin-restore-test-')), 'tiny.sql')
  writeFileSync(path, 'SELECT 1;')
  assert.throws(() => validateBackupFile(path), /small/)
})
test('reject schema only or unterminated COPY through shared validator', () => {
  assert.throws(() => validateBackupFile(dump('COPY public.bookings (id) FROM stdin;\n\\.')), /validation failed/)
  assert.throws(() => validateBackupFile(dump('COPY public.bookings (id) FROM stdin;\n1')), /validation failed/)
})
test('valid populated dump gets SHA-256', () => {
  const info = validateBackupFile(dump('COPY public.bookings (id) FROM stdin;\n1\n\\.'))
  assert.match(info.sha256, /^[a-f0-9]{64}$/)
})
test('reject missing source, wrong digest and incomplete source counts', () => {
  assert.throws(() => validateSourceEvidence(backupInfo, undefined), /SHA-256/)
  assert.throws(() => validateSourceEvidence(backupInfo, { ...sourceEvidence, dumpSha256: 'b'.repeat(64) }), /SHA-256/)
  assert.throws(() => validateSourceEvidence(backupInfo, { ...sourceEvidence, rowCounts: {} }), /integer evidence/)
})
test('reject unsafe target before invoking psql', () => {
  for (const opts of [{ host: 'db.example.test' }, { database: 'postgres' }, { database: 'postgresql://remote/db' }]) {
    assert.throws(() => verifyRestoredDatabase({ ...opts, execute: () => assert.fail('must not execute') }), /local restore sandbox/)
  }
})
test('reject failed table query; no false report', () => {
  assert.throws(() => verifyRestoredDatabase({ execute: () => { throw new Error('secret') } }), /Restore query failed: bookings/)
})
test('reject failed financial query; never replace error with zero', () => {
  assert.throws(() => verifyRestoredDatabase({ execute: (c, args) => {
    if (args.at(-1) === FINANCIAL_QUERIES.totalPaymentsPaisa) throw new Error('failed')
    return fakeExecute(c, args)
  } }), /Restore query failed: totalPaymentsPaisa/)
})
test('reject malformed and negative table counts', () => {
  for (const value of ['', '3x', '-1', 'NaN', '3.5']) assert.throws(() => verifyRestoredDatabase({ execute: () => value }), /invalid integer/)
})
test('valid query outputs preserve exact large amounts and sanitize inherited PG environment', () => {
  const result = verifyRestoredDatabase({ env: { PGHOST: 'remote', PGSERVICE: 'remote', PGOPTIONS: 'unsafe', SUPABASE_DB_URL: 'secret' }, execute: (c, args, options) => {
    assert.equal(options.env.PGHOST, undefined)
    assert.equal(options.env.PGSERVICE, undefined)
    assert.equal(options.env.SUPABASE_DB_URL, undefined)
    assert.equal(options.env.PGOPTIONS, '-c default_transaction_read_only=on')
    assert.ok(args.includes('127.0.0.1') && args.includes('ON_ERROR_STOP=1'))
    return fakeExecute(c, args)
  } })
  assert.deepEqual(result, verificationInfo)
})
test('reject source versus restored row-count mismatch', () => {
  assert.throws(() => report(sourceEvidence, { ...verificationInfo, rowCounts: { ...rowCounts, bookings: '2' } }), /count mismatch/)
})
test('reject source versus restored paisa mismatch and missing financials', () => {
  assert.throws(() => report(sourceEvidence, { ...verificationInfo, financials: { ...financials, totalPaymentsPaisa: '9007199254740992' } }), /financial mismatch/)
  assert.throws(() => report(sourceEvidence, { ...verificationInfo, financials: {} }), /integer evidence/)
})
test('reject empty business data even if source and target agree', () => {
  const empty = { ...rowCounts, bookings: '0' }
  assert.throws(() => report({ ...sourceEvidence, rowCounts: empty }, { ...verificationInfo, rowCounts: empty }), /empty core table/)
})
test('matching evidence never automatically closes P0-01', () => {
  const result = report()
  assert.match(result, /OWNER ACCEPTANCE PENDING/)
  assert.ok(result.includes('9007199254740993'))
  assert.doesNotMatch(result, /DRILL PASSED|Gate P0-01 is CLOSED/)
})

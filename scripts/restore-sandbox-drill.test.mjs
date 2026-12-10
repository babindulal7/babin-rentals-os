import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateBackupFile, validateSourceEvidence, verifyRestoredDatabase, generateEvidenceReport,
  REQUIRED_CORE_TABLES, FINANCIAL_QUERIES, privateReportPath } from './restore-sandbox-drill.mjs'

const backupInfo = { sha256: 'a'.repeat(64) }
const rowCounts = Object.fromEntries(REQUIRED_CORE_TABLES.map(t => [t, '3']))
const financials = { totalPaymentsPaisa: '9007199254740993', totalInvoicesPaisa: '1200', totalDepositsPaisa: '0' }
const sourceEvidence = { dumpSha256: backupInfo.sha256, rowCounts, financials }
const verificationInfo = { database: 'babin_restore_sandbox', rowCounts, financials }
const report = (source = sourceEvidence, restored = verificationInfo) => generateEvidenceReport({ backupInfo, sourceEvidence: source, verificationInfo: restored })
function fakeExecute(_command, args) {
  const sql = args.at(-1)
  assert.ok(sql.startsWith('SELECT json_build_object('))
  for (const table of REQUIRED_CORE_TABLES) assert.ok(sql.includes('SELECT count(*)::text FROM public.' + table + ')'))
  for (const query of Object.values(FINANCIAL_QUERIES)) assert.ok(sql.includes(query.slice(0, -1)))
  return JSON.stringify({ rowCounts, financials })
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
  for (const opts of [{ host: 'db.example.test' }, { database: 'postgres' }, { database: 'postgresql://remote/db' }, { database: 'babin_restore_sandbox_' + 'x'.repeat(64) }]) {
    assert.throws(() => verifyRestoredDatabase({ ...opts, execute: () => assert.fail('must not execute') }), /local restore sandbox/)
  }
})
test('reject a failed snapshot query; no false report or leaked diagnostic', () => {
  assert.throws(() => verifyRestoredDatabase({ execute: () => { throw new Error('secret') } }), e => e.message === 'Restore snapshot query failed')
})
test('reject missing financial results; never replace error with zero', () => {
  assert.throws(() => verifyRestoredDatabase({ execute: () => JSON.stringify({ rowCounts, financials: {} }) }), /invalid integer/)
})
test('reject malformed snapshot responses and negative or noncanonical table counts', () => {
  for (const value of ['', 'not json', '3x']) assert.throws(() => verifyRestoredDatabase({ execute: () => value }), /Invalid restore snapshot response/)
  for (const value of ['', '3x', '-1', 'NaN', '3.5', 3]) assert.throws(() => verifyRestoredDatabase({ execute: () => JSON.stringify({ rowCounts: { ...rowCounts, bookings: value }, financials }) }), /invalid integer/)
})
test('valid query outputs preserve exact large amounts and sanitize inherited PG environment', () => {
  let calls = 0
  const result = verifyRestoredDatabase({ env: { PGHOST: 'remote', PGSERVICE: 'remote', PGOPTIONS: 'unsafe', SUPABASE_DB_URL: 'secret' }, execute: (c, args, options) => {
    calls++
    assert.equal(options.env.PGHOST, undefined)
    assert.equal(options.env.PGSERVICE, undefined)
    assert.equal(options.env.SUPABASE_DB_URL, undefined)
    assert.equal(options.env.PGOPTIONS, '-c default_transaction_read_only=on')
    assert.ok(args.includes('127.0.0.1') && args.includes('ON_ERROR_STOP=1'))
    return fakeExecute(c, args)
  } })
  assert.deepEqual(result, verificationInfo)
  assert.equal(calls, 1)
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

test('private report rejects repository path and existing files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-private-report-'))
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  assert.throws(() => privateReportPath(join(repo, 'receipt.md'), repo), /outside the repository/)
  const outside = join(dir, 'receipt.md')
  assert.equal(privateReportPath(outside, repo), join(realpathSync(dir), 'receipt.md'))
  writeFileSync(outside, 'existing')
  assert.throws(() => privateReportPath(outside, repo), /already exists/)
})
test('private report rejects a parent link into the repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-private-link-'))
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  const link = join(dir, 'alias')
  symlinkSync(repo, link, 'junction')
  assert.throws(() => privateReportPath(join(link, 'receipt.md'), repo), /outside the repository/)
})

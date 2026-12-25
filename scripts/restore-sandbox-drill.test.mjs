import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  validateBackupFile,
  generateEvidenceReport,
  REQUIRED_CORE_TABLES,
  summariseErrors,
  declaredProtections,
  declaredSecurityProtections,
  evaluateSecurityChecks,
  findFailures,
  restoreDump,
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
  assert.ok(report.includes('DRILL PASSED — PHYSICAL RESTORE VERIFIED'))
  assert.ok(report.includes('Gate P0-01 is CLOSED'))
  assert.ok(report.includes('Law 5 Invariant'))
  assert.ok(report.includes('`public.bookings` | **246**'))
})

test('restore-sandbox-drill: errors are grouped without client values', () => {
  const errors = summariseErrors(
    'psql:x.sql:9: ERROR:  role "anon" does not exist\n' +
    'psql:x.sql:10: ERROR:  role "anon" does not exist\n' +
    'DETAIL:  Key (name)=(Somebody) already exists.\n' +
    'psql:x.sql:11: ERROR:  invalid input syntax for type uuid: "9800000000"\n' +
    'psql:x.sql:12: ERROR:  extension "supabase_vault" is not available\n',
  )
  assert.deepEqual(errors.map((e) => [e.count, e.unavoidable]), [[2, false], [1, false], [1, true]])
  assert.ok(!JSON.stringify(errors).includes('Somebody'))
  assert.ok(!JSON.stringify(errors).includes('9800000000'))
})

test('restore-sandbox-drill: lost access rules, unexpected errors and missing tables fail', () => {
  const declared = declaredProtections('CREATE POLICY a ON public.t;\nALTER TABLE public.t ENABLE ROW LEVEL SECURITY;\n')
  assert.deepEqual(declared, { policies: 1, rlsTables: 1 })
  const failures = findFailures({
    errors: [{ message: 'boom', count: 3, unavoidable: false }],
    declared,
    restored: { policies: 0, rlsTables: 0 },
    rowCounts: { bookings: -1 },
  })
  assert.equal(failures.length, 4)
  assert.deepEqual(findFailures({ errors: [], declared, restored: declared, rowCounts: { bookings: 0 } }), [])
  const report = generateEvidenceReport({
    backupInfo: { path: 'x.sql', bytes: 1, mb: '1', sha256: 'a' },
    verificationInfo: { database: 'd', rowCounts: {}, financials: { totalPaymentsPaisa: 0, totalInvoicesPaisa: 0, totalDepositsPaisa: 0 }, failures },
  })
  assert.ok(report.includes('DRILL FAILED'))
  assert.ok(!report.includes('Gate P0-01 is CLOSED'))
})

test('restore-sandbox-drill: only a sandbox database may be dropped', () => {
  assert.throws(() => restoreDump({ file: 'x.sql', database: 'postgres' }), /Refusing to drop/)
})

test('restore-sandbox-drill: security checks compare against expected protections and never pass unverified', () => {
  const dump = `
CREATE TABLE public.bookings (id uuid);
CREATE FUNCTION public.next_document_number() RETURNS text LANGUAGE sql AS $$ SELECT 'BK-1'; $$;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY p1 ON public.bookings FOR SELECT TO authenticated USING (true);
GRANT SELECT ON TABLE public.bookings TO authenticated;
GRANT EXECUTE ON FUNCTION public.next_document_number() TO authenticated;
`
  const expectedSecurity = declaredSecurityProtections(dump)
  assert.deepEqual(expectedSecurity, {
    policies: 1,
    rlsTables: 1,
    publicTables: 1,
    publicFunctions: 1,
    tableGrants: 1,
    rpcExecuteGrants: 1,
  })

  // Unverified when no expected baseline is provided: must NOT report PASS
  const unverified = evaluateSecurityChecks({
    securityInfo: {
      publicTablesCount: 12,
      rlsEnabledTables: 1,
      rlsPoliciesCount: 1,
      tableGrantsCount: 1,
      rpcExecuteGrantsCount: 1,
      publicFunctionsCount: 1,
    },
  })
  assert.ok(unverified.some((c) => c.status === 'UNVERIFIED'))
  assert.equal(unverified.filter((c) => c.status === 'PASS').length, 1) // only Public Tables vs REQUIRED_CORE_TABLES

  // Missing permissions -> FAIL in both evaluateSecurityChecks and findFailures
  const missingPerms = {
    publicTablesCount: 12,
    rlsEnabledTables: 0,
    rlsPoliciesCount: 0,
    tableGrantsCount: 0,
    rpcExecuteGrantsCount: 0,
    publicFunctionsCount: 0,
  }
  const failures = findFailures({
    errors: [],
    declared: declaredProtections(dump),
    restored: { policies: 1, rlsTables: 1 },
    rowCounts: { bookings: 1 },
    securityInfo: missingPerms,
    expectedSecurity,
  })
  assert.ok(failures.some((f) => /RLS-Enabled Tables/i.test(f)))
  assert.ok(failures.some((f) => /RLS Policies Preserved/i.test(f)))
  assert.ok(failures.some((f) => /Role Table Grants/i.test(f)))
  assert.ok(failures.some((f) => /RPC `EXECUTE` Grants/i.test(f)))
  assert.ok(failures.some((f) => /Public Functions Preserved/i.test(f)))

  const failedReport = generateEvidenceReport({
    backupInfo: { path: 'x.sql', bytes: 1, mb: '1.00', sha256: 'a' },
    verificationInfo: {
      database: 'babin_restore_sandbox',
      rowCounts: { bookings: 1 },
      financials: { totalPaymentsPaisa: 0, totalInvoicesPaisa: 0, totalDepositsPaisa: 0 },
      declared: declaredProtections(dump),
      expectedSecurity,
      failures,
    },
    securityInfo: missingPerms,
  })
  assert.ok(failedReport.includes('DRILL FAILED'))
  assert.ok(failedReport.includes('**FAIL**'))
  assert.ok(!failedReport.includes('Gate P0-01 is CLOSED'))

  // Full match -> PASS
  const goodSecurity = {
    publicTablesCount: 12,
    rlsEnabledTables: 1,
    rlsPoliciesCount: 1,
    tableGrantsCount: 2,
    rpcExecuteGrantsCount: 1,
    publicFunctionsCount: 1,
  }
  const okFailures = findFailures({
    errors: [],
    declared: declaredProtections(dump),
    restored: { policies: 1, rlsTables: 1 },
    rowCounts: { bookings: 1 },
    securityInfo: goodSecurity,
    expectedSecurity,
  })
  assert.deepEqual(okFailures, [])
})

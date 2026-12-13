import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { auditMigrationIntegrity, assertMigrationIntegrity } from './migration-integrity.mjs'

function fixture(files, ledger = '') {
  const root = mkdtempSync(join(tmpdir(), 'babin-migration-integrity-'))
  const migrationDir = join(root, 'migrations')
  mkdirSync(migrationDir)
  for (const file of files) writeFileSync(join(migrationDir, file), 'select 1;\n')
  const ledgerPath = join(root, 'MIGRATION_LEDGER.md')
  writeFileSync(ledgerPath, ledger)
  return { root, migrationDir, ledgerPath }
}

test('repository migration integrity allows the documented 0188 duplicate pair', () => {
  const fixtureDir = fixture([
    '0188_smart_reservation_holds.sql',
    '0188_staff_renting_gear.sql',
  ])
  try {
    const audit = assertMigrationIntegrity(fixtureDir)
    assert.equal(audit.migrationCount, 2)
    assert.deepEqual(audit.numericCollisions, [])
  } finally {
    rmSync(fixtureDir.root, { recursive: true, force: true })
  }
})

test('migration integrity rejects a new duplicate numeric prefix', () => {
  const fixtureDir = fixture([
    '0274_morning_digest_service_only.sql',
    '0274_close_external_hold_sync_bypass.sql',
  ])
  try {
    assert.throws(
      () => assertMigrationIntegrity(fixtureDir),
      /duplicate migration prefix 0274/,
    )
  } finally {
    rmSync(fixtureDir.root, { recursive: true, force: true })
  }
})

test('migration integrity rejects additional files under the legacy 0188 prefix', () => {
  const fixtureDir = fixture([
    '0188_smart_reservation_holds.sql',
    '0188_staff_renting_gear.sql',
    '0188_unreviewed_migration.sql',
  ])
  try {
    assert.throws(
      () => assertMigrationIntegrity(fixtureDir),
      /duplicate migration prefix 0188/,
    )
  } finally {
    rmSync(fixtureDir.root, { recursive: true, force: true })
  }
})

test('migration integrity rejects a missing migration ledger', () => {
  const root = mkdtempSync(join(tmpdir(), 'babin-migration-integrity-'))
  const migrationDir = join(root, 'migrations')
  mkdirSync(migrationDir)
  writeFileSync(join(migrationDir, '0277_capture.sql'), 'select 1;\n')
  try {
    assert.throws(
      () => assertMigrationIntegrity({
        migrationDir,
        ledgerPath: join(root, 'missing-MIGRATION_LEDGER.md'),
      }),
      /migration ledger is missing/,
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


test('migration integrity rejects SQL files without a numeric prefix and name', () => {
  const fixtureDir = fixture(['0277_capture.sql', '0277.sql', 'unnumbered.sql', '0278_.sql'])
  try {
    const audit = auditMigrationIntegrity(fixtureDir)
    assert.deepEqual(audit.invalidFilenames, ['0277.sql', '0278_.sql', 'unnumbered.sql'])
    assert.throws(() => assertMigrationIntegrity(fixtureDir), /invalid migration filename/)
  } finally {
    rmSync(fixtureDir.root, { recursive: true, force: true })
  }
})

test('migration integrity accepts existing numbered and timestamped filename conventions', () => {
  const fixtureDir = fixture(['0277_capture.sql', '20261124223021_backend.sql'])
  try {
    const audit = assertMigrationIntegrity(fixtureDir)
    assert.deepEqual(audit.invalidFilenames, [])
    assert.equal(audit.migrationCount, 2)
  } finally {
    rmSync(fixtureDir.root, { recursive: true, force: true })
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const currentInventory = 'STAGING_SQL_INVENTORY_2026-11-23.json'
const preflight = 'scripts/staging-schema-preflight.mjs'
const migrationName = '0001_schema.sql'
const migration = Buffer.from('SELECT 1;\n')
const sourceBaseline = 'synthetic-pinned-snapshot'

function createFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'babin-staging-preflight-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const migrations = join(root, 'supabase', 'migrations')
  const verification = join(root, 'docs', 'verification')
  mkdirSync(migrations, { recursive: true })
  mkdirSync(verification, { recursive: true })
  mkdirSync(join(root, 'scripts'))
  copyFileSync(preflight, join(root, preflight))
  writeFileSync(join(migrations, migrationName), migration)
  const blob = createHash('sha1')
    .update('blob ' + migration.length + '\0')
    .update(migration)
    .digest('hex')
  writeFileSync(join(verification, currentInventory), JSON.stringify({
    source_main_commit: sourceBaseline,
    files: [{ filename: migrationName, bytes: migration.length, git_blob_sha: blob }],
  }))
  return { root, migrations }
}

function runPreflight(cwd, args, expectedStatus) {
  const child = spawnSync(process.execPath, [preflight, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: 60000,
  })
  assert.equal(child.error, undefined)
  assert.equal(child.status, expectedStatus, child.stderr || child.stdout)
  const result = JSON.parse(child.stdout)
  assert.equal(result.mode, 'READ_ONLY_PINNED_SOURCE_INTEGRITY')
  assert.equal(result.approvalToApplyStaging, false)
  assert.equal(result.databaseConnected, false)
  assert.equal(result.sqlExecuted, false)
  return result
}

test('preflight confirms exact pinned bytes without approving a staging apply', (t) => {
  const { root } = createFixture(t)
  const result = runPreflight(root, ['--current'], 0)
  assert.equal(result.sourceBaseline, sourceBaseline)
  assert.equal(result.localFileCount, 1)
  assert.equal(result.pinnedFileCount, 1)
  assert.equal(result.sourceIdentityVerified, true)
  assert.equal(result.status, 'SOURCE_IDENTITY_VERIFIED_REVIEW_STILL_REQUIRED')
  assert.deepEqual(result.errors, [])
})

test('preflight refuses changed bytes and added migrations against the same snapshot', (t) => {
  const { root, migrations } = createFixture(t)
  writeFileSync(join(migrations, migrationName), 'SELECT 2;\n')
  writeFileSync(join(migrations, '0002_added.sql'), migration)
  const result = runPreflight(root, ['--current'], 2)
  assert.equal(result.sourceBaseline, sourceBaseline)
  assert.equal(result.sourceIdentityVerified, false)
  assert.equal(result.status, 'BLOCKED_SOURCE_DRIFT')
  assert.deepEqual(result.errors, [
    'migration file count differs from pinned inventory: local=2, pinned=1',
    '0001_schema.sql: Git blob digest differs from pinned source',
    '0002_added.sql: absent from pinned inventory',
  ])
})

test('preflight still detects repository drift from the November 16 inventory', () => {
  const result = runPreflight(process.cwd(), ['--inventory', 'STAGING_SQL_INVENTORY_2026-11-16.json'], 2)
  assert.equal(result.pinnedFileCount, 240)
  assert.equal(result.sourceIdentityVerified, false)
  assert.equal(result.status, 'BLOCKED_SOURCE_DRIFT')
  assert.ok(result.errors.length > 0)
})
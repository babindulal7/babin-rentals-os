import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareWindowsDisposable, verifyWindowsDisposableDryRun } from './windows-disposable-dry-run.mjs'
const input = { runId: '123', attempt: '1', config: 'project_id = "babin-rentals-os"\n[api]\nport = 54321\n', migrations: ['0062_law6_column_grants_arm_the_mask.sql', '0001_enums.sql'] }
test('produces distinct config copy and includes the money mask', () => {
  const p = prepareWindowsDisposable(input)
  assert.equal(p.projectId, 'babin-e2e-123-1')
  assert.match(p.config, /project_id = "babin-e2e-123-1"/)
  assert.match(input.config, /project_id = "babin-rentals-os"/)
  assert.deepEqual(p.migrations, [...input.migrations].sort())
  assert.ok(p.requiredPorts.includes(4179))
  assert.equal(p.executionAuthorized, false)
})
test('refuses missing mask, invalid paths, duplicate migrations or project declarations', () => {
  for (const patch of [{ migrations: ['0001_enums.sql'] }, { migrations: [...input.migrations, '../evil.sql'] }, { migrations: [...input.migrations, input.migrations[0]] }, { config: input.config + 'project_id = "other"\n' }, { config: 'project_id = "other"' }]) {
    assert.throws(() => prepareWindowsDisposable({ ...input, ...patch }))
  }
})
test('requires the same owned database for migration and cleanup', () => {
  const prepared = prepareWindowsDisposable(input)
  const db = { id: 'a'.repeat(64), kind: 'container', name: 'supabase_db_' + prepared.projectId, projectId: prepared.projectId, runId: prepared.runId, attempt: prepared.attempt, running: true }
  const evidence = { prepared, beforeIds: [], afterIds: ['container:' + db.id], resources: [db], containers: [db] }
  assert.deepEqual(verifyWindowsDisposableDryRun(evidence), { databaseId: db.id, cleanup: [{kind:'container', id:db.id}], executionAuthorized: false })
  assert.throws(() => verifyWindowsDisposableDryRun({ ...evidence, afterIds: [], resources: [] }))
  assert.throws(() => verifyWindowsDisposableDryRun({ ...evidence, prepared: {...prepared, executionAuthorized: true} }))
})

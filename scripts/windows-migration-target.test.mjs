import test from 'node:test'
import assert from 'node:assert/strict'
import { selectWindowsMigrationTarget } from './windows-migration-target.mjs'
const runId = '48394476968', attempt = '1', projectId = `babin-e2e-${runId}-${attempt}`
const db = { name: `supabase_db_${projectId}`, id: 'a'.repeat(64), projectId, runId, attempt, running: true }
const input = { projectId, runId, attempt, beforeIds: [], containers: [db] }
test('returns the full ID of the exact owned running database', () => {
  assert.equal(selectWindowsMigrationTarget({ ...input, containers: [{ name: 'supabase_db_other' }, db] }), db.id)
})
test('rejects missing or ambiguous database targets', () => {
  for (const containers of [[], [db, db], [{ ...db, name: 'supabase_db_other' }]]) {
    assert.throws(() => selectWindowsMigrationTarget({ ...input, containers }))
  }
})
test('rejects an existing database even if all labels match', () => {
  assert.throws(() => selectWindowsMigrationTarget({ ...input, beforeIds: [`container:${db.id}`] }))
})
test('rejects foreign or stopped containers and malformed IDs', () => {
  for (const patch of [{ runId: '2' }, { attempt: '2' }, { projectId: 'other' }, { running: false }, { id: '--force' }]) {
    assert.throws(() => selectWindowsMigrationTarget({ ...input, containers: [{ ...db, ...patch }] }))
  }
})
test('rejects invalid run identity and missing inventory', () => {
  for (const patch of [{ attempt: '0' }, { projectId: 'other' }, { beforeIds: null }, { containers: null }]) {
    assert.throws(() => selectWindowsMigrationTarget({ ...input, ...patch }))
  }
})

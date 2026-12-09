import test from 'node:test'
import assert from 'node:assert/strict'
import { planDisposableCleanup } from './windows-disposable-cleanup-plan.mjs'
const runId = '48394476968', attempt = '1', projectId = 'babin-e2e-' + runId + '-' + attempt
const container = 'a'.repeat(64), network = 'b'.repeat(64)
const resources = [
  { kind: 'volume', id: 'owned-volume' },
  { kind: 'network', id: network },
  { kind: 'container', id: container }
].map(r => ({ ...r, runId, attempt, projectId }))
const beforeIds = ['volume:existing']
const afterIds = [...beforeIds, ...resources.map(r => r.kind + ':' + r.id)]
const input = { runId, attempt, beforeIds, afterIds, resources }
test('plans only the complete owned delta in dependency order', () => {
  assert.deepEqual(planDisposableCleanup(input), [
    { kind: 'container', id: container },
    { kind: 'network', id: network },
    { kind: 'volume', id: 'owned-volume' }
  ])
})
test('rejects a preexisting resource even if its labels match', () => {
  assert.throws(() => planDisposableCleanup({ ...input, beforeIds: [...beforeIds, 'container:' + container] }))
})
test('rejects foreign resources and incomplete inventories', () => {
  assert.throws(() => planDisposableCleanup({ ...input, afterIds: [...afterIds, 'volume:foreign'] }))
  assert.throws(() => planDisposableCleanup({ ...input, resources: resources.slice(1) }))
  assert.throws(() => planDisposableCleanup({ ...input, afterIds: afterIds.slice(1) }))
})
test('rejects wrong run ownership and unsafe identifiers', () => {
  assert.throws(() => planDisposableCleanup({ ...input, resources: [{ ...resources[0], runId: '9' }, ...resources.slice(1)] }))
  for (const id of ['--force', '../outside', 'volume:bad']) {
    assert.throws(() => planDisposableCleanup({ ...input, resources: [{ ...resources[0], id }, ...resources.slice(1)] }))
  }
})
test('rejects duplicates and allows an unchanged inventory without cleanup', () => {
  assert.throws(() => planDisposableCleanup({ ...input, afterIds: [...afterIds, afterIds[0]] }))
  assert.deepEqual(planDisposableCleanup({ ...input, afterIds: beforeIds, resources: [] }), [])
})

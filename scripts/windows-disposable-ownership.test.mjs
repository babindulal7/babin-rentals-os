import test from 'node:test'
import assert from 'node:assert/strict'
import { disposableProjectId, ownedResourceIds } from './windows-disposable-ownership.mjs'

const runId = '48394476968', attempt = '1'
const projectId = disposableProjectId(runId, attempt)
const resource = { id: 'synthetic-container-id', kind: 'container', projectId, runId, attempt }
const input = { projectId, runId, attempt, beforeIds: ['existing-id'], resources: [resource] }
test('identity is unique per run and retry', () => {
  assert.equal(projectId, 'babin-e2e-48394476968-1')
  assert.notEqual(projectId, disposableProjectId(runId, '2'))
  assert.notEqual(projectId, disposableProjectId('48394476969', attempt))
})
test('rejects malformed or missing CI identity', () => {
  for (const invalid of ['', '0', '../project', '1;stop', undefined, 1, '01']) {
    assert.throws(() => disposableProjectId(invalid, attempt))
    assert.throws(() => disposableProjectId(runId, invalid))
  }
})
test('accepts only new, explicitly owned resources', () => {
  assert.deepEqual(ownedResourceIds(input), [{ kind: 'container', id: resource.id }])
})
test('refuses preexisting resources even with matching ownership', () => {
  assert.throws(() => ownedResourceIds({ ...input, beforeIds: [resource.id] }))
})
test('refuses wrong project, run, or attempt and missing labels', () => {
  for (const patch of [{ projectId: 'other' }, { runId: '9' }, { attempt: '2' }, { attempt: undefined }]) {
    assert.throws(() => ownedResourceIds({ ...input, resources: [{ ...resource, ...patch }] }))
  }
  assert.throws(() => ownedResourceIds({ ...input, projectId: 'other' }))
})
test('refuses ambiguous inventory, duplicates, and unknown resource types', () => {
  for (const patch of [{ beforeIds: null }, { beforeIds: ['x', 'x'] }, { resources: null }, { resources: [resource, resource] }, { resources: [{ ...resource, kind: 'image' }] }]) {
    assert.throws(() => ownedResourceIds({ ...input, ...patch }))
  }
})
test('mixed owned and unowned resources fail the entire cleanup plan', () => {
  assert.throws(() => ownedResourceIds({ ...input, resources: [resource, { ...resource, id: 'foreign', projectId: 'other' }] }))
})

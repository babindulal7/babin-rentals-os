import test from 'node:test'
import assert from 'node:assert/strict'
import { requireLocalDockerEnvironment, requireLocalDockerEndpoint, requireMigrationContainer } from './local-migration-target-guard.mjs'

test('Docker overrides are refused', () => {
  assert.doesNotThrow(() => requireLocalDockerEnvironment({}))
  for (const env of [{ DOCKER_HOST: 'tcp://remote.invalid:2375' }, { DOCKER_CONTEXT: 'remote' }]) {
    assert.throws(() => requireLocalDockerEnvironment(env), /SAFETY BLOCK/)
  }
})

test('only approved local Docker socket shapes are accepted', () => {
  for (const endpoint of ['unix:///var/run/docker.sock', 'unix:///Users/runner/.docker/run/docker.sock', 'npipe:////./pipe/dockerDesktopLinuxEngine']) {
    assert.equal(requireLocalDockerEndpoint(endpoint), endpoint)
  }
  for (const endpoint of ['tcp://127.0.0.1:2375', 'ssh://remote.invalid', 'npipe:////remote/pipe/docker_engine', '', 'unix:///tmp/custom.sock']) {
    assert.throws(() => requireLocalDockerEndpoint(endpoint), /SAFETY BLOCK/)
  }
})

test('selects immutable ID only for one canonical database container', () => {
  const id = 'a'.repeat(64)
  const other = 'b'.repeat(64)
  const expected = id + '\tsupabase_db_babin-rentals-os'
  assert.equal(requireMigrationContainer(expected + '\r\n' + other + '\tother-container'), id)
  for (const list of ['', other + '\tsupabase_db_other', expected + '\n' + other + '\tsupabase_db_other', 'abcd\tsupabase_db_babin-rentals-os']) {
    assert.throws(() => requireMigrationContainer(list), /SAFETY BLOCK/)
  }
})

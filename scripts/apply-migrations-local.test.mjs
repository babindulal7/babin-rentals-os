import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./apply-migrations-local.mjs', import.meta.url))
for (const name of ['DOCKER_HOST', 'DOCKER_CONTEXT']) {
  test('rejects ' + name + ' before any migration write', () => {
    const env = { ...process.env, DOCKER_HOST: '', DOCKER_CONTEXT: '', [name]: 'unsafe-test-override' }
    const result = spawnSync(process.execPath, [script, '--include-held-back'], { env, encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Docker environment override refused/)
    assert.doesNotMatch(result.stdout, /Applying to/)
  })
}
test('list-only remains available without accessing Docker', () => {
  const result = spawnSync(process.execPath, [script, '--list', '--include-held-back'], {
    env: { ...process.env, DOCKER_HOST: 'unsafe-test-override' }, encoding: 'utf8',
  })
  assert.equal(result.status, 0)
  assert.match(result.stdout, /0062_law6_column_grants_arm_the_mask.sql/)
  assert.doesNotMatch(result.stdout, /Applying to/)
})

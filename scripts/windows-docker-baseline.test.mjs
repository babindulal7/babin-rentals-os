import test from 'node:test'
import assert from 'node:assert/strict'
import { collectWindowsDockerBaseline } from './windows-docker-baseline.mjs'
const env = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'self-hosted', RUNNER_OS: 'Windows', RUNNER_ARCH: 'X64' }
const pipe = 'npipe:////./pipe/dockerDesktopLinuxEngine'
const fixture = ['desktop-linux', pipe, 'linux', 'a'.repeat(64), 'existing-volume', 'b'.repeat(64)]
function probe(overrides = {}, answers = fixture) {
  const calls = []
  const opts = { env, platform: 'win32', exec: (cmd, args) => {
    assert.equal(cmd, 'docker')
    calls.push(args)
    return answers[calls.length - 1]
  }, ...overrides }
  return { run: () => collectWindowsDockerBaseline(opts), calls }
}
test('captures typed baseline and pins every daemon command', () => {
  const p = probe()
  assert.deepEqual(p.run(), ['container:' + 'a'.repeat(64), 'network:' + 'b'.repeat(64), 'volume:existing-volume'])
  for (const call of p.calls.slice(2)) assert.deepEqual(call.slice(0, 2), ['--host', pipe])
  assert.deepEqual(p.calls.slice(2).map(c => c[2]), ['info', 'ps', 'volume', 'network'])
})
test('rejects wrong platform and inherited hosted or remote overrides before Docker', () => {
  for (const overrides of [{ platform: 'linux' }, { env: { ...env, DOCKER_HOST: 'remote' } }, { env: { ...env, DATABASE_URL: 'remote' } }]) {
    const p = probe(overrides)
    assert.throws(p.run)
    assert.equal(p.calls.length, 0)
  }
})
test('rejects alternate context and endpoint before daemon access', () => {
  for (const answers of [['remote'], ['desktop-linux', 'tcp://remote:2375']]) {
    const p = probe({}, answers)
    assert.throws(p.run)
    assert.ok(p.calls.length <= 2)
  }
})
test('refuses invalid or duplicate inventory', () => {
  for (const invalid of ['invalid', 'a'.repeat(64) + '\n' + 'a'.repeat(64)]) {
    const p = probe({}, [...fixture.slice(0, 3), invalid, ...fixture.slice(4)])
    assert.throws(p.run)
  }
})
test('does not leak underlying Docker error output', () => {
  const p = probe({ exec: () => { throw new Error('private diagnostic') } })
  assert.throws(p.run, { message: 'Docker read-only probe failed' })
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertDisposableRunnerEnv, requireDisposableStatus } from './disposable-runner-guard.mjs'

const hosted = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_OS: 'Linux' }
const mac = {
  GITHUB_ACTIONS: 'true',
  RUNNER_ENVIRONMENT: 'self-hosted',
  RUNNER_OS: 'macOS',
  RUNNER_ARCH: 'ARM64',
  BABIN_DISPOSABLE_MODE: 'self-hosted-macos',
  BABIN_DISPOSABLE_STACK: 'babin-disposable-123-1',
  BABIN_DISPOSABLE_API_PORT: '55421',
  BABIN_DISPOSABLE_DB_PORT: '55422',
}
const without = (key) => Object.fromEntries(Object.entries(mac).filter(([k]) => k !== key))

test('hosted Linux keeps its fixed ports, whatever the environment says', () => {
  const runner = assertDisposableRunnerEnv({ ...hosted, BABIN_DISPOSABLE_API_PORT: '9999', BABIN_DISPOSABLE_DB_PORT: '9998' })
  assert.deepEqual(runner, { mode: 'github-hosted-linux', apiPort: '54321', dbPort: '54322', stack: null })
})

test('the owner Mac is accepted with a throwaway stack on its own ports', () => {
  assert.deepEqual(assertDisposableRunnerEnv(mac), {
    mode: 'self-hosted-macos', apiPort: '55421', dbPort: '55422', stack: 'babin-disposable-123-1',
  })
})

test('every other machine is refused', () => {
  for (const env of [
    {},
    { ...mac, GITHUB_ACTIONS: undefined },
    without('BABIN_DISPOSABLE_MODE'),
    { ...mac, RUNNER_ENVIRONMENT: 'github-hosted' },
    { ...mac, RUNNER_ARCH: 'X64' },
    { ...mac, RUNNER_OS: 'Windows', BABIN_DISPOSABLE_MODE: 'self-hosted-windows' },
    { ...mac, RUNNER_OS: 'Linux' },
    { ...hosted, RUNNER_OS: 'macOS' },
  ]) assert.throws(() => assertDisposableRunnerEnv(env), /only on GitHub-hosted Linux or the owner's Mac/)
})

test('a stack that is not clearly throwaway is refused', () => {
  for (const stack of [undefined, '', 'babin-rentals-os', 'babin-disposable-', 'babin-disposable-a;rm -rf', 'Babin-Disposable-1', 'babin-disposable-' + 'x'.repeat(41)]) {
    assert.throws(() => assertDisposableRunnerEnv({ ...mac, BABIN_DISPOSABLE_STACK: stack }), /throwaway stack name/)
  }
})

test('missing, shared, privileged or malformed ports are refused', () => {
  for (const [api, db] of [[undefined, '55422'], ['55421', undefined], ['80', '55422'], ['55421', '5432;rm'], ['70000', '55422'], ['55421', '55421'], ['54321', '55422'], ['55421', '54322']]) {
    assert.throws(() => assertDisposableRunnerEnv({ ...mac, BABIN_DISPOSABLE_API_PORT: api, BABIN_DISPOSABLE_DB_PORT: db }), /port/i)
  }
})

test('a remote container engine is refused everywhere', () => {
  assert.throws(() => assertDisposableRunnerEnv({ ...hosted, DOCKER_HOST: 'tcp://x:2375' }), /Remote Docker/)
  assert.throws(() => assertDisposableRunnerEnv({ ...mac, DOCKER_CONTEXT: 'remote' }), /Remote Docker/)
})

const anonJwt = ['h', Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url'), 's'].join('.')
const keys = { PUBLISHABLE_KEY: 'sb_publishable_x', SERVICE_ROLE_KEY: 'a.b.c' }
const urls = { API_URL: 'http://127.0.0.1:55421', DB_URL: 'postgresql://postgres:postgres@127.0.0.1:55422/postgres' }

test('the Mac status is read from a native stack on exactly the guarded ports', () => {
  const status = requireDisposableStatus(assertDisposableRunnerEnv(mac), { runtime: 'native', env: { ...urls, ...keys } })
  assert.equal(status.apiUrl, 'http://127.0.0.1:55421')
  assert.equal(status.dbUrl, urls.DB_URL)
  assert.equal(status.publicKey, 'sb_publishable_x')
  assert.equal(status.adminKey, 'a.b.c')
})

test('the hosted status keeps its original flat shape', () => {
  const status = requireDisposableStatus(assertDisposableRunnerEnv(hosted), {
    API_URL: 'http://127.0.0.1:54321', DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', ANON_KEY: anonJwt, SECRET_KEY: 'sb_secret_x',
  })
  assert.equal(status.publicKey, anonJwt)
  assert.equal(status.adminKey, 'sb_secret_x')
})

test('a status that is not this throwaway stack is refused', () => {
  const runner = assertDisposableRunnerEnv(mac)
  const bad = (change, runtime = 'native') => ({ runtime, env: { ...urls, ...keys, ...change } })
  for (const raw of [
    null,
    {},
    bad({}, 'docker'),
    bad({ API_URL: 'https://example-project.supabase.co' }),
    bad({ API_URL: 'http://127.0.0.1:54321' }),
    bad({ API_URL: 'http://127.0.0.1:55421/rest' }),
    bad({ API_URL: 'http://user:pw@127.0.0.1:55421' }),
    bad({ DB_URL: 'postgresql://postgres:pw@db.example-project.supabase.co:55422/postgres' }),
    bad({ DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' }),
    bad({ DB_URL: 'postgresql://postgres:postgres@127.0.0.1:55422/other' }),
    bad({ DB_URL: 'postgresql://postgres:postgres@127.0.0.1:55422/postgres?host=evil.example' }),
    bad({ DB_URL: undefined }),
  ]) assert.throws(() => requireDisposableStatus(runner, raw), /status refused/)
  assert.throws(() => requireDisposableStatus(runner, bad({ SERVICE_ROLE_KEY: undefined })), /admin key/)
  assert.throws(() => requireDisposableStatus(runner, bad({ PUBLISHABLE_KEY: 'sb_secret_x' })), /SAFETY BLOCK/)
})

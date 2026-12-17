import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildDisposableConfig, cleanCliEnv, listenersOutsideLoopback, summariseStart } from './disposable-stack.mjs'

const repoConfig = readFileSync(new URL('../supabase/config.toml', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const ports = { apiPort: '55421', dbPort: '55422' }
const section = (toml, name) => {
  const lines = toml.split('\n')
  const start = lines.indexOf(`[${name}]`)
  if (start < 0) return null
  const end = lines.findIndex((l, i) => i > start && l.startsWith('['))
  return lines.slice(start + 1, end < 0 ? undefined : end).filter((l) => l.trim() && !l.trim().startsWith('#'))
}

test('the temporary config keeps the sign-in, API, database and storage rules of the real one', () => {
  const out = buildDisposableConfig(repoConfig, ports)
  for (const name of ['auth', 'auth.rate_limit', 'auth.email', 'auth.mfa', 'auth.mfa.totp', 'storage', 'realtime']) {
    assert.deepEqual(section(out, name), section(repoConfig, name), `[${name}] must be copied unchanged`)
  }
  const withoutPorts = (lines) => lines.filter((l) => !/^\s*(shadow_)?port\s*=/.test(l))
  assert.deepEqual(withoutPorts(section(out, 'api')), withoutPorts(section(repoConfig, 'api')))
  assert.deepEqual(withoutPorts(section(out, 'db')), withoutPorts(section(repoConfig, 'db')))
})

test('it uses only the guarded ports and never names the real project', () => {
  const out = buildDisposableConfig(repoConfig, ports)
  assert.deepEqual(section(out, 'api').filter((l) => l.startsWith('port')), ['port = 55421'])
  assert.deepEqual(section(out, 'db').filter((l) => /port/.test(l)), ['port = 55422'])
  assert.doesNotMatch(out, /babin-rentals-os|5432\d|env\(|supabase\.co/)
  assert.match(out, /^project_id = "babin-disposable"$/m)
})

test('it turns the native stack on and everything the suite does not use off', () => {
  const out = buildDisposableConfig(repoConfig, ports)
  assert.deepEqual(section(out, 'experimental.stack'), ['enabled = true'])
  for (const off of ['studio', 'edge_runtime', 'analytics', 'local_smtp']) assert.deepEqual(section(out, off), ['enabled = false'])
  const names = out.match(/^\[[^\]]+\]$/gm)
  assert.equal(new Set(names).size, names.length, 'a repeated table makes the file invalid')
})

test('it refuses a project config it does not understand', () => {
  assert.throws(() => buildDisposableConfig(repoConfig.replace('[auth.rate_limit]', '[auth.other]'), ports), /auth\.rate_limit/)
  assert.throws(() => buildDisposableConfig(repoConfig.replace('port = 54321', 'prt = 54321'), ports), /api port/)
})

test('the CLI never sees hosted-project settings from the environment, nor a login saved on the Mac', () => {
  const env = cleanCliEnv({ PATH: '/bin', HOME: '/Users/x', SUPABASE_ACCESS_TOKEN: 'sbp_x', SUPABASE_DB_PASSWORD: 'pw', SUPABASE_PROJECT_ID: 'abc', SUPABASE_API_PORT: '1' }, '/Users/x/.babin-ci/supabase')
  assert.deepEqual(Object.keys(env).filter((k) => k.startsWith('SUPABASE_')).sort(), ['SUPABASE_EXPERIMENTAL_STACK_ENABLED', 'SUPABASE_HOME', 'SUPABASE_NO_KEYRING', 'SUPABASE_TELEMETRY_DISABLED'])
  assert.equal(env.SUPABASE_NO_KEYRING, '1')
  assert.equal(env.SUPABASE_HOME, '/Users/x/.babin-ci/supabase')
  assert.equal(env.PATH, '/bin')
})

const lsof = (...names) => ['COMMAND PID USER FD TYPE DEVICE SIZE/OFF NODE NAME', ...names.map((n, i) => `postgres ${100 + i} me 7u IPv4 0x1 0t0 TCP ${n} (LISTEN)`)].join('\n')

test('a service other computers could reach is reported', () => {
  assert.deepEqual(listenersOutsideLoopback(lsof('127.0.0.1:55422', '[::1]:55421', 'localhost:9999')), [])
  assert.deepEqual(listenersOutsideLoopback(lsof('127.0.0.1:55422', '*:55421')), ['postgres *:55421'])
  assert.deepEqual(listenersOutsideLoopback(lsof('0.0.0.0:55421', '192.168.1.5:55422')), ['postgres 0.0.0.0:55421', 'postgres 192.168.1.5:55422'])
})

test('the start summary shows addresses and never a key or password', () => {
  const text = summariseStart({
    id: 'x', runtime: 'native', lazy_services: [],
    endpoints: { 'database.sql': { protocol: 'tcp', address: '127.0.0.1', port: 55422, url: 'tcp://127.0.0.1:55422' } },
    env: { SECRET_KEY: 'sb_secret_abc', SERVICE_ROLE_KEY: 'ey.x.y', DB_URL: 'postgresql://postgres:hunter2@127.0.0.1:55422/postgres' },
  })
  assert.match(text, /native/)
  assert.match(text, /database\.sql 127\.0\.0\.1:55422/)
  assert.doesNotMatch(text, /sb_secret|ey\.x|hunter2/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  assertDockerEndpoint,
  assertDiskSpace,
  assertLocalStatus,
  assertNoForeignOverrides,
  assertPinnedCli,
  assertProjectOwned,
  readJsonFile,
  assertSupabaseConfig,
  assertVhdxLocation,
  assertWindowsRunner,
  checkResiduals,
} from './disposable-guards.mjs'

const windowsRunner = {
  runnerOs: 'Windows',
  runnerArch: 'X64',
  runnerName: 'BABIN-WIN-01',
  expectedRunner: 'BABIN-WIN-01',
}

test('accepts the approved self-hosted Windows runner', () => {
  assert.deepEqual(assertWindowsRunner(windowsRunner).runnerName, 'BABIN-WIN-01')
})

test('refuses hosted, non-Windows and wrongly named runners', () => {
  assert.throws(() => assertWindowsRunner({ ...windowsRunner, runnerEnvironment: 'github-hosted' }), /hosted runner refused/)
  assert.throws(() => assertWindowsRunner({ ...windowsRunner, runnerOs: 'Linux' }), /must be Windows/)
  assert.throws(() => assertWindowsRunner({ ...windowsRunner, runnerArch: 'ARM64' }), /must be X64/)
  assert.throws(() => assertWindowsRunner({ ...windowsRunner, runnerName: 'OTHER-PC' }), /identity mismatch/)
})

test('accepts only the local Docker named pipe', () => {
  assert.equal(
    assertDockerEndpoint({ context: 'desktop-linux', endpoint: 'npipe:////./pipe/dockerDesktopLinuxEngine' }).context,
    'desktop-linux',
  )
  assert.throws(() => assertDockerEndpoint({ context: 'default', endpoint: 'npipe:////./pipe/dockerDesktopLinuxEngine' }), /context/)
  assert.throws(() => assertDockerEndpoint({ context: 'desktop-linux', endpoint: 'tcp://10.0.0.5:2375' }), /endpoint/)
  assert.throws(() => assertDockerEndpoint({ context: 'desktop-linux', endpoint: undefined }), /endpoint/)
})

test('refuses foreign Docker, Supabase and PostgreSQL overrides without printing values', () => {
  assert.deepEqual(assertNoForeignOverrides({ PATH: 'x' }), { checked: 15 })
  assert.throws(() => assertNoForeignOverrides({ DOCKER_HOST: 'tcp://1.2.3.4:2375' }), /DOCKER_HOST/)
  assert.throws(
    () => assertNoForeignOverrides({ SUPABASE_DB_URL: 'postgres://secret', PGSSLMODE: 'require' }),
    (error) => error.message.includes('SUPABASE_DB_URL') && !error.message.includes('secret'),
  )
})

test('enforces the fixed C: and D: free-space gates', () => {
  assert.deepEqual(assertDiskSpace({ cFreeGiB: 10, dFreeGiB: 20 }), { cFreeGiB: 10, dFreeGiB: 20 })
  assert.throws(() => assertDiskSpace({ cFreeGiB: 0.47, dFreeGiB: 120 }), /below the 10 GiB gate/)
  assert.throws(() => assertDiskSpace({ cFreeGiB: 50, dFreeGiB: 19.9 }), /below the 20 GiB gate/)
  assert.throws(() => assertDiskSpace({ cFreeGiB: 'unknown', dFreeGiB: 50 }), /must both be measured/)
})

test('requires a Docker VHDX that is proven to be on D:', () => {
  assert.deepEqual(assertVhdxLocation(['D:\\Docker\\wsl\\docker_data.vhdx']), { count: 1 })
  assert.throws(() => assertVhdxLocation([]), /unproven/)
  assert.throws(() => assertVhdxLocation(['C:\\Users\\use\\AppData\\Local\\Docker\\wsl\\data.vhdx']), /not on D:/)
})

test('accepts only the loopback disposable stack status', () => {
  const ok = {
    API_URL: 'http://127.0.0.1:54321',
    DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  }
  assert.equal(assertLocalStatus(ok).api, 'http://127.0.0.1:54321')
  assert.throws(() => assertLocalStatus({ ...ok, API_URL: 'https://abc.supabase.co' }), /API must be/)
  assert.throws(() => assertLocalStatus({ ...ok, DB_URL: 'postgresql://u:p@db.example.com:5432/postgres' }), /DB must be/)
  assert.throws(() => assertLocalStatus({ ...ok, API_URL: 'http://127.0.0.1:54321/rest/v1' }), /must be bare/)
})

test('reports residual project resources after cleanup', () => {
  const baseline = [{ kind: 'container', name: 'supabase_db_babin-rentals-os' }]
  assert.deepEqual(checkResiduals(baseline, []), { residual: 0, checked: 0 })
  assert.deepEqual(checkResiduals(baseline, baseline), { residual: 0, checked: 1 })
  assert.throws(
    () => checkResiduals([], [{ kind: 'volume', name: 'supabase_db_babin-rentals-os' }]),
    /remain after cleanup: volume:supabase_db_babin-rentals-os/,
  )
})

test('the CLI version must equal the locked version exactly', () => {
  assert.deepEqual(assertPinnedCli('2.114.0', '2.114.0'), { version: '2.114.0' })
  assert.throws(() => assertPinnedCli('2.115.0', '2.114.0'), /does not match the locked/)
  assert.throws(() => assertPinnedCli('', '2.114.0'), /did not report a version/)
  assert.throws(() => assertPinnedCli('2.114.0', '^2.114.0'), /pinning is unproven/)
})

test('the config must be this project and loopback only', () => {
  const ok = [
    'project_id = "babin-rentals-os"',
    '[api]',
    'port = 54321',
    '[db]',
    'port = 54322',
    '[studio]',
    'port = 54323',
    'api_url = "http://127.0.0.1"',
  ].join('\n')
  assert.deepEqual(assertSupabaseConfig(ok, 'babin-rentals-os'), { project: 'babin-rentals-os', urls: 1 })
  assert.throws(() => assertSupabaseConfig('', 'babin-rentals-os'), /missing/)
  assert.throws(() => assertSupabaseConfig(ok.replace('babin-rentals-os', 'other'), 'babin-rentals-os'), /is not/)
  assert.throws(() => assertSupabaseConfig(ok + '\nsite_url = "https://app.example.com"', 'babin-rentals-os'), /non-loopback/)
  assert.throws(() => assertSupabaseConfig(ok.replace('port = 54322', 'port = 6543'), 'babin-rentals-os'), /local db port 54322/)
})

test('a UTF-8 BOM from PowerShell does not break the JSON readers', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-guards-'))
  const file = join(dir, 'status.json')
  try {
    writeFileSync(file, '{"API_URL":"http://127.0.0.1:54321","DB_URL":"postgresql://u:p@127.0.0.1:54322/postgres"}', 'utf8')
    assert.equal(readJsonFile(file).API_URL, 'http://127.0.0.1:54321')
    writeFileSync(file, '\uFEFF{"a":1}', 'utf8')
    assert.deepEqual(readJsonFile(file), { a: 1 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('stops only resources that carry this project label', () => {
  assert.equal(assertProjectOwned({ project: 'babin-rentals-os' }, 'babin-rentals-os'), true)
  assert.throws(() => assertProjectOwned({ project: 'other-app' }, 'babin-rentals-os'), /does not belong/)
  assert.throws(() => assertProjectOwned({}, 'babin-rentals-os'), /does not belong/)
})

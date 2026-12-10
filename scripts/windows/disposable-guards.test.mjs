import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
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
  assertDataDiskLocation,
  assertSupabaseConfig,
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
  // 18 named overrides plus 12 blocked name families, from both implementations.
  assert.deepEqual(assertNoForeignOverrides({ PATH: 'x' }), { checked: 30 })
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

test('requires the Docker data disk on D: and lets the VM disk stay on C:', () => {
  const dataOnD = 'D:\\DockerDesktop\\disk\\docker_data.vhdx'
  const vmOnC = 'C:\\Users\\use\\AppData\\Local\\Docker\\wsl\\main\\ext4.vhdx'
  // A normal install: VM operating-system disk on C:, data disk relocated to D:.
  assert.deepEqual(assertDataDiskLocation({ dataVhdx: [dataOnD], vmVhdx: [vmOnC], unknownVhdx: [] }), {
    dataDisk: dataOnD,
    vmDiskCount: 1,
  })
  // The VM disk alone proves nothing about the data disk.
  assert.throws(() => assertDataDiskLocation({ dataVhdx: [], vmVhdx: [vmOnC] }), /no Docker data disk/)
  // The data disk on C: is still a stop.
  assert.throws(
    () => assertDataDiskLocation({ dataVhdx: ['C:\\Users\\use\\AppData\\Local\\Docker\\wsl\\disk\\docker_data.vhdx'] }),
    /not on D:/,
  )
  // A dangling junction proves nothing.
  assert.throws(() => assertDataDiskLocation({ dataVhdx: [], dataDirMissing: true }), /directory is missing/)
  // An unreadable target blocks too, and the reason is named: a failing USB drive
  // must not look like a mistyped disk image location.
  assert.throws(
    () => assertDataDiskLocation({ dataVhdx: [], dataDirMissing: true, dataDirError: 'EIO' }),
    /missing or unreadable \(EIO\)/,
  )
  // Two data disks are ambiguous.
  assert.throws(
    () => assertDataDiskLocation({ dataVhdx: [dataOnD, 'D:\\other\\docker_data.vhdx'] }),
    /more than one Docker data disk/,
  )
  // A VHDX that cannot be classified is fail-closed.
  assert.throws(
    () => assertDataDiskLocation({ dataVhdx: [dataOnD], unknownVhdx: ['C:\\mystery\\ext4.vhdx'] }),
    /unrecognised VHDX/,
  )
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

test('the preflight records native failures instead of stopping on stderr', () => {
  const source = readFileSync(new URL('./preflight.ps1', import.meta.url), 'utf8')
  // Every docker call must go through the helper that captures the exit code.
  assert.match(source, /function Invoke-Native/)
  assert.doesNotMatch(source, /&\s+docker\s/) // no bare native docker call
  assert.match(source, /storage-inspect\.mjs/)
  // Junction traversal belongs to the Node inspector, not to a recursive walk.
  assert.doesNotMatch(source, /Get-ChildItem[^\n]*-Recurse[^\n]*vhdx/i)
  // The engine probe result is written to evidence before any gate can throw.
  assert.match(source, /engine_ok/)
  // A native command only counts as ok when it also wrote nothing to stderr.
  assert.match(source, /-not \$stderr/)
  // The data-disk gate reads a facts file, never an inline JSON argument.
  assert.match(source, /vhdx --facts/)
  assert.doesNotMatch(source, /ConvertTo-JsonArray/)
})

test('the vhdx gate reads facts from a file end to end', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-vhdx-facts-'))
  const file = join(dir, 'docker-storage.json')
  const guard = fileURLToPath(new URL('./disposable-guards.mjs', import.meta.url))
  const run = () => execFileSync(process.execPath, [guard, 'vhdx', '--facts', file], { encoding: 'utf8', stdio: 'pipe' })
  try {
    writeFileSync(
      file,
      JSON.stringify({
        data_vhdx: ['D:\\DockerDesktop\\disk\\docker_data.vhdx'],
        vm_vhdx: ['C:\\Users\\use\\AppData\\Local\\Docker\\wsl\\main\\ext4.vhdx'],
        unknown_vhdx: [],
        data_dir_missing: false,
      }),
    )
    assert.match(run(), /data disk accepted on D:/)

    writeFileSync(file, JSON.stringify({ data_vhdx: [], vm_vhdx: [], unknown_vhdx: [], data_dir_missing: true }))
    assert.throws(run, (error) => {
      assert.match(String(error.stderr), /directory is missing/)
      return true
    })

    // The reason travels through the facts file from the inspector.
    writeFileSync(
      file,
      JSON.stringify({ data_vhdx: [], vm_vhdx: [], unknown_vhdx: [], data_dir_missing: true, data_dir_error: 'EIO' }),
    )
    assert.throws(run, (error) => {
      assert.match(String(error.stderr), /unreadable \(EIO\)/)
      return true
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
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

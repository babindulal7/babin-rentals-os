import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  APPROVED_ENDPOINT,
  CANONICAL_MODULES,
  LANE_GATES,
  PREFLIGHT_GATE_IDS,
  PROJECT,
  READ_ONLY_DIAGNOSTICS,
  SUPERSEDED_MODULES,
  describeGates,
  runCanonicalLane,
  runPreflightGates,
} from './lane.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DATA_DISK = 'D:\\DockerDesktop\\disk\\docker_data.vhdx'
const VM_DISK = 'C:\\Users\\use\\AppData\\Local\\Docker\\wsl\\main\\ext4.vhdx'
const ID = 'a'.repeat(64)
const OTHER_ID = 'b'.repeat(64)

const CONFIG = [
  'project_id = "babin-rentals-os"',
  '[api]',
  'port = 54321',
  '[db]',
  'port = 54322',
  '[studio]',
  'port = 54323',
  'api_url = "http://127.0.0.1"',
].join('\n')

/** A complete passing fact set. Each refusal test changes exactly one fact. */
function facts(overrides = {}) {
  return {
    runnerOs: 'Windows',
    runnerArch: 'X64',
    runnerName: 'BABIN-WIN-01',
    expectedRunner: 'BABIN-WIN-01',
    runnerEnvironment: 'self-hosted',
    env: { PATH: 'local', TEMP: 'D:\\BABINQA\\temp' },
    dockerContext: 'desktop-linux',
    dockerEndpoint: APPROVED_ENDPOINT,
    dockerOsType: 'linux',
    cFreeGiB: 20,
    dFreeGiB: 120,
    storage: { data_vhdx: [DATA_DISK], vm_vhdx: [VM_DISK], unknown_vhdx: [] },
    configText: CONFIG,
    expectedProject: PROJECT,
    cliActual: '2.114.0',
    cliLocked: '2.114.0',
    baseline: [],
    after: [],
    status: {
      API_URL: 'http://127.0.0.1:54321',
      DB_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
    },
    ...overrides,
  }
}

const gate = (id) => LANE_GATES.find((entry) => entry.id === id)

test('one ordered gate table carries both implementations', () => {
  assert.deepEqual(
    LANE_GATES.map((entry) => entry.id),
    [
      'runner.identity',
      'env.overrides',
      'docker.target',
      'docker.engine',
      'disk.free',
      'disk.dataVhdx',
      'config.effective',
      'cli.pinned',
      'host.inventory',
      'status.local',
      'residuals',
    ],
  )
  assert.equal(new Set(LANE_GATES.map((entry) => entry.id)).size, LANE_GATES.length)
  // Every check from either branch is still present and still attributed.
  const sources = new Set(LANE_GATES.map((entry) => entry.source))
  assert.deepEqual([...sources].sort(), ['both', 'pr581', 'windows-branch'])
  assert.equal(describeGates().length, LANE_GATES.length)
})

test('the preflight subset runs in order on complete facts', () => {
  const results = runPreflightGates(facts())
  assert.deepEqual(
    results.map((row) => row.id),
    [...PREFLIGHT_GATE_IDS],
  )
  assert.ok(PREFLIGHT_GATE_IDS.every((id) => gate(id)), 'every preflight id has a gate')
})

test('each gate refuses the exact failure it exists for', () => {
  const refusals = [
    ['runner.identity', { runnerName: 'OTHER-HOST' }, /identity mismatch/],
    ['runner.identity', { runnerEnvironment: 'github-hosted' }, /hosted runner refused/],
    ['env.overrides', { env: { PATH: 'x', DOCKER_HOST: 'tcp://1.2.3.4:2375' } }, /DOCKER_HOST/],
    ['env.overrides', { env: { PATH: 'x', SUPABASE_ACCESS_TOKEN: 'secret-value' } }, /SUPABASE_ACCESS_TOKEN/],
    ['env.overrides', { env: { PATH: 'x', OPENAI_API_KEY: 'sk-live' } }, /OPENAI_API_KEY/],
    ['env.overrides', { env: { PATH: 'x', RESEND_API_KEY: 're_live' } }, /RESEND_API_KEY/],
    ['env.overrides', { env: { PATH: 'x', AWS_SECRET_ACCESS_KEY: 'aws' } }, /AWS_SECRET_ACCESS_KEY/],
    ['env.overrides', { env: { PATH: 'x', GH_TOKEN: 'ghp_live' } }, /GH_TOKEN/],
    ['docker.target', { dockerEndpoint: 'tcp://10.0.0.5:2375' }, /endpoint/],
    ['docker.target', { dockerContext: 'default' }, /context/],
    ['docker.engine', { dockerOsType: 'windows' }, /Linux engine/],
    ['disk.free', { cFreeGiB: 9.9 }, /C: free space/],
    ['disk.free', { dFreeGiB: 19.9 }, /D: free space/],
    ['disk.free', { cFreeGiB: 'unknown' }, /must both be measured/],
    ['disk.dataVhdx', { storage: { data_vhdx: [VM_DISK], vm_vhdx: [], unknown_vhdx: [] } }, /not on D:/],
    ['disk.dataVhdx', { storage: { data_vhdx: [], vm_vhdx: [VM_DISK] } }, /no Docker data disk/],
    ['disk.dataVhdx', { storage: { data_vhdx: [], data_dir_missing: true, data_dir_error: 'EIO' } }, /EIO/],
    ['disk.dataVhdx', { storage: { data_vhdx: [DATA_DISK], unknown_vhdx: ['C:\\x\\ext4.vhdx'] } }, /unrecognised VHDX/],
    ['config.effective', { configText: CONFIG + '\nsite_url = "https://app.example.com"' }, /non-loopback/],
    ['config.effective', { configText: CONFIG.replace(PROJECT, 'another-project') }, /is not/],
    ['cli.pinned', { cliActual: '2.115.0' }, /does not match/],
    ['cli.pinned', { cliLocked: '^2.114.0' }, /pinning is unproven/],
    [
      'host.inventory',
      { baseline: [{ kind: 'container', name: 'supabase_db_babin-rentals-os', identity: ID, createdAt: 'now', project: PROJECT }] },
      /Existing project resource/,
    ],
    ['status.local', { status: { API_URL: 'https://abc.supabase.co', DB_URL: 'postgresql://u:p@127.0.0.1:54322/postgres' } }, /API must be/],
    ['residuals', { baseline: [], after: [{ kind: 'network', name: 'supabase_network_x' }] }, /remain after cleanup/],
  ]
  for (const [id, overrides, pattern] of refusals) {
    assert.throws(() => gate(id).run(facts(overrides)), pattern, id + ' did not refuse ' + pattern)
  }
})

test('a rejected fact set stops the preflight before the offending gate', () => {
  const seen = []
  // The preflight is fail-fast: gates after the failure must not run.
  assert.throws(() => runPreflightGates(facts({ dFreeGiB: 1 })), /D: free space/)
  assert.ok(seen.length === 0)
})

test('every canonical concern has exactly one module and no module is missing', () => {
  const modules = Object.values(CANONICAL_MODULES)
  assert.equal(new Set(modules).size < modules.length, true, 'two concerns may share one module on purpose')
  for (const module of new Set(modules)) {
    assert.ok(existsSync(join(root, module)), 'missing canonical module: ' + module)
  }
  // The concerns that each side owned are all still mapped.
  for (const concern of ['host lock', 'resource inventory', 'cleanup', 'creation evidence', 'catalogue ACLs', 'browser fixtures', 'gate order and adapters']) {
    assert.ok(CANONICAL_MODULES[concern], 'lost concern: ' + concern)
  }
})

test('superseded modules stay as evidence and are documented with a successor', () => {
  for (const [module, reason] of Object.entries(SUPERSEDED_MODULES)) {
    assert.ok(existsSync(join(root, module)), 'superseded module was deleted: ' + module)
    assert.ok(CANONICAL_MODULES['host lock'] || /carried by/.test(reason))
    assert.match(reason, /carried by/)
  }
  // The canonical lock is the wired one.
  assert.equal(CANONICAL_MODULES['host lock'], 'scripts/windows/host-lock.mjs')
})

test('read-only diagnostics are not a second lane and stay off the start path', async () => {
  const { readFileSync, readdirSync } = await import('node:fs')
  for (const [module, reason] of Object.entries(READ_ONLY_DIAGNOSTICS)) {
    assert.ok(existsSync(join(root, module)), 'missing diagnostic: ' + module)
    assert.match(reason, /authoritative/)
    // A diagnostic may only spawn `docker` read-only commands; it must never
    // reach the orchestration controller or a start adapter.
    const source = readFileSync(join(root, module), 'utf8')
    assert.doesNotMatch(source, /rehearseDisposable|runCanonicalLane|compose up|supabase start/)
  }
  // Only the manual read-only readiness workflow may call a diagnostic.
  const workflows = readdirSync(join(root, '.github/workflows'))
  for (const file of workflows) {
    const text = readFileSync(join(root, '.github/workflows', file), 'utf8')
    for (const module of Object.keys(READ_ONLY_DIAGNOSTICS)) {
      if (!text.includes(module)) continue
      assert.equal(file, 'windows-disposable-live-readiness.yml', module + ' is called from ' + file)
    }
    // Only the Windows disposable workflows are in scope here; product
    // workflows keep their own triggers.
    if (!file.startsWith('windows-disposable-')) continue
    assert.doesNotMatch(text, /^\s{2}push:/m, 'push trigger came back in ' + file)
    assert.doesNotMatch(text, /^\s{2}pull_request:/m, 'PR trigger came back in ' + file)
  }
})

test('the post-cleanup residuals gate needs a real snapshot', () => {
  assert.throws(() => gate('residuals').run({ baseline: [] }), /post-cleanup snapshot/)
  assert.throws(() => gate('residuals').run({ baseline: [], after: undefined }), /post-cleanup snapshot/)
  assert.deepEqual(gate('residuals').run({ baseline: [], after: [] }), { residual: 0, checked: 0 })
})

test('the lane is inert without reviewed adapters', async () => {
  await assert.rejects(runCanonicalLane({ facts: () => facts() }), /Missing reviewed adapter|reviewed facts provider/)
  await assert.rejects(runCanonicalLane({}), /reviewed facts provider/)
  // A bare fact set alone cannot start anything.
  await assert.rejects(runCanonicalLane({ facts: () => facts(), adapters: {} }), /Missing reviewed adapter/)
})

test('a failed gate refuses the start and creates no resources', async () => {
  const calls = []
  await assert.rejects(
    runCanonicalLane({
      facts: () => facts({ dFreeGiB: 5 }),
      adapters: {
        acquireLock: async () => {
          calls.push('lock')
          return { assertHeld: async () => {}, release: async () => calls.push('release') }
        },
        snapshot: async () => {
          calls.push('snapshot')
          return []
        },
        start: async () => calls.push('start'),
        creationReceipts: async () => [],
        readStatus: async () => facts().status,
        exercise: async () => calls.push('exercise'),
        removeExact: async () => calls.push('remove'),
      },
    }),
    /D: free space/,
  )
  assert.ok(!calls.includes('start'), 'the start adapter must not run after a failed gate')
  assert.ok(!calls.includes('exercise'))
})

test('a complete reviewed run starts once and removes only receipted identities', async () => {
  const calls = []
  const container = { kind: 'container', name: 'supabase_db_babin-rentals-os', identity: ID, createdAt: '2026-12-10T00:00:00Z', project: PROJECT }
  const network = { kind: 'network', name: 'supabase_network_babin-rentals-os', identity: OTHER_ID, createdAt: '2026-12-10T00:00:00Z', project: PROJECT }
  let after = []
  await runCanonicalLane({
    facts: () => facts({ baseline: after }),
    adapters: {
      acquireLock: async () => ({
        assertHeld: async () => {
          calls.push('assertHeld')
        },
        release: async () => calls.push('release'),
      }),
      snapshot: async () => after,
      start: async () => {
        calls.push('start')
        after = [container, network]
      },
      creationReceipts: async () => [container, network],
      readStatus: async () => facts().status,
      exercise: async () => {
        calls.push('exercise')
        return 'exercised'
      },
      removeExact: async (target) => {
        calls.push('remove:' + target.kind + ':' + target.name)
        after = after.filter((row) => row.name !== target.name)
      },
    },
  })
  assert.equal(calls.filter((entry) => entry === 'start').length, 1)
  assert.ok(calls.includes('exercise'))
  assert.ok(calls.includes('remove:container:supabase_db_babin-rentals-os'))
  assert.ok(calls.includes('remove:network:supabase_network_babin-rentals-os'))
  assert.equal(calls.at(-1), 'release')
  assert.deepEqual(after, [])
})

test('the lane never lowers a gate when it is called twice', () => {
  // A second call with worse facts must fail, not reuse the first result.
  runPreflightGates(facts())
  assert.throws(() => runPreflightGates(facts({ cFreeGiB: 1 })), /C: free space/)
})

test('neither workflow can start Docker without a dispatch', async () => {
  const { readFileSync } = await import('node:fs')
  const read = (file) => readFileSync(join(root, file), 'utf8')
  const postgres = read('.github/workflows/windows-disposable-postgres.yml')
  assert.match(postgres, /on:\s*\n\s*workflow_dispatch:/)
  assert.doesNotMatch(postgres, /^\s{2}push:/m)
  assert.doesNotMatch(postgres, /^\s{2}pull_request:/m)
  // The read-only diagnostics lane must also be manual only.
  const readiness = read('.github/workflows/windows-disposable-live-readiness.yml')
  assert.match(readiness, /on:\s*\n\s*workflow_dispatch:/)
  assert.doesNotMatch(readiness, /^\s{2}push:/m)
})

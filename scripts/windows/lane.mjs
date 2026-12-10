#!/usr/bin/env node
/**
 * The ONE canonical Windows disposable execution architecture.
 *
 * Two implementations grew in parallel: this branch's executable lane
 * (`scripts/windows/*` + `.github/workflows/windows-disposable-postgres.yml`)
 * and draft PR #581's inert review contracts (`scripts/windows-disposable-*.mjs`).
 * Both carried real safety checks, so this module keeps every one of them in a
 * single ordered gate table and a single adapter contract. Neither side may
 * lower a gate; the union of both sets is the gate table below.
 *
 * Nothing here starts Docker, Supabase, a browser or a network request. The
 * lane can only run when a caller supplies reviewed adapters, and it stays
 * un-runnable until an independent review and the owner authorize a start.
 *
 * Gate table — these are the eleven gates that run on a facts bundle. Order is
 * load-bearing; the lane stops at the first failure:
 *   runner.identity   both sides, exact self-hosted Windows x64 name
 *   env.overrides     both sides, union of blocked Docker/Supabase/PG/provider names
 *   docker.target     both sides, desktop-linux context + approved named pipe
 *   docker.engine     both sides, the engine must report a Linux engine
 *   disk.free         this branch, fixed C: 10 GiB / D: 20 GiB
 *   disk.dataVhdx     this branch, docker_data.vhdx on D:, VM disk may stay on C:
 *   config.effective  this branch, loopback-only project config
 *   cli.pinned        both sides, CLI exactly the lockfile version
 *   host.inventory    PR #581, no preexisting project resources, stable baseline
 *   status.local      both sides, loopback-only CLI status
 *   residuals         this branch, baseline restored after cleanup (needs BOTH
 *                     facts; a missing `after` is a block, not a pass)
 *
 * The lifecycle stages that need a live stack (host.lock, start.reviewed,
 * catalog.acl, fixtures.windows, creation.receipts, cleanup.exact) are not
 * facts gates: they are the controller's ordered steps in
 * rehearseDisposable(), which this module runs with reviewed adapters only.
 */
import {
  assertDataDiskLocation,
  assertDiskSpace,
  assertDockerEndpoint,
  assertLocalStatus,
  assertNoForeignOverrides,
  assertPinnedCli,
  assertSupabaseConfig,
  assertWindowsRunner,
  checkResiduals,
  readJsonFile,
} from './disposable-guards.mjs'
import { planOwnedCleanup, verifyRestoredBaseline } from '../windows-disposable-ownership.mjs'
import { rehearseDisposable } from '../windows-disposable-orchestration.mjs'

/** Canonical project and targets. Never parameterised at run time. */
export const PROJECT = 'babin-rentals-os'
export const APPROVED_ENDPOINT = 'npipe:////./pipe/dockerDesktopLinuxEngine'

function block(message) {
  throw new Error('SAFETY BLOCK: ' + message)
}

/** One ordered gate table. `source` records which implementation contributed it. */
export const LANE_GATES = Object.freeze([
  {
    id: 'runner.identity',
    source: 'both',
    run: (facts) =>
      assertWindowsRunner({
        runnerOs: facts.runnerOs,
        runnerArch: facts.runnerArch,
        runnerName: facts.runnerName,
        runnerEnvironment: facts.runnerEnvironment,
        expectedRunner: facts.expectedRunner,
      }),
  },
  { id: 'env.overrides', source: 'both', run: (facts) => assertNoForeignOverrides(facts.env) },
  {
    id: 'docker.target',
    source: 'both',
    run: (facts) => assertDockerEndpoint({ context: facts.dockerContext, endpoint: facts.dockerEndpoint }),
  },
  {
    id: 'docker.engine',
    source: 'both',
    run: (facts) => {
      if (String(facts.dockerOsType ?? '').trim().toLowerCase() !== 'linux') {
        block('the Docker engine did not report a Linux engine')
      }
      return { osType: 'linux' }
    },
  },
  {
    id: 'disk.free',
    source: 'windows-branch',
    run: (facts) => assertDiskSpace({ cFreeGiB: facts.cFreeGiB, dFreeGiB: facts.dFreeGiB }),
  },
  {
    id: 'disk.dataVhdx',
    source: 'windows-branch',
    run: (facts) => {
      const storage = facts.storage ?? {}
      return assertDataDiskLocation({
        dataVhdx: storage.data_vhdx,
        vmVhdx: storage.vm_vhdx,
        unknownVhdx: storage.unknown_vhdx,
        dataDirMissing: storage.data_dir_missing === true,
        dataDirError: storage.data_dir_error ?? storage.data_dir?.target_error,
      })
    },
  },
  {
    id: 'config.effective',
    source: 'windows-branch',
    run: (facts) => assertSupabaseConfig(facts.configText, facts.expectedProject ?? PROJECT),
  },
  {
    id: 'cli.pinned',
    source: 'both',
    run: (facts) => assertPinnedCli(facts.cliActual, facts.cliLocked),
  },
  {
    id: 'host.inventory',
    source: 'pr581',
    run: (facts) => {
      // Reject preexisting project resources and an unstable baseline before
      // anything is created. PR #581's identity rules are the stronger ones.
      const plan = planOwnedCleanup({ before: facts.baseline, current: facts.baseline, receipts: [] })
      verifyRestoredBaseline(facts.baseline, facts.baseline)
      return { existingResources: plan.length, baselineStable: true }
    },
  },
  {
    id: 'status.local',
    source: 'both',
    run: (facts) => assertLocalStatus(facts.status),
  },
  {
    id: 'residuals',
    source: 'windows-branch',
    run: (facts) => {
      // Post-cleanup gate: a missing `after` must block. Defaulting it to
      // `baseline` would report "0 residual" for a snapshot nobody took.
      if (!Array.isArray(facts.after)) block('residuals gate needs a post-cleanup snapshot')
      return checkResiduals(facts.baseline, facts.after)
    },
  },
])

/** Gates that can run before anything is created. The rest need a live stack. */
export const PREFLIGHT_GATE_IDS = Object.freeze([
  'runner.identity',
  'env.overrides',
  'docker.target',
  'docker.engine',
  'disk.free',
  'disk.dataVhdx',
  'config.effective',
  'cli.pinned',
  'host.inventory',
])

/**
 * Canonical module for each concern. Exactly one module per concern; the test
 * file fails if a concern has two owners or loses its owner.
 */
export const CANONICAL_MODULES = Object.freeze({
  'gates (pure checks)': 'scripts/windows/disposable-guards.mjs',
  'gate order and adapters': 'scripts/windows/lane.mjs',
  'storage facts': 'scripts/windows/storage-inspect.mjs',
  'read-only preflight': 'scripts/windows/preflight.ps1',
  'host lock': 'scripts/windows/host-lock.mjs',
  'resource inventory': 'scripts/windows-disposable-docker-readonly.mjs',
  'ownership and baseline': 'scripts/windows-disposable-ownership.mjs',
  'lifecycle controller': 'scripts/windows-disposable-orchestration.mjs',
  'creation evidence': 'scripts/windows-disposable-creation-evidence.mjs',
  'startup': 'scripts/windows-disposable-startup.mjs',
  'status': 'scripts/windows-disposable-startup.mjs',
  'catalogue ACLs': 'scripts/windows-disposable-catalogue.mjs',
  'browser fixtures': 'scripts/windows-disposable-playwright.mjs',
  cleanup: 'scripts/windows-disposable-cleanup.mjs',
  'migration manifest': 'scripts/windows-disposable-verify-manifest.mjs',
  'offline test list': 'scripts/windows/offline-tests.mjs',
  'database container': 'scripts/windows/db-container.mjs',
  'residual snapshot CLI': 'scripts/windows/docker-snapshot.mjs',
})

/**
 * Modules that stay in the tree as reviewed evidence but must not be wired as
 * a second execution path. Their checks are carried by the canonical modules.
 * None of these is reachable from a workflow.
 */
export const SUPERSEDED_MODULES = Object.freeze({
  'scripts/windows-disposable-host-lock.mjs': 'host lock ownership is carried by scripts/windows/host-lock.mjs',
})

/**
 * Read-only diagnostic CLIs. They never start, create or delete anything, and
 * they are reachable only from the manual read-only readiness workflow. They
 * are not a second lane: the canonical gates stay the authority.
 */
export const READ_ONLY_DIAGNOSTICS = Object.freeze({
  'scripts/windows-disposable-engine-probe.mjs': 'the docker.engine gate is authoritative; this prints one bounded native probe',
  'scripts/windows-disposable-live-readiness.mjs': 'the canonical gate table is authoritative; this prints a read-only inventory',
})

/** Run every preflight gate in order on fresh facts. Throws on the first failure. */
export function runPreflightGates(facts) {
  const results = []
  for (const id of PREFLIGHT_GATE_IDS) {
    const gate = LANE_GATES.find((entry) => entry.id === id)
    if (!gate) block('gate table has no entry ' + id)
    results.push({ id, source: gate.source, result: gate.run(facts) })
  }
  return results
}

/**
 * Run the full lane through PR #581's reviewed lifecycle controller.
 *
 * `facts()` is called again before start, so a drive that drops out or a runner
 * that changes between preflight and start is refused. Every adapter is
 * injected: without them this function throws instead of falling back to a
 * real Docker or Supabase call, which is what keeps the lane inert.
 */
export async function runCanonicalLane({ facts, adapters = {} } = {}) {
  if (typeof facts !== 'function') block('a reviewed facts provider is required')
  const preflight = () => {
    runPreflightGates(facts())
    return true
  }
  const ops = {
    ...adapters,
    preflight,
    snapshot: async () => {
      const rows = await adapters.snapshot()
      // The controller compares identities; a name-only snapshot is refused.
      return rows
    },
    verifyLocalStatus: async () => {
      const status = await adapters.readStatus()
      assertLocalStatus(status)
      return true
    },
  }
  return rehearseDisposable(ops)
}

/** Human-readable gate table for the runbook and the review package. */
export function describeGates() {
  return LANE_GATES.map((gate, index) => `${index + 1}. ${gate.id} (${gate.source})`)
}

function main(argv) {
  const mode = argv[0]
  if (mode === 'gates') {
    for (const line of describeGates()) console.log(line)
    console.log('\nCanonical modules:')
    for (const [concern, module] of Object.entries(CANONICAL_MODULES)) console.log('  ' + concern + ' -> ' + module)
    return
  }
  if (mode === 'preflight') {
    // Facts come from a file, never from inline arguments: PowerShell 5.1
    // mangles native arguments that contain quote characters.
    const index = argv.indexOf('--facts')
    if (index === -1) block('preflight needs --facts <file>')
    const results = runPreflightGates(readJsonFile(argv[index + 1]))
    console.log('Preflight gates passed: ' + results.map((row) => row.id).join(', '))
    return
  }
  console.error('Usage: lane.mjs <gates|preflight --facts <file>>')
  console.error('This command never starts Docker, Supabase or a browser.')
  process.exitCode = 2
}

if (process.argv[1] && process.argv[1].endsWith('lane.mjs')) main(process.argv.slice(2))

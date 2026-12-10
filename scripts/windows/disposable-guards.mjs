#!/usr/bin/env node
/**
 * Fail-closed guards for the Windows disposable PostgreSQL acceptance lane.
 *
 * Pure functions only: every check takes already-collected facts and either
 * returns a plain result or throws. Nothing here starts Docker, Supabase or a
 * network request, so the checks are unit-testable and safe to run first.
 *
 * Used by .github/workflows/windows-disposable-postgres.yml and by
 * scripts/windows/preflight.ps1. No credential value is ever printed.
 */
import { readFileSync } from 'node:fs'

/** Docker Desktop's Linux engine on Windows. Any other endpoint is refused. */
export const APPROVED_DOCKER_ENDPOINT = 'npipe:////./pipe/dockerDesktopLinuxEngine'

/** Conservative review thresholds from the acceptance brief, not vendor limits. */
export const DISK_MINIMUMS_GIB = { c: 10, d: 20 }

/** Local stack ports from supabase/config.toml. */
export const LOCAL_PORTS = { api: 54321, db: 54322, studio: 54323 }

/**
 * Environment names that can redirect a run away from the disposable local
 * stack. If any is set, the run stops. Names are reported; values never are.
 */
export const BLOCKED_ENV_NAMES = [
  'DOCKER_HOST',
  'DOCKER_CONTEXT',
  'DOCKER_TLS_VERIFY',
  'DOCKER_CERT_PATH',
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_DB_URL',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_PROJECT_ID',
  'DATABASE_URL',
  'PGHOST',
  'PGPASSWORD',
  'PGPORT',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'DOCKER_CONFIG',
  'PGDATABASE',
  'PGSERVICE',
]

/**
 * Families that can also redirect or authenticate a run. Draft PR #581 blocked
 * these as patterns; the canonical lane keeps both sets, so no name that either
 * implementation refused can now pass.
 */
export const BLOCKED_ENV_PATTERNS = [
  /^DOCKER_/i,
  /^SUPABASE_/i,
  /^VITE_SUPABASE_/i,
  /^PG[A-Z]/i,
  /^DATABASE_URL$/i,
  /^OPENAI_API_KEY$/i,
  /^RESEND_/i,
  /^SMTP_/i,
  /^AWS_/i,
  /^S3_/i,
  /^GITHUB_TOKEN$/i,
  /^GH_TOKEN$/i,
]

function fail(message) {
  throw new Error('SAFETY BLOCK: ' + message)
}

/** Self-hosted Windows x64 only. Hosted Windows runners are refused. */
export function assertWindowsRunner(facts) {
  const { runnerOs, runnerArch, runnerName, expectedRunner, runnerEnvironment } = facts ?? {}
  if (runnerOs !== 'Windows') fail('runner OS must be Windows, got ' + String(runnerOs))
  if (runnerArch !== 'X64') fail('runner arch must be X64, got ' + String(runnerArch))
  if (runnerEnvironment === 'github-hosted') fail('hosted runner refused; this lane is self-hosted only')
  if (!expectedRunner) fail('no expected runner name was supplied')
  if (String(runnerName ?? '').toLowerCase() !== String(expectedRunner).toLowerCase()) {
    fail('runner identity mismatch: expected ' + expectedRunner)
  }
  return { runnerName: String(runnerName), runnerOs, runnerArch }
}

/** Only the approved local named pipe may be used. */
export function assertDockerEndpoint(facts) {
  const { context, endpoint } = facts ?? {}
  if (context && context !== 'desktop-linux') fail('docker context must be desktop-linux, got ' + String(context))
  if (String(endpoint ?? '').trim() !== APPROVED_DOCKER_ENDPOINT) {
    fail('docker endpoint must be ' + APPROVED_DOCKER_ENDPOINT)
  }
  return { context: 'desktop-linux', endpoint: APPROVED_DOCKER_ENDPOINT }
}

/** Refuse overrides before they can point Docker or Supabase at another host. */
export function assertNoForeignOverrides(env) {
  const source = env ?? {}
  const present = Object.keys(source)
    .filter((name) => String(source[name] ?? '').trim() !== '')
    .filter((name) => BLOCKED_ENV_NAMES.includes(name) || BLOCKED_ENV_PATTERNS.some((pattern) => pattern.test(name)))
  if (present.length > 0) fail('unexpected environment override(s): ' + present.join(', '))
  return { checked: BLOCKED_ENV_NAMES.length + BLOCKED_ENV_PATTERNS.length }
}

/** C: and D: free space gates. The gate is never lowered at runtime. */
export function assertDiskSpace(facts) {
  const { cFreeGiB, dFreeGiB } = facts ?? {}
  const c = Number(cFreeGiB)
  const d = Number(dFreeGiB)
  if (!Number.isFinite(c) || !Number.isFinite(d)) fail('free space for C: and D: must both be measured')
  if (c < DISK_MINIMUMS_GIB.c) {
    fail(`C: free space ${c.toFixed(2)} GiB is below the ${DISK_MINIMUMS_GIB.c} GiB gate; activation stops`)
  }
  if (d < DISK_MINIMUMS_GIB.d) {
    fail(`D: free space ${d.toFixed(2)} GiB is below the ${DISK_MINIMUMS_GIB.d} GiB gate; activation stops`)
  }
  return { cFreeGiB: c, dFreeGiB: d }
}

/**
 * The Docker DATA disk must live on D:.
 *
 * The VM operating-system disk (`wsl\main\ext4.vhdx`) is a different file that
 * stays on C: on a normal install and holds no images, containers or volumes,
 * so it may stay where it is. Requiring every VHDX to be on D: made this gate
 * impossible to pass and hid the real question: where is `docker_data.vhdx`?
 */
export function assertDataDiskLocation(facts) {
  const { dataVhdx, vmVhdx, unknownVhdx, dataDirMissing, dataDirError } = facts ?? {}
  const toList = (value) => (Array.isArray(value) ? value.map((p) => String(p).trim()).filter(Boolean) : [])
  const data = toList(dataVhdx)
  const vm = toList(vmVhdx)
  const unknown = toList(unknownVhdx)
  if (unknown.length > 0) {
    fail('unrecognised VHDX file(s); the data disk cannot be proven: ' + unknown.join(', '))
  }
  // "Missing" and "unreadable" both block. Naming the reason tells a failing USB
  // drive apart from a mistyped disk image location.
  if (dataDirMissing) {
    const reason = String(dataDirError ?? '').trim()
    fail(
      'the Docker data disk directory is missing' +
        (reason ? ' or unreadable (' + reason + ')' : '') +
        '; disk image location is unproven',
    )
  }
  if (data.length === 0) fail('no Docker data disk (docker_data.vhdx) was found; disk image location is unproven')
  if (data.length > 1) fail('more than one Docker data disk was found: ' + data.join(', '))
  const dataDisk = data[0]
  if (!/^d:[\\/]/i.test(dataDisk)) fail('the Docker data disk is not on D:, found ' + dataDisk)
  return { dataDisk, vmDiskCount: vm.length }
}

/** `supabase status -o json` must describe the loopback disposable stack. */
export function assertLocalStatus(status) {
  if (!status || typeof status !== 'object') fail('supabase status is missing')
  let api
  let db
  try {
    api = new URL(status.API_URL)
    db = new URL(status.DB_URL)
  } catch {
    fail('supabase status URLs cannot be parsed')
  }
  const loopback = new Set(['127.0.0.1', 'localhost', '[::1]'])
  if (!loopback.has(api.hostname) || api.protocol !== 'http:' || Number(api.port) !== LOCAL_PORTS.api) {
    fail('Supabase API must be http://127.0.0.1:' + LOCAL_PORTS.api)
  }
  if (api.pathname !== '/' || api.search || api.hash || api.username || api.password) fail('Supabase API URL must be bare')
  if (!loopback.has(db.hostname) || db.protocol !== 'postgresql:' || Number(db.port) !== LOCAL_PORTS.db || db.pathname !== '/postgres') {
    fail('Supabase DB must be postgresql://127.0.0.1:' + LOCAL_PORTS.db + '/postgres')
  }
  if (db.search || db.hash) fail('Supabase DB URL must be bare')
  return { api: api.origin, dbPort: LOCAL_PORTS.db }
}

/** Read a JSON file written by PowerShell, which may add a UTF-8 BOM. */
export function readJsonFile(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  return JSON.parse(text)
}

/** Read `supabase status -o json` safely. Returns the parsed object. */
export function readLocalStatus(file) {
  let parsed
  try {
    parsed = readJsonFile(file)
  } catch {
    fail('supabase status JSON could not be read')
  }
  assertLocalStatus(parsed)
  return parsed
}

/** The CLI version must equal the exact version npm ci installed from the lockfile. */
export function assertPinnedCli(actual, locked) {
  const want = String(locked ?? '').trim()
  const got = String(actual ?? '').trim()
  if (!/^\d+\.\d+\.\d+$/.test(want)) fail('the lockfile version could not be read; pinning is unproven')
  if (!got) fail('the Supabase CLI did not report a version')
  if (got !== want) fail('Supabase CLI ' + got + ' does not match the locked ' + want)
  return { version: got }
}

/**
 * `supabase/config.toml` must describe this project and only loopback hosts.
 * A remote URL in the config is a stop: the run would not be disposable.
 */
export function assertSupabaseConfig(text, expectedProject) {
  const source = String(text ?? '')
  if (!source.trim()) fail('supabase/config.toml is missing')
  const lines = source.split(/\r?\n/).filter((line) => !line.trim().startsWith('#'))
  const body = lines.join('\n')
  const project = /^\s*project_id\s*=\s*"([^"]+)"/m.exec(body)?.[1]
  if (!project) fail('supabase/config.toml has no project_id')
  if (expectedProject && project !== expectedProject) {
    fail('config project_id ' + project + ' is not ' + expectedProject)
  }
  const urls = body.match(/https?:\/\/[^\s"',\]]+/g) ?? []
  const foreign = urls.filter((raw) => {
    try {
      return !new Set(['127.0.0.1', 'localhost', '[::1]']).has(new URL(raw).hostname)
    } catch {
      return true
    }
  })
  if (foreign.length > 0) fail('config points at a non-loopback endpoint: ' + foreign.join(', '))
  for (const [name, port] of Object.entries(LOCAL_PORTS)) {
    if (!new RegExp('port\\s*=\\s*' + port + '\\b').test(body)) {
      fail('config does not declare the local ' + name + ' port ' + port)
    }
  }
  return { project, urls: urls.length }
}

/** Snapshot entries are `{kind, name}`. Comparison is by identity, never by partial name. */
export function checkResiduals(baseline, after) {
  const key = (r) => String(r?.kind) + ':' + String(r?.name)
  const before = new Set((Array.isArray(baseline) ? baseline : []).map(key))
  const now = (Array.isArray(after) ? after : []).map(key)
  const residual = now.filter((k) => !before.has(k))
  if (residual.length > 0) fail('project resources remain after cleanup: ' + residual.join(', '))
  return { residual: 0, checked: now.length }
}

/** Only resources that carry this project's compose label may be stopped. */
export function assertProjectOwned(resource, expectedProject) {
  const project = resource?.project
  if (!expectedProject) fail('expected project id is missing')
  if (project !== expectedProject) fail('resource does not belong to ' + expectedProject)
  return true
}

function main(argv) {
  const mode = argv[0]
  const valueFor = (flag) => {
    const i = argv.indexOf(flag)
    return i === -1 ? undefined : argv[i + 1]
  }
  try {
    if (mode === 'runner') {
      const result = assertWindowsRunner({
        runnerOs: process.env.RUNNER_OS,
        runnerArch: process.env.RUNNER_ARCH,
        runnerName: process.env.RUNNER_NAME,
        runnerEnvironment: process.env.RUNNER_ENVIRONMENT,
        expectedRunner: valueFor('--expected'),
      })
      console.log('Runner accepted: ' + result.runnerName + ' (' + result.runnerArch + ')')
    } else if (mode === 'env') {
      const result = assertNoForeignOverrides(process.env)
      console.log('No foreign Docker/Supabase/PostgreSQL overrides among ' + result.checked + ' checked names.')
    } else if (mode === 'docker') {
      const result = assertDockerEndpoint({
        context: valueFor('--context'),
        endpoint: valueFor('--endpoint'),
      })
      console.log('Docker endpoint accepted: ' + result.endpoint)
    } else if (mode === 'disk') {
      const result = assertDiskSpace({ cFreeGiB: valueFor('--c'), dFreeGiB: valueFor('--d') })
      console.log('Free space accepted: C: ' + result.cFreeGiB + ' GiB, D: ' + result.dFreeGiB + ' GiB.')
    } else if (mode === 'vhdx') {
      const factsFile = valueFor('--facts')
      if (factsFile) {
        // PowerShell 5.1 mangles native arguments that contain quote characters,
        // so the preflight hands over a JSON file instead of an inline list.
        const facts = readJsonFile(factsFile)
        const result = assertDataDiskLocation({
          dataVhdx: facts?.data_vhdx,
          vmVhdx: facts?.vm_vhdx,
          unknownVhdx: facts?.unknown_vhdx,
          dataDirMissing: facts?.data_dir_missing === true,
          dataDirError: facts?.data_dir_error ?? facts?.data_dir?.target_error,
        })
        console.log(
          'Docker data disk accepted on D: (' + result.dataDisk + '); VM disk(s) left in place: ' + result.vmDiskCount + '.',
        )
        return
      }
      const parse = (flag) => {
        const raw = valueFor(flag)
        if (raw === undefined) return []
        try {
          const parsed = JSON.parse(raw)
          return Array.isArray(parsed) ? parsed : []
        } catch {
          fail('the VHDX list for ' + flag + ' is not JSON')
        }
      }
      const result = assertDataDiskLocation({
        dataVhdx: parse('--data'),
        vmVhdx: parse('--vm'),
        unknownVhdx: parse('--unknown'),
        dataDirMissing: valueFor('--data-dir-missing') === 'true',
        dataDirError: valueFor('--data-dir-error'),
      })
      console.log('Docker data disk accepted on D: (' + result.dataDisk + '); VM disk(s) left in place: ' + result.vmDiskCount + '.')
    } else if (mode === 'residuals') {
      const result = checkResiduals(readJsonFile(valueFor('--baseline')), readJsonFile(valueFor('--after')))
      console.log('No residual project resources (' + result.checked + ' checked).')
    } else if (mode === 'config') {
      const result = assertSupabaseConfig(readFileSync(valueFor('--file'), 'utf8'), valueFor('--project'))
      console.log('Config accepted: project ' + result.project + ', ' + result.urls + ' loopback URL(s).')
    } else if (mode === 'cli') {
      const result = assertPinnedCli(valueFor('--actual'), valueFor('--locked'))
      console.log('Supabase CLI accepted: ' + result.version + '.')
    } else if (mode === 'status') {
      const status = readLocalStatus(valueFor('--file'))
      console.log('Local stack accepted: API ' + status.api + ', DB port ' + status.dbPort + '.')
    } else {
      console.error('Usage: disposable-guards.mjs <runner|env|docker|disk|vhdx|residuals|config|cli|status> [flags]')
      console.error('  vhdx --facts <file>   (or --data/--vm/--unknown/--data-dir-missing for tests)')
      process.exit(2)
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'guard failed')
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1].endsWith('disposable-guards.mjs')) main(process.argv.slice(2))

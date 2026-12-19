/**
 * T0-11: One local equivalent of the CI verification commands.
 * No external services or deployments are invoked here. Database checks use isolated local PGlite only.
 * Drift against .github/workflows/ci.yml is a hard error, never a silent skip.
 *
 * 18 Dec 2026 (docs/DEVELOPMENT-WORKFLOW.md): CI is one job. The unit tests run once and the
 * coverage comes from that same pass, so there is one test-and-coverage gate and no separate test gate.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// The install line CI runs first. Keep it identical to the install run: line in
// .github/workflows/ci.yml, and change both in the same commit.
const CI_INSTALL = 'npm ci --prefer-offline'

// Keep this ordered list identical to the verification commands in ci.yml, in the same order.
// The npm ci setup step and artifact uploads are intentionally not local gates.
export const GATES = Object.freeze([
  { label: 'Typecheck', command: 'npm', args: ['run', 'typecheck'] },
  { label: 'Lint source', command: 'npm', args: ['run', 'lint'] },
  { label: 'Local API verification safety guards', command: 'npm', args: ['run', 'test:local-api-guards'] },
  // One pass: the unit tests and their coverage. --quick runs the same tests without coverage.
  { label: 'Unit tests and coverage, one pass (offline mock backend)', command: 'npm', args: ['run', 'test:coverage'], quickArgs: ['run', 'test'], mock: true, coverage: true },
  { label: 'Migrations build from scratch', command: 'npm', args: ['run', 'check:pglite'] },
  { label: 'Migration planner fail-closed and regression selftests', command: 'npm', args: ['run', 'db:plan:selftest'] },
  { label: 'Booking and invoice financial integrity', command: 'node', args: ['scripts/test-booking-financial-integrity.mjs'] },
  { label: 'Authenticated security and branch-Reset regressions', command: 'npm', args: ['run', 'check:security'] },
  { label: 'Lifecycle', command: 'npm', args: ['run', 'check:lifecycle'] },
  { label: 'Record sections, equipment lifecycle and membership RPC contracts', command: 'npm', args: ['run', 'test:server-contracts'] },
  { label: 'Verified partial serial and quantity Return reservations', command: 'npm', args: ['run', 'test:partial-return'] },
  { label: 'PROGRESS.md carries Completion and Remaining', command: 'npm', args: ['run', 'lint:progress'] },
  { label: 'Completion receipt integrity', command: 'node', args: ['--test', 'scripts/test-receipt.test.mjs'] },
  { label: 'Page shell design invariants', command: 'npm', args: ['run', 'lint:shell'] },
  { label: 'Staff UI contains no developer notes', command: 'npm', args: ['run', 'lint:ui-copy'] },
  { label: 'Contrast (WCAG AA, light + dark)', command: 'npm', args: ['run', 'check:contrast'] },
  { label: 'No fixture imports in production code', command: 'npm', args: ['run', 'check:fixtures'] },
  { label: 'Production bundle', command: 'npx', args: ['vite', 'build'] },
])

export function commandText(gate) {
  return `${gate.command} ${gate.args.join(' ')}`
}

// A step's `run:` key sits at 8 spaces, under `      - name:`. Any other shape is not read, so a
// command moved elsewhere in the file shows up as drift instead of being guessed at.
const RUN_KEY = /^( {8})run:\s*(.*?)\s*$/
const BLOCK_SCALAR = /^[|>][+-]?\d*$/

/**
 * The commands of every `run:` step, in file order: a single-line value is one command, and each
 * non-blank line of a `|` or `>` block is one command. Blank lines and `#` comment lines are skipped.
 */
export function ciRunCommands(workflow) {
  const lines = workflow.split(/\r?\n/)
  const commands = []
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(RUN_KEY)
    if (!match) continue
    const value = match[2]
    if (!BLOCK_SCALAR.test(value)) {
      commands.push(value)
      continue
    }
    for (i++; i < lines.length; i++) {
      const line = lines[i]
      if (line.trim() === '') continue
      if (line.length - line.trimStart().length <= match[1].length) {
        i--
        break
      }
      const command = line.trim()
      if (!command.startsWith('#')) commands.push(command)
    }
  }
  return commands
}

/** Require an exact match, including order, with each CI job's verification commands. */
export function assertMatchesCi(workflow, gates = GATES) {
  // Fail closed on any unexpected command, rather than guess at YAML.
  const allRuns = ciRunCommands(workflow)

  if (!allRuns.includes(CI_INSTALL)) {
    throw new Error(`CI drift: expected "${CI_INSTALL}" setup before the verification gates`)
  }
  const jobs = []
  let current = null
  for (const cmd of allRuns) {
    if (cmd === CI_INSTALL) {
      if (current) jobs.push(current)
      current = []
    } else if (current) {
      current.push(cmd)
    }
  }
  if (current) jobs.push(current)

  const expected = gates.map(commandText)
  for (let j = 0; j < jobs.length; j++) {
    const actual = jobs[j]
    if (actual.length !== expected.length) {
      throw new Error(`CI drift in job ${j + 1}: ${actual.length} verification commands in ci.yml, ${expected.length} in run-gates.mjs`)
    }
    for (let i = 0; i < expected.length; i++) {
      if (actual[i] !== expected[i]) {
        throw new Error(`CI drift at gate ${i + 1} (job ${j + 1}): CI has "${actual[i]}"; local has "${expected[i]}"`)
      }
    }
  }
  return true
}

/** --quick keeps every gate and runs the unit tests without coverage instrumentation. */
export function selectedGates(quick = false, gates = GATES) {
  if (!quick) return [...gates]
  return gates.map(gate => (gate.quickArgs ? { ...gate, args: gate.quickArgs, coverage: false } : gate))
}

/** Injectable executor permits fail-fast tests without executing application code. */
export async function runSequence(gates, execute, now = () => Date.now()) {
  const results = []
  for (const gate of gates) {
    const start = now()
    let code = 1
    try {
      code = await execute(gate)
    } catch (error) {
      console.error(`[gates] ${gate.label}: ${error instanceof Error ? error.message : String(error)}`)
    }
    results.push({ label: gate.label, code, ms: Math.max(0, now() - start) })
    if (code !== 0) break
  }
  return results
}

function spawnGate(gate) {
  return new Promise((resolve, reject) => {
    // On Windows npm and npx are .cmd shims; the shell flag is required there, and
    // commands/arguments are the fixed, audited literals above (never user input).
    const isShim = gate.command === 'npm' || gate.command === 'npx'
    const cmd = isShim ? (process.platform === 'win32' ? `${gate.command}.cmd` : gate.command) : process.execPath
    const env = { ...process.env }
    if (gate.mock) {
      // Defense in depth. T0-10's test runner also forces these values.
      env.VITE_DATA_SOURCE = 'mock'
      env.VITE_SUPABASE_URL = 'http://mock.invalid'
      env.VITE_SUPABASE_ANON_KEY = 'mock-anon-key'
      env.VITE_DEV_AUTH_BYPASS = 'false'
    }
    const child = spawn(cmd, gate.args, {
      cwd: root,
      env,
      stdio: 'inherit',
      windowsHide: true,
      shell: isShim && process.platform === 'win32',
    })
    child.once('error', reject)
    child.once('close', (code, signal) => resolve(code ?? (signal ? 1 : 1)))
  })
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.some(arg => arg !== '--quick' && arg !== '--help') || argv.filter(arg => arg === '--quick').length > 1) {
    console.error('Usage: npm run gates [-- --quick]')
    return 2
  }
  if (argv.includes('--help')) {
    console.log('Usage: npm run gates [-- --quick]\nFull checks mirror CI, with the unit tests run once and coverage taken from that pass; --quick runs the same tests without coverage.')
    return 0
  }

  try {
    assertMatchesCi(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'))
  } catch (error) {
    console.error(`[gates] ${error instanceof Error ? error.message : String(error)}`)
    return 2
  }

  const quick = argv.includes('--quick')
  const steps = selectedGates(quick)
  console.log(`[gates] ${quick ? 'QUICK: unit tests run without coverage (not a full release gate)' : 'FULL'} · ${steps.length} steps · CI order verified`)
  const results = await runSequence(steps, async (gate) => {
    console.log(`\n[gates] ${gate.label} → ${commandText(gate)}`)
    return spawnGate(gate)
  })
  console.log('\n[gates] Results')
  for (const item of results) {
    console.log(`  ${item.code === 0 ? 'PASS' : 'FAIL'}  ${item.label}  ${(item.ms / 1000).toFixed(1)}s`)
  }
  if (quick) console.log('  NOTE  Unit tests ran without coverage (--quick)')
  const passed = results.length === steps.length && results.every(item => item.code === 0)
  if (!passed) console.error(`[gates] STOPPED on failure; ${steps.length - results.length} further step(s) not run`)
  console.log(`[gates] ${passed ? (quick ? 'QUICK PASS (coverage unverified)' : 'PASS') : 'FAIL'}`)
  return passed ? 0 : 1
}

// Importing this module from node:test never starts the full suite.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main()
}

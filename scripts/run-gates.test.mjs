import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GATES, assertMatchesCi, ciRunCommands, commandText, runSequence, selectedGates, main } from './run-gates.mjs'

const ci = () => readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8')

test('local verification list mirrors every CI gate and its order', () => {
  assert.equal(assertMatchesCi(ci()), true)
  assert.equal(GATES.length, 18)
  assert.equal(commandText(GATES[3]), 'npm run test:coverage')
  assert.equal(commandText(GATES[14]), 'npm run lint:ui-copy')
  assert.equal(commandText(GATES[17]), 'npx vite build')
})

test('the unit tests run once: one test-and-coverage gate and no separate test gate', () => {
  const commands = GATES.map(commandText)
  assert.equal(commands.filter(command => command === 'npm run test:coverage').length, 1)
  assert.equal(commands.includes('npm run test'), false)
  assert.equal(commands.includes('npm test'), false)
})

test('CI drift rejects a removed UI-copy gate (never silently skip)', () => {
  assert.throws(() => assertMatchesCi(ci().replace('          npm run lint:ui-copy', '          npm run lint')), /CI drift at gate 15 \(job 1\): CI has "npm run lint"; local has "npm run lint:ui-copy"/)
})

test('CI drift rejects a removed fixture-import gate', () => {
  assert.throws(() => assertMatchesCi(ci().replaceAll('          npm run check:fixtures', '          npm run lint')), /CI drift at gate 17 \(job 1\): CI has "npm run lint"; local has "npm run check:fixtures"/)
})

test('CI drift rejects a missing migration planner safety gate', () => {
  assert.throws(() => assertMatchesCi(ci().replaceAll('          npm run db:plan:selftest', '          npm run typecheck')), /CI drift at gate 6 \(job 1\): CI has "npm run typecheck"; local has "npm run db:plan:selftest"/)
})

test('CI drift rejects a verification command added to a block', () => {
  assert.throws(() => assertMatchesCi(ci().replace('          npm run check:fixtures', '          npm run check:fixtures\n          npm run extra')), /CI drift in job 1: 19 verification commands in ci.yml, 18 in run-gates.mjs/)
})

test('CI drift rejects a verification command added as a single-line step', () => {
  const yml = ci().replace('      - name: Build production bundle', '      - name: Extra\n        run: npm run extra\n\n      - name: Build production bundle')
  assert.throws(() => assertMatchesCi(yml), /CI drift/)
})

test('a workflow without the install line is rejected', () => {
  assert.throws(() => assertMatchesCi('jobs:\n  v:\n    steps:\n      - name: x\n        run: npm run typecheck\n'), /expected "npm ci --prefer-offline" setup/)
})

test('ciRunCommands reads single-line values and block scalars in file order, skipping blanks and comments', () => {
  const yml = [
    'jobs:',
    '  verify:',
    '    steps:',
    '      - name: Install',
    '        run: npm ci --prefer-offline',
    '',
    '      - name: Checks',
    '        run: |',
    '          npm run typecheck',
    '',
    '          # a shell comment',
    '          npm run lint',
    '      - name: Guards',
    '        run: npm run test:local-api-guards',
    '      - name: Folded',
    '        run: >-',
    '          npm run check:contrast',
    '      - name: Upload',
    '        uses: actions/upload-artifact@v4',
  ].join('\n')
  assert.deepEqual(ciRunCommands(yml), ['npm ci --prefer-offline', 'npm run typecheck', 'npm run lint', 'npm run test:local-api-guards', 'npm run check:contrast'])
})

test('ciRunCommands gives the same commands for CRLF files', () => {
  const lf = ci()
  assert.deepEqual(ciRunCommands(lf.replace(/\n/g, '\r\n')), ciRunCommands(lf))
})

test('--quick keeps every gate and runs the unit tests without coverage', () => {
  const full = selectedGates(false)
  const quick = selectedGates(true)
  assert.equal(full.length, 18)
  assert.equal(quick.length, 18)
  assert.equal(full[3].coverage, true)
  assert.equal(commandText(full[3]), 'npm run test:coverage')
  assert.equal(quick[3].coverage, false)
  assert.equal(commandText(quick[3]), 'npm run test')
  assert.equal(quick[3].mock, true)
  quick.forEach((step, index) => {
    if (index !== 3) assert.equal(step, full[index])
  })
})

test('first failed gate stops execution; later gates are not executed', async () => {
  const calls = []
  let clock = 0
  const results = await runSequence(GATES, async (gate) => {
    calls.push(gate.label)
    clock += 1500
    return calls.length === 3 ? 5 : 0
  }, () => clock)
  assert.equal(results.length, 3)
  assert.equal(results[2].code, 5)
  assert.equal(results[2].ms, 1500)
  assert.deepEqual(calls, GATES.slice(0, 3).map(g => g.label))
})

test('an executor exception also blocks subsequent gates', async () => {
  const calls = []
  const results = await runSequence(GATES, async (gate) => {
    calls.push(gate.label)
    throw new Error('mocked process spawn error')
  })
  assert.equal(results.length, 1)
  assert.equal(results[0].code, 1)
  assert.equal(calls.length, 1)
})

test('unknown flags are rejected before running any tasks', async () => {
  assert.equal(await main(['--not-allowed']), 2)
  assert.equal(await main(['--quick', '--quick']), 2)
})

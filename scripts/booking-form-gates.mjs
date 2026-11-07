// Run the canonical gate sequence. Limit only test
// concurrency on this shared workstation; every test and coverage check still runs.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { GATES, assertMatchesCi, runSequence } from './run-gates.mjs'

assertMatchesCi(readFileSync('.github/workflows/ci.yml', 'utf8'))
const results = await runSequence(GATES, gate => new Promise((resolve, reject) => {
  const npm = gate.command === 'npm'
  const args = [...gate.args]
  if (gate.mock) args.push('--', '--maxWorkers=4', '--minWorkers=1')
  console.log(`\n[booking gates] ${gate.label}`)
  const child = spawn(npm ? 'npm.cmd' : process.execPath, args, {
    cwd: process.cwd(), windowsHide: true, shell: npm,
    env: { ...process.env, ...(gate.mock ? { VITE_DATA_SOURCE: 'mock', VITE_SUPABASE_URL: 'http://mock.invalid', VITE_SUPABASE_ANON_KEY: 'mock-anon-key', VITE_DEV_AUTH_BYPASS: 'false' } : {}) },
    stdio: 'inherit',
  })
  child.once('error', reject)
  child.once('close', code => resolve(code ?? 1))
}))
writeFileSync('artifacts/booking-gates-final.json', JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
if (results.length !== GATES.length || results.some(result => result.code !== 0)) process.exitCode = 1

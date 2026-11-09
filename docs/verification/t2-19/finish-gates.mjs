// Same required checks/order, with full Vitest suites bounded to two workers.
// The first three checks already passed in the original full gate invocation.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { GATES, assertMatchesCi, commandText, runSequence } from '../../../scripts/run-gates.mjs'
import { verificationSourceHash } from '../../../scripts/test-receipt.mjs'

const root = process.cwd()
assertMatchesCi(fs.readFileSync('.github/workflows/ci.yml','utf8'))
const original = fs.readFileSync('t2-19-final-gates-20261109.log','utf8')
if (!original.includes('[gates] Test (offline mock backend)')) throw new Error('The preceding typecheck, lint and API safety gates did not finish.')
const sourceHash = verificationSourceHash(root)
const attempt = JSON.parse(fs.readFileSync('.test-result.json','utf8'))
if (attempt.sourceHash !== sourceHash) throw new Error('Source changed since the original gate sequence.')
const remaining = GATES.slice(3).map(gate => ({ ...gate,
  args: gate.mock ? [...gate.args, '--', '--maxWorkers=2', '--minWorkers=1'] : [...gate.args],
}))
console.log('Inherited PASS: typecheck, lint, local API safety guards; see t2-19-final-gates-20261109.log.')
console.log('Running all 14 remaining gates in order, including full test and coverage suites with two workers.')
const executed = await runSequence(remaining, gate => new Promise((resolve,reject) => {
  console.log(`\n[gates] ${gate.label} -> ${commandText(gate)}`)
  const env = { ...process.env }
  if (gate.mock) Object.assign(env,{ VITE_DATA_SOURCE:'mock',VITE_SUPABASE_URL:'http://mock.invalid',VITE_SUPABASE_ANON_KEY:'mock-anon-key',VITE_DEV_AUTH_BYPASS:'false' })
  const npm = gate.command === 'npm'
  const child = spawn(npm ? (process.platform==='win32'?'npm.cmd':'npm') : process.execPath,gate.args,{
    cwd:root,env,stdio:'inherit',windowsHide:true,shell:npm&&process.platform==='win32',
  })
  child.once('error',reject);child.once('close',code=>resolve(code??1))
}))
const unchanged = verificationSourceHash(root) === sourceHash
const success = unchanged && executed.length === remaining.length && executed.every(gate=>gate.code===0)
const result = {sourceHash,sourceUnchanged:unchanged,success,
  inherited:GATES.slice(0,3).map(gate=>({command:commandText(gate),status:'PASS',evidence:'t2-19-final-gates-20261109.log'})),executed}
fs.writeFileSync(path.join('docs/verification/t2-19','gate-results.json'),JSON.stringify(result,null,2)+'\n')
console.log('\n[gates] Results')
for(const gate of executed)console.log(`  ${gate.code===0?'PASS':'FAIL'} ${gate.label} ${(gate.ms/1000).toFixed(1)}s`)
console.log(success?'[gates] All 17 required checks PASS; full suites, bounded workers.':'[gates] FAIL or source changed')
process.exitCode=success?0:1

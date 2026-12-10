import test from 'node:test'
import assert from 'node:assert/strict'
import { requireReviewedStartup,verifyLocalStatus,createReviewedStartupAdapter,REVIEWED_CONFIG_BLOB } from './windows-disposable-startup.mjs'
const ctx={root:'D:\\runner\\checkout',env:{PATH:'local'},runner:'BABIN-WIN-01',platform:'win32',project:'babin-rentals-os',endpoint:'npipe:////./pipe/dockerDesktopLinuxEngine',configReviewed:true,fixturesReviewed:true,hostExclusive:true,ownerAuthorized:true,cleanupReady:true,linkedProjectPresent:false,envFilesPresent:false,activeConfigBlob:REVIEWED_CONFIG_BLOB}
test('uses exact repository-local executable',()=>assert.match(requireReviewedStartup(ctx).executable,/cli-windows-x64\\bin\\supabase.exe$/))
test('owner authorization required',()=>assert.throws(()=>requireReviewedStartup({...ctx,ownerAuthorized:false}),/gate/))
test('cleanup readiness required',()=>assert.throws(()=>requireReviewedStartup({...ctx,cleanupReady:false}),/gate/))
test('linked project not permitted',()=>assert.throws(()=>requireReviewedStartup({...ctx,linkedProjectPresent:true}),/isolation/))
test('rejects hosted environment override',()=>assert.throws(()=>requireReviewedStartup({...ctx,env:{SUPABASE_WORKDIR:'other'}}),/override/))
test('rejects dotenv uncertainty',()=>assert.throws(()=>requireReviewedStartup({...ctx,envFilesPresent:undefined}),/isolation/))
test('rejects other runner',()=>assert.throws(()=>requireReviewedStartup({...ctx,runner:'other'}),/runner/))
test('requires strict localhost endpoints',()=>{assert.equal(verifyLocalStatus({API_URL:'http://127.0.0.1:54321',DB_URL:'postgresql://postgres:local@127.0.0.1:54322/postgres'}),true);assert.throws(()=>verifyLocalStatus({API_URL:'https://example.com',DB_URL:'postgresql://127.0.0.1:54322/postgres'}),/endpoint/)})
test('missing native adapter cannot execute',()=>assert.throws(()=>createReviewedStartupAdapter({}),/adapters/))
test('committed developer config is refused as the active profile',()=>assert.throws(()=>requireReviewedStartup({...ctx,activeConfigBlob:'c32d9339506f33882ec4a7debc688a644c22edfd'}),/reviewed profile/))
test('missing config binding is refused',()=>assert.throws(()=>requireReviewedStartup({...ctx,activeConfigBlob:undefined}),/reviewed profile/))
function mock(version='2.114.0',getPreflight=async()=>ctx) {
  const commands=[]
  const adapter=createReviewedStartupAdapter({getPreflight,assertHeld:async()=>{},verifyTarget:async()=>{},run:async(_exe,args,opts)=>{commands.push({args,opts});return args[0]==='--version'?version:args[1]==='--help'?'start local stack':args[0]==='status'?JSON.stringify({API_URL:'http://127.0.0.1:54321',DB_URL:'postgresql://127.0.0.1:54322/postgres'}):''}})
  return {adapter,commands}
}
test('mock start uses version, help, preflight and exact start only',async()=>{const {adapter,commands}=mock();await adapter.start();assert.deepEqual(commands.map(c=>c.args),[['--version'],['start','--help'],['start']]);assert.equal(commands[2].opts.output,'discard')})
test('version mismatch blocks startup',async()=>{const {adapter,commands}=mock('2.115.0');await assert.rejects(adapter.start(),/version mismatch/);assert.equal(commands.length,1)})
test('changed checkout blocks start',async()=>{let n=0;const {adapter,commands}=mock('2.114.0',async()=>++n===1?ctx:{...ctx,root:'D:\\another'});await assert.rejects(adapter.start(),/Checkout changed/);assert.equal(commands.length,2)})
test('mock status returns boolean only',async()=>{const {adapter}=mock();assert.equal(await adapter.status(),true)})

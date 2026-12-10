import test from 'node:test'
import assert from 'node:assert/strict'
import { runReviewedWindowsPlaywright as run } from './windows-disposable-playwright.mjs'
import { REVIEWED_CONFIG_BLOB } from './windows-disposable-startup.mjs'
const ctx={root:'D:\\runner\\checkout',env:{PATH:'local',GITHUB_ACTIONS:'true',RUNNER_ENVIRONMENT:'self-hosted',RUNNER_OS:'Windows',RUNNER_ARCH:'X64',RUNNER_NAME:'BABIN-WIN-01',UNRELATED_SECRET:'private'},runner:'BABIN-WIN-01',platform:'win32',project:'babin-rentals-os',endpoint:'npipe:////./pipe/dockerDesktopLinuxEngine',configReviewed:true,fixturesReviewed:true,hostExclusive:true,ownerAuthorized:true,cleanupReady:true,linkedProjectPresent:false,envFilesPresent:false,activeConfigBlob:REVIEWED_CONFIG_BLOB}
const status={API_URL:'http://127.0.0.1:54321',DB_URL:'postgresql://127.0.0.1:54322/postgres'}
function mock(overrides={}){return {getPreflight:async()=>ctx,assertHeld:async()=>{},verifyTarget:async()=>{},verifyOwnedDatabase:async()=>'a'.repeat(64),readStatus:async()=>status,runFixtures:async(s,env,guard,lane)=>{assert.equal(lane,'windows');assert.equal(s,status);assert.equal(env.UNRELATED_SECRET,undefined);assert.equal(env.GITHUB_ACTIONS,'true');assert.equal(await guard(),true);return 'fixture mock passed'},...overrides}}
test('reviewed fixture call uses allowlisted environment',async()=>assert.equal(await run(mock()),'fixture mock passed'))
test('unreviewed cleanup blocks fixture startup',async()=>assert.rejects(run(mock({getPreflight:async()=>({...ctx,cleanupReady:false})})),/gate/))
test('wrong CI runner blocked',async()=>assert.rejects(run(mock({getPreflight:async()=>({...ctx,env:{...ctx.env,RUNNER_OS:'Linux'}})})),/Wrong CI/))
test('remote status refused',async()=>assert.rejects(run(mock({readStatus:async()=>({...status,API_URL:'https://example.com'})})),/endpoint/))
test('changed DB identity blocks fixture writes',async()=>{let n=0;await assert.rejects(run(mock({verifyOwnedDatabase:async()=> (++n===1?'a':'b').repeat(64)})),/changed/)})
test('missing adapter blocks execution',async()=>assert.rejects(run({}),/adapters/))
test('committed developer config blocks fixture startup',async()=>assert.rejects(run(mock({getPreflight:async()=>({...ctx,activeConfigBlob:'c32d9339506f33882ec4a7debc688a644c22edfd'})})),/reviewed profile/))

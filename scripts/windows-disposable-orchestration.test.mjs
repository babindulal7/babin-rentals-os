import test from 'node:test'
import assert from 'node:assert/strict'
import { rehearseDisposable } from './windows-disposable-orchestration.mjs'
const base={kind:'network',name:'bridge',identity:'b'.repeat(64),createdAt:'before',project:''}
const db={kind:'container',name:'supabase_db_babin-rentals-os',identity:'a'.repeat(64),createdAt:'new',project:'babin-rentals-os'}
function mock(overrides={}) {
  const state={rows:[base],receipts:[],starts:0,removals:0,releases:0}
  const ops={
    acquireLock:async()=>({assertHeld:async()=>{},release:async()=>{state.releases++}}),
    preflight:async()=>true,
    snapshot:async()=>structuredClone(state.rows),
    start:async()=>{state.starts++;state.rows.push(db);state.receipts.push(db)},
    creationReceipts:async()=>structuredClone(state.receipts),
    verifyLocalStatus:async()=>true,
    exercise:async()=>({pass:true}),
    removeExact:async row=>{state.removals++;state.rows=state.rows.filter(r=>r.identity!==row.identity)},
    ...overrides,
  }
  return {ops,state}
}
test('success restores baseline and releases lock',async()=>{
  const {ops,state}=mock()
  assert.deepEqual(await rehearseDisposable(ops),{pass:true})
  assert.equal(state.starts,1);assert.equal(state.removals,1);assert.equal(state.releases,1)
  assert.deepEqual(state.rows,[base])
})
test('preflight denied before any write',async()=>{
  const {ops,state}=mock({preflight:async()=>false})
  await assert.rejects(rehearseDisposable(ops),/Preflight denied/)
  assert.equal(state.starts,0);assert.equal(state.removals,0);assert.equal(state.releases,1)
})
test('partial startup failure still cleans independently receipted objects',async()=>{
  const {ops,state}=mock()
  const start=ops.start
  ops.start=async()=>{await start();throw new Error('start failure')}
  await assert.rejects(rehearseDisposable(ops),/start failure/)
  assert.equal(state.removals,1);assert.equal(state.releases,1)
})
test('unowned resource prevents deletion and retains lock',async()=>{
  const {ops,state}=mock()
  ops.exercise=async()=>{state.rows.push({...db,name:'unknown',identity:'d'.repeat(64),project:''})}
  await assert.rejects(rehearseDisposable(ops),/manual review required/)
  assert.equal(state.removals,0);assert.equal(state.releases,0)
})
test('failed local status prevents exercise but cleans known objects',async()=>{
  const {ops,state}=mock({verifyLocalStatus:async()=>false,exercise:async()=>assert.fail('must not run')})
  await assert.rejects(rehearseDisposable(ops),/Local stack identity/)
  assert.equal(state.removals,1)
})
test('failed cleanup quarantines lock',async()=>{
  const {ops,state}=mock({removeExact:async()=>{throw new Error('removal failed')}})
  await assert.rejects(rehearseDisposable(ops),/manual review required/)
  assert.equal(state.releases,0)
})
test('snapshot drift before start blocks startup',async()=>{
  const {ops,state}=mock()
  let calls=0;ops.snapshot=async()=>++calls===1?[base]:[{...base,createdAt:'replaced'}]
  await assert.rejects(rehearseDisposable(ops),/Baseline resource changed/)
  assert.equal(state.starts,0);assert.equal(state.removals,0)
})
test('missing reviewed adapter cannot start',async()=>{await assert.rejects(rehearseDisposable({}),/Missing reviewed adapter/)})

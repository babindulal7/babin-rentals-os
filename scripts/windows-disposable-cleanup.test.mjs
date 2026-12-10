import test from 'node:test'
import assert from 'node:assert/strict'
import { createReviewedCleanupAdapter } from './windows-disposable-cleanup.mjs'
const pipe='npipe:////./pipe/dockerDesktopLinuxEngine', db={kind:'container',name:'supabase_db_babin-rentals-os',identity:'a'.repeat(64),createdAt:'created',project:'babin-rentals-os'}
function mock(overrides={}) {
  const commands=[];let running=true
  const adapter=createReviewedCleanupAdapter({assertHeld:async()=>{},verifyTarget:async()=>{},inspect:async()=>({...db,running}),verifyReceipt:async()=>true,run:async args=>{commands.push(args);if(args[3]==='stop')running=false},...overrides})
  return {adapter,commands}
}
test('stops then removes only exact receipted container ID',async()=>{const {adapter,commands}=mock();await adapter.removeExact(db);assert.deepEqual(commands,[['--host',pipe,'container','stop',db.identity],['--host',pipe,'container','rm',db.identity]])})
test('unverified creation evidence blocks all mutations',async()=>{const {adapter,commands}=mock({verifyReceipt:async()=>false});await assert.rejects(adapter.removeExact(db),/receipt/);assert.equal(commands.length,0)})
test('changed identity blocks all mutations',async()=>{const {adapter,commands}=mock({inspect:async()=>({...db,identity:'b'.repeat(64),running:true})});await assert.rejects(adapter.removeExact(db),/identity changed/);assert.equal(commands.length,0)})
test('ambiguous volume never removed',async()=>{const {adapter,commands}=mock();await assert.rejects(adapter.removeExact({...db,kind:'volume'}),/volume removal/);assert.equal(commands.length,0)})
test('stop not verified blocks remove',async()=>{const {adapter,commands}=mock({inspect:async()=>({...db,running:true})});await assert.rejects(adapter.removeExact(db),/stop not verified/);assert.equal(commands.length,1)})
test('network removed by immutable ID only',async()=>{const net={...db,kind:'network',name:'supabase_network_babin-rentals-os'};const {adapter,commands}=mock({inspect:async()=>net});await adapter.removeExact(net);assert.deepEqual(commands,[['--host',pipe,'network','rm',net.identity]])})

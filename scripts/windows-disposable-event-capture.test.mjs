import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { buildEventCommand,createEventBuffer,captureReadOnlyEvents } from './windows-disposable-event-capture.mjs'
const ctx={platform:'win32',runner:'BABIN-WIN-01',endpoint:'npipe:////./pipe/dockerDesktopLinuxEngine',env:{},durationMs:1000,now:1700000000000}
const event={Type:'container',Action:'create',Actor:{ID:'a'.repeat(64),Attributes:{name:'supabase_db_babin-rentals-os','com.supabase.cli.project':'babin-rentals-os',secret:'not-retained'}},time:1700000000,timeNano:1700000000123000000}
const line=JSON.stringify(event)+'\n'
test('fixed local events command, no retrospective replay',()=>assert.deepEqual(buildEventCommand(ctx),['--host',ctx.endpoint,'events','--format','json','--until','2023-11-14T22:13:21.000Z']))
test('remote context refused',()=>assert.throws(()=>buildEventCommand({...ctx,env:{DOCKER_HOST:'remote'}}),/local Windows/))
test('unbounded capture refused',()=>assert.throws(()=>buildEventCommand({...ctx,durationMs:999999}),/window/))
test('fragmented lines parsed and unrelated attributes omitted',()=>{const b=createEventBuffer();b.push(line.slice(0,25));b.push(line.slice(25));const [e]=b.finish();assert.equal(e.timeMs,1700000000123);assert.equal(e.Actor.Attributes.secret,undefined)})
test('malformed JSON refuses capture',()=>{const b=createEventBuffer();assert.throws(()=>b.push('not-json\n'),/invalid/);assert.throws(()=>b.finish(),/invalid/)})
test('truncated final event refuses capture',()=>{const b=createEventBuffer();b.push(line.slice(0,-1));assert.throws(()=>b.finish(),/incomplete/)})
test('capture event limit enforced',()=>{const b=createEventBuffer({maxEvents:1});assert.throws(()=>b.push(line+line),/invalid/)})
test('capture byte limit enforced',()=>{const b=createEventBuffer({maxBytes:2});assert.throws(()=>b.push(line),/invalid/)})
test('daemon event requires quarantine',()=>{const b=createEventBuffer();assert.throws(()=>b.push(JSON.stringify({...event,Type:'daemon',Action:'reload'})+'\n'),/invalid/)})
function mockProcess({code=0,error=false}={}){const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{};return ()=>{queueMicrotask(()=>{if(error){child.stderr.emit('data','error');return}child.stdout.emit('data',line);child.emit('close',code)});return child}}
test('clean process capture cannot claim continuity',async()=>{const r=await captureReadOnlyEvents({verifyTarget:async()=>{},assertHeld:async()=>{},context:ctx,spawnProcess:mockProcess()});assert.equal(r.events.length,1);assert.equal(r.streamContinuous,false)})
test('nonzero process refuses evidence',async()=>{await assert.rejects(captureReadOnlyEvents({verifyTarget:async()=>{},assertHeld:async()=>{},context:ctx,spawnProcess:mockProcess({code:1})}),/failed/)})
test('stderr refuses evidence without leaking content',async()=>{await assert.rejects(captureReadOnlyEvents({verifyTarget:async()=>{},assertHeld:async()=>{},context:ctx,spawnProcess:mockProcess({error:true})}),/failed/)})

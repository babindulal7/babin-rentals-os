import test from 'node:test'
import assert from 'node:assert/strict'
import { correlateCreationEvidence as correlate } from './windows-disposable-creation-evidence.mjs'
const db={kind:'container',name:'supabase_db_babin-rentals-os',identity:'a'.repeat(64),project:'babin-rentals-os',createdAt:'created'}
const event={Type:'container',Action:'create',Actor:{ID:db.identity,Attributes:{name:db.name,'com.supabase.cli.project':db.project}},timeMs:150}
const ctx={before:[],current:[db],events:[event],window:{startMs:100,endMs:200},streamContinuous:true,hostExclusive:true}
test('correlates exact project event with inspected container',()=>assert.deepEqual(correlate(ctx),{receipts:[db],blocked:[],complete:true}))
test('event stream gaps refuse receipts',()=>assert.throws(()=>correlate({...ctx,streamContinuous:false}),/Continuous/))
test('unverified exclusive host refuses receipts',()=>assert.throws(()=>correlate({...ctx,hostExclusive:false}),/exclusive/))
test('snapshot difference alone is insufficient',()=>assert.throws(()=>correlate({...ctx,events:[]}),/evidence/))
test('duplicate create events refused',()=>assert.throws(()=>correlate({...ctx,events:[event,event]}),/contradictory/))
test('destruction or rename invalidates evidence',()=>assert.throws(()=>correlate({...ctx,events:[event,{...event,Action:'destroy'}]}),/contradictory/))
test('event outside window refused',()=>assert.throws(()=>correlate({...ctx,events:[{...event,timeMs:99}]}),/window/))
test('wrong project label refused',()=>assert.throws(()=>correlate({...ctx,events:[{...event,Actor:{...event.Actor,Attributes:{name:db.name}}}]}),/label/))
test('unrelated new objects quarantine',()=>assert.throws(()=>correlate({...ctx,current:[{...db,project:'other'}]}),/Unrelated/))
test('volume evidence never authorizes deletion',()=>{const v={...db,kind:'volume',name:'supabase_db_data',identity:'snapshot-only:hash'};const result=correlate({...ctx,current:[db,v]});assert.equal(result.complete,false);assert.equal(result.receipts.length,1);assert.equal(result.blocked[0].reason,'volume_identity_unproven')})

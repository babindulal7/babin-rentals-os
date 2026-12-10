import test from 'node:test'
import assert from 'node:assert/strict'
import { verifyDisposableCatalogue as verify,RPCS } from './windows-disposable-catalogue.mjs'
const id='a'.repeat(64)
function mock(override={}) {
 const query=async({sql,args,containerId})=>{
 assert.equal(containerId,id)
 if(sql.includes('pg_class c join'))return [{name:'public_catalogue_v'},{name:'public_product_family_options_v'}]
 if(sql.includes('to_regprocedure'))return [{present:true,anon:false,authenticated:false,service:RPCS.find(x=>x[0]===args[0])[1]}]
 if(sql.includes('pg_trigger'))return [{enabled:'O'}]
 return [{present:true,anon:false,authenticated:true}]
 }
 return {assertHeld:async()=>{},verifyOwnedDatabase:async()=>id,query,...override}
}
test('catalogue gate accepts exact expected metadata only',async()=>assert.deepEqual(await verify(mock()),{catalogue:'PASS',views:2,rpcs:7,triggers:4,partnerProjection:true,behavioralAcceptance:false}))
test('unexpected anonymous view blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.sql.includes('pg_class c join')?[{name:'internal_v'}]:q(a);await assert.rejects(verify(m),/allowlist/)})
test('missing expected view blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.sql.includes('pg_class c join')?[]:q(a);await assert.rejects(verify(m),/allowlist/)})
test('RPC privilege drift blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.sql.includes('to_regprocedure')?[{present:true,anon:true,authenticated:false,service:true}]:q(a);await assert.rejects(verify(m),/privilege/)})
test('payment issuance service grant drift blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.args[0]?.includes('create_payment_intent')?[{present:true,anon:false,authenticated:false,service:true}]:q(a);await assert.rejects(verify(m),/privilege/)})
test('disabled trigger blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.sql.includes('pg_trigger')?[{enabled:'D'}]:q(a);await assert.rejects(verify(m),/disabled/)})
test('partner projection ACL mismatch blocked',async()=>{const m=mock(),q=m.query;m.query=async a=>a.sql.includes('partner_stock_read_v')?[{present:true,anon:true,authenticated:true}]:q(a);await assert.rejects(verify(m),/projection/)})
test('database identity drift blocks query',async()=>{let n=0;await assert.rejects(verify(mock({verifyOwnedDatabase:async()=> (++n===1?'a':'b').repeat(64),query:async()=>assert.fail('must not query')})),/identity changed/)})
test('no native query adapter available by default',async()=>assert.rejects(verify({}),/adapter/))

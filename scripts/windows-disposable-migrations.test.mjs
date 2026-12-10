import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {applyReviewedDisposableMigrations as apply} from './windows-disposable-migrations.mjs'
const digest=b=>createHash('sha256').update(b).digest('hex')
const id='a'.repeat(64)
function setup(overrides={}){
 const rows=Array.from({length:280},(_,i)=>{
 const n=String(i+1).padStart(4,'0')
 const name=i===11?'seed_data':i===46?'seed_reference_corpus':i===59?'staff_row_for_the_current_owner_identity':i===61?'law6_column_grants_arm_the_mask':i===127?'transition_cinema_assets_to_serialized':'fixture'
 const path='supabase/migrations/'+n+'_'+name+'.sql', bytes=Buffer.from('select '+(i+1)+';')
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')
 return {path,blob,bytes:[11,46,59,127].includes(i)?Buffer.from('select '+(i+1)+'; -- synthetic'):bytes}
 })
 const manifest={schema:1,count:280,includeHeldBack:true,migrations:rows.map(({path,blob})=>({path,blob}))}
 const approvedPlan=rows.map(({path,blob,bytes})=>({path,sourceBlob:blob,sha256:digest(bytes),variant:/\/(?:0012|0047|0060|0128)_/.test(path)?'reviewed-synthetic':'original'}))
 const calls=[]
 const ops={manifest,approvedPlan,approvedPlanSha256:digest(JSON.stringify(approvedPlan)),assertHeld:async()=>{},verifyOwnedDatabase:async()=>id,verifyFreshDatabase:async()=>true,verifyReviewedInputs:async()=>true,verifyRevokedPrivileges:async()=>true,readBytes:async item=>rows.find(r=>r.path===item.path).bytes,run:async a=>{calls.push(a);assert.equal(a.containerId,id);assert.equal(a.args[2],id);return {exitCode:0}},...overrides}
 return {ops,calls}
}
test('approved plan applies all 280 files, revokes historical defaults',async()=>{const {ops,calls}=setup();assert.deepEqual(await apply(ops),{applied:280,grantRevoked:true,behaviouralAcceptance:false});assert.equal(calls.length,282);assert.match(calls.at(-1).input.toString(),/revoke all/)})
test('missing seed review blocks all writes',async()=>{const {ops,calls}=setup();ops.approvedPlan[11].variant='original';ops.approvedPlanSha256=digest(JSON.stringify(ops.approvedPlan));await assert.rejects(apply(ops),/substitution/);assert.equal(calls.length,0)})
test('unapproved plan digest blocks all writes',async()=>{const {ops,calls}=setup({approvedPlanSha256:'f'.repeat(64)});await assert.rejects(apply(ops),/Unapproved/);assert.equal(calls.length,0)})
test('altered bytes rejected before any write',async()=>{const {ops,calls}=setup({readBytes:async()=>Buffer.from('wrong')});await assert.rejects(apply(ops),/hash mismatch/);assert.equal(calls.length,0)})
test('persistent database is refused',async()=>{const {ops,calls}=setup({verifyFreshDatabase:async()=>false});await assert.rejects(apply(ops),/Fresh owned/);assert.equal(calls.length,0)})
test('migration failure stops immediately and revokes defaults',async()=>{let n=0;const calls=[];const {ops}=setup({run:async a=>{calls.push(a);return {exitCode:++n===3?1:0}}});await assert.rejects(apply(ops),/stopped after 1/);assert.equal(calls.length,4);assert.match(calls.at(-1).input.toString(),/revoke all/)})
test('changed ownership refuses write and quarantines rather than reverting unknown target',async()=>{let n=0;const {ops,calls}=setup({verifyOwnedDatabase:async()=> (++n<=4?id:'b'.repeat(64))});await assert.rejects(apply(ops),/manual review/);assert.equal(calls.length,2)})
test('no native adapters available by default',async()=>assert.rejects(apply({}),/adapters/))

test('executable identity dependency cannot use original SQL',async()=>{const {ops,calls}=setup();ops.approvedPlan[127].variant='original';ops.approvedPlanSha256=digest(JSON.stringify(ops.approvedPlan));await assert.rejects(apply(ops),/substitution/);assert.equal(calls.length,0)})

test('original seed bytes cannot masquerade as synthetic',async()=>{const {ops,calls}=setup();const original=Buffer.from('select 12;');ops.approvedPlan[11].sha256=digest(original);ops.approvedPlanSha256=digest(JSON.stringify(ops.approvedPlan));const read=ops.readBytes;ops.readBytes=async item=>item.path===ops.approvedPlan[11].path?original:read(item);await assert.rejects(apply(ops),/equals original/);assert.equal(calls.length,0)})
test('caller mutation cannot change validated plan',async()=>{const {ops,calls}=setup();ops.assertHeld=async()=>{ops.approvedPlan[0].sha256='f'.repeat(64)};await apply(ops);assert.equal(calls.length,282)})
test('unverified revocation quarantines target',async()=>{const {ops}=setup({verifyRevokedPrivileges:async()=>false});await assert.rejects(apply(ops),/manual review/)})

test('missing privilege verifier blocks before any write',async()=>{const {ops,calls}=setup({verifyRevokedPrivileges:undefined});await assert.rejects(apply(ops),/adapters/);assert.equal(calls.length,0)})

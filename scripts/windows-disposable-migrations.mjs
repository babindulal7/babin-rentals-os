// Inert, injected execution contract; no subprocess, CLI entry or default live adapter.
// Exact independently approved migration plan only. Never replay to hosted or persistent DB.
import {createHash} from 'node:crypto'
const ID=/^[a-f0-9]{64}$/
const BLOB=/^[a-f0-9]{40}$/
const PATH=/^supabase\/migrations\/[0-9]+_[a-zA-Z0-9_]+\.sql$/
// Both seed files plus executable contact dependencies found in static review.
// Any additional transformation requires an explicitly revised, independently approved contract.
const SYNTHETIC=new Set([
 'supabase/migrations/0012_seed_data.sql',
 'supabase/migrations/0047_seed_reference_corpus.sql',
 'supabase/migrations/0060_staff_row_for_the_current_owner_identity.sql',
 'supabase/migrations/0128_transition_cinema_assets_to_serialized.sql',
])
const sha=b=>createHash('sha256').update(b).digest('hex')
export async function applyReviewedDisposableMigrations({manifest,approvedPlan,approvedPlanSha256,assertHeld,verifyOwnedDatabase,verifyFreshDatabase,verifyReviewedInputs,verifyRevokedPrivileges,readBytes,run}={}){
  if([assertHeld,verifyOwnedDatabase,verifyFreshDatabase,verifyReviewedInputs,verifyRevokedPrivileges,readBytes,run].some(v=>typeof v!=='function'))throw new Error('Reviewed execution adapters required')
  if(manifest?.schema!==1||manifest.count!==280||manifest.includeHeldBack!==true||!Array.isArray(manifest.migrations)||manifest.migrations.length!==280||!Array.isArray(approvedPlan)||approvedPlan.length!==280||!ID.test(approvedPlanSha256)||sha(JSON.stringify(approvedPlan))!==approvedPlanSha256)throw new Error('Unapproved migration plan')
  approvedPlan=Object.freeze(approvedPlan.map(item=>Object.freeze({...item})))
  const seen=new Set()
  let previous=''
  for(let i=0;i<280;i++){
    const row=manifest.migrations[i],item=approvedPlan[i]
    if(!PATH.test(row?.path)||!BLOB.test(row.blob)||seen.has(row.path)||row.path<=previous||item?.path!==row.path||item.sourceBlob!==row.blob||!ID.test(item.sha256))throw new Error('Migration manifest mismatch')
    if(item.variant!==(SYNTHETIC.has(row.path)?'reviewed-synthetic':'original'))throw new Error('Unreviewed seed or migration substitution')
    seen.add(row.path);previous=row.path
  }
  if(![...SYNTHETIC,'supabase/migrations/0062_law6_column_grants_arm_the_mask.sql'].every(p=>seen.has(p)))throw new Error('Required migration missing')
  await assertHeld()
  const id=await verifyOwnedDatabase()
  if(!ID.test(id)||await verifyFreshDatabase(id)!==true)throw new Error('Fresh owned database required')
  async function guard(){
    await assertHeld()
    if(await verifyOwnedDatabase()!==id||await verifyReviewedInputs(approvedPlanSha256)!==true)throw new Error('Owned database or reviewed inputs changed')
  }
  const bytes=[]
  for(const item of approvedPlan){
    const buf=await readBytes(item)
    if(!Buffer.isBuffer(buf)||sha(buf)!==item.sha256)throw new Error('Migration content hash mismatch')
    // For unchanged SQL, confirm exact original Git blob bytes independently.
    const blob=createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex')
    if(item.variant==='original'&&blob!==item.sourceBlob)throw new Error('Original migration blob mismatch')
    if(item.variant==='reviewed-synthetic'&&blob===item.sourceBlob)throw new Error('Synthetic migration equals original')
    bytes.push(Buffer.from(buf))
  }
  const exec=async (sql)=>{
    await guard()
    const result=await run({containerId:id,args:['exec','-i',id,'psql','-v','ON_ERROR_STOP=1','-q','-U','postgres','-d','postgres'],input:sql,output:'discard'})
    if(result?.exitCode!==0)throw new Error('Local migration command failed')
  }
  let applied=0,primary,cleanup
  let grantAttempted=false
  try{
    await guard()
    if(await verifyFreshDatabase(id)!==true)throw new Error('Fresh database changed before migration')
    grantAttempted=true
    await exec(Buffer.from('alter default privileges in schema public grant all on tables to anon, authenticated, service_role;'))
    for(const buf of bytes){await exec(buf);applied++}
  }catch{primary=new Error('Migration rehearsal stopped after '+applied+' completed files; discard partial target, no automatic resume')}
  finally{
    if(grantAttempted)try{await exec(Buffer.from('alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;'))}catch{cleanup=new Error('Historical grant revocation not verified; quarantine target')}
  }
  if(grantAttempted&&!cleanup)try{await guard();if(await verifyRevokedPrivileges(id)!==true)throw new Error('Privileges remain')}catch{cleanup=new Error('Historical grant revocation not verified; quarantine target')}
  if(cleanup)throw new AggregateError([primary,cleanup].filter(Boolean),'Migration rehearsal blocked; manual review required')
  if(primary)throw primary
  return {applied,grantRevoked:true,behaviouralAcceptance:false}
}

// Read-only host probe. No stack start, cleanup, secrets, or hosted API calls.
import { createReadOnlyDockerAdapter } from './windows-disposable-docker-readonly.mjs'
import { planOwnedCleanup, verifyRestoredBaseline } from './windows-disposable-ownership.mjs'

let stage='runner_identity'
function main() {
  const env=process.env
  if(process.platform!=='win32'||env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='self-hosted'||env.RUNNER_NAME!=='BABIN-WIN-01'||env.RUNNER_ARCH!=='X64') throw new Error('Wrong runner')
  stage='environment_gate'
  const unsafe=/^(?:DOCKER_(?:HOST|CONTEXT|CONFIG)|SUPABASE_.*|VITE_SUPABASE_.*|DATABASE_URL|PGHOST|PGPASSWORD|PGPORT|PGDATABASE|PGSERVICE)$/i
  if(Object.keys(env).some(k=>unsafe.test(k)&&String(env[k]??'').trim()))throw new Error('Unexpected environment override')
  stage='docker_target'
  const adapter=createReadOnlyDockerAdapter()
  adapter.verifyTarget()
  stage='initial_inventory'
  const before=adapter.snapshot()
  // Validate real inventory metadata and detect existing Supabase resources.
  stage='existing_resource_gate'
  console.log(JSON.stringify({readOnlyInventoryCounts:Object.fromEntries(['container','network','volume'].map(kind=>[kind,before.filter(r=>r.kind===kind).length]))}))
  planOwnedCleanup({before,current:before,receipts:[]})
  stage='second_inventory'
  const after=adapter.snapshot()
  stage='baseline_stability'
  verifyRestoredBaseline(before,after)
  const counts=Object.fromEntries(['container','network','volume'].map(kind=>[kind,before.filter(r=>r.kind===kind).length]))
  console.log(JSON.stringify({inventory:'PASS',baselineStable:true,...counts,volumeDeletionAuthorized:false,hostExclusiveProven:false,stackStarted:false}))
}
try{main()}catch(err){
  const known=['Wrong runner','Unexpected environment override','Windows local context required','Unexpected Docker context','Unexpected Docker endpoint','Linux engine unavailable','Read-only Docker command failed','Duplicate Docker inventory identifier','Malformed Docker inventory identifier','Incomplete Docker inspection','Unstable Docker resource identity']
  const msg=typeof err?.message==='string'?err.message:''
  const category=known.includes(msg)?msg:err instanceof SyntaxError?'Invalid JSON inspection output':'Unclassified safety gate rejection'
  console.error(JSON.stringify({inventory:'BLOCKED',stage,category,resourceMutations:false}))
  process.exitCode=1
}

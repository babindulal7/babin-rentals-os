// Read-only host probe. No stack start, cleanup, secrets, or hosted API calls.
import { createReadOnlyDockerAdapter } from './windows-disposable-docker-readonly.mjs'
import { planOwnedCleanup, verifyRestoredBaseline } from './windows-disposable-ownership.mjs'

function main() {
  const env=process.env
  if(process.platform!=='win32'||env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='self-hosted'||env.RUNNER_NAME!=='BABIN-WIN-01'||env.RUNNER_ARCH!=='X64') throw new Error('Wrong runner')
  const unsafe=/^(?:DOCKER_(?:HOST|CONTEXT|CONFIG)|SUPABASE_.*|VITE_SUPABASE_.*|DATABASE_URL|PGHOST|PGPASSWORD|PGPORT|PGDATABASE|PGSERVICE)$/i
  if(Object.keys(env).some(k=>unsafe.test(k)&&String(env[k]??'').trim()))throw new Error('Unexpected environment override')
  const adapter=createReadOnlyDockerAdapter()
  const before=adapter.snapshot()
  // Validate real inventory metadata and detect existing Supabase resources.
  planOwnedCleanup({before,current:before,receipts:[]})
  const after=adapter.snapshot()
  verifyRestoredBaseline(before,after)
  const counts=Object.fromEntries(['container','network','volume'].map(kind=>[kind,before.filter(r=>r.kind===kind).length]))
  console.log(JSON.stringify({inventory:'PASS',baselineStable:true,...counts,volumeDeletionAuthorized:false,hostExclusiveProven:false,stackStarted:false}))
}
try{main()}catch{console.error('Live read-only inventory gate failed; no resource mutations attempted.');process.exitCode=1}

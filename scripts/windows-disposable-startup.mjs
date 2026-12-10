// Review-only startup adapter. No default subprocess implementation or CLI entry point.
// The caller must provide independently reviewed preflight/lock/command adapters.
// Never call this from the inactive workflow until the complete lane is approved.
import { win32 as path } from 'node:path'

const VERSION='2.114.0'
const PROJECT='babin-rentals-os'
const PIPE='npipe:////./pipe/dockerDesktopLinuxEngine'
const forbiddenEnv=/^(?:DOCKER_(?:HOST|CONTEXT|CONFIG)|SUPABASE_.*|VITE_SUPABASE_.*|DATABASE_URL|PG.*|OPENAI_API_KEY|RESEND_.*|SMTP_.*|AWS_.*|S3_.*|GITHUB_TOKEN|GH_TOKEN)$/i

// Git blob id of the reviewed profile (docs/runbooks/windows-disposable-config.review.toml).
// `supabase start` reads supabase/config.toml, so the gate must bind that exact file.
// 47e19111 is the merged profile: PR #581's inert changes plus this branch's stricter
// loopback-only DB restrictions and fewer listeners (realtime, local_smtp, storage
// vector and pgdelta off). It supersedes 00a10a77. A reviewer must re-accept the blob
// before activation; the value is a content pin, not an approval.
export const REVIEWED_CONFIG_BLOB='47e19111dba60c1e55cdf64f1596279822e75457'
export function requireReviewedStartup({root,env,runner,platform,project,endpoint,configReviewed,fixturesReviewed,hostExclusive,ownerAuthorized,cleanupReady,linkedProjectPresent,envFilesPresent,activeConfigBlob}) {
  if(platform!=='win32'||runner!=='BABIN-WIN-01'||project!==PROJECT||endpoint!==PIPE) throw new Error('Wrong Windows runner, project or Docker endpoint')
  if(typeof root!=='string'||! /^[A-Za-z]:\\/.test(root)||path.normalize(root)!==root) throw new Error('Exact absolute Windows checkout required')
  if(!env||Object.keys(env).some(k=>forbiddenEnv.test(k)&&String(env[k]??'').trim())) throw new Error('Unexpected environment override (value withheld)')
  if(linkedProjectPresent!==false||envFilesPresent!==false) throw new Error('Linked project or dotenv isolation not verified')
  if([configReviewed,fixturesReviewed,hostExclusive,ownerAuthorized,cleanupReady].some(v=>v!==true)) throw new Error('Startup review or ownership gate not satisfied')
  if(activeConfigBlob!==REVIEWED_CONFIG_BLOB) throw new Error('Active supabase/config.toml is not the reviewed profile')
  return {cwd:root,executable:path.join(root,'node_modules','@supabase','cli-windows-x64','bin','supabase.exe')}
}

export function verifyLocalStatus(status) {
  if(!status||typeof status!=='object') throw new Error('Missing local CLI status')
  const api=new URL(status.API_URL),db=new URL(status.DB_URL)
  if(api.protocol!=='http:'||api.hostname!=='127.0.0.1'||api.port!=='54321'||api.pathname!=='/'||api.username||api.password||api.search||api.hash) throw new Error('Unexpected local API endpoint')
  if(db.protocol!=='postgresql:'||db.hostname!=='127.0.0.1'||db.port!=='54322'||db.pathname!=='/postgres'||db.search||db.hash) throw new Error('Unexpected local database endpoint')
  return true
}

export function createReviewedStartupAdapter({getPreflight,assertHeld,verifyTarget,run}={}) {
  if([getPreflight,assertHeld,verifyTarget,run].some(v=>typeof v!=='function')) throw new Error('Reviewed execution adapters required')
  async function checked() {
    await assertHeld()
    const ctx=await getPreflight()
    const plan=requireReviewedStartup(ctx)
    await verifyTarget()
    return plan
  }
  return {
    async start() {
      let plan=await checked()
      const version=await run(plan.executable,['--version'],{cwd:plan.cwd,output:'capture-only'})
      if(String(version).trim()!==VERSION) throw new Error('Pinned Supabase CLI version mismatch')
      const help=await run(plan.executable,['start','--help'],{cwd:plan.cwd,output:'capture-only'})
      if(!/\bstart\b/i.test(String(help))) throw new Error('Local start command unavailable')
      const again=await checked()
      if(again.cwd!==plan.cwd||again.executable!==plan.executable) throw new Error('Checkout changed before startup')
      // run must capture and suppress stdout/stderr, including local credentials.
      // The adapter must not inherit unreviewed child environment or use a shell.
      await run(plan.executable,['start'],{cwd:plan.cwd,output:'discard'})
    },
    async status() {
      const plan=await checked()
      const raw=await run(plan.executable,['status','-o','json'],{cwd:plan.cwd,output:'capture-only'})
      return verifyLocalStatus(JSON.parse(raw))
    },
  }
}

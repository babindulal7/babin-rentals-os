// Review-only Windows fixture entry. No CLI invocation or default live adapter.
import { requireReviewedStartup, verifyLocalStatus } from './windows-disposable-startup.mjs'
const ID=/^[a-f0-9]{64}$/
const ALLOWED_ENV=new Set(['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)','PROGRAMDATA','SYSTEMDRIVE','HOMEDRIVE','HOMEPATH','OS','PROCESSOR_ARCHITECTURE','CI'])
export async function runReviewedWindowsPlaywright({getPreflight,assertHeld,verifyTarget,verifyOwnedDatabase,readStatus,runFixtures}={}) {
  if([getPreflight,assertHeld,verifyTarget,verifyOwnedDatabase,readStatus,runFixtures].some(x=>typeof x!=='function')) throw new Error('Reviewed Windows fixture adapters required')
  let pinnedId, pinnedRoot
  async function guard(){
    await assertHeld()
    const ctx=await getPreflight()
    const plan=requireReviewedStartup(ctx)
    if(ctx.env.GITHUB_ACTIONS!=='true'||ctx.env.RUNNER_ENVIRONMENT!=='self-hosted'||ctx.env.RUNNER_OS!=='Windows'||ctx.env.RUNNER_ARCH!=='X64'||ctx.env.RUNNER_NAME!=='BABIN-WIN-01') throw new Error('Wrong CI environment')
    await verifyTarget()
    const id=await verifyOwnedDatabase()
    if(!ID.test(id)||pinnedId&&pinnedId!==id||pinnedRoot&&pinnedRoot!==plan.cwd) throw new Error('Owned database or checkout changed')
    pinnedId=id;pinnedRoot=plan.cwd
    return {ctx,plan}
  }
  const {ctx,plan}=await guard()
  const status=await readStatus(plan)
  verifyLocalStatus(status)
  const env=Object.fromEntries(Object.entries(ctx.env).filter(([key])=>ALLOWED_ENV.has(key.toUpperCase())))
  env.GITHUB_ACTIONS='true'
  await guard()
  // Explicit injection only: reviewed caller may import the shared fixture function.
  // No default subprocess or real database is reached by this module's tests.
  return runFixtures(status,env,async()=>{await guard();return true},'windows')
}

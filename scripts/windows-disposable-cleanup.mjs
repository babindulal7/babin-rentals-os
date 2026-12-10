// Review-only exact-resource cleanup adapter. No default subprocess or entry point.
// The caller must independently verify creation evidence and host exclusivity.
const PIPE='npipe:////./pipe/dockerDesktopLinuxEngine'
const PROJECT='babin-rentals-os'
function same(a,b) {
  return !!a&&!!b&&['kind','name','identity','createdAt','project'].every(k=>a[k]===b[k])
}
export function createReviewedCleanupAdapter({assertHeld,verifyTarget,inspect,verifyReceipt,run}={}) {
  if([assertHeld,verifyTarget,inspect,verifyReceipt,run].some(x=>typeof x!=='function')) throw new Error('Reviewed cleanup adapters required')
  async function check(target) {
    if(!target||!['container','network'].includes(target.kind)||target.project!==PROJECT||!/^supabase_/.test(target.name)||! /^[a-f0-9]{64}$/.test(target.identity)) throw new Error('Ineligible cleanup target; volume removal remains blocked')
    await assertHeld()
    await verifyTarget()
    if(await verifyReceipt(target)!==true) throw new Error('Creation receipt not independently verified')
    const actual=await inspect(target.kind,target.identity)
    if(!same(target,actual)) throw new Error('Cleanup identity changed')
    await assertHeld()
    return actual
  }
  return {
    async removeExact(target) {
      const actual=await check(target)
      if(target.kind==='container') {
        if(typeof actual.running!=='boolean') throw new Error('Container running state unknown')
        if(actual.running) {
          await run(['--host',PIPE,'container','stop',target.identity])
          const stopped=await check(target)
          if(stopped.running!==false) throw new Error('Container stop not verified')
        }
      }
      // No force, prune, generic project stop, name-based removal or volume removal.
      await run(['--host',PIPE,target.kind,'rm',target.identity])
    },
  }
}

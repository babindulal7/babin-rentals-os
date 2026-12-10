// Inactive, dependency-injected orchestration. No default Docker adapters or CLI entry point.
// This contract is not approval to start a stack or delete resources.
import { planOwnedCleanup, verifyRestoredBaseline } from './windows-disposable-ownership.mjs'

const REQUIRED = ['acquireLock','preflight','snapshot','start','creationReceipts','verifyLocalStatus','exercise','removeExact']
export async function rehearseDisposable(ops) {
  for (const name of REQUIRED) if (typeof ops?.[name] !== 'function') throw new Error('Missing reviewed adapter: '+name)
  const lock=await ops.acquireLock()
  let before, attempted=false, primary, cleanup, result
  try {
    await lock.assertHeld()
    // preflight must independently verify owner approval, host isolation, exact
    // commit, local endpoint, disk, ports, CLI, seed and outbound restrictions.
    if (await ops.preflight() !== true) throw new Error('Preflight denied')
    before=await ops.snapshot()
    // Reject pre-existing project resources and malformed snapshots before write.
    planOwnedCleanup({before,current:before,receipts:[]})
    await lock.assertHeld()
    verifyRestoredBaseline(before,await ops.snapshot())
    if (await ops.preflight() !== true) throw new Error('Pre-start recheck denied')
    await lock.assertHeld()
    attempted=true
    await ops.start()
    await lock.assertHeld()
    const receipts=await ops.creationReceipts()
    const plan=planOwnedCleanup({before,current:await ops.snapshot(),receipts})
    if (!plan.some(row=>row.kind==='container' && row.name==='supabase_db_babin-rentals-os')) throw new Error('Owned canonical database missing')
    if (await ops.verifyLocalStatus(plan) !== true) throw new Error('Local stack identity not established')
    await lock.assertHeld()
    result=await ops.exercise()
  } catch(err) { primary=err }
  finally {
    if (attempted) {
      try {
        await lock.assertHeld()
        const receipts=await ops.creationReceipts()
        // New or replaced objects, missing receipt, or changed baseline block all cleanup.
        const initial=planOwnedCleanup({before,current:await ops.snapshot(),receipts})
        const ordered=initial.sort((a,b)=>['container','network','volume'].indexOf(a.kind)-['container','network','volume'].indexOf(b.kind))
        for(const target of ordered) {
          await lock.assertHeld()
          const currentPlan=planOwnedCleanup({before,current:await ops.snapshot(),receipts})
          const exact=currentPlan.find(row=>row.kind===target.kind && row.name===target.name && row.identity===target.identity && row.createdAt===target.createdAt)
          if (!exact) throw new Error('Cleanup target changed or disappeared: '+target.name)
          // Adapter must revalidate the identity at deletion time and refuse
          // ambiguous volume identities. No generic prune, project-wide stop or force.
          await ops.removeExact(exact)
        }
        await lock.assertHeld()
        verifyRestoredBaseline(before,await ops.snapshot())
      } catch(err) { cleanup=err }
    }
    // A cleanup failure retains the lock as a quarantine marker. No automatic
    // stale lock removal: operator independently verifies residual resources.
    if (!cleanup) { try { await lock.release() } catch(err) { cleanup=err } }
  }
  if (cleanup) throw new AggregateError([primary,cleanup].filter(Boolean),'Disposable cleanup/lock verification failed; manual review required')
  if (primary) throw primary
  return result
}

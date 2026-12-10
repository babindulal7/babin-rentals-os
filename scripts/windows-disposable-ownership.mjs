// Offline-only resource identity comparison. No Docker invocation or cleanup execution.
// Receipts must originate from independently reviewed creation evidence, not a post-hoc name diff.
// A volume identity must be supplied from verified immutable creation metadata; Docker volumes lack container-style IDs.
// This helper does not prove host exclusivity, authenticate receipts, or authorize deletion.
function normalizeSnapshot(rows) {
  if (!Array.isArray(rows)) throw new Error('Snapshot must be an array')
  const result = new Map()
  for (const row of rows) {
    if (!row || !['container','network','volume'].includes(row.kind) || typeof row.name !== 'string' || !row.name || typeof row.identity !== 'string' || !row.identity || typeof row.createdAt !== 'string' || !row.createdAt || typeof row.project !== 'string') throw new Error('Incomplete resource identity')
    if (row.kind !== 'volume' && !/^[a-f0-9]{64}$/.test(row.identity)) throw new Error('Full Docker identity required')
    const key = `${row.kind}:${row.name}`
    if (result.has(key)) throw new Error('Duplicate resource name')
    result.set(key, {kind:row.kind,name:row.name,identity:row.identity,createdAt:row.createdAt,project:row.project})
  }
  return result
}

function equalResource(a,b) {
  return !!a && !!b && a.kind===b.kind && a.name===b.name && a.identity===b.identity && a.createdAt===b.createdAt && a.project===b.project
}

function requireUnchangedBaseline(baseline, current) {
  for (const [key,row] of baseline) if (!equalResource(row,current.get(key))) throw new Error('Baseline resource changed or disappeared: '+key)
}

function planOwnedCleanup({before, current, receipts, project='babin-rentals-os'}) {
  if(project!=='babin-rentals-os') throw new Error('Unexpected project')
  const baseline=normalizeSnapshot(before), now=normalizeSnapshot(current), owned=normalizeSnapshot(receipts)
  requireUnchangedBaseline(baseline,now)
  for(const [key,row] of baseline) if(row.project===project || /supabase|babin-rentals-os/i.test(row.name)) throw new Error('Existing project resource: '+key)
  for(const [key,row] of owned) if(baseline.has(key)||row.project!==project||!/^supabase_/.test(row.name)||row.identity.startsWith('snapshot-only:')) throw new Error('Receipt not eligible for cleanup: '+key)
  const plan=[]
  for(const [key,row] of now) {
    if(baseline.has(key)) continue
    if(!equalResource(row,owned.get(key))) throw new Error('Unowned or changed resource: '+key)
    plan.push(row)
  }
  return plan.sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name))
}

function verifyRestoredBaseline(before,after) {
  const baseline=normalizeSnapshot(before), now=normalizeSnapshot(after)
  requireUnchangedBaseline(baseline,now)
  if(baseline.size!==now.size) throw new Error('Residual resources after cleanup')
  return true
}

export { planOwnedCleanup, verifyRestoredBaseline }

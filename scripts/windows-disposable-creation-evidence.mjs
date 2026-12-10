// Offline review contract for correlating live Docker create events and inspected objects.
// A Docker event alone does not identify the invoking process or establish exclusive ownership.
// Never treat a retrospective event query, snapshot difference or volume name as deletion authority.
const PROJECT='babin-rentals-os'
const LABEL='com.supabase.cli.project'
const FULL_ID=/^[a-f0-9]{64}$/
export function correlateCreationEvidence({before,current,events,window,streamContinuous,hostExclusive}) {
  if(streamContinuous!==true||hostExclusive!==true) throw new Error('Continuous capture and exclusive host required')
  if(!Array.isArray(before)||!Array.isArray(current)||!Array.isArray(events)) throw new Error('Missing inventory or events')
  if(!Number.isSafeInteger(window?.startMs)||!Number.isSafeInteger(window?.endMs)||window.startMs>=window.endMs) throw new Error('Invalid capture window')
  const old=new Map(before.map(row=>[row.kind+':'+row.name,row]))
  const seen=new Set()
  const receipts=[]
  const blocked=[]
  for(const row of current) {
    const key=row.kind+':'+row.name
    if(seen.has(key)) throw new Error('Duplicate inventory')
    seen.add(key)
    if(old.has(key)) continue
    if(!['container','network','volume'].includes(row.kind)||row.project!==PROJECT||!/^supabase_/.test(row.name)) throw new Error('Unrelated new resource; quarantine required')
    if(row.kind==='volume') {blocked.push({kind:row.kind,name:row.name,reason:'volume_identity_unproven'});continue}
    if(!FULL_ID.test(row.identity)) throw new Error('Missing full resource ID')
    const matching=events.filter(e=>e.Type===row.kind&&e.Actor?.ID===row.identity)
    const creates=matching.filter(e=>e.Action==='create')
    if(creates.length!==1||matching.some(e=>['destroy','remove','rename'].includes(e.Action))) throw new Error('Creation evidence missing or contradictory')
    const e=creates[0],attrs=e.Actor.Attributes
    // Capture adapter normalizes timeNano to a safe integer in milliseconds.
    if(!Number.isSafeInteger(e.timeMs)||e.timeMs<window.startMs||e.timeMs>window.endMs||attrs?.[LABEL]!==PROJECT||attrs?.name!==row.name) throw new Error('Creation evidence does not match run window, label or name')
    receipts.push({...row})
  }
  return {receipts,blocked,complete:blocked.length===0}
}

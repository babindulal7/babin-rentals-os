import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'
import { CentralStickerHistory } from './CentralStickerHistory'
import { BulkStickerRequests } from './BulkStickerRequests'
import { listInventory, listUnits } from '../../../lib/queries/inventory'
import { makeUnitLabelBatch } from '../../../lib/queries/unitLabelExport'
import { recordExport } from '../../../lib/exportAudit'
import { withStickerTemplate } from '../../../lib/sharedStickerTemplates'
import { StickerTemplatePreference } from './StickerTemplatePreference'
import { canExportClaimedStickerJob, matchingReceipts, nextStickerActions, parseStickerReceipts, RECEIPT_BYTES, type StickerAction, type StickerCommand, type StickerJob, type StickerReceipt } from '../../../lib/stickerPrintHistory'

const ROLES = ['Owner','Admin','Manager','Warehouse']
const COLUMNS = 'id,unit_id,asset_tag,attempt,state,revision,requested_by,requested_code,assigned_to,assigned_code,local_job_id,updated_at'
const LABEL: Record<StickerAction, string> = { requested:'Requested', claimed:'Claimed', submitted:'Sent to printer', printed:'Print confirmed', verified:'Verified', applied:'Applied', failed:'Failed', cancelled:'Cancelled' }
export function CentralStickerQueue() {
  const { user, loading, isLocked } = useAuth()
  // Candidate migration is not part of the release chain. Default OFF.
  if (import.meta.env['VITE_STICKER_CENTRAL_HISTORY'] !== 'true' || loading || isLocked || !user || !ROLES.includes(user.role)) return null
  return <div key={user.id + ':' + user.role} style={{minWidth:0,overflowWrap:'anywhere'}}><Queue actor={user.id} manager={user.role !== 'Warehouse'} /><CentralStickerHistory /></div>
}
function Queue({ actor, manager }: { actor: string; manager: boolean }) {
  const [jobs,setJobs] = useState<StickerJob[]>([])
  const [tag,setTag] = useState('')
  const [reason,setReason] = useState('')
  const [chosen,setChosen] = useState('')
  const [handoffTemplate,setHandoffTemplate] = useState('')
  const [receipts,setReceipts] = useState<StickerReceipt[]>([])
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  const [pending,setPending] = useState<StickerCommand|null>(null)
  const alive = useRef(true)
  const inFlight = useRef(false)
  const epochs = useRef({ queue: 0, receipt: 0 })
  const refresh = useCallback(async () => {
    const token = ++epochs.current.queue
    try {
      const r = await supabase.from('sticker_print_jobs').select(COLUMNS).order('updated_at',{ascending:false}).limit(100)
      if (!alive.current || token !== epochs.current.queue) return
      if (r.error) throw r.error
      setJobs((r.data ?? []) as StickerJob[])
    } catch {
      if (!alive.current || token !== epochs.current.queue) return
      setJobs([])
      setError('Queue could not be refreshed. Previously confirmed server records are unchanged.')
    }
  }, [])
  useEffect(() => {
    const counters = epochs.current
    alive.current = true
    void refresh()
    return () => { alive.current = false; counters.queue++; counters.receipt++ }
  }, [refresh])
  async function send(command: StickerCommand) {
    setPending(command)
    const result = await supabase.rpc('sticker_print_record',{p_payload:command})
    if (!alive.current) return
    if (result.error) { setError('Not confirmed. Retry the same request, or discard and refresh to review the server state.'); return }
    setPending(null)
    setMessage('Server recorded the staff confirmation (or already recorded it). Physical outcome is operator-attested.')
    setReason('')
    await refresh()
  }
  async function run(make: () => Promise<StickerCommand>) {
    if (inFlight.current) return
    inFlight.current=true;setBusy(true);setError('');setMessage('')
    try { const command=await make(); if(alive.current) await send(command) }
    catch { if(alive.current) setError('Could not record the action. Verify the equipment, access, and connection.') }
    finally { inFlight.current=false; if(alive.current) setBusy(false) }
  }
  function request() {
    if (pending) return
    void run(async () => {
      const exact=tag.trim()
      const r=await supabase.from('product_units_v').select('id,asset_tag').eq('asset_tag',exact).limit(2)
      if (r.error || r.data?.length !== 1 || r.data[0]?.asset_tag !== exact) throw new Error('Unit unavailable')
      const unit = r.data[0]
      const id=crypto.randomUUID()
      return {client_uuid:id,job_id:id,unit_id:unit.id,asset_tag:exact,expected_revision:0,expected_actor:actor,action:'requested',reason:reason.trim()||null,source:null}
    })
  }
  function step(job:StickerJob, action:StickerAction, source:StickerReceipt|null=null) {
    if(pending || !nextStickerActions(job,actor,manager).includes(action)) return
    void run(async()=>({client_uuid:crypto.randomUUID(),job_id:job.id,unit_id:job.unit_id,asset_tag:job.asset_tag,expected_revision:job.revision,expected_actor:actor,action,reason:reason.trim()||null,source}))
  }
  async function downloadClaimed(job: StickerJob) {
    if (pending || inFlight.current || !canExportClaimedStickerJob(job,actor)) return
    inFlight.current=true;setBusy(true);setError('');setMessage('')
    try {
      if (!navigator.onLine) throw new Error('Offline')
      const lookup=await supabase.from('product_units_v').select('id,product_id,asset_tag').eq('id',job.unit_id).limit(2)
      const hit=lookup.data?.[0]
      if(lookup.error||lookup.data?.length!==1||!hit?.product_id||hit.id!==job.unit_id||hit.asset_tag!==job.asset_tag)throw new Error('Unit unavailable')
      if(!alive.current)return
      const [products,units]=await Promise.all([
        listInventory({chips:{id:[hit.product_id]},withMoney:false,withCount:true,range:{from:0,to:1}}),
        listUnits(hit.product_id,{chips:{id:[job.unit_id]},withMoney:false,withCount:true,range:{from:0,to:1}}),
      ])
      if(!alive.current)return
      const product=products.rows[0]
      const unit=units.rows[0]
      if(products.total!==1||products.rows.length!==1||!product||product.id!==hit.product_id||
        units.total!==1||units.rows.length!==1||!unit||unit.id!==job.unit_id||unit.assetTag!==job.asset_tag)throw new Error('Unit changed')
      const batch=makeUnitLabelBatch(product,[unit])
      if(batch.units.length!==1)throw new Error('Unit retired')
      // Re-read the authorized job after the inventory read. A download is
      // only a snapshot, not a reservation or a transition of the print job.
      const check=await supabase.from('sticker_print_jobs').select(COLUMNS).eq('id',job.id).limit(2)
      if(!alive.current)return
      if(check.error||check.data?.length!==1||!canExportClaimedStickerJob(job,actor,check.data[0] as StickerJob))throw new Error('Claim changed')
      const file=JSON.stringify(withStickerTemplate(batch,handoffTemplate),null,2)
      const url=URL.createObjectURL(new Blob([file],{type:'application/json'}))
      const link=document.createElement('a')
      link.href=url;link.download='babin-unit-labels-claimed.json'
      try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
      recordExport({list:'inventory.unit-labels',module:'Inventory',rowCount:1,columns:Object.keys(batch.units[0]??{}),filter:'Claimed print job',includesPii:false})
      setMessage('One claimed unit file prepared. Open it in Sticker Studio; export the accepted print receipt and return here to confirm. Nothing has been submitted or printed by this download.')
    }catch{if(alive.current)setError('Could not prepare the claimed unit. Refresh the queue and check the current equipment, claim and connection. No job stage changed.')}
    finally{inFlight.current=false;if(alive.current)setBusy(false)}
  }
  async function readFile(file:File|undefined) {
    if(!file) return
    const token=++epochs.current.receipt
    setReceipts([]);setError('');setMessage('')
    try {
      if(file.size>RECEIPT_BYTES) throw new Error('File too large')
      const rows=parseStickerReceipts(await file.text())
      if(alive.current&&token===epochs.current.receipt) setReceipts(rows)
    } catch {if(alive.current&&token===epochs.current.receipt)setError('Invalid receipt file. No history was recorded.')}
  }
  const selected=jobs.find(j=>j.id===chosen)
  const candidates=selected?matchingReceipts(receipts,selected,actor,manager):[]
  const disabled=busy||pending!==null
  return <Card title="Central print queue" style={{marginBottom:'var(--sp-md)'}}>
    <p>Request or claim one physical-unit print job. A submitted print is not a printed or verified label. Record only outcomes you have checked.</p>
    <form onSubmit={e=>{e.preventDefault();request()}} style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'end'}}>
      <label style={{display:'grid',flex:'1 1 200px',gap:4,minWidth:0}}>Exact asset tag<input value={tag} maxLength={118} disabled={disabled} required onChange={e=>setTag(e.target.value)} style={{minHeight:44,width:'100%',minWidth:0}}/></label>
      <Button type="submit" disabled={disabled||!tag.trim()}>Request print</Button>
      <Button type="button" variant="secondary" disabled={disabled} onClick={()=>{void refresh()}}>Refresh queue</Button>
    </form>
    <label style={{display:'grid',gap:4,marginTop:12}}>Reason (10–200 characters for failures, cancellations or reprints)
      <input value={reason} maxLength={200} disabled={disabled} onChange={e=>setReason(e.target.value)} style={{minHeight:44}}/>
    </label>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {pending&&<div style={{display:'flex',flexWrap:'wrap',gap:8}}>
      <Button disabled={busy} onClick={()=>{void run(async()=>pending)}}>Retry unchanged request</Button>
      <Button variant="secondary" disabled={busy} onClick={()=>{setPending(null);void refresh()}}>Discard retry and refresh</Button>
    </div>}
    <BulkStickerRequests actor={actor} disabled={disabled} onRecorded={refresh} />
    <p>Latest 100 jobs in your authorized scope. Employee codes identify requesting and assigned staff.</p>
    <p>For a claimed job assigned to you, choose a supported label size (optional) and download that exact physical unit. Import the file in Sticker Studio, then bring back its history receipt. Prior print attempts do not prevent downloading a newly authorized claim.</p>
    <StickerTemplatePreference value={handoffTemplate} onChange={setHandoffTemplate} disabled={disabled}/>
    {jobs.length===0?<p>No jobs loaded.</p>:<ul style={{listStyle:'none',padding:0,display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:8}}>
      {jobs.map(job=><li key={job.id} style={{border:'1px solid var(--border)',borderRadius:8,padding:12,minWidth:0,overflowWrap:'anywhere'}}>
        <strong>{job.asset_tag}</strong> · Attempt {job.attempt} · {LABEL[job.state]}<br/>
        <span>Requested: {job.requested_code} · Assigned: {job.assigned_code??'Unassigned'}</span>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
          {nextStickerActions(job,actor,manager).map(a=><Button key={a} variant="secondary" disabled={disabled} onClick={()=>step(job,a)}>{a==='claimed'?'Claim for myself':a==='submitted'?'Confirm sent':LABEL[a]}</Button>)}
          {canExportClaimedStickerJob(job,actor)&&<Button variant="secondary" disabled={disabled} onClick={()=>{void downloadClaimed(job)}}>Download claimed unit</Button>}
          <Button variant="outline" disabled={disabled} onClick={()=>setChosen(job.id)}>Select for receipt review</Button>
        </div>
      </li>)}
    </ul>}
    <div style={{marginTop:12}}>
      <h3>Sticker Studio receipt review</h3>
      <p>Read a local history file. Imported reports are untrusted until you confirm the exact unit and action. Start with the submitted receipt to link its print attempt; no automatic bulk confirmation.</p>
      <label>History JSON <input type="file" accept=".json,application/json" style={{maxWidth:'100%',minHeight:44}} disabled={disabled} onChange={e=>{const f=e.target.files?.[0];e.target.value='';void readFile(f)}}/></label>
      <p role="status">{receipts.length} reports loaded. {selected?'Selected '+selected.asset_tag:'Select a print job above.'}</p>
      {selected&&candidates.map(row=><div key={row.source_event_id} style={{padding:'8px 0'}}>
        <span>{LABEL[row.action]} · Local job {row.source_job_id} · Reported {row.reported_at}</span>{' '}
        <Button style={{maxWidth:'100%',whiteSpace:'normal',overflowWrap:'anywhere'}} disabled={disabled} onClick={()=>step(selected,row.action,row)}>I checked this outcome — record</Button>
      </div>)}
      {selected&&receipts.length>0&&candidates.length===0&&<p>No receipt matches the next authorized step of this attempt.</p>}
    </div>
  </Card>
}

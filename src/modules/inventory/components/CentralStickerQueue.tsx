import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'
import { CentralStickerHistory } from './CentralStickerHistory'
import { BulkStickerRequests } from './BulkStickerRequests'
import { matchingReceipts, nextStickerActions, parseStickerReceipts, RECEIPT_BYTES, type StickerAction, type StickerCommand, type StickerJob, type StickerReceipt } from '../../../lib/stickerPrintHistory'

const ROLES = ['Owner','Admin','Manager','Warehouse']
const COLUMNS = 'id,unit_id,asset_tag,attempt,state,revision,requested_by,requested_code,assigned_to,assigned_code,local_job_id,updated_at'
const LABEL: Record<StickerAction, string> = { requested:'Requested', claimed:'Claimed', submitted:'Sent to printer', printed:'Print confirmed', verified:'Verified', applied:'Applied', failed:'Failed', cancelled:'Cancelled' }
export function CentralStickerQueue() {
  const { user, loading, isLocked } = useAuth()
  // Candidate migration is not part of the release chain. Default OFF.
  if (import.meta.env['VITE_STICKER_CENTRAL_HISTORY'] !== 'true' || loading || isLocked || !user || !ROLES.includes(user.role)) return null
  return <div key={user.id + ':' + user.role}><Queue actor={user.id} manager={user.role !== 'Warehouse'} /><CentralStickerHistory /></div>
}
function Queue({ actor, manager }: { actor: string; manager: boolean }) {
  const [jobs,setJobs] = useState<StickerJob[]>([])
  const [tag,setTag] = useState('')
  const [reason,setReason] = useState('')
  const [chosen,setChosen] = useState('')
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
      <label style={{display:'grid',flex:'1 1 200px',gap:4}}>Exact asset tag<input value={tag} maxLength={118} disabled={disabled} required onChange={e=>setTag(e.target.value)} style={{minHeight:44}}/></label>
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
    {jobs.length===0?<p>No jobs loaded.</p>:<ul style={{listStyle:'none',padding:0,display:'grid',gap:8}}>
      {jobs.map(job=><li key={job.id} style={{border:'1px solid var(--border)',borderRadius:8,padding:12}}>
        <strong>{job.asset_tag}</strong> · Attempt {job.attempt} · {LABEL[job.state]}<br/>
        <span>Requested: {job.requested_code} · Assigned: {job.assigned_code??'Unassigned'}</span>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}>
          {nextStickerActions(job,actor,manager).map(a=><Button key={a} variant="secondary" disabled={disabled} onClick={()=>step(job,a)}>{a==='claimed'?'Claim for myself':a==='submitted'?'Confirm sent':LABEL[a]}</Button>)}
          <Button variant="outline" disabled={disabled} onClick={()=>setChosen(job.id)}>Select for receipt review</Button>
        </div>
      </li>)}
    </ul>}
    <div style={{marginTop:12}}>
      <h3>Sticker Studio receipt review</h3>
      <p>Read a local history file. Imported reports are untrusted until you confirm the exact unit and action. Start with the submitted receipt to link its print attempt; no automatic bulk confirmation.</p>
      <label>History JSON <input type="file" accept=".json,application/json" disabled={disabled} onChange={e=>{const f=e.target.files?.[0];e.target.value='';void readFile(f)}}/></label>
      <p role="status">{receipts.length} reports loaded. {selected?'Selected '+selected.asset_tag:'Select a print job above.'}</p>
      {selected&&candidates.map(row=><div key={row.source_event_id} style={{padding:'8px 0'}}>
        <span>{LABEL[row.action]} · Local job {row.source_job_id} · Reported {row.reported_at}</span>{' '}
        <Button disabled={disabled} onClick={()=>step(selected,row.action,row)}>I checked this outcome — record</Button>
      </div>)}
      {selected&&receipts.length>0&&candidates.length===0&&<p>No receipt matches the next authorized step of this attempt.</p>}
    </div>
  </Card>
}

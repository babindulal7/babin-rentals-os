import { useEffect, useRef, useState } from 'react'
import { Button, Card } from '../../../components/ui/Page'
import { supabase } from '../../../lib/supabase'
import { unitHistory, type StickerJob, type StickerHistoryEvent, type StickerAction } from '../../../lib/stickerPrintHistory'

const LABEL: Record<StickerAction,string> = {requested:'Requested',claimed:'Claimed',submitted:'Sent to printer',printed:'Print confirmed',verified:'Verified',applied:'Applied',failed:'Failed',cancelled:'Cancelled'}
const JOB_COLS='id,unit_id,asset_tag,attempt,state,revision,requested_by,requested_code,assigned_to,assigned_code,local_job_id,updated_at'
const EVENT_COLS='id,job_id,unit_id,revision,event_type,actor_code,recorded_at,reason,source_event_id,reported_at'
function date(value:string) {
  return new Date(value).toLocaleString('en-NP',{timeZone:'Asia/Kathmandu',dateStyle:'medium',timeStyle:'short'})
}

/** Read only, exact physical identity; RLS is authoritative for both queries. */
export function CentralStickerHistory() {
  const [tag,setTag]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [result,setResult]=useState<{tag:string;unitId:string;jobs:StickerJob[];events:StickerHistoryEvent[];limited:boolean}|null>(null)
  const generation=useRef(0)
  useEffect(()=>()=>{generation.current++},[])
  async function load(){
    const token=++generation.current
    const exact=tag.trim()
    setResult(null);setError('');setBusy(true)
    try{
      if(!navigator.onLine) throw new Error('Offline')
      const lookup=await supabase.from('product_units_v').select('id,asset_tag').eq('asset_tag',exact).limit(2)
      if(lookup.error||lookup.data?.length!==1||lookup.data[0]?.asset_tag!==exact) throw new Error('Unavailable unit')
      const id=lookup.data[0].id as string
      if(token!==generation.current)return
      const [j,e]=await Promise.all([
        supabase.from('sticker_print_jobs').select(JOB_COLS).eq('unit_id',id).order('attempt',{ascending:false}).limit(101),
        supabase.from('sticker_print_events').select(EVENT_COLS).eq('unit_id',id).order('recorded_at',{ascending:false}).limit(301),
      ])
      if(token!==generation.current)return
      if(j.error||e.error)throw new Error('Unavailable history')
      const jobs=(j.data??[]) as StickerJob[]
      const events=(e.data??[]) as StickerHistoryEvent[]
      setResult({tag:exact,unitId:id,jobs:jobs.slice(0,100),events:events.slice(0,300),limited:jobs.length>100||events.length>300})
    }catch{
      if(token===generation.current)setError('History unavailable. Check the exact asset tag, access and connection. No records were changed.')
    }finally{if(token===generation.current)setBusy(false)}
  }
  return <Card title="Equipment sticker history">
    <p>Look up an exact physical asset tag to review authorized print attempts and staff confirmations. Reports are not proof of physical printing or application.</p>
    <form onSubmit={e=>{e.preventDefault();void load()}} style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'end'}}>
      <label style={{display:'grid',flex:'1 1 200px',gap:4}}>Asset tag<input value={tag} maxLength={118} required disabled={busy} onChange={e=>{setTag(e.target.value);setResult(null);setError('')}} style={{minHeight:44,width:'100%'}}/></label>
      <Button type="submit" variant="primary" disabled={busy||!tag.trim()}>{busy?'Loading…':'View history'}</Button>
    </form>
    {error&&<p role="alert">{error}</p>}
    {busy&&<p role="status">Loading authorized history…</p>}
    {result&&<div style={{display:'grid',gap:12,marginTop:12}}>
      <strong>{result.tag}</strong>
      <p role="status">{result.jobs.length} attempts shown · up to 100 attempts and 300 recent events. Scope depends on your permissions.</p>
      {result.limited&&<p role="status">Only recent records are shown. Older events are not included.</p>}
      {result.jobs.length===0&&<p>No print attempts visible for this unit.</p>}
      {unitHistory(result.unitId,result.jobs,result.events).map(({job,events})=><details key={job.id} style={{border:'1px solid var(--border)',borderRadius:8,padding:12,overflowWrap:'anywhere'}}>
        <summary style={{minHeight:44,cursor:'pointer'}}>Attempt {job.attempt} · {LABEL[job.state]} · {job.asset_tag}</summary>
        <p>Requested: {job.requested_code} · Assigned: {job.assigned_code??'Unassigned'}</p>
        {events.length===0?<p>No events in the displayed history window.</p>:<ol style={{paddingInlineStart:20}}>
          {events.map(event=><li key={event.id} style={{marginBottom:10}}>
            <strong>{LABEL[event.event_type]}</strong> · {event.actor_code}<br/>
            Recorded {date(event.recorded_at)} NPT
            {event.reported_at&&<><br/>Local report: {date(event.reported_at)} NPT (untrusted evidence)</>}
            {event.reason&&<><br/>Reason: {event.reason}</>}
          </li>)}
        </ol>}
      </details>)}
    </div>}
  </Card>
}

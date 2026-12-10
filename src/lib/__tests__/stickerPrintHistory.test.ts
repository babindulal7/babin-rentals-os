import { describe,expect,it } from 'vitest'
import { canExportClaimedStickerJob, parseStickerReceipts, matchingReceipts, nextStickerActions, unitHistory, type StickerHistoryEvent, type StickerJob } from '../stickerPrintHistory'
const unit='11111111-1111-4111-8111-111111111111'
const row={source_event_id:'ev-1',source_job_id:'job-1',unit_id:unit,asset_tag:'EQ999999-09',action:'submitted',reported_at:'2026-12-09T01:00:00.000Z'}
const file=(events:unknown[])=>JSON.stringify({schema:'babin.sticker-history.v1',events})
const job:StickerJob={id:'job',unit_id:unit,asset_tag:row.asset_tag,attempt:1,state:'claimed',revision:2,requested_by:'a',requested_code:'E1',assigned_to:'b',assigned_code:'E2',local_job_id:null,updated_at:row.reported_at}
describe('Sticker receipt review',()=>{
  it('preserves exact identity and strips unknown actor claims',()=>expect(parseStickerReceipts(file([{...row,actor_id:'forged'}]))).toEqual([row]))
  it('rejects duplicate events',()=>expect(()=>parseStickerReceipts(file([row,row]))).toThrow())
  it('rejects noncanonical identities, long tags and invented actions',()=>{
    for(const bad of [{...row,unit_id:'fake'},{...row,asset_tag:'A'.repeat(119)},{...row,action:'claimed'},{...row,reported_at:'yesterday'}])expect(()=>parseStickerReceipts(file([bad]))).toThrow()
  })
  it('matches exact unit, tag, authorized action and source job',()=>{
    const receipts=parseStickerReceipts(file([row,{...row,source_event_id:'ev-2',action:'printed'}]))
    expect(matchingReceipts(receipts,job,'b',false)).toEqual([row])
    expect(matchingReceipts(receipts,job,'a',false)).toEqual([])
    expect(matchingReceipts(receipts,{...job,state:'submitted',local_job_id:'job-1'},'b',false).map(r=>r.action)).toEqual(['printed'])
    expect(matchingReceipts(receipts,{...job,state:'submitted',local_job_id:'other'},'b',false)).toEqual([])
  })
  it('never treats submitted as printed, and requires verification before applied',()=>{
    expect(nextStickerActions({...job,state:'submitted'},'b',false)).not.toContain('applied')
    expect(nextStickerActions({...job,state:'printed'},'b',false)).toContain('verified')
    expect(nextStickerActions({...job,state:'printed'},'b',false)).not.toContain('applied')
    expect(nextStickerActions({...job,state:'verified'},'b',false)).toContain('applied')
  })
})

describe('Equipment-specific sticker history',()=>{
  it('groups only matching units and jobs and orders attempts and revisions newest first',()=>{
    const event:StickerHistoryEvent={id:'e1',job_id:'job',unit_id:unit,revision:1,event_type:'requested',actor_code:'E1',recorded_at:row.reported_at,reason:null,source_event_id:null,reported_at:null}
    const later={...event,id:'e2',revision:2,event_type:'claimed' as const}
    const other={...event,id:'e3',unit_id:'other'}
    const retry={...job,id:'retry',attempt:2}
    expect(unitHistory(unit,[job,retry,{...job,id:'foreign',unit_id:'other'}],[event,later,other])).toEqual([{job:retry,events:[]},{job,events:[later,event]}])
  })
})

describe('Claimed Sticker Studio file handoff', () => {
  it('permits only the assigned staff member before submission', () => {
    expect(canExportClaimedStickerJob(job,'b')).toBe(true)
    expect(canExportClaimedStickerJob(job,'a')).toBe(false)
    expect(canExportClaimedStickerJob(job,'')).toBe(false)
    expect(canExportClaimedStickerJob({...job,state:'submitted'},'b')).toBe(false)
    expect(canExportClaimedStickerJob({...job,local_job_id:'old-attempt'},'b')).toBe(false)
  })
  it('rejects stale revisions, changed tag, unit, attempt or assignment', () => {
    for (const fresh of [
      {...job,revision:3}, {...job,asset_tag:'different'}, {...job,unit_id:'other'},
      {...job,attempt:2}, {...job,id:'other'}, {...job,assigned_to:'a'},
      {...job,state:'cancelled' as const}, {...job,local_job_id:'linked'},
    ]) expect(canExportClaimedStickerJob(job,'b',fresh)).toBe(false)
    expect(canExportClaimedStickerJob(job,'b',{...job})).toBe(true)
  })
})

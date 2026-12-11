import { describe, it, expect } from 'vitest'
import fixture from './fixtures/stickerRoundTrip.v1.json'
import { makeUnitLabelBatch } from '../queries/unitLabelExport'
import { withStickerTemplate } from '../sharedStickerTemplates'
import { parseStickerReceipts,matchingReceipts,type StickerJob,type StickerAction } from '../stickerPrintHistory'
describe('Synthetic OS–Studio round-trip contract',()=>{
  it('exports exactly the Studio input, with real unit identity and no generated copies',()=>{
    const u=fixture.unit_export.units[0]!
    const batch=makeUnitLabelBatch({id:u.product_id,assetCode:u.asset_code,name:u.name,category:'Camera',shortName:null},[
      {id:u.unit_id,productId:u.product_id,assetTag:u.asset_tag,state:'In Stock',retiredAtAd:null,serialNo:null}
    ])
    expect(withStickerTemplate(batch,'t2x')).toEqual(fixture.unit_export)
  })
  it('parses the complete receipt without inferring any additional outcome',()=>{
    const receipts=parseStickerReceipts(JSON.stringify(fixture.history_receipt))
    expect(receipts).toEqual(fixture.history_receipt.events)
    const row=receipts[0]!
    const job:StickerJob={id:'synthetic',unit_id:row.unit_id,asset_tag:row.asset_tag,attempt:1,state:'claimed',revision:2,requested_by:'manager',requested_code:'M1',assigned_to:'staff',assigned_code:'W1',local_job_id:null,updated_at:row.reported_at}
    const first=receipts.filter(r=>r.source_job_id==='A-ev-roundtrip-2')
    const second=receipts.filter(r=>r.source_job_id==='A-ev-roundtrip-4')
    expect(matchingReceipts(first,job,'staff',false).map(r=>r.action)).toEqual(['submitted'])
    expect(matchingReceipts(second,{...job,state:'submitted',local_job_id:'A-ev-roundtrip-2'},'staff',false)).toEqual([])
    const retry={...job,attempt:2,local_job_id:'A-ev-roundtrip-4'}
    for(const [state,action] of [['submitted','printed'],['printed','verified'],['verified','applied']] as [StickerAction,StickerAction][]){
      expect(matchingReceipts(receipts,{...retry,state},'staff',false).map(r=>r.action)).toEqual([action])
      expect(matchingReceipts(receipts,{...retry,state},'other',false)).toEqual([])
    }
  })
})

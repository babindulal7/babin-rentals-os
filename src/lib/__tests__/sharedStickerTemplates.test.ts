import { describe,expect,it } from 'vitest'
import { SHARED_STICKER_TEMPLATES,stickerTemplateHint,withStickerTemplate } from '../sharedStickerTemplates'
import type { UnitLabelBatch } from '../queries/unitLabelExport'
const unit={unit_id:'11111111-1111-4111-8111-111111111111',product_id:'22222222-2222-4222-8222-222222222222',asset_code:'EQ999999',asset_tag:'EQ999999-09',name:'Synthetic camera',category:'Camera',status:'In Stock',serial_no:null,short_name:null}
const batch:UnitLabelBatch={schema:'babin.unit-labels.v1',units:[unit]}
describe('shared sticker template handoff',()=>{
  it('uses exact existing Studio dimensions for all supported explicit preferences',()=>{
    expect(SHARED_STICKER_TEMPLATES.map(t=>[t.id,t.width_mm,t.height_mm])).toEqual([['t2x',51,25],['t2l',45,25],['t2m',62,29],['t3',70,30],['t4',100,45]])
  })
  it('keeps unselected exports byte-compatible',()=>expect(JSON.stringify(withStickerTemplate(batch,''))).toBe(JSON.stringify(batch)))
  it('matches the Studio consumer fixture without changing unit fields',()=>{
    expect(withStickerTemplate(batch,'t2x')).toEqual({...batch,template_hint:{catalog:'babin.sticker-template-catalog.v1',id:'t2x',width_mm:51,height_mm:25}})
    expect(batch).toEqual({schema:'babin.unit-labels.v1',units:[unit]})
  })
  it('rejects unknown and nonselectable templates',()=>{
    for(const id of ['t1','tp','tq','constructor','unknown'])expect(()=>stickerTemplateHint(id)).toThrow()
  })
})

import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Page'
import { supabase } from '../../../lib/supabase'
import { listInventory, listInventoryCategories, type CategoryOption, type InventoryListRow } from '../../../lib/queries/inventory'
import { readUnitLabelBatch, UNIT_LABEL_SCHEMA, type UnitLabelRow } from '../../../lib/queries/unitLabelExport'
import { BULK_PRINT_LIMIT, makeBulkPrintCommands } from '../../../lib/bulkStickerRequests'
import type { StickerCommand } from '../../../lib/stickerPrintHistory'
import { recordExport } from '../../../lib/exportAudit'
import { withStickerTemplate } from '../../../lib/sharedStickerTemplates'
import { StickerTemplatePreference } from './StickerTemplatePreference'

export function BulkStickerRequests({actor,disabled,onRecorded}:{actor:string;disabled:boolean;onRecorded:()=>Promise<void>}) {
  const [categories,setCategories]=useState<CategoryOption[]>([])
  const [category,setCategory]=useState('')
  const [products,setProducts]=useState<InventoryListRow[]>([])
  const [product,setProduct]=useState('')
  const [units,setUnits]=useState<UnitLabelRow[]>([])
  const [basket,setBasket]=useState<UnitLabelRow[]>([])
  const [reason,setReason]=useState('')
  const [template,setTemplate]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [pending,setPending]=useState<StickerCommand[]|null>(null)
  const alive=useRef(true)
  const running=useRef(false)
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
  async function perform(fn:()=>Promise<void>){
    if(running.current||disabled)return
    running.current=true;setBusy(true);setError('');setNotice('')
    try{await fn()}catch(err){if(alive.current)setError(err instanceof Error?err.message:'Could not complete the request.')}
    finally{running.current=false;if(alive.current)setBusy(false)}
  }
  async function loadCategories(){await perform(async()=>{
    const result=await listInventoryCategories()
    if(alive.current)setCategories(result)
  })}
  async function loadProducts(){await perform(async()=>{
    setProducts([]);setUnits([]);setProduct('')
    const r=await listInventory({chips:{category_id:[category],tracking_mode:['Serialised']},withMoney:false,withCount:true,range:{from:0,to:99}})
    if(!alive.current)return
    setProducts(r.rows.filter(x=>x.categoryId===category&&x.trackingMode==='Serialised'))
    setNotice('Showing up to 100 products in the chosen category. Select a product and review its units.')
  })}
  async function loadUnits(){await perform(async()=>{
    setUnits([])
    const r=await readUnitLabelBatch(product)
    if(alive.current)setUnits(r.units)
  })}
  function toggle(unit:UnitLabelRow){
    setBasket(old=>{
      if(old.some(x=>x.unit_id===unit.unit_id))return old.filter(x=>x.unit_id!==unit.unit_id)
      if(old.length>=BULK_PRINT_LIMIT)return old
      return [...old,unit]
    })
  }
  async function freshSelection(){
    const byCode=new Map<string,UnitLabelRow[]>()
    for(const code of new Set(basket.map(u=>u.asset_code))){
      const batch=await readUnitLabelBatch(code)
      if(!alive.current)throw new Error('Staff session closed.')
      byCode.set(code,batch.units)
    }
    const rows=basket.map(old=>byCode.get(old.asset_code)?.find(u=>u.unit_id===old.unit_id))
    if(rows.some((row,i)=>!row||JSON.stringify(row)!==JSON.stringify(basket[i])))throw new Error('Equipment changed. Clear the selection and review current units.')
    return rows as UnitLabelRow[]
  }
  async function request(commands:StickerCommand[]){
    setPending(commands)
    const r=await supabase.rpc('sticker_print_request_batch',{p_commands:commands})
    if(!alive.current)return
    if(r.error)throw new Error('Batch not confirmed. Retry the same batch or discard and review the queue.')
    if(!r.data||r.data.count!==commands.length)throw new Error('Batch confirmation unclear. Retry unchanged commands.')
    setPending(null);setBasket([]);setNotice(commands.length+' print requests confirmed by the server. Nothing printed.')
    await onRecorded()
  }
  const locked=busy||disabled||pending!==null
  return <section style={{borderTop:'1px solid var(--border)',paddingBlock:12}}>
    <h3>Bulk equipment print requests</h3>
    <p>Select existing physical units across products. Up to {BULK_PRINT_LIMIT} units in one batch; no new equipment or tags.</p>
    <Button disabled={locked} onClick={()=>{void loadCategories()}}>Load categories</Button>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:8,alignItems:'end'}}>
      <label style={{display:'grid',gap:4,flex:'1 1 160px'}}>Category<select value={category} disabled={locked} onChange={e=>{setCategory(e.target.value);setProducts([]);setProduct('');setUnits([])}} style={{minHeight:44}}>
        <option value="">Choose category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <Button disabled={locked||!category} onClick={()=>{void loadProducts()}}>Find equipment</Button>
      <label style={{display:'grid',gap:4,flex:'1 1 200px'}}>Product<select value={product} disabled={locked} onChange={e=>{setProduct(e.target.value);setUnits([])}} style={{minHeight:44}}>
        <option value="">Choose equipment</option>{products.map(p=><option key={p.id} value={p.assetCode}>{p.assetCode} · {p.name}</option>)}
      </select></label>
      <Button disabled={locked||!product} onClick={()=>{void loadUnits()}}>Review units</Button>
    </div>
    {units.length>0&&<div style={{maxHeight:240,overflowY:'auto'}}>
      {units.map(u=><label key={u.unit_id} style={{display:'flex',gap:8,minHeight:44,alignItems:'center'}}>
        <input type="checkbox" checked={basket.some(x=>x.unit_id===u.unit_id)} disabled={locked||(!basket.some(x=>x.unit_id===u.unit_id)&&basket.length>=BULK_PRINT_LIMIT)} onChange={()=>toggle(u)}/>{u.asset_tag} · {u.name}
      </label>)}
    </div>}
    <p role="status">{basket.length} / {BULK_PRINT_LIMIT} selected</p>
    {basket.length>0&&<ul style={{maxHeight:180,overflowY:'auto',paddingInlineStart:20}}>{basket.map(u=><li key={u.unit_id}>{u.asset_tag} · {u.name} <Button disabled={locked} variant="ghost" onClick={()=>toggle(u)}>Remove</Button></li>)}</ul>}
    <StickerTemplatePreference value={template} onChange={setTemplate} disabled={locked}/>
    <label style={{display:'grid',gap:4}}>Batch reason (required for reprints)<input value={reason} maxLength={200} disabled={locked} onChange={e=>setReason(e.target.value)} style={{minHeight:44}}/></label>
    <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBlock:8}}>
      <Button disabled={locked||!basket.length} variant="primary" onClick={()=>{void perform(async()=>{const rows=await freshSelection();if(alive.current)await request(makeBulkPrintCommands(rows,actor,reason,()=>crypto.randomUUID()))})}}>Request selected units</Button>
      <Button disabled={locked||!basket.length} onClick={()=>{void perform(async()=>{
        const rows=await freshSelection()
        if(!alive.current)return
        const file=JSON.stringify(withStickerTemplate({schema:UNIT_LABEL_SCHEMA,units:rows},template))
        const url=URL.createObjectURL(new Blob([file],{type:'application/json'}))
        const link=document.createElement('a');link.href=url;link.download='babin-unit-labels-selection.json'
        try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
        recordExport({list:'inventory.unit-labels',module:'Inventory',rowCount:rows.length,columns:Object.keys(rows[0]??{}),filter:'Selected physical units',includesPii:false})
        setNotice('Selected unit file prepared. No print request or physical print was created by download.')
      })}}>Download selected labels</Button>
      <Button variant="ghost" disabled={locked||!basket.length} onClick={()=>setBasket([])}>Clear selection</Button>
    </div>
    {pending&&<div style={{display:'flex',flexWrap:'wrap',gap:8}}>
      <Button disabled={busy||disabled} onClick={()=>{void perform(()=>request(pending))}}>Retry unchanged batch</Button>
      <Button disabled={busy||disabled} variant="secondary" onClick={()=>{setPending(null);setBasket([]);void onRecorded()}}>Discard retry and refresh</Button>
    </div>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>
}

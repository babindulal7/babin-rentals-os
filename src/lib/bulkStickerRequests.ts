import type { UnitLabelRow } from './queries/unitLabelExport'
import type { StickerCommand } from './stickerPrintHistory'
export const BULK_PRINT_LIMIT = 50
export function makeBulkPrintCommands(rows: readonly UnitLabelRow[], actor:string, reason:string, makeId:()=>string):StickerCommand[] {
  if(rows.length<1||rows.length>BULK_PRINT_LIMIT) throw new Error('Choose 1 to 50 physical units.')
  const ids=new Set<string>(), tags=new Set<string>()
  const why=reason.trim()
  if(why&&(why.length<10||why.length>200)) throw new Error('Reason must be 10–200 characters.')
  return rows.map(row=>{
    const id=row.unit_id.toLowerCase(),tag=row.asset_tag.toUpperCase()
    if(!id||!tag||ids.has(id)||tags.has(tag)||row.status==='Retired'||row.asset_tag.length>118)throw new Error('Invalid or repeated unit.')
    ids.add(id);tags.add(tag)
    const job=makeId()
    return {client_uuid:job,job_id:job,unit_id:row.unit_id,asset_tag:row.asset_tag,expected_revision:0,expected_actor:actor,action:'requested',reason:why||null,source:null}
  })
}

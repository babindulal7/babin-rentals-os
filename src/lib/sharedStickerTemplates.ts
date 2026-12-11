import catalog from './sharedStickerTemplates.v1.json'
import type { UnitLabelBatch } from './queries/unitLabelExport'

export const SHARED_STICKER_TEMPLATES = catalog.templates.filter(t => t.selectable_for_os)
export function stickerTemplateHint(id:string) {
  if(id==='') return undefined
  const entry=SHARED_STICKER_TEMPLATES.find(t=>t.id===id)
  if(!entry)throw new Error('Choose a supported Sticker Studio template.')
  return {catalog:catalog.schema,id:entry.id,width_mm:entry.width_mm,height_mm:entry.height_mm}
}
export function withStickerTemplate(batch:UnitLabelBatch,id:string) {
  const hint=stickerTemplateHint(id)
  return hint?{...batch,template_hint:hint}:batch
}

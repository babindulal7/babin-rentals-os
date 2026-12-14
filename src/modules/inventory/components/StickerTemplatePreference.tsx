import { SHARED_STICKER_TEMPLATES } from '../../../lib/sharedStickerTemplates'
export function StickerTemplatePreference({value,onChange,disabled}:{value:string;onChange:(id:string)=>void;disabled:boolean}) {
  return <label style={{display:'grid',gap:4,marginBlock:8}}>
    Sticker Studio template (optional)
    <select value={value} disabled={disabled} onChange={e=>onChange(e.target.value)} style={{minHeight:44,maxWidth:360,width:'100%'}}>
      <option value="">Automatic — choose in Sticker Studio</option>
      {SHARED_STICKER_TEMPLATES.map(t=><option key={t.id} value={t.id}>{t.name} · {t.width_mm} × {t.height_mm} mm</option>)}
    </select>
    <span style={{color:'var(--text2)',fontSize:'var(--t-meta)'}}>This preference applies to the downloaded file, not the print queue or existing quick-print presets. Review label size and stock in Sticker Studio.</span>
  </label>
}

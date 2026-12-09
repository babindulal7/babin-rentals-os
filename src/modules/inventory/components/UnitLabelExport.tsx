import { useEffect, useRef, useState } from 'react'
import { Button, Card } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { isStaff } from '../../../lib/rbac'
import { recordExport } from '../../../lib/exportAudit'
import { withStickerTemplate } from '../../../lib/sharedStickerTemplates'
import { StickerTemplatePreference } from './StickerTemplatePreference'
import { readUnitLabelBatch, type UnitLabelBatch } from '../../../lib/queries/unitLabelExport'

export function UnitLabelExport() {
  const { user, loading, isLocked } = useAuth()
  if (loading || isLocked || !user || !isStaff(user.role)) return null
  return <UnitLabelExportForm key={user.id + ':' + user.role} />
}

function UnitLabelExportForm() {
  const [code, setCode] = useState('')
  const [template, setTemplate] = useState('')
  const [preview, setPreview] = useState<UnitLabelBatch | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mounted = useRef(true)
  const running = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function load(download: boolean) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setError('')
    setNotice('')
    if (!download) setPreview(null)
    try {
      const fresh = await readUnitLabelBatch(code)
      if (!mounted.current) return
      if (download) {
        if (!preview || JSON.stringify(fresh) !== JSON.stringify(preview)) {
          setPreview(fresh)
          setError('Equipment records changed. Review the refreshed list before exporting.')
          return
        }
        if (!fresh.units.length) throw new Error('No eligible physical units.')
        const file = JSON.stringify(withStickerTemplate(fresh, template), null, 2)
        if (new TextEncoder().encode(file).length > 5 * 1024 * 1024) throw new Error('Export exceeds the file size limit.')
        const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'babin-unit-labels-' + code.trim() + '.json'
        try { link.click() } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
        recordExport({ list: 'inventory.unit-labels', module: 'Inventory', rowCount: fresh.units.length, columns: Object.keys(fresh.units[0] ?? {}), filter: code.trim(), includesPii: false })
        setNotice('Export requested. Open the file in Sticker Studio. No labels have been printed.')
      } else {
        setPreview(fresh)
      }
    } catch {
      if (mounted.current) {
        setPreview(null)
        setError('Could not prepare a complete, valid unit export. Check the equipment code, access and connection, then retry.')
      }
    } finally {
      running.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <Card title="Sticker Studio · physical equipment" style={{ marginBottom: 'var(--sp-md)' }}>
      <p>Export existing physical unit tags for A4, thermal or cutter printing in Sticker Studio. No new tags are generated. Retired units are excluded.</p>
      <form onSubmit={e => { e.preventDefault(); void load(false) }} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 8 }}>
        <label style={{ display: 'grid', gap: 4, flex: '1 1 200px' }}>
          Equipment product code
          <input value={code} disabled={busy} placeholder="EQ000123" maxLength={8} required onChange={e => { setCode(e.target.value.toUpperCase()); setPreview(null); setError(''); setNotice('') }} style={{ minHeight: 44, width: '100%' }} />
        </label>
        <Button type="submit" variant="primary" disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Preview units'}</Button>
      </form>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div style={{ marginTop: 12 }}>
          <p role="status">{preview.units.length ? preview.units.length + ' physical units ready for review' : 'No eligible physical units. Quantity-tracked items are not assigned invented unit tags.'}</p>
          {preview.units.length > 0 && (
            <>
              <ul style={{ maxHeight: 240, overflowY: 'auto', paddingInlineStart: 20 }}>
                {preview.units.map(unit => <li key={unit.unit_id}>{unit.asset_tag} · {unit.name}{unit.serial_no ? ' · ' + unit.serial_no : ''}</li>)}
              </ul>
              <StickerTemplatePreference value={template} onChange={setTemplate} disabled={busy}/>
              <Button variant="primary" disabled={busy} onClick={() => { void load(true) }}>Download unit labels</Button>
            </>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </Card>
  )
}

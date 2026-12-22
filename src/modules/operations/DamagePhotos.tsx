import { useCallback, useEffect, useState } from 'react'
import { Modal } from '../../components/ui/Modal'
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews'
import { formatAd } from '../../lib/bs'
import { getEvidenceSignedUrl } from '../../lib/evidenceStorage'
import { fetchDamagePhotos, type DamagePhoto } from '../../lib/queries/damagePhotos'

type ShownPhoto = DamagePhoto & { url: string | null }

export interface DamagePhotosProps {
  bookingId: string
  /** Only this unit's photos. */
  unitId?: string | undefined
  /** Draw nothing while loading or when the rental has no damage photo. A failed load is always shown. */
  hideWhenEmpty?: boolean
  /** Wraps the photos, for a caller that wants a card only when there is something in it. */
  frame?: (content: React.ReactNode, count: number) => React.ReactNode
}

/** The saved damage photos of one rental. Read only: a saved photo is never changed or removed here. */
export function DamagePhotos({ bookingId, unitId, hideWhenEmpty = false, frame = (content) => content }: DamagePhotosProps) {
  const [photos, setPhotos] = useState<ShownPhoto[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  useEffect(() => {
    let active = true
    setPhotos(null); setError(null); setOpen(null)
    void (async () => {
      const found = (await fetchDamagePhotos(bookingId)).filter((p) => !unitId || p.unitId === unitId)
      const shown = await Promise.all(found.map(async (p) => ({ ...p, url: await getEvidenceSignedUrl(p.storagePath).catch(() => null) })))
      if (active) setPhotos(shown)
    })().catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Damage photos could not be loaded.')
    })
    return () => { active = false }
  }, [bookingId, unitId, attempt])

  if (error) return <>{frame(<ErrorBanner title="Could not show damage photos" message={error} onRetry={retry} />, 0)}</>
  if (photos === null) return hideWhenEmpty ? null : <>{frame(<LoadingSkeleton rows={1} label="Loading damage photos…" />, 0)}</>
  if (photos.length === 0) return hideWhenEmpty ? null : <>{frame(<p style={{ margin: 0, color: 'var(--muted)' }}>No damage photos saved.</p>, 0)}</>

  const label = (p: ShownPhoto, i: number) => `amage photo ${i + 1} of ${photos.length}${p.serial ? `, serial ${p.serial}` : ''}`
  const current = open === null ? null : photos[open] ?? null
  return (
    <>
      {frame(
        <ul style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 'var(--sp-sm)', listStyle: 'none', margin: 0, padding: 0 }}>
          {photos.map((p, i) => (
            <li key={`${p.fileId}-${p.unitId ?? ''}`} style={{ minWidth: 0 }}>
              {p.url ? (
                <button
                  type="button"
                  aria-label={`Open d${label(p, i)}`}
                  onClick={() => setOpen(i)}
                  style={{ display: 'block', width: '100%', padding: 0, border: '1px solid var(--border)', borderRadius: 'var(--r-input)', background: 'var(--card2)', overflow: 'hidden', cursor: 'pointer' }}
                >
                  <img src={p.url} alt={`D${label(p, i)}`} loading="lazy" style={{ display: 'block', width: '100%', height: 110, objectFit: 'cover' }} />
                </button>
              ) : (
                <p role="alert" style={{ margin: 0, minHeight: 110, padding: 8, border: '1px solid var(--border)', borderRadius: 'var(--r-input)', fontSize: 'var(--t-meta)', color: 'var(--danger-text)' }}>
                  This photo could not be opened.
                </p>
              )}
              <span style={{ display: 'block', marginTop: 4, fontSize: 'var(--t-th)', color: 'var(--text2)', overflowWrap: 'anywhere' }}>{p.serial ?? 'Unit not recorded'}</span>
              <span style={{ display: 'block', fontSize: 'var(--t-th)', color: 'var(--muted)' }}>{formatAd(new Date(p.savedAt))}</span>
            </li>
          ))}
        </ul>,
        photos.length,
      )}
      <Modal isOpen={current !== null} onClose={() => setOpen(null)} title={current && open !== null ? `D${label(current, open)}` : 'Damage photo'} size="xl">
        {current?.url && <img src={current.url} alt={open !== null ? `D${label(current, open)}` : ''} style={{ display: 'block', maxWidth: '100%', maxHeight: '72dvh', margin: '0 auto', objectFit: 'contain' }} />}
      </Modal>
    </>
  )
}

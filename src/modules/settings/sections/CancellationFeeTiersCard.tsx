import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { fetchCancellationFeeTiers, type CancellationFeeTier } from '../../../lib/queries/cancellationFeeTiers'
import { Card } from '../../../components/ui/Page'

/*
 * RULING 2026-11-09 (R-9.6) and O-31 answered 18 Nov 2026: no cancellation fee applies until the
 * Owner enters bands here. A band reads "notice under N hours → P% of the rental subtotal"; the
 * tightest band that applies wins. The fixed Option A matrix is gone. Bands are never deleted
 * (Law 3): retiring one sets retired_at. The database enforces Owner-only writes (migration 0212).
 */

type FormErrors = { hours?: string; percent?: string; save?: string }

export function parseBandHours(text: string): { ok: true; hours: number } | { ok: false; error: string } {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: 'Enter whole hours of notice, for example 48.' }
  return { ok: true, hours: Number(trimmed) }
}

export function parseBandPercent(text: string): { ok: true; percent: number } | { ok: false; error: string } {
  const trimmed = text.trim()
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed) || Number(trimmed) > 100) {
    return { ok: false, error: 'Enter a percentage from 0 to 100, for example 50.' }
  }
  return { ok: true, percent: Number(trimmed) }
}

export function describeBand(tier: CancellationFeeTier): string {
  return `Notice under ${tier.noticeHours} hours → ${tier.feePercent}% of the rental subtotal`
}

export function CancellationFeeTiersCard() {
  const [tiers, setTiers] = useState<CancellationFeeTier[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [hoursText, setHoursText] = useState('')
  const [percentText, setPercentText] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)

  const loadTiers = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const result = await fetchCancellationFeeTiers()
      setTiers(result)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unknown read error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTiers()
  }, [loadTiers])

  async function addBand(): Promise<void> {
    const hours = parseBandHours(hoursText)
    const percent = parseBandPercent(percentText)
    const next: FormErrors = {}
    if (!hours.ok) next.hours = hours.error
    if (!percent.ok) next.percent = percent.error
    setErrors(next)
    if (!hours.ok || !percent.ok) return

    setSaving(true)
    const { error } = await supabase.from('cancellation_fee_tiers').insert({
      client_uuid: crypto.randomUUID(),
      notice_hours: hours.hours,
      fee_percent: percent.percent,
    })
    setSaving(false)
    if (error) {
      setErrors({ save: `Not saved: ${error.message}` })
      return
    }
    setHoursText('')
    setPercentText('')
    await loadTiers()
  }

  async function retireBand(tierId: string): Promise<void> {
    setErrors({})
    const { error } = await supabase
      .from('cancellation_fee_tiers')
      .update({ retired_at: new Date().toISOString() })
      .eq('id', tierId)
    if (error) {
      setErrors({ save: `Not retired: ${error.message}` })
      return
    }
    await loadTiers()
  }

  return (
    <Card title="Cancellation fees">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
        <p style={{ color: 'var(--muted)', fontSize: 'var(--t-meta)', lineHeight: 1.5, margin: 0 }}>
          No cancellation fee applies until a band is entered. The closer the notice, the higher the fee: the tightest
          band that applies is used. The fee base is the equipment rental subtotal before VAT.
        </p>

        {loadError ? (
          <div role="alert" style={{ padding: '12px', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)' }}>
            Could not retrieve policy tiers: {loadError}
            <button type="button" onClick={() => void loadTiers()} style={{ marginLeft: 12, minHeight: 44 }}>
              Retry
            </button>
          </div>
        ) : loading ? (
          <p role="status">Loading cancellation fee tiers…</p>
        ) : tiers.length === 0 ? (
          <p style={{ color: 'var(--text2)', margin: 0 }}>No bands entered. No cancellation fee applies.</p>
        ) : (
          <div aria-label="Configured cancellation fee tiers" style={{ display: 'grid', gap: 8 }}>
            {tiers.map((tier) => (
              <div key={tier.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <p style={{ margin: 0 }}>
                  {tier.noticeHours}h notice — {tier.feePercent}% fee
                </p>
                <button type="button" onClick={() => void retireBand(tier.id)} style={{ minHeight: 44 }}>
                  Retire {tier.noticeHours}h band
                </button>
              </div>
            ))}
          </div>
        )}

        <form
          aria-label="Add a cancellation band"
          onSubmit={(event) => {
            event.preventDefault()
            void addBand()
          }}
          style={{ display: 'grid', gap: 8, maxWidth: 420 }}
        >
          <label style={{ display: 'grid', gap: 4 }}>
            <span>Notice under (hours)</span>
            <input
              inputMode="numeric"
              value={hoursText}
              placeholder="48"
              onChange={(e) => setHoursText(e.target.value)}
              style={{ minHeight: 44 }}
            />
            {errors.hours ? <span role="alert">{errors.hours}</span> : null}
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>Fee (% of rental subtotal)</span>
            <input
              inputMode="decimal"
              value={percentText}
              placeholder="50"
              onChange={(e) => setPercentText(e.target.value)}
              style={{ minHeight: 44 }}
            />
            {errors.percent ? <span role="alert">{errors.percent}</span> : null}
          </label>
          {errors.save ? <span role="alert">{errors.save}</span> : null}
          <button type="submit" disabled={saving} style={{ minHeight: 44, justifySelf: 'start' }}>
            {saving ? 'Saving…' : 'Add band'}
          </button>
        </form>

        <div
          style={{
            padding: '10px 14px',
            borderRadius: 'var(--r-sm)',
            background: 'var(--card2)',
            border: '1px solid var(--border)',
            fontSize: 'var(--t-caption)',
            color: 'var(--muted)',
            lineHeight: 1.5,
          }}
        >
          <div>
            <strong style={{ color: 'var(--text2)' }}>Staff overrides:</strong> Authorized staff (Coordinator and above) may
            lower or waive the suggested fee with a mandatory recorded reason.
          </div>
          <div>
            <strong style={{ color: 'var(--text2)' }}>Statutory note (Ruling O-7):</strong> VAT on a cancellation fee awaits
            final accountant review; the fee is charged before VAT.
          </div>
        </div>
      </div>
    </Card>
  )
}

/**
 * RentalHoverCard — §31–§50.
 * Tabs: Overview | Equipment | Packing | Payments | Notes (§107).
 * Readiness and packing stay separate (§34); blockers lead (§39).
 */

import { useState, type ReactNode } from 'react'
import { handoverBlockedReason, packingProgress, sortTxNewestFirst, rentalIntelChecks, rentalIntelNextStep } from '../../../lib/smartHover'
import { formatMoney, type Paisa } from '../../../lib/money'
import { PACKING_TONE } from '../entityStatusColors'
import { STATUS } from '../../../lib/status'
import { SmartHoverTabs } from '../SmartHoverShell'
import { CopyIntelValue } from '../CopyIntelValue'
import Icon from '../../ui/Icon'
import { ClearanceBlock, PackingBar, PaymentSummary, PaymentTransactionRow } from '../shared'
import type { RentalPreview } from '../previewTypes'

export function RentalHoverCard({
  preview,
  canViewFinance,
  defaultTab,
  onTabChange,
  notesContent,
  onAction,
  onOpenClient,
  onOpenBooking,
  embedded = false,
}: {
  preview: RentalPreview
  canViewFinance: boolean
  defaultTab: string
  onTabChange?: (tab: string) => void
  notesContent?: ReactNode
  onAction?: (id: string) => void
  onOpenClient?: () => void
  onOpenBooking?: () => void
  embedded?: boolean
}) {
  const [tab, setTab] = useState(defaultTab)
  const progress = packingProgress(preview.packing.lines)
  const blocked = handoverBlockedReason(preview.readiness)
  const beforeHandover = preview.stage === 'Quote' || preview.stage === 'Booked' || preview.stage === 'Packed'
  const tone = STATUS[PACKING_TONE[preview.packing.status] ?? 'neutral']
  const safeTone = tone ?? STATUS.neutral
  const total = preview.rentalTotalPaisa ?? preview.payments?.summary.totalPaisa

  return (
    <div className="smart-intel">
      <div className="smart-intel-identity" id="smart-hover-title">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          {!embedded && <span className="identifier" style={{ fontWeight: 800, fontSize: 16 }}>{preview.isDraft ? '' : '#'}{preview.rentalNo}</span>}
          <span style={{ background: safeTone.bg, color: safeTone.fg, borderRadius: 'var(--r-chip)', padding: '4px 8px', fontSize: 11, fontWeight: 800, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <Icon name={preview.packing.status === 'blocked' ? 'alert_triangle' : 'check'} size={13} />
            {preview.stage.toUpperCase()}
          </span>
        </div>
        {onOpenClient ? <button type="button" onClick={onOpenClient} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--link)', fontSize: 13, cursor: 'pointer', textAlign: 'left', minHeight: 'var(--tap)' }}>
          {embedded ? 'View client' : preview.clientName} ›
        </button> : !embedded ? <div>{preview.clientName}</div> : null}
        <dl className="smart-intel-dates">
          <div><dt>Pickup</dt><dd>{preview.pickupAt}</dd></div>
          <div><dt>Return</dt><dd>{preview.returnAt}</dd></div>
        </dl>
        {!preview.isDraft && preview.rentalNo ? <CopyIntelValue label="Booking number" value={preview.rentalNo} /> : null}
        {preview.returnOverdue ? <p className="smart-intel-notice" role="alert" style={{ color: 'var(--danger-text)' }}><Icon name="alert_triangle" size={16} /><span>Return overdue — review the booking</span></p> : null}
        {preview.rentalDays !== null ? <div className="smart-intel-duration">{preview.rentalDays} rental day{preview.rentalDays === 1 ? '' : 's'}</div> : null}
        {canViewFinance ? <div className="smart-intel-total"><span>{preview.isDraft ? 'Draft rental total' : 'Rental total'}</span><strong className={total !== undefined ? 'figure' : undefined}>{total !== undefined ? formatMoney(total as Paisa) : 'Not recorded'}</strong></div> : null}
        {beforeHandover && blocked ? (
          <p className="smart-intel-notice" role={blocked === 'Readiness verification unavailable' ? 'status' : 'alert'} style={{ color: blocked === 'Readiness verification unavailable' ? 'var(--muted)' : 'var(--danger-text)' }}><Icon name="alert_triangle" size={16} /><span>{blocked === 'Readiness verification unavailable' ? 'Handover readiness not verified' : `Handover blocked: ${blocked}`}</span></p>
        ) : (
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>{preview.isDraft ? 'Saved draft — equipment is not reserved' : progress.total > 0 ? `Packing ${progress.packed} / ${progress.total}` : 'No assigned unit packing data'}</p>
        )}
        {embedded ? <p className="intel-next-step"><strong>Next: </strong>{rentalIntelNextStep(preview.stage, preview.readiness)}</p> : null}
        {embedded && onOpenBooking ? <button type="button" className="intel-secondary-action" onClick={onOpenBooking}>{preview.isDraft ? 'Continue draft' : preview.stage === 'On Rent' ? 'Review return' : preview.stage === 'Returned' ? 'Review inspection and settlement' : beforeHandover ? 'Review booking requirements' : 'Review booking history'}</button> : null}
      </div>
      <SmartHoverTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'equipment', label: 'Equipment', count: preview.equipment.length },
          { id: 'packing', label: 'Packing', count: progress.total },
          { id: 'payments', label: 'Payments' },
          { id: 'notes', label: 'Notes', count: preview.notes.length },
        ]}
        active={tab}
        onChange={(next) => { setTab(next); onTabChange?.(next) }}
      />
      <div role="tabpanel" className="smart-intel-panel">
        {tab === 'overview' ? (
          <div style={{ fontSize: 13, display: 'grid', gap: 8 }}>
            {beforeHandover ? <section aria-label="Readiness">
              <h4 style={{ fontFamily: 'var(--font-display)', fontSize: 12, letterSpacing: '0.08em', color: 'var(--muted)', margin: '0 0 4px' }}>READINESS</h4>
              {rentalIntelChecks(preview.readiness).map(check => <ReadinessRow key={check.label} ok={check.ok} label={check.label} />)}
            </section> : <p style={{ margin: 0 }}>{preview.isDraft ? 'Open the saved draft to continue planning.' : `Stage: ${preview.stage}. Handover readiness applies before pickup.`}</p>}
            {!embedded ? <p style={{ margin: 0 }}><strong>Next: </strong>{rentalIntelNextStep(preview.stage, preview.readiness)}</p> : null}
            {onOpenBooking ? <button type="button" onClick={onOpenBooking} style={{ minHeight: 44, color: 'var(--link)', border: 'none', background: 'transparent', textAlign: 'left' }}>{preview.isDraft ? 'Continue draft' : 'Review booking'}</button> : null}
            <RentalItems equipment={preview.equipment} />
          </div>
        ) : null}
        {tab === 'equipment' ? (
          <RentalItems equipment={preview.equipment} />
        ) : null}
        {tab === 'packing' ? (
          <div style={{ display: 'grid', gap: 10 }}>
            {progress.total > 0 ? <PackingBar packed={progress.packed} total={progress.total} /> : <p role="status" style={{ margin: 0 }}>{preview.isDraft ? 'Packing begins after the rental is created. Saved draft items are not reserved.' : 'No assigned unit packing data. Open the booking to verify quantities and packing requirements.'}</p>}
            {progress.blocked > 0 ? (
              <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--danger-text)' }}>🔴 {progress.blocked} blocked line{progress.blocked === 1 ? '' : 's'} need action</p>
            ) : null}
            <ul style={{ margin: 0, padding: 0 }}>
              {preview.packing.lines.map((l) => (
                <li key={l.id} style={{ listStyle: 'none', padding: '6px 0', borderTop: '1px solid var(--border)', fontSize: 13 }}>
                  {l.status === 'packed' ? '✓ ' : l.status === 'blocked' || l.status === 'missing' || l.status === 'damaged' ? '🔴 ' : '○ '}
                  {l.label}{l.serial ? ` · ${l.serial}` : ''} — {l.status.replace(/_/g, ' ')}
                </li>
              ))}
            </ul>
            {preview.packing.updatedAt ? <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>Last update {preview.packing.updatedAt}{preview.packing.updatedBy ? ` · ${preview.packing.updatedBy}` : ''}</p> : null}
          </div>
        ) : null}
        {tab === 'payments' ? (
          preview.isDraft ? <p role="status" style={{ margin: 0 }}>No rental ledger exists for this saved draft. Payments and deposits are verified after the rental is created.</p> : canViewFinance && preview.payments ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <PaymentSummary summary={preview.payments.summary} showDepositHeld={preview.payments.depositHeldVerified !== false} />
              <ul style={{ margin: 0, padding: 0 }}>
                {sortTxNewestFirst(preview.payments.history).map((t) => <PaymentTransactionRow key={t.id} t={t} />)}
              </ul>
              {onAction ? <button type="button" style={{ minHeight: 'var(--tap)', background: 'none', border: 'none', color: 'var(--link)', cursor: 'pointer', textAlign: 'left' }} onClick={() => onAction('view_ledger')}>View full ledger</button> : null}
            </div>
          ) : (
            <ClearanceBlock paymentClear={preview.clearance?.paymentClear ?? preview.readiness.paymentReady} depositClear={preview.clearance?.depositClear ?? preview.readiness.depositReady} />
          )
        ) : null}
        {tab === 'notes' ? (
          notesContent ?? <div>
            {preview.notes.length === 0 ? <p style={{ color: 'var(--muted)' }}>No notes recorded.</p> : null}
            <ul style={{ margin: 0, padding: 0 }}>
              {preview.notes.map((n) => (
                <li key={n.id} style={{ listStyle: 'none', padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 13 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{n.at} · {n.by}</div>
                  <div>{n.text}</div>
                </li>
              ))}
            </ul>
            {onAction ? <button type="button" style={{ minHeight: 'var(--tap)', background: 'none', border: 'none', color: 'var(--link)', cursor: 'pointer' }} onClick={() => onAction('add_note')}>+ Add note</button> : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function RentalItems({ equipment }: { equipment: RentalPreview['equipment'] }) {
  return <section aria-label="Rental items" className="smart-intel-items">
    <h4 style={{ fontSize: 13, margin: '8px 0' }}>All items · {equipment.length} line{equipment.length === 1 ? '' : 's'}</h4>
    <ul style={{ margin: 0, padding: 0 }}>{equipment.map((item, index) => <li key={`${item.label}-${index}`} style={{ listStyle: 'none', padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 13, overflowWrap: 'anywhere' }}>
      <span className="figure smart-intel-quantity">{item.qty}×</span><span>{item.label}{item.packed !== undefined ? <span className="smart-intel-item-state">{item.packed ? 'Packed' : 'Packing pending'}</span> : null}</span>
    </li>)}</ul>
    {equipment.length === 0 ? <p style={{ color: 'var(--muted)' }}>No item lines recorded.</p> : null}
  </section>
}

function ReadinessRow({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
      <Icon name={ok === true ? 'check' : ok === false ? 'alert_triangle' : 'dot'} size={15} color={ok === true ? 'var(--success-text)' : ok === false ? 'var(--danger-text)' : 'var(--muted)'} />
      <span style={{ color: ok === true ? 'var(--text)' : ok === false ? 'var(--danger-text)' : 'var(--muted)' }}>{ok === true ? '✓' : ok === false ? '🔴' : '○'} {label}{ok === null ? ' — not verified' : ''}</span>
    </div>
  )
}

/**
 * Shift Handover Panel — collapsible section for the Today dashboard.
 *
 * Implements T4-05 (Ruling S6, Ruling W32, Law 3, Law 6).
 * Backed by Supabase table `shift_handovers` and view `shift_handovers_v`.
 * Shows a 5-item checklist, "Complete Handover" action, "Acknowledge" for incoming shift,
 * and an expandable log of past handovers with KPIs.
 */
import { useState, useMemo, useCallback, useEffect } from 'react'
import { Card, KpiStrip } from '../../components/ui/Page'
import type { Kpi } from '../../components/ui/Page'
import { Button } from '../../components/ui/Button'
import Icon from '../../components/ui/Icon'
import { Badge } from '../../components/ui/Badge'
import { useToast } from '../../components/ui/Toast'
import { useViewport } from '../../lib/device'
import { useAuth } from '../../lib/auth'
import { useCanViewMoney } from '../../lib/moneyVisibility'
import {
  SHIFT_CHECKLIST,
  getCurrentShift,
  fetchShiftHandovers,
  submitShiftHandover,
  acknowledgeShiftHandover,
  type ShiftHandoverEntity,
  type HandoverRecord,
} from '../../lib/queries/shiftHandover'
import {
  listInternalNotes,
  addInternalNote,
  toggleResolveNote,
  type InternalNote,
} from '../../lib/queries/internalNotes'

// ── Styles ───────────────────────────────────────────────────────────

const sectionStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--sp-md)',
  marginTop: 'var(--sp-lg)',
}

const headerBarStyle: React.CSSProperties = {
  cursor: 'pointer',
  padding: '12px 16px',
  borderRadius: 'var(--radius)',
  background: 'var(--surface)',
  border: '1px solid var(--border)',
}

const checklistStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  padding: '16px',
}

const checkItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  cursor: 'pointer',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid var(--border)',
  transition: 'background 0.15s',
  minHeight: 'var(--tap, 44px)',
}

const logRowStyle: React.CSSProperties = {
  padding: '12px 16px',
  borderBottom: '1px solid var(--border)',
  cursor: 'pointer',
}

const logRowHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
}

const logRowMetaStyle: React.CSSProperties = {
  display: 'flex',
  gap: '16px',
  flexWrap: 'wrap',
  fontSize: 'var(--t-meta)',
  color: 'var(--text2)',
}

const noteBoxStyle: React.CSSProperties = {
  marginTop: '8px',
  padding: '10px 12px',
  borderRadius: '8px',
  background: 'var(--surface)',
  fontSize: 'var(--t-meta)',
  color: 'var(--text2)',
  lineHeight: 1.5,
}

// ── Component ────────────────────────────────────────────────────────

export default function ShiftHandoverPanel() {
  const { showSuccessToast } = useToast()
  const viewport = useViewport()
  const isPhone = viewport === 'phone'
  const { user } = useAuth()
  const canSeeMoney = useCanViewMoney()

  const currentShift = useMemo(() => getCurrentShift(), [])

  const [expanded, setExpanded] = useState(false)
  const [logExpanded, setLogExpanded] = useState(false)
  const [checks, setChecks] = useState<Record<string, boolean>>({})
  const [entities, setEntities] = useState<ShiftHandoverEntity[]>([])
  const [openLogId, setOpenLogId] = useState<string | null>(null)
  const [acknowledging, setAcknowledging] = useState(false)
  const [submittingHandover, setSubmittingHandover] = useState(false)

  const [noteInput, setNoteInput] = useState('')
  const [internalNotes, setInternalNotes] = useState<InternalNote[]>(() => listInternalNotes())

  const loadHandovers = useCallback(async () => {
    try {
      const data = await fetchShiftHandovers()
      setEntities(data)
    } catch (err) {
      console.error('Failed to load shift handovers:', err)
    }
  }, [])

  useEffect(() => {
    void loadHandovers()
  }, [loadHandovers])

  useEffect(() => {
    const handleUpdate = () => {
      setInternalNotes(listInternalNotes())
      void loadHandovers()
    }
    window.addEventListener('babin:notes-updated', handleUpdate)
    window.addEventListener('babin:handovers-updated', handleUpdate)
    return () => {
      window.removeEventListener('babin:notes-updated', handleUpdate)
      window.removeEventListener('babin:handovers-updated', handleUpdate)
    }
  }, [loadHandovers])

  const records: HandoverRecord[] = useMemo(() => {
    return entities.map((item, idx) => {
      const isComplete = item.status === 'acknowledged'
      const completedCount = Array.isArray(item.checklist)
        ? item.checklist.filter((c) => c.done).length
        : 5
      const totalChecks = Array.isArray(item.checklist) && item.checklist.length > 0
        ? item.checklist.length
        : 5

      return {
        id: idx,
        dbId: item.id,
        date: item.shift_date,
        dateISO: item.shift_date,
        shiftCode: item.shift_code,
        from: `${item.from_user_name} (Shift ${item.shift_code})`,
        to: item.to_user_name || 'Next Shift',
        cashAmount: item.cash_counted_paisa ? Math.round(item.cash_counted_paisa / 100) : 0,
        cashStatus: item.cash_status,
        cashDisplay:
          canSeeMoney && item.cash_counted_paisa != null
            ? `Rs ${(item.cash_counted_paisa / 100).toLocaleString('en-IN')} · ${item.cash_status}`
            : '',
        checksCompleted: `${completedCount} / ${totalChecks}`,
        status: isComplete ? 'Complete' : 'Pending',
        notes: item.acknowledgement_note
          ? `${item.notes}\n[Ack by ${item.acknowledged_by_name || 'Staff'}] ${item.acknowledgement_note}`
          : item.notes,
      }
    })
  }, [entities, canSeeMoney])

  const shiftNotes = useMemo(() => {
    return internalNotes.filter((n) => n.category === 'Shift Handover' || n.category === 'Gear Alert')
  }, [internalNotes])

  const openShiftNotes = useMemo(() => {
    return shiftNotes.filter((n) => n.status !== 'resolved')
  }, [shiftNotes])

  const handleAddNote = useCallback(() => {
    const trimmed = noteInput.trim()
    if (!trimmed) return
    addInternalNote({
      author: user?.name || 'Shift Crew',
      authorRole: user?.role || 'Operations Staff',
      text: trimmed,
      category: 'Shift Handover',
      priority: 'high',
    })
    setNoteInput('')
    setInternalNotes(listInternalNotes())
    showSuccessToast('Shift note logged')
  }, [noteInput, user, showSuccessToast])

  // Finding pending handover awaiting acknowledgment
  const pendingEntity = entities.find((e) => e.status === 'pending')
  const handoverDone = !pendingEntity

  const allChecked = SHIFT_CHECKLIST.every((item) => checks[item.key])

  const toggleCheck = useCallback((key: string) => {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  const handleAcknowledge = useCallback(async (handoverId: string) => {
    if (!user) return
    setAcknowledging(true)
    try {
      await acknowledgeShiftHandover(handoverId, 'Acknowledged during shift overlap', user.name)
      showSuccessToast('Shift handover acknowledged')
      await loadHandovers()
    } catch (err) {
      console.error('Failed to acknowledge handover:', err)
    } finally {
      setAcknowledging(false)
    }
  }, [user, loadHandovers, showSuccessToast])

  const handleCompleteHandover = useCallback(async () => {
    if (!allChecked || !user) return
    setSubmittingHandover(true)
    try {
      await submitShiftHandover({
        shiftCode: currentShift.code,
        fromUserName: user.name,
        fromUserRole: user.role,
        toUserId: null,
        toUserName: null,
        cashCountedPaisa: null,
        notes: 'All pickups staged, drawer counted, no discrepancies.',
        checklist: SHIFT_CHECKLIST.map((item) => ({
          key: item.key,
          label: item.label,
          done: !!checks[item.key],
        })),
      })
      setChecks({})
      showSuccessToast(`Shift handover recorded · Shift ${currentShift.code}`)
      await loadHandovers()
    } catch (err) {
      console.error('Failed to complete handover:', err)
    } finally {
      setSubmittingHandover(false)
    }
  }, [allChecked, user, currentShift, checks, loadHandovers, showSuccessToast])

  const handleRecountCash = useCallback(() => {
    showSuccessToast('Cash count opened — count the drawer, then enter the amount')
  }, [showSuccessToast])

  const kpis: Kpi[] = useMemo(() => {
    const total = records.length
    const complete = records.filter((r) => r.status === 'Complete').length
    const onTimeRate = total > 0 ? `${Math.round((complete / total) * 100)}%` : '—'
    const checklistMisses = total - complete

    const items: Kpi[] = [
      { label: 'Handovers (7D)', value: String(total), icon: 'checklist', accent: 'primary' },
      { label: 'On-Time Rate', value: onTimeRate, icon: 'check', accent: 'success' },
    ]

    // Law 6: Cash variance flags are only shown to roles that can view money
    if (canSeeMoney) {
      const cashFlags = entities.filter((e) => e.cash_status === 'short' || e.cash_status === 'over').length
      items.push({ label: 'Cash Variance Flags', value: String(cashFlags), icon: 'alert_triangle', accent: 'warn' })
    }

    items.push({ label: 'Checklist Misses', value: String(checklistMisses), icon: 'alert_triangle', accent: 'warn' })

    return items
  }, [records, entities, canSeeMoney])

  const checkedCount = SHIFT_CHECKLIST.filter((item) => checks[item.key]).length

  return (
    <div style={sectionStyle}>
      {/* ── Section header ─────────────────────────────────────────── */}
      <div
        className="dashboard-shift-handover__toggle"
        style={{ ...headerBarStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}
        onClick={() => setExpanded((prev) => !prev)}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label="Shift Handover"
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded((p) => !p) } }}
      >
        <div className="dashboard-shift-handover__label" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Icon name={expanded ? 'chevron_down' : 'chevron_right'} size={16} />
          <span style={{ fontWeight: 600, fontSize: 'var(--t-body)' }}>Shift Handover</span>
          {openShiftNotes.length > 0 && (
            <span
              style={{
                fontSize: '12px',
                padding: '2px 8px',
                borderRadius: '10px',
                background: 'var(--select-bg)',
                color: 'var(--select-fg)',
                fontWeight: 600,
              }}
            >
              <span className="font-mono tabular-nums">{openShiftNotes.length}</span> open {openShiftNotes.length === 1 ? 'note' : 'notes'}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Badge
            className="dashboard-shift-handover__status"
            tone={handoverDone ? 'in' : 'warning'}
            label={handoverDone ? `Shift ${currentShift.code} · Handover complete` : `Pending handover · Window ${currentShift.overlapWindow}`}
          />
        </div>
      </div>

      {/* ── Expanded content ───────────────────────────────────────── */}
      {expanded && (
        <Card>
          {/* Quick Handover Note Logger */}
          <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--border)' }}>
            <div style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text2)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Log Shift Handover Note
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleAddNote()
              }}
              style={{ display: 'flex', gap: 8, flexWrap: isPhone ? 'wrap' : 'nowrap' }}
            >
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Write a handover note for the next shift… (e.g. FX3 #2 battery charging, Komodo at 7 AM)"
                style={{
                  flex: 1,
                  minWidth: isPhone ? '100%' : 260,
                  minHeight: 'var(--tap, 44px)',
                  padding: '0 12px',
                  borderRadius: 'var(--r-btn, 8px)',
                  border: '1px solid var(--border)',
                  background: 'var(--card2)',
                  color: 'var(--text)',
                  fontSize: 'var(--t-meta, 13px)',
                }}
              />
              <button
                type="submit"
                disabled={!noteInput.trim()}
                className="ui-button ui-button--sm ui-button--primary press tap"
                style={{
                  minHeight: 'var(--tap, 44px)',
                  padding: '0 14px',
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Icon name="plus" size={14} /> Log Shift Note
              </button>
            </form>

            {/* List open shift notes */}
            {openShiftNotes.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                {openShiftNotes.map((note) => (
                  <div
                    key={note.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '8px 12px',
                      borderRadius: 'var(--r-xs, 6px)',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      fontSize: 'var(--t-meta, 13px)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden' }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: note.priority === 'urgent' ? 'var(--danger-text)' : 'var(--warn)',
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {note.text}
                      </span>
                      <span style={{ color: 'var(--muted)', fontSize: '11px', whiteSpace: 'nowrap', flexShrink: 0 }}>
                        — {note.author} · {note.at}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ui-button ui-button--sm ui-button--ghost press tap"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleResolveNote(note.id, user?.name)
                        setInternalNotes(listInternalNotes())
                        showSuccessToast('Note marked resolved')
                      }}
                      title="Mark resolved"
                      style={{
                        minHeight: 32,
                        padding: '0 10px',
                        fontSize: '12px',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Icon name="check" size={13} style={{ color: 'var(--success-text)' }} /> Resolve
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Pending Handover Banner / Acknowledge Action (T4-05) */}
          {pendingEntity && (
            <div
              style={{
                margin: '16px 16px 0',
                padding: '12px 14px',
                borderRadius: 'var(--r-sm, 8px)',
                background: 'color-mix(in srgb, var(--warn) 10%, var(--surface))',
                border: '1px solid color-mix(in srgb, var(--warn) 40%, transparent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 'var(--t-body)', color: 'var(--text)' }}>
                  Incoming Handover from {pendingEntity.from_user_name} (Shift {pendingEntity.shift_code})
                </div>
                <div style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', marginTop: 2 }}>
                  {pendingEntity.notes || 'Shift handover submitted and awaiting acknowledgment.'}
                </div>
              </div>
              <Button
                variant="primary"
                disabled={acknowledging}
                onClick={() => void handleAcknowledge(pendingEntity.id)}
                className="tap"
                style={{
                  minHeight: 40,
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Icon name="check" size={15} />
                {acknowledging ? 'Acknowledging…' : 'Acknowledge Handover'}
              </Button>
            </div>
          )}

          {/* Checklist */}
          <div style={checklistStyle}>
            <div style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text2)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Handover Checklist
            </div>

            {SHIFT_CHECKLIST.map((item) => {
              const isChecked = !!checks[item.key]
              return (
                <div
                  key={item.key}
                  style={{
                    ...checkItemStyle,
                    background: isChecked ? 'color-mix(in srgb, var(--success) 8%, transparent)' : 'transparent',
                  }}
                  onClick={() => toggleCheck(item.key)}
                  role="checkbox"
                  aria-checked={isChecked}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleCheck(item.key) } }}
                >
                  {/* Checkbox */}
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 'var(--r-xs, 6px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 13,
                      flexShrink: 0,
                      background: isChecked ? 'color-mix(in srgb, var(--success) 16%, var(--surface))' : 'var(--surface)',
                      border: isChecked ? '1.5px solid color-mix(in srgb, var(--success) 60%, transparent)' : '1.5px solid var(--border)',
                      color: 'var(--success-text)',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {isChecked ? <Icon name="check" size={14} style={{ color: 'var(--success-text)' }} /> : null}
                  </div>

                  {/* Label + hint */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: 'var(--t-body)', color: 'var(--text)' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', marginTop: '2px' }}>
                      {item.hint}
                    </div>
                  </div>
                </div>
              )
            })}

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: '8px', marginTop: '4px', flexDirection: isPhone ? 'column' : 'row' }}>
              <Button
                variant={allChecked ? 'primary' : undefined}
                disabled={!allChecked || submittingHandover}
                onClick={() => void handleCompleteHandover()}
                className="tap"
                style={{
                  flex: 1,
                  minHeight: 'var(--tap, 44px)',
                  background: allChecked
                    ? 'var(--success)'
                    : 'var(--surface)',
                  border: !allChecked ? '1px solid var(--border)' : 'none',
                  color: allChecked
                    ? 'var(--on-success)'
                    : 'var(--muted)',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                {submittingHandover ? (
                  'Saving Handover…'
                ) : (
                  <>
                    Record Handover (<span className="font-mono tabular-nums">{checkedCount}</span> / <span className="font-mono tabular-nums">{SHIFT_CHECKLIST.length}</span>)
                  </>
                )}
              </Button>

              {/* Law 6: Recount Cash is only visible when user can view money */}
              {canSeeMoney && (
                <Button
                  onClick={handleRecountCash}
                  className="tap"
                  style={{ minHeight: 'var(--tap, 44px)' }}
                >
                  Recount Cash
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* ── Handover log ───────────────────────────────────────────── */}
      {expanded && (
        <Card>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              cursor: 'pointer',
              borderBottom: logExpanded ? '1px solid var(--border)' : 'none',
            }}
            onClick={() => setLogExpanded((p) => !p)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setLogExpanded((p) => !p) } }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Icon name={logExpanded ? 'chevron_down' : 'chevron_right'} size={14} />
              <span style={{ fontWeight: 600, fontSize: 'var(--t-body)' }}>
                Handover Log · <span className="font-mono tabular-nums">{records.length}</span> records
              </span>
            </div>
          </div>

          {logExpanded && (
            <>
              {/* KPI strip */}
              <div style={{ padding: '12px 16px 0' }}>
                <KpiStrip items={kpis} columns={isPhone ? 2 : 4} />
              </div>

              {/* Log rows */}
              {records.map((record) => {
                const isOpen = openLogId === record.dbId
                return (
                  <div key={record.dbId || record.id} style={logRowStyle}>
                    <div
                      style={logRowHeaderStyle}
                      onClick={() => setOpenLogId(isOpen ? null : (record.dbId || String(record.id)))}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenLogId(isOpen ? null : (record.dbId || String(record.id))) } }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <Icon name={isOpen ? 'chevron_down' : 'chevron_right'} size={12} />
                        <span style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{record.date}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Badge
                          tone={record.status === 'Complete' ? 'in' : 'warning'}
                          label={record.status}
                        />
                      </div>
                    </div>

                    <div style={{ ...logRowMetaStyle, marginTop: '6px' }}>
                      <span>{record.from} → {record.to}</span>
                      {/* Law 6: Omit cash display if not permitted */}
                      {canSeeMoney && Boolean(record.cashDisplay) && (
                        <span className="font-mono tabular-nums">{record.cashDisplay}</span>
                      )}
                      <span>Checks: <span className="font-mono tabular-nums">{record.checksCompleted}</span></span>
                    </div>

                    {isOpen && (
                      <div style={noteBoxStyle}>
                        {record.notes}
                      </div>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </Card>
      )}
    </div>
  )
}

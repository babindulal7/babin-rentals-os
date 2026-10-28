/**
 * InternalNotesDrawer — Team Dispatch & Operations Scratchpad Drawer.
 *
 * Ported from standalone (script_1.js:2269352, 2301646).
 * Enables warehouse staff, technicians, and drivers to log quick notes,
 * gear alerts, shift handover items, and booking reminders with auto-detected ID tags.
 *
 * Implements T4-04 (Ruling S6, Law 3, Law 6, Law 8).
 * Archive, never delete (Law 3). Staff-only (Client restricted).
 * Visible to all staff roles: "Notes are seen by all staff".
 */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import { Badge } from '../../components/ui/Badge'
import { FilterDrawer } from '../../components/ui/FilterDrawer'
import { Button } from '../../components/ui/Button'
import { useAuth } from '../../lib/auth'
import { useOptionalToast } from '../../components/ui/Toast'
import {
  listInternalNotes,
  fetchInternalNotes,
  addInternalNote,
  togglePinNote,
  toggleResolveNote,
  archiveInternalNote,
  extractReferenceId,
  getReferenceUrl,
  type InternalNote,
  type NoteCategory,
  type NotePriority,
} from '../../lib/queries/internalNotes'

interface InternalNotesDrawerProps {
  isOpen: boolean
  onClose: () => void
  initialReference?: string
}

export default function InternalNotesDrawer(props: InternalNotesDrawerProps) {
  const { user } = useAuth()
  const isClient = user?.role === 'Client'

  if (isClient) {
    return (
      <FilterDrawer id="team-internal-notes" open={props.isOpen} onClose={props.onClose} side="right" width={360}
        title="Team Internal Notes" keepMounted>
        <div role="status" style={{ padding: 'var(--sp-md)', textAlign: 'center' }}>
          <Icon name="lock" size={24} style={{ margin: '0 auto var(--sp-xs)', opacity: 0.7 }} />
          <h3 style={{ fontSize: '1rem', fontWeight: 600, margin: '0 0 var(--sp-xs)' }}>Staff Access Only</h3>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
            Client accounts cannot view or create internal team notes.
          </p>
        </div>
      </FilterDrawer>
    )
  }

  return <InternalNotesDrawerContent {...props} />
}

function InternalNotesDrawerContent({ isOpen, onClose, initialReference }: InternalNotesDrawerProps) {
  const { user } = useAuth()
  const toast = useOptionalToast()
  const navigate = useNavigate()
  const [notes, setNotes] = useState<InternalNote[]>(() => listInternalNotes())
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine)
  const [draft, setDraft] = useState('')
  const [category, setCategory] = useState<NoteCategory>('General')
  const [priority, setPriority] = useState<NotePriority>('normal')
  const [filterCategory, setFilterCategory] = useState<string>('All')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const handleOnline = () => setIsOffline(false)
    const handleOffline = () => setIsOffline(true)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const reloadNotes = () => {
    setNotes(listInternalNotes())
  }

  const loadLiveNotes = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const live = await fetchInternalNotes()
      setNotes(live)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not fetch team notes')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const handleUpdate = () => reloadNotes()
    window.addEventListener('babin:notes-updated', handleUpdate)
    return () => window.removeEventListener('babin:notes-updated', handleUpdate)
  }, [])

  useEffect(() => {
    if (isOpen) {
      void loadLiveNotes()
      if (initialReference) {
        setDraft(prev => prev.includes(initialReference) ? prev : prev ? `${initialReference} — ${prev}` : `${initialReference} — `)
      }
      const timer = window.setTimeout(() => textareaRef.current?.focus(), 150)
      return () => window.clearTimeout(timer)
    }
  }, [isOpen, initialReference, loadLiveNotes])

  const detectedRef = useMemo(() => extractReferenceId(draft), [draft])

  const handlePost = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!draft.trim()) return

    const authorName = user?.name || 'Staff Member'
    const authorRole = user?.role || 'Operations'

    addInternalNote({
      author: authorName,
      authorRole,
      text: draft,
      category,
      priority,
    })

    setDraft('')
    reloadNotes()
    toast?.showSuccessToast('Note Posted', 'Internal log updated successfully.')
  }

  const handleTogglePin = (id: string) => {
    togglePinNote(id)
    reloadNotes()
  }

  const handleToggleResolve = (id: string) => {
    toggleResolveNote(id, user?.name || 'Operations Staff')
    reloadNotes()
  }

  const handleArchive = (id: string) => {
    archiveInternalNote(id)
    reloadNotes()
    toast?.showSuccessToast('Note Archived', 'Archived and hidden from active view (Law 3).')
  }

  const filteredNotes = useMemo(() => {
    const list = filterCategory === 'All'
      ? notes
      : notes.filter(n => n.category.toLowerCase() === filterCategory.toLowerCase())

    // Sort: pinned first, then newest timestamp
    return [...list].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1
      if (!a.pinned && b.pinned) return 1
      return b.timestamp - a.timestamp
    })
  }, [notes, filterCategory])

  return (
    <FilterDrawer id="team-internal-notes" open={isOpen} onClose={onClose} side="right" width={360}
      title="Team Internal Notes" description="Shift handover scratchpad & equipment advisories" keepMounted>
      <div style={{ padding: '8px 16px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Button onClick={() => { onClose(); navigate('/notes') }} style={{ width: '100%', minHeight: 44 }}>
          Open Team Notes page
        </Button>

        {/* Notice banner: Notes are seen by all staff */}
        <div
          role="note"
          aria-label="Staff visibility notice"
          style={{
            padding: '8px 10px',
            background: 'var(--surface-sunken, rgba(0,0,0,0.04))',
            border: '1px solid var(--border-subtle, rgba(0,0,0,0.1))',
            borderRadius: 'var(--radius-sm, 6px)',
            fontSize: '11px',
            color: 'var(--text-secondary, #666)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Icon name="info" size={14} style={{ flexShrink: 0 }} />
          <span><strong>Notice:</strong> Notes are seen by all staff. Notes mentioning money are a writer's choice.</span>
        </div>

        {/* Offline state indicator */}
        {isOffline && (
          <div
            role="status"
            style={{
              padding: '6px 10px',
              background: 'var(--amber-bg, #fffbeb)',
              border: '1px solid var(--amber-border, #fcd34d)',
              borderRadius: 'var(--radius-sm, 6px)',
              fontSize: '11px',
              color: 'var(--amber-text, #92400e)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Icon name="alert_triangle" size={14} />
            <span>Device is offline. Changes queue locally.</span>
          </div>
        )}

        {/* Error state */}
        {loadError && (
          <div
            role="alert"
            style={{
              padding: '8px 10px',
              background: 'var(--danger-bg, #fee2e2)',
              border: '1px solid var(--danger-border, #fca5a5)',
              borderRadius: 'var(--radius-sm, 6px)',
              fontSize: '11px',
              color: 'var(--danger-text, #991b1b)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
            }}
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadLiveNotes()}
              style={{
                border: 'none',
                background: 'transparent',
                fontWeight: 700,
                color: 'inherit',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Note Composer */}
      <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--card)' }}>
        <form onSubmit={handlePost} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <textarea
            ref={textareaRef}
            rows={3}
            aria-label="Internal note draft"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                handlePost()
              }
            }}
            placeholder="Post a shift note, equipment alert, client remark... (Ctrl+Enter to post)"
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: 'var(--r-btn)',
              border: '1px solid var(--border)',
              background: 'var(--input-bg)',
              color: 'var(--text)',
              fontSize: 'var(--t-body)',
              resize: 'none',
              fontFamily: 'inherit',
            }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <select
                value={category}
                aria-label="Note category"
                onChange={e => setCategory(e.target.value as NoteCategory)}
                style={{
                  padding: '6px 8px',
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text)',
                  fontSize: '11px',
                  fontWeight: 600,
                  minHeight: 44,
                }}
              >
                <option value="General">General</option>
                <option value="Equipment Alert">Equipment Alert</option>
                <option value="Shift Handover">Shift Handover</option>
                <option value="Logistics & Transport">Logistics</option>
                <option value="Client Remark">Client Remark</option>
              </select>

              <select
                value={priority}
                aria-label="Note priority"
                onChange={e => setPriority(e.target.value as NotePriority)}
                style={{
                  padding: '6px 8px',
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--border)',
                  background: 'var(--input-bg)',
                  color: 'var(--text)',
                  fontSize: '11px',
                  fontWeight: 600,
                  minHeight: 44,
                }}
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">🚨 Urgent</option>
              </select>

              {detectedRef && (
                <span
                  style={{
                    fontFamily: 'var(--font-id, sans-serif)',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: '11px',
                    fontWeight: 700,
                    background: 'rgba(28, 92, 196, 0.1)',
                    color: 'var(--accent)',
                    padding: '2px 6px',
                    borderRadius: 4,
                    border: '1px solid rgba(28, 92, 196, 0.2)',
                  }}
                >
                  #{detectedRef}
                </span>
              )}
            </div>

            <Button variant="primary" type="submit" disabled={!draft.trim()} style={{ minHeight: 44, padding: '0 14px' }}>
              <Icon name="plus" size={14} />
              Post
            </Button>
          </div>
        </form>
      </div>

      {/* Filter Categories */}
      <div
        style={{
          padding: '10px 16px',
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface-2)',
        }}
      >
        {(['All', 'Shift Handover', 'Equipment Alert', 'Logistics & Transport', 'Client Remark', 'General'] as const).map(cat => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            style={{
              padding: '6px 10px',
              minHeight: 36,
              borderRadius: 'var(--r-pill)',
              border: '1px solid var(--border)',
              background: filterCategory === cat ? 'var(--accent)' : 'var(--card)',
              color: filterCategory === cat ? '#fff' : 'var(--text2)',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {cat === 'Logistics & Transport' ? 'Logistics' : cat}
          </button>
        ))}
      </div>

      {/* Notes List */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {loading && notes.length === 0 && (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--muted)', fontSize: '13px' }}>
            Loading notes...
          </div>
        )}

        {!(loading && notes.length === 0) && filteredNotes.length === 0 ? (
          <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--muted)' }}>
            <Icon name="file" size={28} style={{ opacity: 0.4, margin: '0 auto 8px' }} />
            <div style={{ fontSize: '13px', fontWeight: 600 }}>No active notes</div>
            <div style={{ fontSize: '12px', marginTop: 4 }}>Team scratchpad is clear for this filter.</div>
          </div>
        ) : (
          filteredNotes.map(n => {
            const isResolved = n.status === 'resolved'
            const isUrgent = n.priority === 'urgent'
            const isHigh = n.priority === 'high'

            return (
              <div
                key={n.id}
                style={{
                  background: isResolved ? 'var(--surface-2)' : 'var(--card)',
                  border: '1px solid',
                  borderColor: n.pinned ? 'var(--accent)' : isUrgent ? 'var(--danger-border, #fca5a5)' : 'var(--border)',
                  borderRadius: 'var(--r-card)',
                  padding: '12px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  position: 'relative',
                  opacity: isResolved ? 0.75 : 1,
                  boxShadow: n.pinned ? '0 2px 8px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Badge
                      label={n.category}
                      tone={isUrgent ? 'danger' : isHigh ? 'warning' : 'neutral'}
                    />
                    {isUrgent && <Badge label="URGENT" tone="danger" />}
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>{n.at}</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(n.id)}
                      title={n.pinned ? 'Unpin note' : 'Pin note to top'}
                      aria-label={n.pinned ? 'Unpin note' : 'Pin note to top'}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: n.pinned ? 'var(--accent)' : 'var(--muted)',
                        cursor: 'pointer',
                        padding: '8px',
                        minWidth: 44,
                        minHeight: 44,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Icon name="bell" size={16} fill={Boolean(n.pinned)} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleArchive(n.id)}
                      title="Archive note (Law 3)"
                      aria-label="Archive note"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--muted)',
                        cursor: 'pointer',
                        padding: '8px',
                        minWidth: 44,
                        minHeight: 44,
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <Icon name="box" size={16} />
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    fontSize: 'var(--t-body)',
                    color: isResolved ? 'var(--muted)' : 'var(--text)',
                    lineHeight: 1.45,
                    whiteSpace: 'pre-wrap',
                    textDecoration: isResolved ? 'line-through' : 'none',
                  }}
                >
                  {n.text}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                  {n.referenceId ? (
                    <Link
                      to={getReferenceUrl(n.referenceId)}
                      onClick={onClose}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '4px 8px',
                        minHeight: 32,
                        borderRadius: 'var(--r-pill)',
                        background: 'var(--surface-2)',
                        border: '1px solid var(--border)',
                        fontSize: '11px',
                        fontFamily: 'var(--font-id, sans-serif)',
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 700,
                        color: 'var(--accent)',
                        textDecoration: 'none',
                      }}
                      title={`Open ${n.referenceId}`}
                    >
                      <Icon name="receipt" size={11} />
                      {n.referenceId}
                      <Icon name="external_link" size={10} style={{ opacity: 0.7 }} />
                    </Link>
                  ) : <span />}

                  <button
                    type="button"
                    onClick={() => handleToggleResolve(n.id)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: isResolved ? 'var(--muted)' : 'var(--success-text)',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '8px 10px',
                      minHeight: 44,
                    }}
                  >
                    <Icon name="check" size={14} />
                    {isResolved ? 'Reopen' : 'Done'}
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </FilterDrawer>
  )
}

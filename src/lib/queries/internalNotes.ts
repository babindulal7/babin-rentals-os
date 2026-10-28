import { formatAd } from '../bs'
import { IS_MOCK, supabase } from '../supabase'

/**
 * Canonical Team Internal Notes & Dispatch Log — Babin Rentals OS
 *
 * Implements T4-04 (Ruling S6, Law 3, Law 6, Law 8).
 * Reads and writes shared team notes to Supabase table `team_notes` / `team_notes_v`.
 * Provides persistent shift log, equipment warnings, booking remarks, and turnover notices.
 * Law 3: Archive, never delete (`archived_at` is set).
 * Law 6: Visible to all staff roles. Screen warns: "Notes are seen by all staff". Client role denied.
 * Law 8: Every write carries a `client_uuid` idempotency key.
 */

export type NoteCategory =
  | 'General'
  | 'Equipment Alert'
  | 'Gear Alert'
  | 'Shift Handover'
  | 'Client Remark'
  | 'Logistics & Transport'

export type NotePriority = 'urgent' | 'high' | 'normal' | 'low'
export type NoteStatus = 'open' | 'resolved'

export interface InternalNote {
  id: string
  clientUuid?: string | undefined
  author: string
  authorRole: string
  at: string // Formatted time string
  timestamp: number
  category: NoteCategory
  priority?: NotePriority | undefined
  status?: NoteStatus | undefined
  resolvedAt?: number | undefined
  resolvedBy?: string | undefined
  referenceId?: string | undefined
  referenceIds?: string[] | undefined
  bookingId?: string | undefined
  assetId?: string | undefined
  clientId?: string | undefined
  text: string
  pinned?: boolean | undefined
  archivedAt?: number | undefined
}

export type RawTeamNoteRow = {
  id: string
  client_uuid: string
  author_id: string | null
  author_name: string
  author_role: string
  text: string
  category: string
  priority: string
  status: string
  pinned: boolean
  resolved_at: string | null
  resolved_by: string | null
  resolved_by_name: string | null
  reference_id: string | null
  reference_ids: string[] | null
  booking_id: string | null
  asset_id: string | null
  client_id: string | null
  archived_at: string | null
  archived_by: string | null
  created_at: string
  updated_at: string
}

const STORAGE_KEY = 'babin_internal_notes_v1'

export const INTERNAL_NOTES_SEED: InternalNote[] = [
  {
    id: 'note-1',
    author: 'Babin Dulal',
    authorRole: 'Operations Lead',
    at: '14 Jul 2026 · 08:12',
    timestamp: Date.now() - 3600000 * 3,
    category: 'Shift Handover',
    priority: 'high',
    status: 'open',
    referenceId: 'BR-2613',
    referenceIds: ['BR-2613'],
    text: 'BR-2613 packed 2 of 9 cases — Bikash finishing NiSi primes before 09:30 handover.',
    pinned: true,
  },
  {
    id: 'note-2',
    author: 'Rita Manandhar',
    authorRole: 'Technician',
    at: '14 Jul 2026 · 07:45',
    timestamp: Date.now() - 3600000 * 5,
    category: 'Gear Alert',
    priority: 'urgent',
    status: 'open',
    referenceId: 'EQ-SONY-FX6-02',
    referenceIds: ['EQ-SONY-FX6-02'],
    text: "Sony FX6 #2 sensor needs wet cleaning before tomorrow's Everest documentary shoot.",
    pinned: true,
  },
  {
    id: 'note-3',
    author: 'Bikash Sharma',
    authorRole: 'Driver / Logistics',
    at: '14 Jul 2026 · 07:15',
    timestamp: Date.now() - 3600000 * 6,
    category: 'Logistics & Transport',
    priority: 'high',
    status: 'open',
    referenceId: 'BR-2615',
    referenceIds: ['BR-2615'],
    text: 'Route alert: Road blockage near Ring Road Balkhu. Dispatch delivery BR-2615 via Kirtipur road.',
    pinned: false,
  },
  {
    id: 'note-4',
    author: 'Sunita Karki',
    authorRole: 'Finance Officer',
    at: '14 Jul 2026 · 06:40',
    timestamp: Date.now() - 3600000 * 8,
    category: 'General',
    priority: 'normal',
    status: 'resolved',
    resolvedAt: Date.now() - 3600000 * 4,
    resolvedBy: 'Sunita Karki',
    text: 'Kathmandu Ad Lab standing deposit confirmed on Fonepay. Unblocked credit limit for weekend.',
    pinned: false,
  },
  {
    id: 'note-5',
    author: 'Bikash Sharma',
    authorRole: 'Driver / Logistics',
    at: '13 Jul 2026 · 18:30',
    timestamp: Date.now() - 3600000 * 18,
    category: 'Client Remark',
    priority: 'normal',
    status: 'open',
    referenceId: 'Q-1049',
    referenceIds: ['Q-1049'],
    text: 'Q-1049 requested 6:00 AM delivery to Bhaktapur Durbar Square. Call location manager 30 mins ahead.',
    pinned: false,
  },
  {
    id: 'note-6',
    author: 'Hari KC',
    authorRole: 'Warehouse Tech',
    at: '13 Jul 2026 · 21:15',
    timestamp: Date.now() - 3600000 * 15,
    category: 'Shift Handover',
    priority: 'low',
    status: 'resolved',
    resolvedAt: Date.now() - 3600000 * 12,
    resolvedBy: 'Hari KC',
    text: 'Night shift closing: All 4 Arri SkyPanels tested, reset, and safely back on Shelf C-04.',
    pinned: false,
  },
]

let inMemoryNotes: InternalNote[] | null = null

export function mapRowToInternalNote(row: RawTeamNoteRow): InternalNote {
  const createdDate = new Date(row.created_at)
  const dateStr = formatAd(createdDate)
  const timeStr = createdDate.toTimeString().slice(0, 5)
  return {
    id: row.id,
    clientUuid: row.client_uuid,
    author: row.author_name || 'Staff Member',
    authorRole: row.author_role || 'Operations',
    at: `${dateStr} · ${timeStr}`,
    timestamp: isNaN(createdDate.getTime()) ? Date.now() : createdDate.getTime(),
    category: (row.category as NoteCategory) || 'General',
    priority: (row.priority as NotePriority) || 'normal',
    status: (row.status as NoteStatus) || 'open',
    pinned: Boolean(row.pinned),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).getTime() : undefined,
    resolvedBy: row.resolved_by_name || undefined,
    referenceId: row.reference_id || undefined,
    referenceIds: Array.isArray(row.reference_ids) && row.reference_ids.length > 0 ? row.reference_ids : undefined,
    bookingId: row.booking_id || undefined,
    assetId: row.asset_id || undefined,
    clientId: row.client_id || undefined,
    text: row.text,
    archivedAt: row.archived_at ? new Date(row.archived_at).getTime() : undefined,
  }
}

export function listInternalNotes(): InternalNote[] {
  try {
    const isWiped = typeof localStorage !== 'undefined' && localStorage.getItem('babin_data_wiped') === 'true'
    if (isWiped) {
      inMemoryNotes = []
      return []
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (!raw) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(INTERNAL_NOTES_SEED))
      }
      inMemoryNotes = [...INTERNAL_NOTES_SEED]
      return [...INTERNAL_NOTES_SEED]
    }
    if (inMemoryNotes !== null) {
      return inMemoryNotes.filter(n => !n.archivedAt)
    }
    const parsed = JSON.parse(raw) as InternalNote[]
    inMemoryNotes = parsed.map(n => ({
      ...n,
      status: n.status || 'open',
      priority: n.priority || 'normal',
    }))
    return inMemoryNotes.filter(n => !n.archivedAt)
  } catch {
    return []
  }
}

export async function fetchInternalNotes(includeArchived = false): Promise<InternalNote[]> {
  if (IS_MOCK) {
    const list = listInternalNotes()
    return includeArchived ? (inMemoryNotes ?? list) : list
  }

  try {
    let query = supabase
      .from('team_notes_v' as never)
      .select('*')
      .order('created_at', { ascending: false })

    if (!includeArchived) {
      query = query.is('archived_at', null)
    }

    const { data, error } = await query

    if (error) {
      console.error('Failed to load team notes from Supabase:', error)
      return listInternalNotes()
    }

    const rows = (data || []) as unknown as RawTeamNoteRow[]
    const mapped = rows.map(mapRowToInternalNote)
    inMemoryNotes = mapped
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('babin:notes-updated'))
    }
    return includeArchived ? mapped : mapped.filter(n => !n.archivedAt)
  } catch (err) {
    console.error('Error fetching team notes from Supabase:', err)
    return listInternalNotes()
  }
}

export function saveInternalNotes(notes: InternalNote[]): void {
  inMemoryNotes = notes
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notes))
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('babin:notes-updated'))
    }
  } catch (err) {
    console.error('Failed to save internal notes', err)
  }
}

/** Parses booking / invoice / equipment / quote IDs from note text */
export function extractReferenceId(text: string): string | undefined {
  const match = text.match(/\b(?:BR-\d{3,6}|INV-\d{3,6}|PAY-\d{1,6}|Q-\d{3,6}|EQ-[A-Z0-9-]+|DM-\d{3,6}|CL-\d{2,6}|TR-[A-Z0-9-]+|CASE-[A-Z0-9-]+|ASSET-\d+)\b/i)
  return match ? match[0].toUpperCase() : undefined
}

/** Parses all booking / invoice / equipment / quote IDs from note text */
export function extractReferenceIds(text: string): string[] {
  const matches = text.match(/\b(?:BR-\d{3,6}|INV-\d{3,6}|PAY-\d{1,6}|Q-\d{3,6}|EQ-[A-Z0-9-]+|DM-\d{3,6}|CL-\d{2,6}|TR-[A-Z0-9-]+|CASE-[A-Z0-9-]+|ASSET-\d+)\b/gi)
  if (!matches) return []
  const unique = Array.from(new Set(matches.map(m => m.toUpperCase())))
  return unique
}

/** Resolves an internal reference ID to the destination route */
export function getReferenceUrl(ref: string): string {
  const upper = ref.toUpperCase()
  if (upper.startsWith('BR-')) {
    return `/rentals/${upper}`
  }
  if (upper.startsWith('INV-')) {
    return `/finance?tab=invoices&search=${upper}`
  }
  if (upper.startsWith('PAY-')) {
    return `/finance?tab=payments&search=${upper}`
  }
  if (upper.startsWith('EQ-') || upper.startsWith('ASSET-') || upper.startsWith('CASE-')) {
    return `/inventory?search=${upper}`
  }
  if (upper.startsWith('CL-')) {
    return `/clients?search=${upper}`
  }
  if (upper.startsWith('Q-')) {
    return `/rentals?search=${upper}`
  }
  if (upper.startsWith('TR-')) {
    return `/operations?tab=transport&search=${upper}`
  }
  if (upper.startsWith('DM-')) {
    return `/inventory?tab=maintenance&search=${upper}`
  }
  return `/rentals?search=${upper}`
}

export type EntityReferenceKind =
  | 'booking'
  | 'equipment'
  | 'client'
  | 'invoice'
  | 'payment'
  | 'quote'
  | 'transport'
  | 'maintenance'
  | 'custom'

export function getReferenceKind(ref: string): EntityReferenceKind {
  const upper = ref.toUpperCase()
  if (upper.startsWith('BR-')) return 'booking'
  if (upper.startsWith('EQ-') || upper.startsWith('ASSET-') || upper.startsWith('CASE-')) return 'equipment'
  if (upper.startsWith('CL-')) return 'client'
  if (upper.startsWith('INV-')) return 'invoice'
  if (upper.startsWith('PAY-')) return 'payment'
  if (upper.startsWith('Q-')) return 'quote'
  if (upper.startsWith('TR-')) return 'transport'
  if (upper.startsWith('DM-')) return 'maintenance'
  return 'custom'
}

export function getReferenceIconName(ref: string): import('../../components/ui/Icon').IconName {
  const kind = getReferenceKind(ref)
  switch (kind) {
    case 'booking': return 'calendar'
    case 'equipment': return 'camera'
    case 'client': return 'user'
    case 'invoice': return 'receipt'
    case 'payment': return 'card'
    case 'quote': return 'file'
    case 'transport': return 'truck'
    case 'maintenance': return 'tool'
    default: return 'receipt'
  }
}

export function addInternalNote(params: {
  author: string
  authorRole: string
  text: string
  category: NoteCategory
  priority?: NotePriority
  referenceId?: string
  referenceIds?: string[]
  bookingId?: string
  assetId?: string
  clientId?: string
  clientUuid?: string
}): InternalNote {
  const notes = listInternalNotes()
  const ref = params.referenceId ? params.referenceId.toUpperCase() : extractReferenceId(params.text)
  const allRefs = extractReferenceIds(params.text)
  if (params.referenceIds) {
    for (const r of params.referenceIds) {
      const upper = r.toUpperCase().trim()
      if (upper && !allRefs.includes(upper)) {
        allRefs.push(upper)
      }
    }
  }
  if (ref && !allRefs.includes(ref.toUpperCase())) {
    allRefs.unshift(ref.toUpperCase())
  }

  const now = new Date()
  const dateStr = formatAd(now)
  const timeStr = now.toTimeString().slice(0, 5)
  const at = `${dateStr} · ${timeStr}`
  const clientUuid = params.clientUuid || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `uuid-${Date.now()}`)

  const newNote: InternalNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    clientUuid,
    author: params.author,
    authorRole: params.authorRole,
    at,
    timestamp: Date.now(),
    category: params.category,
    priority: params.priority || 'normal',
    status: 'open',
    referenceId: ref,
    referenceIds: allRefs.length > 0 ? allRefs : undefined,
    bookingId: params.bookingId,
    assetId: params.assetId,
    clientId: params.clientId,
    text: params.text.trim(),
    pinned: false,
  }

  const updated = [newNote, ...notes]
  saveInternalNotes(updated)

  if (!IS_MOCK) {
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('create_team_note' as never, {
          p_client_uuid: clientUuid,
          p_author_name: params.author,
          p_author_role: params.authorRole,
          p_text: params.text.trim(),
          p_category: params.category,
          p_priority: params.priority || 'normal',
          p_reference_id: ref || null,
          p_reference_ids: allRefs.length > 0 ? allRefs : null,
          p_booking_id: params.bookingId || null,
          p_asset_id: params.assetId || null,
          p_client_id: params.clientId || null,
        } as never)
        if (error) {
          console.error('Database write for team note failed:', error)
        } else if (data && typeof data === 'object' && 'id' in data) {
          newNote.id = (data as { id: string }).id
        }
      } catch (err) {
        console.error('Failed to create team note in database:', err)
      }
    })()
  }

  return newNote
}

export function updateInternalNote(
  noteId: string,
  patch: Partial<Pick<InternalNote, 'text' | 'category' | 'priority' | 'referenceId' | 'referenceIds'>>,
): InternalNote | null {
  const notes = listInternalNotes()
  const idx = notes.findIndex(n => n.id === noteId)
  if (idx === -1) return null

  const existing = notes[idx]
  if (!existing) return null

  const updatedText = patch.text !== undefined ? patch.text.trim() : existing.text
  const ref = patch.referenceId !== undefined
    ? (patch.referenceId ? patch.referenceId.toUpperCase() : undefined)
    : extractReferenceId(updatedText)
  const allRefs = extractReferenceIds(updatedText)
  if (patch.referenceIds) {
    for (const r of patch.referenceIds) {
      const upper = r.toUpperCase().trim()
      if (upper && !allRefs.includes(upper)) {
        allRefs.push(upper)
      }
    }
  }
  if (ref && !allRefs.includes(ref.toUpperCase())) {
    allRefs.unshift(ref.toUpperCase())
  }

  const updatedNote: InternalNote = {
    ...existing,
    text: updatedText,
    category: patch.category !== undefined ? patch.category : existing.category,
    priority: patch.priority !== undefined ? patch.priority : existing.priority,
    referenceId: ref,
    referenceIds: allRefs.length > 0 ? allRefs : undefined,
  }

  const updated = [...notes]
  updated[idx] = updatedNote
  saveInternalNotes(updated)

  if (!IS_MOCK) {
    void (async () => {
      try {
        const { error } = await supabase
          .from('team_notes' as never)
          .update({
            text: updatedText,
            category: updatedNote.category,
            priority: updatedNote.priority,
            reference_id: ref || null,
            reference_ids: allRefs,
            updated_at: new Date().toISOString(),
          } as never)
          .eq('id', noteId)
        if (error) console.error('Failed to update team note in database:', error)
      } catch (err) {
        console.error('Error updating team note in database:', err)
      }
    })()
  }

  return updatedNote
}

export function togglePinNote(noteId: string): boolean {
  const notes = inMemoryNotes || listInternalNotes()
  const idx = notes.findIndex(n => n.id === noteId)
  if (idx === -1) return false
  const updated = [...notes]
  const target = updated[idx]
  if (target) {
    target.pinned = !target.pinned
    saveInternalNotes(updated)
    if (!IS_MOCK) {
      void (async () => {
        try {
          const { error } = await supabase.rpc('toggle_pin_team_note' as never, { p_note_id: noteId } as never)
          if (error) console.error('Failed to toggle pin in database:', error)
        } catch (err) {
          console.error('Error toggling pin in database:', err)
        }
      })()
    }
    return true
  }
  return false
}

export function toggleResolveNote(noteId: string, operatorName?: string): boolean {
  const notes = inMemoryNotes || listInternalNotes()
  const idx = notes.findIndex(n => n.id === noteId)
  if (idx === -1) return false
  const updated = [...notes]
  const target = updated[idx]
  if (target) {
    const isNowResolved = target.status !== 'resolved'
    target.status = isNowResolved ? 'resolved' : 'open'
    target.resolvedAt = isNowResolved ? Date.now() : undefined
    target.resolvedBy = isNowResolved ? (operatorName || 'Operations Staff') : undefined
    saveInternalNotes(updated)
    if (!IS_MOCK) {
      void (async () => {
        try {
          const { error } = await supabase.rpc('toggle_resolve_team_note' as never, {
            p_note_id: noteId,
            p_operator_name: operatorName || 'Operations Staff',
          } as never)
          if (error) console.error('Failed to toggle resolve in database:', error)
        } catch (err) {
          console.error('Error toggling resolve in database:', err)
        }
      })()
    }
    return true
  }
  return false
}

export function archiveInternalNote(noteId: string): boolean {
  const notes = inMemoryNotes || listInternalNotes()
  const idx = notes.findIndex(n => n.id === noteId)
  if (idx !== -1) {
    const target = notes[idx]
    if (target) {
      target.archivedAt = Date.now()
      saveInternalNotes(notes.filter(n => n.id !== noteId))
    }
  }

  if (!IS_MOCK) {
    void (async () => {
      try {
        const { error } = await supabase.rpc('archive_team_note' as never, { p_note_id: noteId } as never)
        if (error) console.error('Failed to archive team note in database:', error)
      } catch (err) {
        console.error('Error archiving team note in database:', err)
      }
    })()
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('babin:notes-updated'))
  }
  return true
}

export function deleteInternalNote(noteId: string): boolean {
  // Law 3: archive, never delete
  return archiveInternalNote(noteId)
}

export function clearResolvedNotes(): number {
  const notes = inMemoryNotes || listInternalNotes()
  const resolvedNotes = notes.filter(n => n.status === 'resolved')
  for (const n of resolvedNotes) {
    archiveInternalNote(n.id)
  }
  return resolvedNotes.length
}

export interface InternalNotesStats {
  total: number
  open: number
  resolved: number
  gearAlerts: number
  urgentCount: number
  handoverCount: number
}

export function getInternalNotesStats(notes?: InternalNote[]): InternalNotesStats {
  const source = notes ?? listInternalNotes()
  let open = 0
  let resolved = 0
  let gearAlerts = 0
  let urgentCount = 0
  let handoverCount = 0

  for (const n of source) {
    if (n.status === 'resolved') {
      resolved++
    } else {
      open++
      if (n.category === 'Gear Alert' || n.category === 'Equipment Alert') gearAlerts++
      if (n.priority === 'urgent') urgentCount++
      if (n.category === 'Shift Handover') handoverCount++
    }
  }

  return {
    total: source.length,
    open,
    resolved,
    gearAlerts,
    urgentCount,
    handoverCount,
  }
}

/** Formats active notes into a structured Shift Handover Brief ready to copy to WhatsApp/Telegram */
export function formatShiftHandoverMarkdown(notes?: InternalNote[]): string {
  const source = notes ?? listInternalNotes()
  const activeNotes = source.filter(n => n.status !== 'resolved')
  const now = new Date()
  const dateStr = formatAd(now)
  const timeStr = now.toTimeString().slice(0, 5)

  let md = `*BABIN RENTALS OS — SHIFT HANDOVER BRIEF*\n`
  md += `📅 Date: ${dateStr} · ${timeStr} NPT\n`
  md += `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`

  const alerts = activeNotes.filter(n => n.category === 'Gear Alert')
  if (alerts.length > 0) {
    md += `🚨 *GEAR ALERTS (${alerts.length})*\n`
    alerts.forEach(n => {
      const ref = n.referenceId ? `[${n.referenceId}] ` : ''
      md += `• ${ref}${n.text} (${n.author})\n`
    })
    md += `\n`
  }

  const handovers = activeNotes.filter(n => n.category === 'Shift Handover')
  if (handovers.length > 0) {
    md += `🔄 *SHIFT HANDOVER ITEMS (${handovers.length})*\n`
    handovers.forEach(n => {
      const ref = n.referenceId ? `[${n.referenceId}] ` : ''
      md += `• ${ref}${n.text} (${n.author})\n`
    })
    md += `\n`
  }

  const logistics = activeNotes.filter(n => n.category === 'Logistics & Transport')
  if (logistics.length > 0) {
    md += `🚚 *DISPATCH & LOGISTICS (${logistics.length})*\n`
    logistics.forEach(n => {
      const ref = n.referenceId ? `[${n.referenceId}] ` : ''
      md += `• ${ref}${n.text} (${n.author})\n`
    })
    md += `\n`
  }

  const clientRemarks = activeNotes.filter(n => n.category === 'Client Remark')
  if (clientRemarks.length > 0) {
    md += `👤 *CLIENT REMARKS (${clientRemarks.length})*\n`
    clientRemarks.forEach(n => {
      const ref = n.referenceId ? `[${n.referenceId}] ` : ''
      md += `• ${ref}${n.text} (${n.author})\n`
    })
    md += `\n`
  }

  const general = activeNotes.filter(n => n.category === 'General')
  if (general.length > 0) {
    md += `📝 *GENERAL NOTES (${general.length})*\n`
    general.forEach(n => {
      md += `• ${n.text} (${n.author})\n`
    })
    md += `\n`
  }

  if (activeNotes.length === 0) {
    md += `✨ No active notes pending for shift turnover.\n`
  }

  md += `━━━━━━━━━━━━━━━━━━━━━━━━━━━\nGenerated via Babin Rentals OS`
  return md
}

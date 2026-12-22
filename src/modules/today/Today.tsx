import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { createPortal } from 'react-dom'
import Icon from '../../components/ui/Icon'
import { CalendarPopover } from '../../components/ui/DateField'
import { PageHeader, PageActions } from '../../components/ui/Page'
import { GlobalAddMenu } from '../../components/ui/creation/GlobalAddMenu'
import { DataAgeBadge } from '../../components/ui/DataAgeBadge'
import { PageShell } from '../../components/ui/PageShell'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { useDomainEvent } from '../../events/useDomainEvent'
import { EVENT_TYPES } from '../../events/eventBus'
import { formatAd } from '../../lib/bs'
import { operationalTodayAd, businessNowAd, overDays, pickupsQuery, toMovementRow, type MovementRow } from '../../lib/queries/today'
import { latePickups, listBookings, operationQueue, overdue, todaysOutgoing, type BookingListRow } from '../../lib/queries/bookings'
import type { ListFilters } from '../../lib/queries/listQuery'
import { useList, type ListQueryResult, type ListResult } from '../../lib/queries/useList'
import { useViewport } from '../../lib/device'
import { useOperationsWorkspace } from '../operations/OperationsWorkspaceContext'
import type { BookingStatus } from '../../lib/workflow'
import RawDashboardMovementPanel, { dashboardAction } from './DashboardMovementPanel'
import LegacyExportCard from './LegacyExportCard'
import RoleTaskCockpit from './RoleTaskCockpit'
const CounterSaleModal = lazy(() => import('../sales/CounterSaleModal').then(m => ({ default: m.CounterSaleModal })))
import './dashboard.css'

const DashboardMovementPanel = RawDashboardMovementPanel as React.ComponentType<
  React.ComponentProps<typeof RawDashboardMovementPanel> & {
    noun?: 'pickup' | 'return'
    date?: string
  }
>

/**
 * The count a footer link may print: the exact total of its named set once it has loaded, otherwise null.
 * A loading or failed count stays unknown, so it never reads as zero.
 */
function knownCount<T>(list: ListResult<T>): number | null {
  return list.loading || list.error ? null : list.total
}

type QuickPeriod = 'Today' | 'Tomorrow' | 'Next 7 Days'
type DateFilter = { kind: 'quick'; period: QuickPeriod } | { kind: 'custom'; from: string; to: string }

const QUICK_PERIODS: readonly QuickPeriod[] = ['Today', 'Tomorrow', 'Next 7 Days']
const STORAGE_DISPATCH = 'dashboard.dispatchDateFilter'
const STORAGE_PICKUPS = 'dashboard.pickupDateFilter'
const STORAGE_RETURNS = 'dashboard.returnDateFilter'

function shiftDay(day: string, amount: number): string {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}

function isCalendarDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(`${day}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}

function readStoredFilter(key?: string): DateFilter {
  if (typeof window === 'undefined') return { kind: 'quick', period: 'Today' }
  try {
    const raw = key
      ? window.sessionStorage.getItem(key)
      : (window.sessionStorage.getItem(STORAGE_DISPATCH) ??
         window.sessionStorage.getItem(STORAGE_PICKUPS) ??
         window.sessionStorage.getItem(STORAGE_RETURNS))
    const parsed = JSON.parse(raw ?? 'null') as DateFilter | null
    if (parsed?.kind === 'quick' && QUICK_PERIODS.includes(parsed.period)) return parsed
    if (parsed?.kind === 'custom' && isCalendarDay(parsed.from) && isCalendarDay(parsed.to) && parsed.from <= parsed.to) return parsed
  } catch {
    // Stale browser storage should not break dispatch board
  }
  return { kind: 'quick', period: 'Today' }
}

function rangeFor(filter: DateFilter, today: string): { from: string; to: string } {
  if (filter.kind === 'custom') return { from: filter.from, to: filter.to }
  if (filter.period === 'Tomorrow') {
    const tomorrow = shiftDay(today, 1)
    return { from: tomorrow, to: tomorrow }
  }
  if (filter.period === 'Next 7 Days') return { from: today, to: shiftDay(today, 6) }
  return { from: today, to: today }
}

function pickupFilter(filter: DateFilter, today: string) {
  if (filter.kind === 'quick') {
    if (filter.period === 'Today') {
      const q = todaysOutgoing(today)
      // When viewing 'Today', include past unfulfilled Booked / Packed pickups (carry-over), matching Operations queue
      return {
        filters: {
          ...q,
          dateRange: q.dateRange ? { column: q.dateRange.column, toAd: q.dateRange.toAd } : undefined,
        },
        impossible: false,
      }
    }
    return pickupsQuery(filter.period, [], today)
  }
  return { filters: overDays(todaysOutgoing, { from: filter.from, to: filter.to }, today), impossible: false }
}

function returnFilter(filter: DateFilter, today: string): ListFilters {
  const range = rangeFor(filter, today)
  // Today intentionally has no lower bound so unresolved overdue returns remain visible.
  return operationQueue('return', filter.kind === 'quick' && filter.period === 'Today' ? undefined : range.from, range.to)
}

import { useCurrentLanguage } from '../../lib/i18n'

const QUICK_PERIOD_LABELS: Record<'en' | 'ne', Record<QuickPeriod, string>> = {
  en: {
    Today: 'Today',
    Tomorrow: 'Tomorrow',
    'Next 7 Days': 'Next 7 Days',
  },
  ne: {
    Today: 'आज',
    Tomorrow: 'भोलि',
    'Next 7 Days': 'आगामी 7 दिन',
  },
}

function compactDate(day: string): string {
  return formatAd(new Date(`${day}T00:00:00.000Z`))
}

function filterLabel(filter: DateFilter, lang: 'en' | 'ne' = 'en'): string {
  if (filter.kind === 'quick') return QUICK_PERIOD_LABELS[lang][filter.period]
  if (filter.from === filter.to) return compactDate(filter.from)
  return `${compactDate(filter.from)} – ${compactDate(filter.to)}`
}

const AD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** The picker button's one-line label: "Today", else the English date ("16 Oct"), a range as "16 Oct – 22 Oct". */
function compactDateLabel(filter: DateFilter, today: string, lang: 'en' | 'ne' = 'en'): string {
  if (filter.kind === 'quick') return QUICK_PERIOD_LABELS[lang][filter.period]
  const day = (d: string) => {
    const dt = new Date(`${d}T00:00:00.000Z`)
    const base = `${dt.getUTCDate()} ${AD_MONTHS[dt.getUTCMonth()]}`
    return d.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${dt.getUTCFullYear()}`
  }
  if (filter.from === today && filter.to === today) return QUICK_PERIOD_LABELS[lang].Today
  return filter.from === filter.to ? day(filter.from) : `${day(filter.from)} – ${day(filter.to)}`
}

/**
 * Dashboard calendars used to render inline (`position: absolute`) inside the
 * page header and the movement-panel headers. Ancestors there sit under
 * transformed parents (`.animate-entrance` keeps a set transform), and a
 * non-none transform makes an ancestor a stacking context — so an open
 * calendar painted UNDER the panels below it. Portaling to `document.body`
 * with `position: fixed` escapes every ancestor context; `--z-dropdown` keeps
 * it above panels and tables. Position tracks the trigger (re-measured on
 * scroll/resize). On phone widths the stylesheet turns `.dashboard-calendar`
 * into a bottom sheet, so only the stacking is overridden there.
 */
function CalendarPortal({
  triggerRef,
  dialogRef,
  id,
  label,
  children,
}: {
  triggerRef: React.RefObject<HTMLButtonElement>
  dialogRef: React.RefObject<HTMLDivElement>
  id: string
  label: string
  children: React.ReactNode
}) {
  const viewport = useViewport()
  const [rect, setRect] = useState<DOMRect | null>(null)
  const focused = useRef(false)
  const adjusted = useRef(false)
  useEffect(() => {
    const measure = () => {
      const el = triggerRef.current
      if (!el) return
      adjusted.current = false
      setRect(el.getBoundingClientRect())
    }
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [triggerRef])
  // The panel renders one beat after the trigger opens (rect starts null),
  // so the opener's focus effect fires before the dialog exists — focus here,
  // when the portaled panel actually lands in the document.
  useEffect(() => {
    if (rect && !focused.current) {
      focused.current = true
      dialogRef.current?.focus()
    }
  }, [rect, dialogRef])
  // Pull the panel up when it would run past the viewport bottom — a card
  // filter near the fold would otherwise open its calendar off-screen.
  useLayoutEffect(() => {
    if (!rect || viewport === 'phone' || adjusted.current) return
    const panel = dialogRef.current
    if (!panel) return
    const overflow = panel.getBoundingClientRect().bottom - window.innerHeight + 8
    if (overflow > 0) {
      adjusted.current = true
      const el = triggerRef.current
      if (el) {
        const r = el.getBoundingClientRect()
        setRect(new DOMRect(r.x, r.y - overflow, r.width, r.height))
      }
    }
  }, [rect, viewport, dialogRef, triggerRef])
  if (!rect) return null
  const style: React.CSSProperties =
    viewport === 'phone'
      ? { zIndex: 'var(--z-dropdown)' }
      : {
          position: 'fixed',
          top: rect.bottom + 10,
          right: Math.max(12, window.innerWidth - rect.right),
          zIndex: 'var(--z-dropdown)',
        }
  return createPortal(
    <div id={id} className="dashboard-calendar" role="dialog" aria-label={label} tabIndex={-1} ref={dialogRef} style={style}>
      {children}
    </div>,
    document.body,
  )
}

function DashboardCalendarContent({
  title,
  filter,
  onChange,
  onClose,
  today,
  lang = 'en',
}: {
  title: string
  filter: DateFilter
  onChange: (filter: DateFilter) => void
  onClose: () => void
  today: string
  lang?: 'en' | 'ne'
}) {
  const selected = rangeFor(filter, today)

  const commit = (next: DateFilter) => {
    onChange(next)
    onClose()
  }

  return (
    <>
      <div className="dashboard-calendar__heading">
        <div>
          <strong>{title}</strong>
          <span aria-live="polite">
            {lang === 'ne' ? 'मिति छान्नुहोस्' : 'Choose a date'}
          </span>
        </div>
        <button type="button" aria-label="Close calendar" onClick={onClose}><Icon name="close" size={18} /></button>
      </div>
      <div className="dashboard-calendar__quick" role="group" aria-label="Quick date filters">
        {QUICK_PERIODS.map((period) => (
          <button key={period} type="button" aria-pressed={filter.kind === 'quick' && filter.period === period} onClick={() => commit({ kind: 'quick', period })}>
            {QUICK_PERIOD_LABELS[lang][period]}
          </button>
        ))}
      </div>
      <CalendarPopover
        embedded
        showHeader={false}
        title={title}
        value={selected.from}
        todayDate={today}
        onToday={() => commit({ kind: 'quick', period: 'Today' })}
        shadePastDates={false}
        onSelect={(day) => commit({ kind: 'custom', from: day, to: day })}
        onDismiss={onClose}
      />
    </>
  )
}

function MasterDispatchDateControl({
  filter,
  onChange,
  today,
  groupLabel = 'Dispatch day for pickups and returns',
  dialogLabel = 'Dispatch date filter',
}: {
  filter: DateFilter
  onChange: (filter: DateFilter) => void
  today: string
  groupLabel?: string
  dialogLabel?: string
}) {
  const lang = useCurrentLanguage()
  const uid = useId().replace(/:/g, '')
  const dialogId = dialogLabel === 'Dispatch date filter' ? 'dispatch-date-dialog' : `date-dialog-${uid}`
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const closeAway = (event: PointerEvent) => {
      const target = event.target as Node
      if (dialog.current?.contains(target) || root.current?.contains(target)) return
      setOpen(false)
    }
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    document.addEventListener('pointerdown', closeAway)
    document.addEventListener('keydown', closeEscape)
    return () => {
      document.removeEventListener('pointerdown', closeAway)
      document.removeEventListener('keydown', closeEscape)
    }
  }, [open])

  const compactLabel = compactDateLabel(filter, today, lang)

  return (
    <div
      className="dashboard-master-date-control"
      ref={root}
      role="group"
      aria-label={groupLabel}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null
        if (next && (event.currentTarget.contains(next) || dialog.current?.contains(next))) return
        if (event.relatedTarget) setOpen(false)
      }}
    >
      {/* One compact outline button — "Today", or the English date — that opens the picker. */}
      <button
        ref={trigger}
        type="button"
        className="dashboard-master-date-control__date-btn ui-button ui-button--outline ui-button--sm press tap"
        aria-label={`${compactLabel} — choose ${dialogLabel.toLowerCase()}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="calendar" size={16} className="dashboard-master-date-control__cal" />
        <span className="dashboard-master-date-control__primary">{compactLabel}</span>
        <Icon name={open ? 'chevron_up' : 'chevron_down'} size={14} />
      </button>
      {open && (
        <CalendarPortal triggerRef={trigger} dialogRef={dialog} id={dialogId} label={dialogLabel}>
          <DashboardCalendarContent
            title={dialogLabel === 'Dispatch date filter' ? (lang === 'ne' ? 'डिस्प्याच मिति' : 'Dispatch date') : dialogLabel}
            filter={filter}
            onChange={onChange}
            onClose={close}
            today={today}
            lang={lang}
          />
        </CalendarPortal>
      )}
    </div>
  )
}

export default function Today() {
  const lang = useCurrentLanguage()
  const viewport = useViewport()
  const isPhone = viewport === 'phone'
  const queueTabsId = useId()
  const [mobileTab, setMobileTab] = useState<'pickups' | 'returns'>('pickups')
  const mobileTabChosenRef = useRef(false)
  const { openOperations } = useOperationsWorkspace()
  const [globalSearch, setGlobalSearch] = useState('')
  const [showCounterSale, setShowCounterSale] = useState(false)
  const counterInputRef = useRef<HTMLInputElement>(null)

  const [pickupDateFilter, setPickupDateFilter] = useState<DateFilter>(() => readStoredFilter(STORAGE_PICKUPS))
  const [returnDateFilter, setReturnDateFilter] = useState<DateFilter>(() => readStoredFilter(STORAGE_RETURNS))

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_PICKUPS, JSON.stringify(pickupDateFilter))
      window.sessionStorage.setItem(STORAGE_RETURNS, JSON.stringify(returnDateFilter))
      window.sessionStorage.setItem(STORAGE_DISPATCH, JSON.stringify(pickupDateFilter))
    } catch {
      // Persistence is optional in privacy-restricted browser sessions.
    }
  }, [pickupDateFilter, returnDateFilter])

  const [pickupPage, setPickupPage] = useState(0)
  const [returnPage, setReturnPage] = useState(0)
  const dayAd = operationalTodayAd()

  const syncBothPanels = useCallback((nextFilter: DateFilter) => {
    setPickupPage(0)
    setReturnPage(0)
    setPickupDateFilter(nextFilter)
    setReturnDateFilter(nextFilter)
  }, [])

  const dispatchDate = useMemo(() => {
    if (pickupDateFilter.kind === 'custom') return pickupDateFilter.from
    return rangeFor(pickupDateFilter, dayAd).from
  }, [pickupDateFilter, dayAd])

  const pickupSet = pickupFilter(pickupDateFilter, dayAd)
  const returnSet = returnFilter(returnDateFilter, dayAd)

  const fetchPickups = useCallback(async (filters: ListFilters): Promise<ListQueryResult<MovementRow>> => {
    if (pickupSet.impossible) return { rows: [], total: 0 }
    const result = await listBookings({ ...filters, withCount: true })
    const now = businessNowAd()
    return { rows: result.rows.map((row) => toMovementRow(row, 'outgoing', now)), total: result.total ?? null }
  }, [pickupSet.impossible])
  const fetchReturns = useCallback(async (filters: ListFilters): Promise<ListQueryResult<MovementRow>> => {
    const result = await listBookings({ ...filters, withCount: true })
    const now = businessNowAd()
    return { rows: result.rows.map((row) => toMovementRow(row, 'incoming', now)), total: result.total ?? null }
  }, [])

  const pickupFilters = { ...pickupSet.filters, page: { index: 0, size: (pickupPage + 1) * 50 } }
  const returnFilters = { ...returnSet, page: { index: 0, size: (returnPage + 1) * 50 } }
  const isPickupFiltered = pickupDateFilter.kind !== 'quick' || pickupDateFilter.period !== 'Today'
  const isReturnFiltered = returnDateFilter.kind !== 'quick' || returnDateFilter.period !== 'Today'
  const pickups: ListResult<MovementRow> = useList(fetchPickups, pickupFilters, { isFilteredOverride: isPickupFiltered })
  const returns: ListResult<MovementRow> = useList(fetchReturns, returnFilters, { isFilteredOverride: isReturnFiltered })
  /* ADOPTIONS item 7: counts of the two sets the footer links open. Head-only, so no rows are read, and each
     is the exact total of the same named set the Operations exception facet runs. */
  // Recomputed each render on purpose: the cutoff is "now", and useList refetches only when it changes (minute floor).
  const attentionNow = businessNowAd()
  const fetchAttentionCount = useCallback(async (filters: ListFilters): Promise<ListQueryResult<BookingListRow>> => {
    const result = await listBookings({ ...filters, headOnly: true })
    return { rows: [], total: result.total ?? null }
  }, [])
  const latePickupCount: ListResult<BookingListRow> = useList(fetchAttentionCount, latePickups(attentionNow), { isFilteredOverride: false })
  const overdueReturnCount: ListResult<BookingListRow> = useList(fetchAttentionCount, overdue(attentionNow), { isFilteredOverride: false })
  const { refetch: refetchPickups } = pickups
  const { refetch: refetchReturns } = returns
  const { refetch: refetchLatePickups } = latePickupCount
  const { refetch: refetchOverdueReturns } = overdueReturnCount
  const refetchMovement = useCallback(() => {
    refetchPickups()
    refetchReturns()
    refetchLatePickups()
    refetchOverdueReturns()
  }, [refetchPickups, refetchReturns, refetchLatePickups, refetchOverdueReturns])

  useDomainEvent(EVENT_TYPES.RENTAL_PACKED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_PICKED_UP, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_HANDED_OVER, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_RETURN_STARTED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_RETURNED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_RESET_COMPLETED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_CLOSED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_CONFIRMED, refetchMovement)
  useDomainEvent(EVENT_TYPES.RENTAL_CANCELLED, refetchMovement)

  const isDispatchToday = pickupDateFilter.kind === 'quick' && pickupDateFilter.period === 'Today'
  const isReturnToday = returnDateFilter.kind === 'quick' && returnDateFilter.period === 'Today'
  const pickupCount = pickups.loading || pickups.error ? undefined : pickups.total ?? undefined
  const returnCount = returns.loading || returns.error ? undefined : returns.total ?? undefined

  const overduePickups = useMemo(() => {
    return pickups.rows.filter((r) => r.flags.includes('Overdue'))
  }, [pickups.rows])

  useEffect(() => {
    if (isPhone && !mobileTabChosenRef.current && pickupCount === 0 && (returnCount ?? 0) > 0) {
      setMobileTab('returns')
      mobileTabChosenRef.current = true
    }
  }, [isPhone, pickupCount, returnCount])

  const goToToday = useCallback(() => {
    syncBothPanels({ kind: 'quick', period: 'Today' })
  }, [syncBothPanels])

  const steppedFilter = useCallback((from: DateFilter, delta: number): DateFilter => {
    // A range steps as a whole and keeps its width, on every press.
    const range = from.kind === 'quick' && from.period === 'Next 7 Days'
      ? { from: dayAd, to: shiftDay(dayAd, 6) }
      : from.kind === 'custom' && from.from !== from.to ? from : null
    if (range) {
      const start = shiftDay(range.from, delta)
      const end = shiftDay(range.to, delta)
      return start === dayAd && end === shiftDay(dayAd, 6)
        ? { kind: 'quick', period: 'Next 7 Days' }
        : { kind: 'custom', from: start, to: end }
    }
    let currentDay = dayAd
    if (from.kind === 'custom') {
      currentDay = from.from
    } else if (from.period === 'Tomorrow') {
      currentDay = shiftDay(dayAd, 1)
    }
    const nextDay = shiftDay(currentDay, delta)
    return nextDay === dayAd ? { kind: 'quick', period: 'Today' } : { kind: 'custom', from: nextDay, to: nextDay }
  }, [dayAd])

  const stepDay = useCallback((delta: number) => {
    syncBothPanels(steppedFilter(pickupDateFilter, delta))
  }, [pickupDateFilter, steppedFilter, syncBothPanels])

  // RULING 2026-10-15: each queue also carries its own date filter (the shared one above still sets both).
  const setPickupFilter = useCallback((next: DateFilter) => { setPickupPage(0); setPickupDateFilter(next) }, [])
  const setReturnFilter = useCallback((next: DateFilter) => { setReturnPage(0); setReturnDateFilter(next) }, [])

  const handleGlobalSearchKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const q = globalSearch.trim().toLowerCase()
      if (!q) return
      // Check if there is an exact booking number match in pickups or returns
      const exactPickup = pickups.rows.find((r) => r.bookingNo.toLowerCase() === q || r.bookingNo.toLowerCase() === `b-${q}`)
      if (exactPickup) {
        const isReady = exactPickup.status === 'Packed'
        openOperations(exactPickup.bookingNo, (exactPickup.status as BookingStatus) || 'Booked', isReady ? 'Handover' : 'Pack')
        return
      }
      const exactReturn = returns.rows.find((r) => r.bookingNo.toLowerCase() === q || r.bookingNo.toLowerCase() === `b-${q}`)
      if (exactReturn) {
        openOperations(exactReturn.bookingNo, (exactReturn.status as BookingStatus) || 'On Rent', 'Return')
        return
      }
    }
  }

  // Rapid keyboard navigation for dispatch operators: [ (prev), ] (next), t (today), / (search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null
      if (
        target &&
        (target.matches('input, textarea, select') ||
          (target as HTMLElement).isContentEditable ||
          target.closest?.('[role="dialog"]'))
      ) {
        return
      }

      if (e.key === '/' && !isPhone) {
        e.preventDefault()
        counterInputRef.current?.focus()
      } else if (e.key === '[' || e.key === 'p' || e.key === 'P') {
        e.preventDefault()
        stepDay(-1)
      } else if (e.key === ']' || e.key === 'n' || e.key === 'N') {
        e.preventDefault()
        stepDay(1)
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault()
        goToToday()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [goToToday, stepDay, isPhone])

  const onPresetKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const currentPeriod =
      pickupDateFilter.kind === 'quick' &&
      returnDateFilter.kind === 'quick' &&
      pickupDateFilter.period === returnDateFilter.period
        ? pickupDateFilter.period
        : 'Today'
    const currentIdx = QUICK_PERIODS.indexOf(currentPeriod)
    if (currentIdx === -1) return

    let nextIdx = currentIdx
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (currentIdx + 1) % QUICK_PERIODS.length
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (currentIdx - 1 + QUICK_PERIODS.length) % QUICK_PERIODS.length
    } else if (e.key === 'Home') {
      nextIdx = 0
    } else if (e.key === 'End') {
      nextIdx = QUICK_PERIODS.length - 1
    } else {
      return
    }

    e.preventDefault()
    const nextPeriod = QUICK_PERIODS[nextIdx]
    if (!nextPeriod) return
    syncBothPanels({ kind: 'quick', period: nextPeriod })

    const nextEl = document.getElementById(
      `dispatch-preset-tab-${nextPeriod.replace(/\s+/g, '-').toLowerCase()}`,
    )
    if (nextEl) {
      nextEl.focus()
    }
  }

  const navigate = useNavigate()

  // Reference "one obvious action" panel derives exclusively from the same
  // RLS-filtered movement rows already used by the Pickup/Return queues.
  // It never fabricates a client, conflict, amount, scan or inspection result.
  const pickupRows = pickups?.rows ?? []
  const returnRows = returns?.rows ?? []
  const nextPickup = pickupRows.find((row) => row.flags?.includes('Overdue')) ?? pickupRows[0]
  const nextReturn = returnRows[0]
  const pickupStep = nextPickup ? dashboardAction(nextPickup, 'outgoing') : null
  const returnStep = nextReturn ? dashboardAction(nextReturn, 'incoming') : null
  const loadedToPack = pickupRows.filter((row) => row.status !== 'Packed').length
  const nextPickupIsOverdue = nextPickup?.flags?.includes('Overdue') ?? false

  const renderReferenceInspector = () => (
    <div className="br-reference-inspector">
      <section className="br-reference-inspector__card" aria-label="Next pickup action">
        <span className="br-reference-inspector__eyebrow">One obvious action · Pickup</span>
        {pickups.loading ? (
          <p className="br-reference-inspector__detail">Loading the next operational task…</p>
        ) : pickups.error ? (
          <p className="br-reference-inspector__detail" role="alert">Pickup queue unavailable. Retry using Refresh movements.</p>
        ) : nextPickup ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="br-reference-inspector__title">{nextPickup.bookingNo} · {nextPickup.client}</h2>
              {nextPickupIsOverdue && (
                <span
                  role="status"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 24,
                    padding: '0 8px',
                    borderRadius: 'var(--r-badge)',
                    background: 'var(--st-danger-bg)',
                    color: 'var(--st-danger-fg)',
                    fontSize: 'var(--t-caption)',
                    fontWeight: 700,
                  }}
                >
                  Overdue
                </span>
              )}
            </div>
            <p className="br-reference-inspector__detail">
              Current stage: {nextPickup.status || 'Booked'}
              {nextPickupIsOverdue ? ' · Overdue pickup window' : ''}
            </p>
            <div className="br-reference-inspector__gate">
              <strong>
                {nextPickupIsOverdue
                  ? 'Overdue: Reschedule or review before packing'
                  : pickupStep?.job === 'Handover'
                    ? 'Next: Complete client handover'
                    : 'Next: Prepare and scan equipment'}
              </strong>
              <small>
                {nextPickupIsOverdue
                  ? 'Reschedule or review this overdue pickup in Operations before packing.'
                  : 'Unit-level testing, cleaning, packing and photo-evidence gates are checked inside the actual booking operations workspace.'}
              </small>
              <button
                type="button"
                className="br-reference-inspector__cta"
                onClick={() => openOperations(
                  nextPickup.bookingNo,
                  (nextPickup.status as BookingStatus) || 'Booked',
                  pickupStep?.job ?? 'Pack',
                )}
              >
                {nextPickupIsOverdue ? 'Review in Operations' : pickupStep?.label ?? 'Open Packing & Scan'}
              </button>
            </div>
          </>
        ) : (
          <p className="br-reference-inspector__detail">No pickups in the selected period.</p>
        )}
      </section>
      <section className="br-reference-inspector__card" aria-label="Next return action">
        <span className="br-reference-inspector__eyebrow">Warehouse workbench</span>
        {nextReturn && !returns.error && (
          <div className="br-reference-inspector__gate">
            <strong>Next return: {nextReturn.bookingNo}</strong>
            <small>{nextReturn.client} · Inspect returned serialized equipment before reset.</small>
            <button
              type="button"
              className="br-reference-inspector__cta"
              onClick={() => openOperations(
                nextReturn.bookingNo,
                (nextReturn.status as BookingStatus) || 'On Rent',
                returnStep?.job ?? 'Return',
              )}
            >
              {returnStep?.label ?? 'Return & Inspect'}
            </button>
          </div>
        )}
        {!nextReturn && !returns.loading && !returns.error && (
          <p className="br-reference-inspector__detail">No pending return action in the selected period.</p>
        )}
      </section>
    </div>
  )

  return (
    <PageShell
      className="rental-dashboard"
      header={
        <PageHeader
          title="Today"
          search={{
            value: globalSearch,
            onChange: setGlobalSearch,
            placeholder: 'Search or scan… (press /)',
            onKeyDown: handleGlobalSearchKeyDown,
            onClear: () => setGlobalSearch(''),
            ariaLabel: 'Search or scan bookings, clients, serials',
            inputRef: counterInputRef,
          }}
          actions={
            // RULING 2026-10-23: Add and More use their canonical shared header slots.
            <PageActions
              primary={<GlobalAddMenu module="today" />}
              overflow={[
                { label: 'Counter Sale', icon: 'package', onClick: () => setShowCounterSale(true) },
                { label: 'Operations', icon: 'queues', onClick: () => navigate('/operations') },
                { label: 'Refresh movements', icon: 'refresh', onClick: refetchMovement,
                  ...(pickups.loading || returns.loading ? { unavailable: 'Movements are refreshing' } : {}) },
              ]}
            />
          }
        />
      }
    >
      <div className="dispatch-toolbar" role="group" aria-label="Dispatch controls">
        <div className="dispatch-toolbar__intro">
          <h1>Pickup &amp; return board</h1>
          <DataAgeBadge
            loadedAt={pickups.lastFetchedAt && returns.lastFetchedAt
              ? new Date(Math.min(pickups.lastFetchedAt.getTime(), returns.lastFetchedAt.getTime()))
              : null}
            loading={pickups.loading || returns.loading}
            onRefresh={refetchMovement}
            variant="muted"
            compact
          />
        </div>
        <div className="dispatch-toolbar__dates" role="group" aria-label="Dispatch day for pickups and returns">
          <div
            className="dispatch-toolbar__presets"
            role="tablist"
            aria-label="Preset dispatch periods"
            tabIndex={0}
            onKeyDown={onPresetKeyDown}
          >
            {QUICK_PERIODS.map((period) => {
              const isActive =
                pickupDateFilter.kind === 'quick' &&
                pickupDateFilter.period === period &&
                returnDateFilter.kind === 'quick' &&
                returnDateFilter.period === period
              return (
                <button
                  key={period}
                  id={`dispatch-preset-tab-${period.replace(/\s+/g, '-').toLowerCase()}`}
                  role="tab"
                  type="button"
                  tabIndex={isActive ? 0 : -1}
                  aria-selected={isActive}
                  style={{ minHeight: 'var(--tap, 44px)' }}
                  onClick={() => syncBothPanels({ kind: 'quick', period })}
                >
                  {QUICK_PERIOD_LABELS[lang][period]}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <LegacyExportCard />

      {/* RULING 2026-10-23: Today contains movement queues only; totals come from the same queries. */}
      <section className="dispatch-summaries" aria-label="Movement totals">
        {([
          { key: 'pickups', title: 'Pickups', icon: 'truck', list: pickups, filter: pickupDateFilter,
            detail: isDispatchToday ? 'Scheduled and unfulfilled departures' : 'Scheduled departures' },
          { key: 'returns', title: 'Returns', icon: 'return_arrow', list: returns, filter: returnDateFilter,
            detail: isReturnToday ? 'Due today, including overdue returns' : 'Scheduled returns' },
        ] as const).map(({ key, title, icon, list, filter, detail }) => (
          <div key={key} className={`dispatch-summary dispatch-summary--${key}`} aria-label={title} aria-busy={list.loading}>
            <span className="dispatch-summary__icon" aria-hidden="true"><Icon name={icon} size={22} /></span>
            <div className="dispatch-summary__body">
              <div className="dispatch-summary__heading">
                <strong className="dispatch-summary__count font-mono tabular-nums" aria-live="polite">
                  {list.loading || list.error ? '—' : list.total ?? '—'}
                </strong>
                <h2>{title}</h2>
                <span className="dispatch-summary__period">{filterLabel(filter, lang)}</span>
              </div>
              <p>{list.loading ? 'Loading movements…' : list.error ? 'Movements unavailable' : list.total === null ? 'Count unavailable · see loaded movements below' : detail}</p>
              {key === 'pickups' && isDispatchToday && overduePickups.length > 0 && (
                <p className="dispatch-summary__warning"><Icon name="alert_triangle" size={14} /> Includes overdue pickups</p>
              )}
            </div>
          </div>
        ))}
        <div className="dispatch-summary dispatch-summary--packing" aria-label="Loaded packing queue">
          <span className="dispatch-summary__icon" aria-hidden="true"><Icon name="package" size={22} /></span>
          <div className="dispatch-summary__body">
            <div className="dispatch-summary__heading">
              <strong className="dispatch-summary__count font-mono tabular-nums">
                {pickups.loading || pickups.error ? '—' : loadedToPack}
              </strong>
              <h2>To pack</h2>
            </div>
            <p>Among {pickups.loading || pickups.error ? '—' : pickups.rows.length} loaded pickup bookings</p>
          </div>
        </div>
        <div className="dispatch-summary dispatch-summary--overdue" aria-label="Overdue pickups in loaded queue">
          <span className="dispatch-summary__icon" aria-hidden="true"><Icon name="alert_triangle" size={22} /></span>
          <div className="dispatch-summary__body">
            <div className="dispatch-summary__heading">
              <strong className="dispatch-summary__count font-mono tabular-nums">
                {pickups.loading || pickups.error ? '—' : overduePickups.length}
              </strong>
              <h2>Overdue</h2>
            </div>
            <p>Among loaded pickups · not an all-bookings total</p>
          </div>
        </div>
      </section>

      <div className="br-reference-workbench" aria-label="Dispatch queues and next action">
        <div className="br-reference-workbench__queues">
          {/* Spec §31: Mobile Segmented Control */}
          {isPhone && (
            <div className="dashboard-mobile-nav">
              <SegmentedControl
                fullWidth
                idPrefix={queueTabsId}
                ariaLabel="Dashboard Movements"
                options={[
                  { id: 'pickups', label: 'Pickups', badge: pickupCount },
                  { id: 'returns', label: 'Returns', badge: returnCount },
                ]}
                value={mobileTab}
                onChange={(nextTab) => {
                  mobileTabChosenRef.current = true
                  setMobileTab(nextTab)
                }}
              />
            </div>
          )}
    
          {/* RULING 2026-10-09: date filtering changes records, not queue width or order. */}
          <div className="rental-dashboard__panels">
            {(!isPhone || mobileTab === 'pickups') && (
              <DashboardMovementPanel
                side="outgoing"
                panelId={isPhone ? `${queueTabsId}-panel-pickups` : undefined}
                tabId={isPhone ? `${queueTabsId}-tab-pickups` : undefined}
                noun="pickup"
                date={dispatchDate}
                title="Pickups"
                subtitle="Scheduled departures"
                icon="truck"
                list={pickups}
                filterControl={
                  <MasterDispatchDateControl
                    filter={pickupDateFilter}
                    onChange={setPickupFilter}
                    today={dayAd}
                    groupLabel="Date filter for pickups"
                    dialogLabel="Pickups date filter"
                  />
                }
                periodLabel={filterLabel(pickupDateFilter).toLowerCase()}
                globalQuery={globalSearch}
                onSelectPeriod={(p) => syncBothPanels({ kind: 'quick', period: p })}
                onClearFilters={() => setPickupFilter({ kind: 'quick', period: 'Today' })}
                onLoadMore={() => setPickupPage((page) => page + 1)}
                hasMore={pickups.total !== null && pickups.rows.length < pickups.total}
                isToday={isDispatchToday}
                attention={{ to: '/operations?exception=overdue_start', singular: 'late pickup', plural: 'late pickups', count: knownCount(latePickupCount) }}
              />
            )}
    
            {(!isPhone || mobileTab === 'returns') && (
              <DashboardMovementPanel
                side="incoming"
                panelId={isPhone ? `${queueTabsId}-panel-returns` : undefined}
                tabId={isPhone ? `${queueTabsId}-tab-returns` : undefined}
                noun="return"
                date={dispatchDate}
                title="Returns"
                subtitle={isReturnToday ? 'Today · Overdue included' : undefined}
                icon="return_arrow"
                list={returns}
                filterControl={
                  <MasterDispatchDateControl
                    filter={returnDateFilter}
                    onChange={setReturnFilter}
                    today={dayAd}
                    groupLabel="Date filter for returns"
                    dialogLabel="Returns date filter"
                  />
                }
                periodLabel={filterLabel(returnDateFilter).toLowerCase()}
                isToday={isReturnToday}
                globalQuery={globalSearch}
                onSelectPeriod={(p) => syncBothPanels({ kind: 'quick', period: p })}
                onClearFilters={() => setReturnFilter({ kind: 'quick', period: 'Today' })}
                onLoadMore={() => setReturnPage((page) => page + 1)}
                hasMore={returns.total !== null && returns.rows.length < returns.total}
                attention={{ to: '/operations?exception=overdue_end', singular: 'overdue return', plural: 'overdue returns', count: knownCount(overdueReturnCount) }}
              />
            )}
          </div>
    
        </div>
        {isPhone ? (
          <details className="br-reference-inspector--phone">
            <summary>Next task &amp; scan workbench</summary>
            {renderReferenceInspector()}
          </details>
        ) : (
          <aside className="br-reference-inspector--desktop" aria-label="Contextual rental inspector">
            {renderReferenceInspector()}
          </aside>
        )}
      </div>

      {/* Preserve the approved role-specific 1-tap actions without crowding the movement board. */}
      <details className="dashboard-other-tasks" open>
        <summary className="dashboard-other-tasks__summary">Other tasks and shortcuts</summary>
        <RoleTaskCockpit />
      </details>

      {showCounterSale && (
        <Suspense fallback={null}>
          <CounterSaleModal
            isOpen={showCounterSale}
            onClose={() => setShowCounterSale(false)}
            onSuccess={() => {
              setShowCounterSale(false)
              refetchMovement()
            }}
          />
        </Suspense>
      )}

    </PageShell>
  )
}

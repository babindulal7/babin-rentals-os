import { rentalAuditLogPath, rentalInvoicesPath } from '../../lib/routeTargets'
import { calculateDraftTotal } from '../../lib/rentalDraftPricing'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { csvCell } from '../../lib/csv'
import { recordExport } from '../../lib/exportAudit'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { readRentalList, rememberRentalList, rentalReturnKey, rentalScrollContainer, type RentalReturnLinkProps, type RentalListView } from './rentalListReturn'
import Icon from '../../components/ui/Icon'
import { RentalTimeline } from './RentalTimeline'
import { RentalSummaryModal } from './modals/RentalSummaryModal'
import { WorkspaceHeaderSearch, WorkspaceHeaderSecondaryActions, WorkspaceHeaderMoreActions, WorkspaceHeaderPhoneSearchActions, WorkspaceHeaderAddActions } from '../../components/shell/WorkspacePortal'
import { SearchInput } from '../../components/ui/SearchInput'
import { OverflowMenu } from '../../components/ui/OverflowMenu'
import { Button } from '../../components/ui/Button'
import { DataAgeBadge } from '../../components/ui/DataAgeBadge'
import { PageBody } from '../../components/ui/PageBody'
import { PageShell } from '../../components/ui/PageShell'
import { PageHeader } from '../../components/ui/header/PageHeader'
import type { PageHeaderBulkSelection } from '../../lib/workspaceContext'
import { useOptionalWorkspace } from '../../lib/workspaceContext'
import { useDisplayDensity } from '../../lib/displayDensity'
import { ModuleSubHeader, ModuleKpiStrip, ModuleFilterBar, StatusPill } from '../../components/ui/module-shell'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { ContextDrawer } from '../../components/ui/ContextDrawer'
import { InspectorFacts } from '../../components/ui/InspectorFacts'
import { InspectorNavigator } from '../../components/ui/InspectorNavigator'
import { useInspectorTraversal } from '../../components/ui/useInspectorTraversal'
import { DataTableShell } from '../../components/ui/DataTable'
import { ActiveFilterChips, FilterButton } from '../../components/ui/FilterDrawer'
import { SavedViewsMenu, type SavedListView } from '../../components/ui/SavedViewsMenu'
import { useTranslation } from '../../lib/i18n'
import { Pagination } from '../../components/ui/Pagination'
import { BsAdDate } from '../../components/ui/BsAdDate'
import { Badge } from '../../components/ui/Badge'
import { STATUS } from '../../lib/status'
import type { IconName } from '../../components/ui/Icon'
import type { StatusKey } from '../../lib/status'
import { formatMoney, toRupees } from '../../lib/money'
import { listInvoices, payableInvoices } from '../../lib/queries/finance'
import { businessNowAd } from '../../lib/queries/today'
import { formatAd, getBusinessToday } from '../../lib/bs'
import { useCanViewMoney } from '../../lib/moneyVisibility'
import {
  canWriteBookingDesk,
  canPerformOperations,
  canRecordPayment,
  canPublishTeamViews,
  type Role as SystemRole,
} from '../../lib/rbac'
import { STATUS_ORDER } from '../../lib/workflow'
import type { BookingStatus } from '../../lib/workflow'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { useViewport } from '../../lib/device'
import { gateContext } from '../../lib/fieldGating'
import { IntelCard } from '../../components/ui/IntelCard'
import { ClientIntelFromId } from '../../components/intel/ClientIntelFromId'
import {
  listBookings,
  OPERATIONS,
  ROWS_PER_PAGE,
  OPTIONAL_COLUMNS,
  CHIP_MEANS,
  SUB_RENTAL_NOTE,
  SUB_RENTAL_UNANSWERED,
  rentalGlance,
  rentalDetailGroups,
  rentalsQuery,
  subRentalBookingIds,
  toRentalListRow,
  withSubRental,
  type ChipKey,
  type OptionalColumn,
  type RentalListRow,
} from '../../lib/queries/bookings'
import { useList, type ListQueryResult } from '../../lib/queries/useList'
import { useFacetCounts } from '../../lib/queries/facetCounts'
import { useFilters } from '../../lib/queries/useFilters'
import type { ListFilters } from '../../lib/queries/listQuery'
import { RENTAL_VIEWS, listRentalViewCounts } from '../../lib/queries/rentalViews'
import { formatBookingNo } from '../../lib/format'
import { PROJECT_TYPES, displayProjectType } from '../../lib/projectTypes'
import { LoadingSkeleton } from '../../components/ui/StateViews'
import { listActiveDrafts, type RentalDraftRecord } from '../../actions/rentals/saveDraft'
import { useDomainEvent } from '../../events/useDomainEvent'
import { EVENT_TYPES } from '../../events/eventBus'
const NewRental = lazy(() => import('./NewRental'))
import { CancelRentalModal } from './modals/CancelRentalModal'
import { FloatingBulkActionBar } from '../../components/ui/QuickActionPanel'
import { BooqableRentalFilterDrawer } from '../../components/ui/BooqableRentalFilterDrawer'
import { FastReturnModal } from './modals/FastReturnModal'
import { BarcodeLookupModal } from './modals/BarcodeLookupModal'
import { CounterSaleModal } from '../sales/CounterSaleModal'
import { RecordPaymentModal } from '../finance/modals/RecordPaymentModal'
import { captureError } from '../../lib/monitoring'
import { TouchTarget } from '../../components/ui/TouchTarget'
import BookingOperationsMenu from './BookingOperationsMenu'
import { useToast } from '../../components/ui/Toast'
import { OnlineRequestsQueue } from './OnlineRequestsQueue'
import { fetchBookingRequests } from '../../lib/queries/bookingRequests'
import './rentals.css'
import { useOperationsWorkspace } from '../operations/OperationsWorkspaceContext'
/**
 * ## No tabs, and no Productions — `04_RENTALS.md` line 3
 *
 * > "Bookings only. **Productions removed.** Sub-Rental is a filter chip."
 *
 * That sentence is one of the eight genuine removals in
 * `WIREFRAME_RULINGS_2026-08-12.md` §1 (a panel survives unless a spec removes
 * it *in prose* — this one does). So, on 12 Aug 2026:
 *
 *  - the three-tab strip is gone. `src/data/nav.ts` already carried the ruling
 *    (`SPEC_TABS['/rentals'] = []`, asserted by `nav.test.ts:222`); the screen
 *    now agrees with it.
 *  - `ProductionsTab`, `src/data/productions.ts` and `src/data/productionIntel.ts`
 *    are **deleted**. `productions` was never a real table — `PLAN.md §6.27`
 *    records that `crew_bookings.production_id`'s FK was dropped for that exact
 *    reason — so nothing was wired to a database and nothing loses a source.
 *    The `TODO(decision)` it left ("what `productions` should be") is closed in
 *    `PLAN.md §4.21` as *dissolved by 04_RENTALS.md line 3*, so a later session
 *    does not resurrect it from Foundation §5.1.
 *  - Sub-Rental becomes a chip in the row below, next to the view toggle.
 *    Rulings §11.1 (13 Aug 2026) then made it a LIVE chip: sub-rental is a
 *    line-level property and the booking-level answer is derived from the
 *    lines, never stored. The chip narrows on that derivation, server-side —
 *    see `data/rentals.ts`'s `subRentalBookingIds`.
 *
 * The legacy KPI strip is intentionally absent from the V2 list shell: the
 * operational table is the primary surface. Pagination, filter state and the
 * Timeline view remain wired to their existing behaviour.
 */

/**
 * Law 11 — colour + icon + label — now satisfied by delegating to <Badge>.
 * DESIGN_DIRECTION_SPEC_v4.1 §8 step 2: "one component rendering the §4 map
 * from lib/status; every screen inherits. No screen colours a status itself."
 *
 * The hand-rolled version read `STATUS[status]` straight and then invented its
 * own anatomy on top: radius 5 (§3.3 says `--r-chip`, 6), weight 700 (§4 says
 * 800) and sentence case (§4 says uppercase, 0.04em). None of that was wrong
 * on purpose — it predates there being one component to inherit from, which is
 * exactly how the product accumulated fifteen almost-identical chips.
 *
 * It also indexed `STATUS_ICON`, whose `Record<StatusKey, string>` typing the
 * `ExternalGearMark` header below warns about: two of its seven values name
 * glyphs the `Icon` REGISTRY does not have, so `as IconName` compiles and then
 * renders `undefined`. <Badge> resolves its own glyph and never touches that
 * map, so the cast — and the hazard — leave with it, and the `STATUS_ICON`
 * import is gone from this file.
 *
 * The wrapper is KEPT: `Tag` is what the rows call for Overdue and Cancelled,
 * and those call sites do not change. It loses the paint, not its place.
 */
function Tag({ text, status }: { text: string; status: StatusKey }) {
  const tone = status === 'in' ? 'emerald' : status === 'danger' ? 'red' : status === 'progress' || status === 'primary' ? 'blue' : 'amber'
  const icon: IconName = status === 'in' ? 'check' : status === 'danger' ? 'alert_triangle' : status === 'progress' ? 'truck' : 'timer'
  return <StatusPill tone={tone} label={text} icon={icon} />
}

/**
 * ## External / sub-rented gear — the gold outline, plus the two things Law 11
 * requires beside it
 *
 * §4.1's legend reads "gold outline row = external gear" and §4.2's Notes say
 * "sub-rented lines carry the gold outline; that is the only gold in the page".
 * `PLAN.md` §0 Law 11 outranks both drawings: **never colour alone — every
 * status is icon + label + colour.** The token layer already anticipated this —
 * `lib/status.ts` gives `ext` a border (the gold outline, never a fill) and
 * pairs it with `external_link`.
 *
 * ⚠ The icon name is written out rather than read from `lib/status.ts`'s
 * `STATUS_ICON`, which is typed `Record<StatusKey, string>` — a bare `string`.
 * Two of its seven values (`neutral: 'circle_dashed'`, `progress: 'progress'`)
 * name icons the `Icon` REGISTRY does not have, so indexing it and casting to
 * `IconName` compiles and then renders `undefined`, which React throws on.
 * Typing against `IconName` here makes `tsc` check the name instead. The two
 * bad entries are reported, not patched here — that file is outside this pass.
 *
 * So the marker is all three at once: the outline, the icon, and the word
 * "Sub-rented", which is also its accessible name. A screen reader and a
 * monochrome print both get the fact; the gold is the fourth carrier, not the
 * only one.
 *
 * ⚠ It fires on `isExternal === true` and on nothing else. `null` is "the set
 * has not arrived / could not be read", and rendering those rows as *not*
 * external would be a fabricated figure — see `RentalListRow.isExternal`.
 */
const EXTERNAL_LABEL = 'Sub-rented — external gear'
const EXTERNAL_ICON: IconName = 'external_link'

function draftToRentalListRow(d: RentalDraftRecord): RentalListRow {
  const data = d.data
  const bookingNoDisplay = data.bookingNo ? `Draft #${data.bookingNo}` : `Draft ${d.id.slice(0, 8)}`
  const clientName = data.clientName || 'Client not selected'
  const pickupDate = data.pickup ? formatAd(new Date(data.pickup)) : ''
  const pickupTime = data.pickupTime || ''
  const returnDate = data.returnDate ? formatAd(new Date(data.returnDate)) : ''
  const returnTime = data.returnTime || ''
  const hasSubRental = Boolean(data.lines?.some((l) => l.lineType === 'Sub-rental'))

  return {
    id: d.id,
    bookingNo: bookingNoDisplay,
    clientId: data.clientDbId ?? data.selectedClientId ?? '',
    client: clientName,
    monogram: clientName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'D',
    avatarTone: 'neutral',
    project: data.project || 'Untitled Draft',
    /* Drafts carry the type as `kind` (+`kindOther`); same display rule. */
    projectTypeDisplay: displayProjectType(data.kind || null, data.kindOther ?? ''),
    projectTypeValue: data.kind || null,
    pickupLocation: data.pickupLocation || null,
    returnLocation: data.returnLocation || null,
    itemCount: data.lines?.reduce((sum, l) => sum + (l.qty || 1), 0) ?? 0,
    createdOn: formatAd(new Date(d.updatedAt)),
    status: 'Draft' as unknown as BookingStatus,
    statusKey: 'neutral',
    flags: [],
    ...(data.pickup && data.pickup < getBusinessToday().toISOString().slice(0, 10) ? { statusNote: 'Expired dates' } : {}),
    isCancelled: false,
    isClosed: false,
    isOverdue: false,
    progress: 0,
    progressTone: 'neutral',
    pickup: { date: pickupDate, time: pickupTime, ...(data.pickup ? { ad: data.pickup } : {}) },
    ret: { date: returnDate, time: returnTime, ...(data.returnDate ? { ad: data.returnDate } : {}) },
    deliveryType: data.deliveryType === 'Babin Delivery' ? 'Babin Delivery' : 'Client Pickup',
    quoteExpires: null,
    deposit: null,
    totalAmount: calculateDraftTotal(data),
    isExternal: hasSubRental,
    tags: [],
  }
}

/** Formats created date cleanly as "8 Oct 2026" rather than raw numeric AD "8/10/2026" */
function formatCreatedDate(dateStr: string): string {
  if (!dateStr || dateStr === '—') return '—'
  const parts = dateStr.split('/')
  if (parts.length === 3) {
    const day = parseInt(parts[0] ?? '', 10)
    const month = parseInt(parts[1] ?? '', 10)
    const year = parseInt(parts[2] ?? '', 10)
    if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
      const d = new Date(Date.UTC(year, month - 1, day))
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    }
  }
  const parsed = new Date(dateStr)
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kathmandu' })
  }
  return dateStr
}

/**
 * The gold mark, from `EXT_MARK` via `<Badge tone="ext">` — the same renderer
 * `BookingDetail.tsx` and `SubRental.tsx` now use. All three hand-rolled it and
 * all three drifted; this copy sat at radius 5 and weight 700 against §4's
 * radius 6 and weight 600. The weight is not cosmetic: §4 gives the gold mark
 * weight 600 and no uppercase precisely so it can never be read as a yellow
 * status at a glance, and 700 eats into that margin. One renderer, one
 * anatomy, three screens.
 *
 * The outer span stays because <Badge> takes no `aria-label` or `title`, and
 * both are load-bearing here: `EXTERNAL_LABEL` is the sentence a screen reader
 * gets, and `rentalsList.render.test.tsx` asserts on it by name. Wrapping keeps
 * the accessible name exactly where it was rather than teaching <Badge> a prop
 * for one caller.
 */
function ExternalGearMark() {
  return (
    <span aria-label={EXTERNAL_LABEL} title={EXTERNAL_LABEL} style={{ display: 'inline-flex', flexShrink: 0 }}>
      <Badge tone="ext" label="Sub-rented" icon={<Icon name={EXTERNAL_ICON} size={11} />} size="sm" />
    </span>
  )
}

/** The row's own outline. Applied only when the row actually says `true`. */
function externalRowStyle(isExternal: boolean | null) {
  return isExternal === true
    ? { boxShadow: `inset 0 0 0 1px ${STATUS.ext.border ?? 'var(--border)'}` }
    : {}
}

/**
 * §4.1's stage chips — `(All)(Quote)(Booked)(Packed)(On Rent)(Returned)(Closed)`.
 * Same skin as the quick-filter chips below them so the row reads as one strip
 * at every width. 32px tall inside a 44px-tall row (Law 15 is satisfied by the
 * row's own padding, not by the chip alone).
 */
function stageChipStyle(on: boolean) {
  return {
    position: 'relative' as const,
    display: 'inline-flex' as const,
    alignItems: 'center' as const,
    gap: 8,
    minHeight: 44,
    height: 44,
    padding: '0 14px',
    borderRadius: 'var(--r-btn, 8px)',
    border: `1.5px solid ${on ? 'var(--nav-active-accent)' : 'var(--border)'}`,
    background: on ? 'var(--select-bg)' : 'var(--card)',
    color: on ? 'var(--select-fg)' : 'var(--text2)',
    fontSize: 'var(--t-meta)',
    fontWeight: on ? 600 : 500,
    cursor: 'pointer' as const,
    fontFamily: 'inherit',
    whiteSpace: 'nowrap' as const,
    flexShrink: 0,
    transition: 'border-color var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease)',
    boxShadow: on ? '0 1px 3px rgba(0, 0, 0, 0.08)' : 'none',
  }
}

/**
 * The render fills these circles with per-client hexes, one of them violet.
 * §4.2 bans both the hue and the hardcoding, so the tint is a status token pair
 * and the theme decides what it looks like. The tone is a pure function of
 * `clients.id` (`avatarToneFor`), so one client wears one tone on every screen.
 */
function Avatar({ row, size = 'normal' }: { row: RentalListRow; size?: 'compact' | 'normal' }) {
  const c = STATUS.neutral
  const s = size === 'compact' ? 28 : 36
  return (
    <span
      aria-hidden
      style={{
        width: s,
        height: s,
        borderRadius: 'var(--r-badge)',
        background: c.bg,
        color: c.fg,
        border: c.border ? `1.5px solid ${c.border}` : undefined,
        display: 'grid',
        placeItems: 'center',
        textAlign: 'center',
        lineHeight: 1.05,
        fontSize: size === 'compact' ? '11px' : 'var(--t-meta)',
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {/* One token — 12px is the §4.3.6 floor and two lines overflow the circle. */}
      <span>{row.client.trim().split(/\s+/).slice(0, 2).map(part => part[0] ?? '').join('').toUpperCase()}</span>
    </span>
  )
}

/** Closes a popover on outside click and on Escape. `extra` covers a portaled
 * menu panel, which lives outside `ref` in the DOM but is logically inside. */
function useDismiss(open: boolean, close: () => void, extra?: React.RefObject<HTMLElement>) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (extra?.current?.contains(t)) return
      if (ref.current && !ref.current.contains(t)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close, extra])
  return ref
}

const menuStyle = {
  position: 'absolute' as const,
  right: 0,
  top: 30,
  minWidth: 226,
  padding: 6,
  borderRadius: 'var(--r-btn)',
  background: 'var(--dropdown)',
  border: '1px solid var(--border)',
  boxShadow: 'var(--shadow-modal)',
  zIndex: 'var(--z-dropdown)',
}

/*
 * Law 14 / §7.3 — 44px floor, taken on the PAINT rather than on an invisible
 * target, because a stacked menu is the one shape where the two are the same
 * thing. Rows here are contiguous; a 44px target on a 34px row overlaps the row
 * above and below by 5px each, and the later one in the DOM wins. This style
 * dresses the Operations menu (Pickup · Packing · Handover · Return …) and the
 * column chooser's `<label>` rows, so a stolen tap is a wrong operation opened
 * against a real booking.
 *
 * Nothing constrains the growth: `menuStyle` is absolutely positioned with no
 * max-height, and `OPS_MENU_H` — which only *predicts* the height so the menu
 * knows whether to flip up — moves with it.
 *
 * The column chooser's rows are `<label>`s wrapping a checkbox, so growing the
 * label grows the checkbox's hit area with it (Law 14 is satisfied by the label
 * forwarding the click; the same trick the floor workspaces use).
 */
const menuItemStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  width: '100%',
  minHeight: 'var(--tap)',
  padding: '0 9px',
  borderRadius: 'var(--r-sm)',
  border: 'none',
  background: 'transparent',
  fontSize: 'var(--t-meta)',
  fontFamily: 'inherit',
  textAlign: 'left' as const,
  textDecoration: 'none',
}

/**
 * Table menus render inside `DataTableShell`, whose horizontal scroll wrapper
 * clips overflow on the other axis too — an inline `position: absolute` menu is
 * cut off on bottom rows and paints under sticky headers. Portaling to
 * `document.body` with `position: fixed` escapes both: the menu is no longer a
 * descendant of any clipping ancestor, and `--z-dropdown` puts it above the
 * table. Position tracks the trigger (re-measured on scroll/resize so it never
 * detaches), right-aligned to the trigger's right edge.
 */
function MenuPortal({
  anchorRef,
  menuRef,
  up,
  minWidth,
  children,
}: {
  anchorRef: React.RefObject<HTMLElement>
  menuRef: React.RefObject<HTMLDivElement>
  up: boolean
  minWidth: number
  children: React.ReactNode
}) {
  const [rect, setRect] = useState<DOMRect | null>(null)
  useEffect(() => {
    const measure = () => {
      const el = anchorRef.current
      if (el) setRect(el.getBoundingClientRect())
    }
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [anchorRef])
  if (!rect) return null
  const style: React.CSSProperties = up
    ? {
        ...menuStyle,
        position: 'fixed',
        top: 'auto',
        bottom: Math.max(8, window.innerHeight - rect.top + 6),
        right: Math.max(8, window.innerWidth - rect.right),
        minWidth,
        zIndex: 'var(--z-dropdown)',
      }
    : {
        ...menuStyle,
        position: 'fixed',
        top: rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
        minWidth,
        zIndex: 'var(--z-dropdown)',
      }
  return createPortal(
    <div ref={menuRef} role="menu" style={style}>
      {children}
    </div>,
    document.body,
  )
}

/**
 * Row Operations menu — the same dropdown `Rentals - Operations Menu.PNG`
 * annotates on the booking header, brought to the row so the list's `⋮` is a
 * real control instead of a decoration.
 *
 * It reads `data/booking.ts`'s `OPERATIONS` table directly, which is **not**
 * shared with Booking Detail's own header menu any more — a 9 Aug shell rewire
 * moved Booking Detail onto `OperationsShell`, which derives its job list from
 * `lib/workflow.ts`'s `JOBS`/`JOB_ORDER` engine instead. The two tables happen
 * to agree today, but that agreement is coincidental, not structural.
 *
 * Two consequences the render does not show:
 *   - the render's fifth entry, **Cleaning, is absent** — §1.5 ruled four verbs,
 *     not five ("Reset absorbs Cleaning");
 *   - entries the row's stage does not allow stay **visible and greyed with the
 *     reason on hover and focus** (§4.2), never hidden.
 */
/** Tallest the menu gets — Open Booking, the rule, and the four operations. */
/** Predicted menu height for the flip decision. Rose from 200 when the rows
 *  took the 44px `--tap` floor: Open Booking + 4 `OPERATIONS` = 5 × 44, plus 13 divider and 12 padding. */
const OPS_MENU_H = 245

function RowOperations({
  row,
  onCancel,
  onInspect,
  compact = false,
  showDraftAction = true,
  returnLinkProps,
}: {
  row: RentalListRow
  onCancel?: ((row: RentalListRow) => void) | undefined
  onInspect?: ((row: RentalListRow) => void) | undefined
  compact?: boolean
  showDraftAction?: boolean
  returnLinkProps?: RentalReturnLinkProps | undefined
}) {
  const { openOperations } = useOperationsWorkspace()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const ref = useDismiss(open, () => setOpen(false), menuRef)

  const primaryOp = useMemo(() => {
    if (row.isCancelled || row.isClosed) return null
    if ((row.status as string) === 'Draft') {
      return { label: 'Edit Draft', icon: 'edit' as const, isDraft: true, job: null }
    }
    if (row.status === 'Booked') {
      return { label: 'Pack', icon: 'package' as const, isDraft: false, job: 'Pack' as const }
    }
    if (row.status === 'Packed') {
      return { label: 'Handover', icon: 'truck' as const, isDraft: false, job: 'Handover' as const }
    }
    if (row.status === 'On Rent') {
      return { label: 'Return', icon: 'return_arrow' as const, isDraft: false, job: 'Return' as const }
    }
    if (row.status === 'Returned') {
      return { label: 'Reset', icon: 'refresh' as const, isDraft: false, job: 'Reset' as const }
    }
    return null
  }, [row.isCancelled, row.isClosed, row.status])

  /**
   * The table scrolls horizontally, and CSS resolves the *other* axis to `auto`
   * alongside it — so that wrapper clips an inline menu vertically as well. The
   * menu is portaled to `document.body` (`MenuPortal`), which escapes the clip
   * entirely; the flip below only decides whether the floating panel hangs
   * below the trigger or above it.
   */
  function toggle() {
    if (!open) {
      const anchor = ref.current?.getBoundingClientRect()
      const clip = ref.current?.closest<HTMLElement>('[data-table-scroll]')?.getBoundingClientRect()
      setUp(!!anchor && !!clip && anchor.bottom + OPS_MENU_H > clip.bottom && anchor.top - OPS_MENU_H > clip.top)
    }
    setOpen((o) => !o)
  }

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
      {primaryOp && (showDraftAction || !primaryOp.isDraft) && (
        <button
          type="button"
          className="module-table__row-cta tap"
          style={compact ? { height: 34, minHeight: 44, padding: '0 10px', fontSize: 12 } : undefined}
          onClick={() => {
            if (primaryOp.isDraft) {
              navigate(`/rentals?action=new&draft=${row.id}`)
            } else if (primaryOp.job) {
              openOperations(row.bookingNo, row.status, primaryOp.job)
            }
          }}
          aria-label={`${primaryOp.label} ${row.bookingNo}`}
        >
          <Icon name={primaryOp.icon} size={13} />
          <span>{primaryOp.label}</span>
        </button>
      )}
      <span ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
        <button
          type="button"
          aria-label={`Operations for ${row.bookingNo}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className="press"
          style={{
            border: 'none',
            background: open ? 'var(--hover-card)' : 'transparent',
            color: 'var(--muted)',
            cursor: 'pointer',
            position: 'relative',
            width: 44,
            height: 44,
            minWidth: 44,
            minHeight: 44,
            borderRadius: 'var(--r-xs)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <TouchTarget />
          <Icon name="more_vert" size={15} />
        </button>

        {open && (
          <MenuPortal anchorRef={ref} menuRef={menuRef} up={up} minWidth={226}>
            {onInspect && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onInspect(row)
                }}
                style={{
                  ...menuItemStyle,
                  width: '100%',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  outline: 'none',
                }}
                onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
                onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-card)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <Icon name="eye" size={15} style={{ color: 'var(--text2)' }} />
                <span style={{ flex: 1 }}>Quick view</span>
              </button>
            )}
            <Link
              to={(row.status as string) === 'Draft' ? `/rentals?action=new&draft=${row.id}` : `/rentals/${row.bookingNo}`}
              {...returnLinkProps?.(row)}
              role="menuitem"
              style={{ ...menuItemStyle, color: 'var(--text)', cursor: 'pointer', outline: 'none' }}
              onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
              onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-card)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <Icon name={(row.status as string) === 'Draft' ? 'edit' : 'external_link'} size={15} style={{ color: 'var(--text2)' }} />
              <span style={{ flex: 1 }}>{(row.status as string) === 'Draft' ? 'Edit Draft' : 'Open Booking'}</span>
            </Link>

            <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />

            {OPERATIONS.map((o) => {
              // Law 3 — cancellation is `cancelled_at`, and a cancelled booking
              // runs no operation.
              const enabled = !row.isCancelled && o.enabledAt.includes(row.status)
              const why = row.isCancelled
                ? `${row.bookingNo} is cancelled — no operation runs on it`
                : `Available at ${o.enabledAt.join(' or ')} — this booking is ${row.status}`
              const body = (
                <>
                  <Icon name={o.icon} size={15} style={{ color: enabled ? 'var(--text2)' : 'var(--disabled)' }} />
                  <span style={{ flex: 1 }}>{o.label}</span>
                  {!enabled && <Icon name="close" size={12} style={{ color: 'var(--disabled)' }} />}
                </>
              )
              const style = {
                ...menuItemStyle,
                color: enabled ? 'var(--text)' : 'var(--muted)',
                cursor: enabled ? 'pointer' : 'not-allowed',
                outline: 'none',
              }
              return enabled ? (
                <Link
                  key={o.label}
                  to={`/rentals/${row.bookingNo}/${o.path}`}
                  role="menuitem"
                  onClick={(event) => {
                    event.preventDefault()
                    setOpen(false)
                    const job = o.path === 'packing' ? 'Pack' : o.path === 'handover' ? 'Handover' : o.path === 'return' ? 'Return' : 'Reset'
                    openOperations(row.bookingNo, row.status, job)
                  }}
                  style={style}
                  onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
                  onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-card)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  {body}
                </Link>
              ) : (
                <span key={o.label} role="menuitem" aria-disabled title={why} tabIndex={0} style={style}
                  onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
                  onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
                >
                  {body}
                </span>
              )
            })}

            {!row.isCancelled && ['Quote', 'Booked', 'Packed'].includes(row.status) && onCancel && (
              <>
                <div style={{ borderTop: '1px solid var(--border)', margin: '6px 0' }} />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onCancel(row)
                  }}
                  style={{
                    ...menuItemStyle,
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--danger)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    outline: 'none',
                  }}
                  onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
                  onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-card)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <Icon name="close" size={15} style={{ color: 'var(--danger)' }} />
                  <span style={{ flex: 1 }}>Cancel Booking</span>
                </button>
              </>
            )}
          </MenuPortal>
        )}
      </span>
    </div>
  )
}

/**
 * The gear the render puts at the right end of the header row. It is a column
 * chooser — the only reading of a gear on a table header — and it really hides
 * columns rather than sitting there as an ornament.
 */
function ColumnMenu({
  columns,
  hidden,
  toggle,
}: {
  columns: readonly OptionalColumn[]
  hidden: Set<OptionalColumn>
  toggle: (c: OptionalColumn) => void
}) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const ref = useDismiss(open, () => setOpen(false), menuRef)
  return (
    <span ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        aria-label="Choose columns"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="press"
        style={{
          border: 'none',
          background: open ? 'var(--hover-card)' : 'transparent',
          color: 'var(--muted)',
          cursor: 'pointer',
          position: 'relative',
          width: 24,
          height: 24,
          borderRadius: 'var(--r-xs)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <TouchTarget />
        <Icon name="settings" size={15} />
      </button>
      {open && (
        <MenuPortal anchorRef={ref} menuRef={menuRef} up={false} minWidth={190}>
          <div style={{ padding: '4px 9px 6px', fontSize: 'var(--t-meta)', fontWeight: 700, color: 'var(--text2)' }}>
            Columns
          </div>
          {columns.map((c) => (
            <label
              key={c}
              style={{ ...menuItemStyle, color: 'var(--text)', cursor: 'pointer', outline: 'none' }}
              onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
              onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--hover-card)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <input
                type="checkbox"
                aria-label={`Show ${c} column`}
                checked={!hidden.has(c)}
                onChange={() => toggle(c)}
              />
              <span style={{ flex: 1 }}>{c}</span>
            </label>
          ))}
        </MenuPortal>
      )}
    </span>
  )
}

/**
 * The one real facet in the Filters rail — checkboxes over `STATUS_ORDER`
 * (Foundation's six stages, `lib/workflow.ts`), checkbox per stage. It is sent
 * to the server as one `chips: { stage: [...] }` group, INTERSECTED with the
 * quick-filter chip's own stage set (`rentalsQuery`), never replacing it.
 *
 * ## §10 — the count beside each stage
 *
 * `useFacetCounts` with the default base-stripping (true faceting): each stage
 * is counted with the stage group removed but every OTHER narrowing kept
 * (search, date range, project type, sub-rental, presence), so the number
 * answers "if I add this stage, what do I get" within the current slice.
 * `countRows` is a HEAD count — no money selected, Law 6 untouched.
 *
 * `enabled: filtersOpen` — six `count=exact` HEAD queries are only worth
 * running while the drawer is showing them.
 */

/**
 * The pager's visible page numbers.
 *
 * ⛔ This used to be `Array.from({ length: pageCount })` — every page number,
 * always. Over a client-side array of eight rows that was one button; over a
 * server-side count it is one button per twenty bookings, so a real table would
 * render a wrapping wall of them. A fixed window keeps the control the same size
 * whatever the count is.
 */
/**
 * Rentals List — Page Type: List. Built from render `77B52333` / `Rentals.PNG`.
 *
 * ## What this screen used to be
 *
 * It touched no database at all. Eight hardcoded rows in `data/rentals.ts`,
 * three `.filter()` calls and a `.slice()` over them, and a six-card KPI strip
 * of hand-typed strings that agreed with none of it (52 active rentals over
 * eight rows). Everything below is now a server-side predicate: the twelve
 * quick-filter chips, the Filters rail's Status accordion and the pager all
 * reach Postgres through `listBookings`, Law 2's one booking query. There is no
 * `.filter()` over fetched rows anywhere in this file.
 *
 * ## Law 6 — the only money this screen asks for
 *
 * `withDeposit` is passed **only** behind `useCanViewMoney()`. That is not a
 * formality: `bookings.deposit_required` is unmasked on the base table (there is
 * no `bookings_v`) and `bookings_select` is `auth_is_staff()`, which includes
 * Warehouse, Technician and Driver — so the query refusing to ask is the only
 * thing standing between the floor and a rupee figure. The Deposit column, the
 * money filter groups and the Payment Due chip are removed from their arrays
 * *before* render, so a money-blind session has no masked cell to un-hide.
 */

/**
 * Premium Workbench v1 — stable ID accessor for record traversal. Module scope
 * so `useInspectorTraversal`'s memos never churn on function identity.
 */
const rentalInspectorId = (row: RentalListRow) => row.id

export default function RentalsList() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { density } = useDisplayDensity()
  const isCompact = density === 'compact'
  const navigate = useNavigate()
  const workspace = useOptionalWorkspace()
  const role: SystemRole = user ? user.role : 'Client'
  const canWriteDesk = canWriteBookingDesk(role)
  const canOperate = canPerformOperations(role)
  const canRecord = canRecordPayment(role)
  /** The single money gate. Mirrors `auth_can_view_money()` — see Law 6 above. */
  const money = useCanViewMoney()
  /**
   * `gateContext()` returns a fresh object literal on every call, so left
   * unmemoized it would break the row-intel memo on identity alone. Stable per
   * `role`.
   */
  const gctx = useMemo(() => gateContext(role), [role])

  const rowTd = useMemo(() => ({
    ...td,
    height: isCompact ? '48px' : 'var(--row-min-h)',
    padding: isCompact ? '4px 8px' : '6px 8px',
    lineHeight: 1.25,
  }), [isCompact])

  const stickyRowTd = useMemo(() => ({
    ...stickyTd,
    height: isCompact ? '48px' : 'var(--row-min-h)',
    padding: isCompact ? '4px 8px' : '6px 8px',
  }), [isCompact])

  const location = useLocation()
  const navigationType = useNavigationType()
  const returnScope = user ? JSON.stringify([user.id, user.role]) : ''
  const [restoration] = useState(() => {
    const key = rentalReturnKey(location.state) ?? (navigationType === 'POP' ? location.key : undefined)
    const saved = readRentalList(returnScope, key)
    return saved?.path === location.pathname + location.search ? { saved, scope: returnScope } : undefined
  })
  const [view, setView] = useState<RentalListView>(restoration?.saved.view ?? 'Table')
  const [hiddenCols, setHiddenCols] = useState<Set<OptionalColumn>>(() => new Set(
    (restoration?.saved.hiddenColumns ?? []).filter((column): column is OptionalColumn =>
      (OPTIONAL_COLUMNS as readonly string[]).includes(column)),
  ))
  const restoredScroll = useRef(false)
  const captureRentalList = () => {
    rememberRentalList(returnScope, location.key, {
      path: location.pathname + location.search,
      view,
      hiddenColumns: [...hiddenCols],
      scrollTop: document.getElementById('main-content')?.scrollTop ?? 0,
      scrollLeft: rentalScrollContainer()?.scrollLeft ?? 0,
    })
  }
  const returnState = { rentalListReturnKey: location.key }
  const rentalLinkProps: RentalReturnLinkProps = (row) => (row.status as string) === 'Draft' ? {} : {
    state: returnState,
    onClick: (event) => {
      if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) captureRentalList()
    },
  }
  const openBookingFromList = (href: string) => {
    captureRentalList()
    navigate(href, { state: returnState })
  }
  const [cancellingRental, setCancellingRental] = useState<RentalListRow | null>(null)
  const [inspectingRental, setInspectingRental] = useState<RentalListRow | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [fastReturnOpen, setFastReturnOpen] = useState(false)
  const [barcodeModalOpen, setBarcodeModalOpen] = useState(false)
  const [paymentModalOpen, setPaymentModalOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const mobileSearchTrigger = useRef<HTMLButtonElement>(null)
  const closeMobileSearch = () => {
    setMobileSearchOpen(false)
    mobileSearchTrigger.current?.focus()
  }
  const { showSuccessToast } = useToast()
  const bulkProcessing = false

  /**
   * Rows-per-page rides the URL, but NOT through `useFilters`.
   *
   * It has to be on the query string or `?page=4` means different rows after a
   * refresh — page 4 of 20 is not page 4 of 50. It is not a *filter* though:
   * it narrows nothing, so it must not reach the Filters badge or the chip row,
   * which is what declaring it as an extra would do.
   *
   * Undeclared params are preserved untouched by `writeFilterParams`, so the
   * page can own this one directly and the two writers compose.
   */
  const [rawParams, setRawParams] = useSearchParams()
  const isRequestsTab = rawParams.get('tab') === 'requests'
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number | undefined>(undefined)

  useEffect(() => {
    fetchBookingRequests()
      .then((requests) => {
        const pending = requests.filter((r) => r.status === 'pending').length
        setPendingRequestsCount(pending)
      })
      .catch(() => {
        // Non-blocking
      })
  }, [])

  const isNew = rawParams.get('action') === 'new' || rawParams.get('tab') === 'new' || Boolean(rawParams.get('draft'))
  const isCounterSale = rawParams.get('action') === 'counter-sale'
  const perPage = useMemo(() => {
    const n = Number(rawParams.get('per'))
    return (ROWS_PER_PAGE as readonly number[]).includes(n) ? n : 20
  }, [rawParams])

  /**
   * §18 — this screen's filters ARE the query string.
   *
   * Refresh keeps them, Back undoes one, and "the four overdue Kathmandu
   * bookings" is a link rather than a screenshot.
   *
   * `quick` is an **extra**, not a chip group, and that distinction is the whole
   * reason extras exist: `Overdue` means "out now, past its return time, never
   * actually returned" — a date comparison and two presence flags that
   * `rentalsQuery` expands. There is no `view` column to put it in, and sending
   * `view IN ('Overdue')` to Postgres would be a 400 at best.
   */
  const urlSchema = useMemo(
    () => ({
      chips: ['stage', 'project_type', 'tags'],
      dateColumn: 'pickup_at',
      /* Sort round-trips so a shared/bookmarked type-sorted view keeps its
         order; the screen still defaults to pickup_at (see listFilters). */
      sortColumns: ['pickup_at', 'project_type', 'clients(name)', 'stage'],
      /* `sub` is §11.1's chip. An extra rather than a chip group for the same
      reason `quick` is one: there is no `sub_rental` column to put in an
      `in ()`, because the fact is line-level and the booking-level answer is
      derived (`data/rentals.ts`'s `subRentalBookingIds`). It rides the URL so
      a refresh keeps it and "the sub-rented bookings out this week" is a
      link (§18). */
      extras: ['quick', 'sub'],
      pageSize: perPage,
      /* A query string is user input in the most literal sense — a bookmark
         someone edited, a link a chat client truncated, a URL from before a
         stage was renamed. Declaring the vocabulary means `?stage=Nonsense` is
         dropped at the parser, so the badge, the chip row and the query all
         agree it is not a filter. Validating it only on the way to
         `rentalsQuery` would leave the first two counting it. */
      allow: {
        stage: ['Draft', ...STATUS_ORDER],
        project_type: [...PROJECT_TYPES],
        quick: Object.keys(CHIP_MEANS),
        sub: ['on'],
      },
    }),
    [perPage],
  )
  const f = useFilters({
    url: urlSchema,
    labels: { stage: 'Stage', project_type: 'Project Type', tags: 'Tag', quick: 'Quick filter', sub: 'Sub-Rental', pickup_at: 'Pickup' },
  })
  const page = f.page
  const setPage = f.setPage

  const setPerPage = useCallback(
    (n: number) => {
      setRawParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.set('per', String(n))
          // Page 4 of 20 rows is not page 4 of 50 — resizing the page has to
          // return to the top or the pager points at rows that moved.
          next.delete('page')
          next.sort()
          return next
        },
        { replace: true },
      )
    },
    [setRawParams],
  )

  const savedViewQuery = useMemo(() => rawParams.toString(), [rawParams])
  const savedViewStorageKey = `babin-rentals:saved-views:${user?.id ?? 'anonymous'}`
  const applySavedView = useCallback(
    (saved: SavedListView | null) => {
      setRawParams(
        (current) => {
          const next = new URLSearchParams(saved?.query ?? '')
          const per = current.get('per')
          if (per) next.set('per', per)
          next.sort()
          return next
        },
        { replace: false },
      )
      const columns = new Set(
        (saved?.hiddenColumns ?? []).filter((column): column is OptionalColumn =>
          (OPTIONAL_COLUMNS as readonly string[]).includes(column),
        ),
      )
      setHiddenCols(columns)
      setSelectedIds(new Set())
    },
    [setRawParams],
  )

  /**
   * A query string is user input in the most literal sense — a bookmark someone
   * edited, a link a chat client truncated, a URL from before a stage was
   * renamed. Both of these are validated against the real vocabulary rather
   * than cast, so `?quick=DropTable&stage=Nonsense` narrows to nothing odd: it
   * is simply not a filter.
   */
  const chip = useMemo<ChipKey>(() => {
    const raw = f.extras['quick']
    return raw && raw in CHIP_MEANS ? (raw as ChipKey) : 'All'
  }, [f.extras])

  /** §11.1's chip. `?sub=on` or nothing — no third state to validate. */
  const subOn = f.extras['sub'] === 'on'

  /**
   * ## Which bookings are sub-rental — asked once, read by both surfaces
   *
   * Rulings §11.1: a booking is sub-rental **if any of its lines is**, and the
   * booking-level answer is never stored. `subRentalBookingIds()` evaluates
   * that derivation over `booking_lines_v` and returns the set of booking ids.
   *
   * One request, two consumers, so they cannot disagree:
   *   - the `(Sub-Rental)` chip narrows the list query by it (server-side, as
   *     `chips: { id: [...] }`, so the count and the pager stay honest);
   *   - `withSubRental` marks each rendered row from the same set, which is
   *     what fires the gold outline.
   *
   * `ids === null` means **"not answered"** and never "none". It is the state
   * before the request lands and after it fails, and in both the chip refuses
   * to select rather than reporting an empty result it did not compute.
   */
  const [subIds, setSubIds] = useState<readonly string[] | null>(null)
  const [subPending, setSubPending] = useState(true)

  const refreshSubRentals = useCallback(async () => {
    setSubPending(true)
    try {
      const ids = await subRentalBookingIds()
      setSubIds(ids)
    } catch {
      setSubIds(null)
    } finally {
      setSubPending(false)
    }
  }, [])

  useEffect(() => {
    void refreshSubRentals()
  }, [refreshSubRentals])

  /** The same answer as a set, for the per-row marking. */
  const subIdSet = useMemo(() => (subIds === null ? null : new Set(subIds)), [subIds])

  /* Keyed on a character no stage name contains. This used to join and split
     on a SPACE, so 'On Rent' became 'On' + 'Rent', both fell out of the
     vocabulary filter below, and the one stage that matters most on this list
     could never be filtered (BUG_AUDIT_LIFECYCLE X-04, driven 2 Sep 2026). */
  const statusKey = (f.filters.chips?.stage ?? []).join('|')
  const stageChips = useMemo(
    () =>
      statusKey
        ? statusKey
            .split('|')
            .filter((s): s is BookingStatus | 'Draft' => (STATUS_ORDER as readonly string[]).includes(s) || s === 'Draft')
        : [],
    [statusKey],
  )
  const statuses = useMemo(
    () => stageChips.filter((s): s is BookingStatus => s !== 'Draft'),
    [stageChips],
  )
  const statusFilter = useMemo(() => new Set(statuses), [statuses])

  /* Project Type facet — a plain chip group on the real `project_type` column
     (unlike `quick`/`sub`, which are derived and ride extras). Multi-select ORs
     inside the group via the generic `.in()` in `applyListFilters`; the URL
     carries repeated `?project_type=` keys (§34). Keyed on '|' like statusKey —
     no project type contains it. */
  const projectTypeKey = (f.filters.chips?.project_type ?? []).join('|')
  const projectTypeFilter = useMemo(
    () => new Set(projectTypeKey ? projectTypeKey.split('|') : []),
    [projectTypeKey],
  )
  function toggleProjectType(t: string) {
    f.toggleChip('project_type', t)
  }

  /* Tags facet (T3-25, B16, B55) — chip group on `tags` text[] column. */
  const tagKey = (f.filters.chips?.tags ?? []).join('|')
  const tagFilter = useMemo(
    () => new Set(tagKey ? tagKey.split('|') : []),
    [tagKey],
  )
  function toggleTag(t: string) {
    f.toggleChip('tags', t)
  }

  const from = f.filters.dateRange?.fromAd ?? ''
  const to = f.filters.dateRange?.toAd ?? ''

  // §Step 6 — Selection is strictly scoped to the current page/filter view.
  // Changing page, rows per page, or any filter criteria invalidates and resets selection.
  useEffect(() => {
    setSelectedIds(new Set())
  }, [page, perPage, chip, subOn, statusKey, tagKey, from, to])
  /**
   * The filter panel is now an overlay, not a column.
   *
   * It used to be a `SideRail`-shaped rail in this page's grid, and even
   * collapsed it held a 32px track that content could not reflow into — the
   * larger version of which is on record here: expanded at the app's own 1280px
   * baseline it pushed the row Operations menu off the edge of its scroll
   * container. `FilterDrawer` is `position: fixed`, so it costs zero layout at
   * every width, open or closed, and the table gets all of it back.
   */
  const [filtersOpen, setFiltersOpen] = useState(false)
  /**
   * The three layouts §4.1 draws, from one width reading (Law 14 — width
   * decides, never orientation; Law 13 — capability, never a platform name).
   *
   *  - **desktop ≥1280** — the full table beside the Filters rail.
   *  - **tablet 768–1279** — fewer columns (`BR# │ client │ dates │ badge │
   *    [prim]⋮`), chips in one scrolling row, and the Filters rail REFLOWED
   *    below the list rather than hidden (rulings §7: "collapse" means reflow).
   *  - **phone <768** — card rows, one primary action each.
   */
  const viewport = useViewport()
  const tabular = viewport !== 'phone'

  /** §8.3 — Total Amount is not offerable as a column when money is not visible. */
  const optionalColumns = useMemo(() => OPTIONAL_COLUMNS.filter((c) => c !== 'Total Amount' || money), [money])

  /*
   * The whole filter set: one chip plus the Status accordion, intersected.
   *
   * `impossible` is the case `ListFilters` cannot express — the operator's
   * Status picks do not intersect the chip's own stages. `applyListFilters`
   * treats an empty chip array as "no constraint", so sending it would return
   * EVERY stage. The set is not sent at all; the empty state renders instead.
   */
  /*
   * The operating day, read on every render (X-05). It is a `useMemo`
   * DEPENDENCY rather than a value passed anywhere: the chip filter sets below
   * are built from the instant `businessNowAd()` returns when the memo runs, and
   * naming the day here is what makes the memo re-run when the day turns over.
   * Without it a tablet left open across midnight kept the previous day's
   * Tomorrow / Next 7 Days bounds under chips still carrying those labels.
   */
  /*
   * The instant every set below is anchored to, read on EVERY render — the same
   * shape `Today.tsx` uses for its own Overdue count.
   *
   * ⛔ It was `useMemo(() => businessNowAd(), [dayAd])`. `dayAd` was
   * `businessDayAd()`, which only changes at Kathmandu midnight, so the anchor
   * was pinned to the FIRST render of the day: a booking falling due at 14:00
   * did not reach the Overdue chip, the Overdue KPI or the table's `lateDays`
   * for the rest of the shift. That is the exact defect X-06 was raised for —
   * keying a clock read on the day cannot unfreeze the clock.
   *
   * Safe against a `useList` refetch loop, and not by luck: `useList` keys on
   * `filterKey(filters)`, a VALUE key, and every set that reads this anchor
   * floors it first — `overdue()` to the minute, the Tomorrow / Next 7 Days
   * bounds to the day. Two renders inside the same minute therefore produce the
   * same key. Anything added here that reads the anchor unfloored WILL loop.
   */
  const anchor = businessNowAd()

  const query = useMemo(
    () => rentalsQuery(chip, { from, to }, statuses, anchor, { on: subOn, bookingIds: subIds }),
    [chip, from, to, statuses, subOn, subIds, anchor],
  )

  /* §6 — groups, not values. Three stages ticked is ONE thing being filtered
     on. `useFilters` counts the quick-filter extra alongside them, because it
     narrows the list exactly as the others do. */
  const isFiltered = f.activeCount > 0
  const viewCounts = useList(listRentalViewCounts, { ...f.filters, ...query.filters, chips: { ...f.filters.chips, ...query.filters.chips } })

  const clearFilters = f.clearAll

  /*
   * ⛔ `withDeposit` is the one dangerous argument in this file. See Law 6 in
   * the header — it is spread conditionally on `money` so a money-blind session
   * does not merely hide the column, it never names it in the select.
   */
  const fetchRentals = useCallback(
    async (filters: ListFilters): Promise<ListQueryResult<RentalListRow>> => {
      if (query.impossible) return { rows: [], total: 0 }

      const rawStages = (filters.chips?.stage ?? []) as string[]
      const includesDraft = rawStages.includes('Draft')
      const dbStages = rawStages.filter((s) => s !== 'Draft')
      const onlyDraft = includesDraft && dbStages.length === 0
      const shouldFetchDrafts = includesDraft || rawStages.length === 0

      const dbFilters: ListFilters = {
        ...filters,
        ...(filters.chips?.stage ? { chips: { ...filters.chips, stage: dbStages } } : {}),
      }

      const rawDrafts = shouldFetchDrafts ? await listActiveDrafts() : []

      let filteredDrafts = rawDrafts

      // 1. Search filter
      if (filters.search) {
        const q = filters.search.toLowerCase()
        filteredDrafts = filteredDrafts.filter(
          (d) =>
            (d.data.bookingNo && d.data.bookingNo.toLowerCase().includes(q)) ||
            (d.data.project && d.data.project.toLowerCase().includes(q)) ||
            (d.data.kind && d.data.kind.toLowerCase().includes(q)) ||
            (d.data.kindOther && d.data.kindOther.toLowerCase().includes(q)) ||
            (d.data.clientName && d.data.clientName.toLowerCase().includes(q)) ||
            (d.data.selectedClientId && d.data.selectedClientId.toLowerCase().includes(q)),
        )
      }

      // 1b. Project Type facet — drafts carry the answer as `kind`, so they
      // are narrowed client-side while bookings narrow server-side. A draft
      // with no kind never matches a selected type.
      const wantedTypes = filters.chips?.project_type ?? []
      if (wantedTypes.length > 0) {
        filteredDrafts = filteredDrafts.filter((d) => wantedTypes.includes(d.data.kind))
      }

      // 2. Date range filter (pickup date)
      if (filters.dateRange) {
        const { fromAd, toAd } = filters.dateRange
        filteredDrafts = filteredDrafts.filter((d) => {
          const pickup = d.data.pickup
          if (!pickup) return true
          if (fromAd && pickup < fromAd) return false
          if (toAd && pickup > toAd) return false
          return true
        })
      }

      // 3. Sub-Rental filter
      if (subOn) {
        filteredDrafts = filteredDrafts.filter((d) =>
          d.data.lines?.some((l) => l.lineType === 'Sub-rental'),
        )
      }

      // 4. Client name resolution for drafts missing clientName
      const missingClientIds = Array.from(
        new Set(
          filteredDrafts
            .filter((d) => !d.data.clientName && (d.data.clientDbId || d.data.selectedClientId))
            .map((d) => d.data.clientDbId || d.data.selectedClientId)
            .filter(Boolean) as string[],
        ),
      )
      if (missingClientIds.length > 0) {
        try {
          const { data: clientsData } = await supabase
            .from('clients')
            .select('id, name')
            .in('id', missingClientIds)
          if (clientsData) {
            const nameMap = new Map(clientsData.map((c: { id: string; name: string }) => [c.id, c.name]))
            for (const d of filteredDrafts) {
              const cid = d.data.clientDbId || d.data.selectedClientId
              const resolvedName = cid ? nameMap.get(cid) : undefined
              if (resolvedName) {
                d.data.clientName = resolvedName
              }
            }
          }
        } catch {
          // Fallback to existing client info
        }
      }

      const totalDrafts = filteredDrafts.length

      // Pagination calculation
      const pageIndex = filters.page?.index ?? 0
      const pageSize = filters.page?.size ?? perPage
      const windowStart = pageIndex * pageSize
      const windowEnd = windowStart + pageSize

      // Case A: Drafts fall within current page window
      if (windowStart < totalDrafts) {
        const pageDrafts = filteredDrafts.slice(windowStart, windowEnd)
        const draftRows = pageDrafts.map(draftToRentalListRow)
        const slotsRemaining = pageSize - draftRows.length

        if (onlyDraft || slotsRemaining <= 0) {
          return { rows: draftRows, total: totalDrafts }
        }

        const res = await listBookings({
          ...dbFilters,
          excludeArchived: true,
          page: undefined,
          range: { from: 0, to: slotsRemaining - 1 },
          withCount: true,
          ...(money ? { withDeposit: true, withTotalAmount: true } : {}),
        })

        const bookingRows = res.rows.map((r) => toRentalListRow(r, businessNowAd()))
        const totalCount = totalDrafts + (res.total ?? bookingRows.length)

        return { rows: [...draftRows, ...bookingRows], total: totalCount }
      }

      // Case B: Current page is beyond drafts
      if (onlyDraft) {
        return { rows: [], total: totalDrafts }
      }

      const bookingOffset = windowStart - totalDrafts
      const res = await listBookings({
        ...dbFilters,
        excludeArchived: true,
        page: undefined,
        range: { from: bookingOffset, to: bookingOffset + pageSize - 1 },
        withCount: true,
        ...(money ? { withDeposit: true, withTotalAmount: true } : {}),
      })

      const bookingRows = res.rows.map((r) => toRentalListRow(r, businessNowAd()))
      const totalCount = totalDrafts + (res.total ?? bookingRows.length)

      return { rows: bookingRows, total: totalCount }
    },
    [query.impossible, money, subOn, perPage],
  )

  /* Server-side paging. `withCount: true` is what makes "Showing X to Y of Z"
     a count of the whole matching set rather than of the page in hand. The
     operator's sort (default pickup_at, set by the toolbar control) rides
     along — `rentalsQuery` does not carry it, so it is merged here. */
  const listFilters: ListFilters = {
    ...f.filters,
    ...query.filters,
    chips: { ...f.filters.chips, ...query.filters.chips, ...(stageChips.includes('Draft') ? { stage: [...(query.filters.chips?.stage ?? []), 'Draft'] } : {}) },
    ...(f.filters.sort ? { sort: f.filters.sort } : {}),
    page: { index: page - 1, size: perPage },
  }
  const list = useList<RentalListRow>(fetchRentals, listFilters, { isFilteredOverride: isFiltered })

  // Shell resets scroll on pathname changes; restore only after the matching
  // list has loaded and its rendered geometry exists. Never restore selections.
  useEffect(() => {
    if (!restoration || restoredScroll.current || list.loading || list.error || (subOn && subPending)) return
    if (restoration.scope !== returnScope || restoration.saved.path !== location.pathname + location.search) {
      restoredScroll.current = true
      return
    }
    const frame = requestAnimationFrame(() => {
      restoredScroll.current = true
      const main = document.getElementById('main-content')
      const local = rentalScrollContainer()
      if (main) main.scrollTop = restoration.saved.scrollTop
      if (local) local.scrollLeft = restoration.saved.scrollLeft
    })
    return () => cancelAnimationFrame(frame)
  }, [restoration, returnScope, location.pathname, location.search, list.loading, list.error, subOn, subPending])

  const availableTags = useMemo(
    () => Array.from(new Set(list.rows.flatMap((r) => r.tags ?? []))),
    [list.rows],
  )

  /*
   * ADOPTIONS item 8 — Status counts in the rail. One HEAD count per stage,
   * true-faceted (other narrowings kept), run only while the drawer is open.
   * No money selected, so Law 6 is untouched. `excludeArchived` mirrors the
   * list path; the Draft pseudo-stage never reaches a probe (STATUS_ORDER only).
   */
  const countStageRows = useCallback(async (filters: ListFilters): Promise<number | null> => {
    if (query.impossible) return 0
    const res = await listBookings({ ...filters, headOnly: true, excludeArchived: true })
    return res.total ?? null
  }, [query.impossible])
  const stageFacet = useFacetCounts(countStageRows, listFilters, 'stage', STATUS_ORDER, filtersOpen)

  const total = list.total
  const pageCount = total === null ? 1 : Math.max(1, Math.ceil(total / perPage))

  /*
   * A stale page past the end of a freshly-narrowed list would ask Postgres for
   * rows that do not exist and render a blank table with a live pager. Every
   * filter control already resets to page 1; this is the net under them.
   *
   * ⚠ `total === null` is not "no rows", it is "the count has not arrived".
   * `pageCount` collapses to 1 while it is null, so without this guard the very
   * first render of `/rentals?page=4` would clamp to page 1 and rewrite the URL
   * before the count could disagree — §18's "refresh keeps where you were"
   * would hold for every filter except the page number. Harmless while `page`
   * started life at 1 in local state; reachable the moment it comes from a URL.
   */
  useEffect(() => {
    if (total === null) return
    if (page > pageCount) setPage(pageCount)
  }, [page, pageCount, total, setPage])

  /*
   * The four KPI counts, four fixed calls in a fixed order — never a loop, so
   * the hook order cannot change between renders. Each asks for a single row
   * (`page` size 1) and reads `total`, so the cost is four counts, not four
   * lists. `isFilteredOverride: false` because a KPI is never "filtered": its
   * set is the card's own definition and no operator input reaches it.
   *
   * NONE of them passes `withDeposit`.
   */
  /*
   * §10 facet counts for the Status accordion — see `StatusFilterGroup`'s
   * header for why the probe travels under `status` rather than `stage`.
   *
   * The base is this page's query with NO Status picks: the strip that
   * `countFacet` performs on a plain group is done here by construction,
   * while the chip's structural `stage` set, the date range and the
   * Sub-Rental `id` set all stay — both as constraints and as the change key
   * that re-fires the counts when any of them moves.
   *
   * NEITHER call passes `withDeposit` (Law 6) — a count carries no money.
   */
  /* `useList` memoises `refetch`; naming it keeps refresh stable while the
     table remains the only default data surface on this list. */
  const { refetch: refetchList } = list
  const { refetch: refreshViewCounts } = viewCounts
  const refreshAll = useCallback(() => {
    refetchList()
    refreshViewCounts()
    void refreshSubRentals()
  }, [refetchList, refreshSubRentals, refreshViewCounts])

  useDomainEvent(EVENT_TYPES.RENTAL_CREATED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_CONFIRMED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_PACKED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_HANDED_OVER, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_PICKED_UP, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_RETURNED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_RESET_COMPLETED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_CLOSED, refreshAll)
  useDomainEvent(EVENT_TYPES.RENTAL_CANCELLED, refreshAll)
  useDomainEvent(EVENT_TYPES.DEPOSIT_SETTLED, refreshAll)

  /*
   * §11.1 — the derived sub-rental answer is applied HERE rather than in
   * `fetchRentals`, because the id set and the page of rows come from two
   * independent requests and either can land first. `useList` holds its fetcher
   * in a ref and re-runs only when the FILTERS change, so a set that arrives
   * after the rows would never reach them if the marking happened at fetch
   * time. `withSubRental` returns the row untouched when the answer has not
   * moved, so this does not churn.
   */
  const rowsWithIntel = useMemo(
    () =>
      list.rows.map((raw) => {
        const r = withSubRental(raw, subIdSet)
        return {
          row: r,
          glance: rentalGlance(r, gctx),
          detail: rentalDetailGroups(r, gctx),
        }
      }),
    [list.rows, subIdSet, gctx],
  )

  /*
   * Premium Workbench v1 — the inspected record is DERIVED from the live page,
   * never from the row object captured at click time. `inspectingRental` stays
   * the user's selection request (so open/close behaves exactly as before), but
   * everything rendered — drawer facts, actions, row highlight — reads
   * `activeRental`, so a filter/page/search change that drops the record
   * clears the inspection instead of showing stale details. Browsing runs no
   * query: previous/next walk `list.rows`, the already-loaded visible page, in
   * rendered order, and disable at its boundaries.
   */
  const activeRental = inspectingRental
    ? list.rows.find((row) => row.id === inspectingRental.id) ?? null
    : null
  const rentalTraversal = useInspectorTraversal({
    rows: list.rows,
    selectedId: activeRental?.id ?? null,
    getId: rentalInspectorId,
    onSelect: setInspectingRental,
  })

  /**
   * §4.1's tablet table is `BR# │ client │ dates │ badge │ [prim]⋮` — four
   * columns, not seven. Items and Return are dropped at that width so the
   * remaining ones stay legible instead of every cell ellipsizing.
   *
   * ⚠ **Deposit is NOT dropped by width.** Money visibility is a ROLE rule
   * (Law 6), and this codebase branches money on width nowhere else; doing it
   * here would quietly invent a second, weaker rule beside the real one. It is
   * still available through the column chooser at every width, gated only on
   * `money`.
   */
  const NARROW_COLUMNS = new Set<OptionalColumn>(['Items', 'Return'])
  const show = (c: OptionalColumn) =>
    !hiddenCols.has(c) && (c !== 'Total Amount' || money) && !(viewport === 'tablet' && NARROW_COLUMNS.has(c))
  const headers: string[] = [
    'Booking ID',
    'Created Date',
    'Client / Project',
    /* Project Type sits beside Client (§10: who + what-for read together).
       Fixed, not optional (§13) — the table scrolls horizontally at narrow
       widths rather than dropping a high-priority column. */
    'Project Type',
    ...(show('Items') ? ['Items'] : []),
    ...(show('Pickup') ? ['Pickup'] : []),
    ...(show('Return') ? ['Return'] : []),
    'Status',
    ...(show('Total Amount') ? ['Total Amount'] : []),
  ]
  const shareSum = headers.reduce((sum, h) => sum + (RENTAL_COLUMN_SHARES[h] ?? 0.1), 0)

  /* `All` is the absence of a quick filter, not a value of one — it drops the
     param rather than writing `?quick=All`, so an unfiltered list has a clean
     URL and the badge does not count a filter that filters nothing. */
  const pickChip = useCallback((c: ChipKey) => {
    f.setExtra('quick', c === 'All' ? undefined : c)
  }, [f])

  /* Both `useFilters` setters reset to page 1 themselves — see the hook's
     `put`. That is why neither of these calls `setPage`. */
  function toggleStatus(s: BookingStatus) {
    f.toggleChip('stage', s)
  }

  function setRange(fromAd: string, toAd: string) {
    f.setDateRange('pickup_at', fromAd || undefined, toAd || undefined)
  }

  const allSelected = list.rows.length > 0 && list.rows.every((r) => selectedIds.has(r.id))
  const someSelected = list.rows.some((r) => selectedIds.has(r.id))

  const toggleSelectAll = useCallback(() => {
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(list.rows.map((r) => r.id)))
    }
  }, [allSelected, list.rows])

  const toggleSelectRow = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleBulkExport = useCallback(() => {
    const rows = selectedIds.size > 0
      ? list.rows.filter((r) => selectedIds.has(r.id))
      : list.rows
    if (rows.length === 0) return

    /* G5 (RULING 2026-10-07): the file carries the columns the table shows — an optional column the
       operator hid is not in the export, and Total Amount is absent for a money-blind role exactly as it is
       on screen. Money is written once, as integer paisa. No deposit stands in for a missing total
       (deposits never touch Rental Total). Every cell goes through the one quoter in lib/csv. */
    const shown = (c: OptionalColumn) => !hiddenCols.has(c) && (c !== 'Total Amount' || money)
    const columns: Array<{ head: string; cell: (r: (typeof rows)[number]) => string | number }> = [
      { head: 'Booking No', cell: (r) => r.bookingNo },
      { head: 'Created Date', cell: (r) => r.createdOn || '' },
      { head: 'Client', cell: (r) => r.client || '' },
      { head: 'Project', cell: (r) => r.project || '' },
      { head: 'Project Type', cell: (r) => r.projectTypeDisplay || '' },
      { head: 'Tags', cell: (r: (typeof rows)[number]) => (r.tags ? r.tags.join('; ') : '') },
      { head: 'Status', cell: (r) => r.status },
      ...(shown('Pickup') ? [{ head: 'Pickup Date', cell: (r: (typeof rows)[number]) => r.pickup?.date || '' }] : []),
      ...(shown('Return') ? [{ head: 'Return Date', cell: (r: (typeof rows)[number]) => r.ret?.date || '' }] : []),
      ...(shown('Items') ? [{ head: 'Items', cell: (r: (typeof rows)[number]) => r.itemCount }] : []),
      ...(shown('Total Amount')
        ? [{ head: 'Total Amount (paisa)', cell: (r: (typeof rows)[number]) => (r.totalAmount != null ? Number(r.totalAmount) : '') }]
        : []),
    ]
    recordExport({
      list: 'rentals',
      module: 'Rentals',
      rowCount: rows.length,
      columns: columns.map((c) => c.head),
      filter: savedViewQuery,
      scope: selectedIds.size > 0 ? 'selected_page_rows' : 'current_page',
    })
    const csv = [columns.map((c) => csvCell(c.head)).join(','), ...rows.map((r) => columns.map((c) => csvCell(c.cell(r))).join(','))].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `rentals_export_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [list.rows, selectedIds, money, hiddenCols, savedViewQuery])

  // Keep the same selected-row callbacks, but in the canonical application
  // header instead of a second fixed bottom toolbar. Standalone previews use
  // the old floating control as a fallback when no workspace shell exists.
  const clearRentalSelection = useCallback(() => setSelectedIds(new Set()), [])
  const headerBulkSelection = useMemo<PageHeaderBulkSelection | null>(() => {
    if (selectedIds.size === 0) return null
    const actions: PageHeaderBulkSelection['actions'] = [
      {
        id: 'export-selected-rentals',
        label: t('rentals.actions.exportCsv', 'Export CSV'),
        icon: 'download',
        onClick: handleBulkExport,
        enabled: !bulkProcessing,
        ...(bulkProcessing ? { disabledReason: 'Another action is in progress' } : {}),
      },
      ...(canOperate ? [{
        id: 'open-fast-return',
        label: 'Fast Return',
        icon: 'return_arrow' as const,
        // Opens the existing lookup modal. This is NOT a batch custody transition.
        onClick: () => setFastReturnOpen(true),
        enabled: !bulkProcessing,
        ...(bulkProcessing ? { disabledReason: 'Another action is in progress' } : {}),
      }] : []),
    ]
    return { count: selectedIds.size, onClear: clearRentalSelection, actions }
  }, [selectedIds.size, handleBulkExport, canOperate, bulkProcessing, clearRentalSelection, t])

  // Bulk Pack & Bulk Handover removed per Steps 2 & 3: packing and handover are
  // physical floor operations requiring equipment resolution and stage gates in
  // PackingWorkspace / HandoverWorkspace, never blind row selection.

  /*
   * The invoice picker behind "Record Payment". Read through `listInvoices`
   * with the `payableInvoices` filter set (Law 2) — Draft + unsettled,
   * non-voided, most-urgent-due first — rather than a direct table read: the
   * named set is the one definition of "what may money be taken against".
   *
   * The fetch's own error state is rendered INSIDE the modal
   * (`invoicesError` + `onRetryInvoices`): before this, a failed read landed
   * as an empty picker that looked like "nothing is owed" (UIUX sweep D6).
   */
  const [availableInvoices, setAvailableInvoices] = useState<
    Array<{
      id: string
      invoiceNo: string | null
      client: string
      amount: string
      status: string
      booking?: string
      /** T3-15 — `invoices.client_id`, for the "how did this client pay last?" default. */
      clientId?: string
      outstandingRupees?: number
    }>
  >([])
  const [availableInvoicesError, setAvailableInvoicesError] = useState<string | null>(null)
  const fetchAvailableInvoices = useCallback(async () => {
    try {
      const { rows } = await listInvoices(payableInvoices())
      setAvailableInvoicesError(null)
      setAvailableInvoices(
        rows.map((inv) => ({
          id: inv.id,
          invoiceNo: inv.invoiceNo,
          client: inv.clientName,
          amount: formatMoney(inv.totalAmount),
          status: inv.status,
          booking: inv.bookingNo,
          // T3-15 — the client whose last payment method the form opens on.
          clientId: inv.clientId,
          // R-39 D1 — feeds the Amount prefill; undefined only if the column
          // never comes back, in which case the field opens empty as before.
          outstandingRupees: toRupees(inv.outstandingAmount),
        })),
      )
    } catch (err: unknown) {
      captureError(err, { where: 'RentalsList.fetchAvailableInvoices' })
      setAvailableInvoices([])
      setAvailableInvoicesError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    if (!paymentModalOpen) return
    void fetchAvailableInvoices()
  }, [paymentModalOpen, fetchAvailableInvoices])

  const [summaryBookingNo, setSummaryBookingNo] = useState<string | null>(null)
  const singleSelectedId = selectedIds.size === 1 ? Array.from(selectedIds)[0] : null
  const selectedHeaderRental = singleSelectedId ? list.rows.find((r) => r.id === singleSelectedId) ?? null : null

  const getTabCount = (viewId: string, stages: readonly string[]): number | null => {
    const fromApi = viewCounts.rows.find((row) => row.id === viewId)?.count
    if (typeof fromApi === 'number' && !Number.isNaN(fromApi)) return fromApi

    // Fallback when viewCounts is loading, errored or unpopulated
    if (viewId === 'All') {
      if (typeof total === 'number') return total
      return list.rows.length
    }
    if (viewId === 'Draft') {
      return list.rows.filter((r) => (r.status as string) === 'Draft').length
    }
    if (viewId === 'Cancelled') {
      return list.rows.filter((r) => r.isCancelled).length
    }
    if (stages.length === 1 && stages[0]) {
      const stageName = stages[0]
      const facetCount = stageFacet.counts[stageName]
      if (typeof facetCount === 'number') return facetCount
      return list.rows.filter((r) => (r.status as string) === stageName).length
    }
    if (stages.length > 1) {
      let sum = 0
      let hasAny = false
      for (const st of stages) {
        const fc = stageFacet.counts[st]
        if (typeof fc === 'number') {
          sum += fc
          hasAny = true
        }
      }
      if (hasAny) return sum
      return list.rows.filter((r) => stages.includes(r.status as string)).length
    }
    return null
  }

  const countedTitle = total === null ? 'Rentals' : `${total} ${total === 1 ? 'Rental' : 'Rentals'} found`

  const activeRentalTab = useMemo(() => {
    if (isRequestsTab) return 'Requests'
    if (chip === 'Cancelled') return 'Cancelled'
    if (stageChips.length === 0 && chip === 'All') return 'All'
    if (statusFilter.size === 3 && statusFilter.has('Quote') && statusFilter.has('Booked') && statusFilter.has('Packed')) {
      return 'Upcoming'
    }
    const match = RENTAL_VIEWS.find((v) => v.stages.length === 1 && v.stages[0] && stageChips.includes(v.stages[0]))
    return match?.id ?? 'All'
  }, [isRequestsTab, chip, stageChips, statusFilter])

  const handleTabChange = useCallback(
    (viewId: string) => {
      if (viewId === 'Requests') {
        setRawParams((prev) => {
          const next = new URLSearchParams(prev)
          next.set('tab', 'requests')
          return next
        })
        return
      }

      setRawParams((prev) => {
        const next = new URLSearchParams(prev)
        if (next.get('tab') === 'requests') {
          next.delete('tab')
        }
        return next
      })

      const viewItem = RENTAL_VIEWS.find((v) => v.id === viewId)
      if (!viewItem) return
      const isAll = viewItem.id === 'All'
      const isCancelledView = viewItem.id === 'Cancelled'
      const isActive =
        isCancelledView
          ? chip === 'Cancelled'
          : isAll
            ? stageChips.length === 0 && chip === 'All'
            : viewItem.id === 'Upcoming'
              ? statusFilter.size === 3 && statusFilter.has('Quote') && statusFilter.has('Booked') && statusFilter.has('Packed')
              : viewItem.stages.length === 1 && viewItem.stages[0] !== undefined && stageChips.length === 1 && stageChips.includes(viewItem.stages[0])

      if (isCancelledView) {
        pickChip(isActive ? 'All' : 'Cancelled')
      } else if (isAll) {
        f.setChipGroup('stage', [])
        if (chip !== 'All') pickChip('All')
      } else if (isActive) {
        f.setChipGroup('stage', [])
      } else {
        f.setChipGroup('stage', [...viewItem.stages])
        if (chip !== 'All') pickChip('All')
      }
    },
    [chip, stageChips, statusFilter, pickChip, f, setRawParams],
  )

  if (isNew) {
    return (
      <Suspense fallback={<LoadingSkeleton type="card" label="Loading new rental…" />}>
        <NewRental
          embedded
          onDone={() => {
            setRawParams((prev) => {
              const next = new URLSearchParams(prev)
              next.delete('action')
              next.delete('tab')
              next.delete('draft')
              return next
            })
            refreshAll()
          }}
        />
        </Suspense>
    )
  }

  return (
    <PageShell className="rentals-v2">
      {workspace && headerBulkSelection && (
        <PageHeader
          title={t('rentals.title', 'Rentals')}
          bulkSelection={headerBulkSelection}
          showAddMenu={false}
        />
      )}
      {/* Search portal into the shell's original fixed-height header */}
      <WorkspaceHeaderSearch>
        {/* RULING 2026-10-19: no minWidth — the header's centre zone is 235px at 768px, and a 280px floor
            pushed the box (and its Ctrl+K hint) 45px over New Rental. It fills its zone up to 360px.
            Revert = `minWidth: 280` back on this div. */}
        <div style={{ width: '100%', minWidth: 0, maxWidth: 360 }}>
          <SearchInput
            value={f.filters.search ?? ''}
            onChange={(val) => f.setSearch(val)}
            onClear={() => f.setSearch('')}
            autoFocusShortcut={true}
            shortcutHint="Ctrl+K"
            aria-label={t('rentals.searchAria', 'Search rentals')}
            placeholder={t('rentals.searchPlaceholder', 'Search rentals…')}
            wrapperStyle={{ width: '100%', minWidth: 0 }}
          />
        </div>
      </WorkspaceHeaderSearch>

      {/* Action portal into the shell's original fixed-height header */}
      {/* Same button family = same shell position on every screen. */}
      <FilterButton
        onClick={() => setFiltersOpen((open) => !open)}
        activeCount={f.activeCount}
        controls="rentals-filters"
        expanded={filtersOpen}
      />
      {viewport === 'phone' && (
        <WorkspaceHeaderPhoneSearchActions>
          <button
            type="button"
            className="rentals-header-mobile-search-btn"
            ref={mobileSearchTrigger}
            onClick={() => setMobileSearchOpen((o) => !o)}
            aria-label="Toggle rentals search"
            aria-expanded={mobileSearchOpen}
          >
            <Icon name="search" size={16} />
          </button>
        </WorkspaceHeaderPhoneSearchActions>
      )}
      <WorkspaceHeaderSecondaryActions>
          {/* Booking operations stays available at all widths. */}
          {selectedHeaderRental && canOperate && (
            <BookingOperationsMenu
              bookingNo={selectedHeaderRental.bookingNo}
              bookingStatus={selectedHeaderRental.status as BookingStatus}
              compact={viewport !== 'desktop'}
            />
          )}


          {/* Data freshness badge: visible only on 1920px+ viewports to protect header width */}
          <span className="rentals-header-data-age">
            <DataAgeBadge
              loadedAt={list.lastFetchedAt}
              onRefresh={refreshAll}
              loading={list.loading}
            />
          </span>

      </WorkspaceHeaderSecondaryActions>
      <WorkspaceHeaderMoreActions>
          <OverflowMenu
            ariaLabel="More rentals actions"
            items={[

              ...(selectedHeaderRental
                ? [
                    {
                      label: `Open #${selectedHeaderRental.bookingNo}`,
                      icon: 'chevron_right' as const,
                      onClick: () => openBookingFromList(`/rentals/${selectedHeaderRental.bookingNo}`),
                    },
                  ]
                : []),
              ...(canOperate
                ? [
                    {
                      label: 'Fast Return',
                      icon: 'refresh' as const,
                      onClick: () => setFastReturnOpen(true),
                    },
                  ]
                : []),
              ...(canRecord
                ? [
                    {
                      label: 'Record Payment',
                      icon: 'card' as const,
                      onClick: () => setPaymentModalOpen(true),
                    },
                  ]
                : []),
              ...(selectedHeaderRental
                ? [
                    {
                      label: `Open Booking (${selectedHeaderRental.bookingNo})`,
                      icon: 'folder' as const,
                      onClick: () => openBookingFromList(`/rentals/${selectedHeaderRental.bookingNo}?view=booking`),
                    },
                    {
                      label: `Open Quote (${selectedHeaderRental.bookingNo})`,
                      icon: 'file' as const,
                      onClick: () => openBookingFromList(`/rentals/${selectedHeaderRental.bookingNo}?view=quote`),
                    },
                    ...(money
                      ? [
                          {
                            label: `Find Invoices (${selectedHeaderRental.bookingNo})`,
                            icon: 'invoice' as const,
                            onClick: () => navigate(rentalInvoicesPath(selectedHeaderRental.bookingNo)),
                          },
                        ]
                      : []),
                    ...(role === 'Owner' || role === 'Admin' || role === 'Manager'
                      ? [
                          {
                            label: `Audit Log (${selectedHeaderRental.bookingNo})`,
                            icon: 'checklist' as const,
                            onClick: () => navigate(rentalAuditLogPath(selectedHeaderRental.id)),
                          },
                        ]
                      : []),
                    ...(canWriteDesk && !selectedHeaderRental.isCancelled && !selectedHeaderRental.isClosed
                      ? [
                          {
                            label: `Cancel Booking (${selectedHeaderRental.bookingNo})`,
                            icon: 'alert_triangle' as const,
                            onClick: () => setCancellingRental(selectedHeaderRental),
                          },
                        ]
                      : []),
                  ]
                : []),
              /* RULING 2026-10-13: "Productions Hub" removed. It pointed at
                 /crew/productions, which has no route (it opened the not-found
                 page), and rulings §1 (12 Aug) keep Productions deleted from
                 Rentals. /rentals/productions still resolves (Law 3). Revert =
                 restore the item with navigate(PRODUCTIONS_HUB_PATH). */
              {
                label: 'Scan Barcode',
                icon: 'barcode' as const,
                onClick: () => setBarcodeModalOpen(true),
              },
              {
                label: 'Refresh',
                icon: 'refresh' as const,
                onClick: refreshAll,
              },
            ]}
          />


      </WorkspaceHeaderMoreActions>
      <WorkspaceHeaderAddActions>
          {canWriteDesk && (
            <Button
              variant="primary"
              size="sm"
              icon="plus"
              aria-label={t('rentals.actions.newRental', 'New Rental')}
              onClick={() => navigate('/rentals/new')}
            >
              {viewport === 'phone' ? t('rentals.actions.newShort', 'New') : t('rentals.actions.newRental', 'New Rental')}
            </Button>
          )}


      </WorkspaceHeaderAddActions>

      {/* Mobile search overlay — drops below the header when toggled, does not expand header */}
      {mobileSearchOpen && (
        <div className="rentals-mobile-search-overlay" role="region" aria-label="Mobile rentals search">
          <SearchInput
            value={f.filters.search ?? ''}
            onChange={(val) => f.setSearch(val)}
            onClear={() => {
              f.setSearch('')
            }}
            aria-label="Search rentals"
            placeholder="Search rentals…"
            wrapperStyle={{ width: '100%' }}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeMobileSearch()
            }}
          />
          <button
            type="button"
            className="rentals-mobile-search-close"
            onClick={closeMobileSearch}
            aria-label="Close search"
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <BooqableRentalFilterDrawer
        id="rentals-filters"
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        resultCount={total}
        activeCount={f.activeCount}
        onClearAll={clearFilters}
        statusFilter={statusFilter}
        onToggleStatus={toggleStatus}
        projectTypeFilter={projectTypeFilter}
        onToggleProjectType={toggleProjectType}
        tagFilter={tagFilter}
        onToggleTag={toggleTag}
        availableTags={availableTags}
        quickFilter={chip}
        onSelectQuickFilter={pickChip}
        dateRange={{ from, to }}
        onChangeDateRange={({ from: nextFrom, to: nextTo }: { from: string; to: string }) => setRange(nextFrom, nextTo)}
        subOn={subOn}
        onToggleSub={() => f.setExtra('sub', subOn ? undefined : 'on')}
        money={money}
        stageCounts={stageFacet.counts}
        onExport={handleBulkExport}
      />

      {/* Zone 1: Sub-Header & Primary Action Bar matching wireframe */}
      <ModuleSubHeader
        counter={
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h1 style={{ margin: 0, fontSize: 'var(--t-h3, 18px)', fontWeight: 700, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
                Rentals
              </h1>
              {/* RULING 2026-10-31: "Management workspace", the description line and the "on set" count are gone — the Out on Set tile right below already shows that count. */}
              <span style={{ color: 'var(--muted)', fontSize: '13px' }}>
                (<strong style={{ color: 'var(--text)' }}>{total ?? list.rows.length}</strong> active bookings)
              </span>
            </div>
          </div>
        }
        loadedAt={list.lastFetchedAt ?? new Date()}
        loading={list.loading}
        onRefresh={refreshAll}
      />

      {/* Zone 2: 3-Card KPI Strip */}
      <ModuleKpiStrip
        items={[
          {
            id: 'out-on-set',
            label: 'Out on Set',
            count: getTabCount('Out', ['On Rent']) ?? 0,
            subtitle: 'Active on production sets',
            icon: 'truck',
            tone: 'success',
            active: stageChips.length === 1 && stageChips.includes('On Rent'),
            onClick: () => {
              f.setChipGroup('stage', ['On Rent'])
              if (chip !== 'All') pickChip('All')
            },
          },
          {
            id: 'prep-packing',
            label: 'Prep & Packing',
            count: getTabCount('Upcoming', ['Quote', 'Booked', 'Packed']) ?? 0,
            subtitle: 'Upcoming & booked kits',
            icon: 'package',
            tone: 'warn',
            active: statusFilter.size === 3 && statusFilter.has('Quote') && statusFilter.has('Booked') && statusFilter.has('Packed'),
            onClick: () => {
              f.setChipGroup('stage', ['Quote', 'Booked', 'Packed'])
              if (chip !== 'All') pickChip('All')
            },
          },
          {
            id: 'overdue-returns',
            label: 'Overdue Returns',
            count: chip === 'Overdue' ? total ?? 0 : getTabCount('Overdue', []) ?? 0,
            subtitle: 'Requires immediate return',
            icon: 'alert_triangle',
            tone: 'danger',
            active: chip === 'Overdue',
            onClick: () => pickChip(chip === 'Overdue' ? 'All' : 'Overdue'),
          },
        ]}
      />

      {/* Zone 3: Unified Filter & Tab Bar */}
      <ModuleFilterBar
        tabs={[
          ...RENTAL_VIEWS.map((viewItem) => ({
            id: viewItem.id,
            label: viewItem.label,
            icon: viewItem.icon as IconName,
            count: getTabCount(viewItem.id, viewItem.stages),
          })),
          {
            id: 'Requests',
            label: 'Online Requests',
            icon: 'mail' as IconName,
            count: pendingRequestsCount,
          },
        ]}
        activeTab={activeRentalTab}
        onTabChange={handleTabChange}
        dropdownFilters={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            {/* RULING 2026-10-19: the filter toggle is the header's (RULING 2026-10-15). This second
                FilterButton also defaulted to `inHeader`, so two toggles landed in the header slot and
                sat on the "Rentals" title at 768px. Revert = restore the FilterButton here. */}
            {tabular && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 'var(--t-meta)', color: 'var(--text2)', fontWeight: 600 }}>
                Sort
                <select
                  aria-label="Sort rentals"
                  value={`${f.filters.sort?.column ?? 'pickup_at'}:${f.filters.sort?.ascending === false ? 'desc' : 'asc'}`}
                  onChange={(e) => {
                    const [column, dir] = e.target.value.split(':')
                    if (column) f.setSort(column, dir !== 'desc')
                  }}
                  style={{
                    minHeight: 44,
                    padding: '0 8px',
                    borderRadius: 'var(--r-btn)',
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--text)',
                    fontSize: 'var(--t-meta)',
                    fontWeight: 600,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  <option value="pickup_at:asc">Pickup date</option>
                  <option value="clients(name):asc">Client</option>
                  <option value="stage:asc">Status</option>
                  <option value="project_type:asc">Project Type A → Z</option>
                  <option value="project_type:desc">Project Type Z → A</option>
                </select>
              </label>
            )}
            <SegmentedControl
              size="sm"
              ariaLabel="List view"
              options={[
                ...(tabular ? [{ id: 'Table' as const, label: 'Table', icon: 'checklist' as const }] : []),
                { id: 'Cards' as const, label: 'Cards', icon: 'queues' as const },
                { id: 'Timeline' as const, label: 'Timeline', icon: 'calendar' as const },
              ]}
              value={!tabular && view === 'Table' ? 'Cards' : view}
              onChange={(next) => setView(next as 'Table' | 'Cards' | 'Timeline')}
            />
          </span>
        }
      />

      {/* Row 2: Sub-Rental & Quick Chips on left, Results Count & Saved Views on right */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 'var(--sp-sm)',
          minHeight: 38,
          padding: '2px 0 4px 0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-sm)', flexWrap: 'wrap' }}>
          {isFiltered && <ActiveFilterChips filters={f.chips} onClearAll={clearFilters} />}
          {chip !== 'All' && (
            <button
              type="button"
              onClick={() => pickChip('All')}
              aria-pressed={true}
              style={stageChipStyle(true)}
              title={`Quick filter: ${chip}`}
            >
              <TouchTarget axis="y" />
              <Icon
                name={chip === 'Overdue' ? 'alert_triangle' : 'queues'}
                size={13}
                style={{ color: 'var(--nav-active-accent)' }}
              />
              {chip}
            </button>
          )}
          {subIds === null && !subPending ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                disabled
                aria-label="Sub-Rental — unavailable"
                title={SUB_RENTAL_UNANSWERED}
                style={{ ...stageChipStyle(false), opacity: 0.5, cursor: 'not-allowed' }}
              >
                <TouchTarget axis="y" />
                <Icon
                  name="external_link"
                  size={13}
                  style={{ color: 'var(--muted)' }}
                />
                Sub-Rental
              </button>
              <button
                type="button"
                aria-label="Retry loading sub-rentals"
                title="Retry loading sub-rentals"
                onClick={() => void refreshSubRentals()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '4px 6px',
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--border)',
                  background: 'var(--card2)',
                  color: 'var(--text)',
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                <Icon name="refresh" size={12} />
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => f.setExtra('sub', subOn ? undefined : 'on')}
              aria-pressed={subOn}
              title={SUB_RENTAL_NOTE}
              style={stageChipStyle(subOn)}
            >
              <TouchTarget axis="y" />
              <Icon
                name="external_link"
                size={13}
                style={{ color: subOn ? 'var(--nav-active-accent)' : STATUS.ext.fg }}
              />
              Sub-Rental
            </button>
          )}
        </div>

        {total !== null && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', marginLeft: 'auto' }}>
            <span style={{ fontSize: 'var(--t-meta)', color: 'var(--text2)', fontWeight: 600 }}>
              {countedTitle}
            </span>
            <SavedViewsMenu
              listKey="rentals"
              legacyStorageKey={savedViewStorageKey}
              canPublish={canPublishTeamViews(user?.role ?? 'Client')}
              userId={user?.id ?? null}
              currentQuery={savedViewQuery}
              currentHiddenColumns={[...hiddenCols]}
              onApply={applySavedView}
            />
          </div>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)', minWidth: 0, flex: 1 }}>
        <div style={{ background: 'var(--card)', borderRadius: 'var(--r-card)', border: '1.5px solid var(--border)', overflow: 'hidden' }}>
            <PageBody
              loading={isRequestsTab ? false : (list.loading || (subOn && subPending))}
              error={isRequestsTab ? null : (subOn && !subPending && subIds === null ? SUB_RENTAL_UNANSWERED : list.error)}
              onRetry={refreshAll}
              hasRows={isRequestsTab ? true : list.rows.length > 0}
              empty={isRequestsTab ? false : (list.isEmpty || query.impossible)}
              emptyIsFiltered={isRequestsTab ? false : list.isFiltered}
              noun="rentals"
              skeleton="table"
              skeletonRows={6}
              emptyTitle={
                f.filters.search
                  ? f.activeCount > 1
                    ? `No rentals matching "${f.filters.search}" with active filters`
                    : `No rentals matching "${f.filters.search}"`
                  : isFiltered
                    ? 'No rentals match these filters'
                    : 'No rentals yet'
              }
              emptyMessage={
                f.filters.search && f.activeCount > 1
                  ? 'Try clearing the search query to keep your active filters, or clear all filters.'
                  : f.filters.search
                    ? 'Try searching for a different booking number, client, or project.'
                    : isFiltered
                      ? 'Try adjusting or clearing your active filters.'
                      : 'Get started by creating your first rental.'
              }
              clearLabel={
                f.filters.search ? 'Clear search' : 'Clear filters'
              }
              onClearFilters={
                f.filters.search ? () => f.setSearch('') : clearFilters
              }
              {...(f.filters.search && f.activeCount > 1
                ? {
                    secondaryClearLabel: 'Clear all filters',
                    onSecondaryClearFilters: clearFilters,
                  }
                : {})}
              {...(isFiltered && f.chips.length > 0
                ? {
                    emptyExtra: (
                      <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                        <ActiveFilterChips filters={f.chips} onClearAll={clearFilters} />
                      </div>
                    ),
                  }
                : {})}
              /* From main's 32c4d29: the unfiltered empty list offers its one
                 next step. Gated like `rental.create` so a role that cannot
                 create is not offered a page that refuses it. */
              {...(!isFiltered && canWriteDesk
                ? { emptyActionLabel: t('rentals.actions.newRental', 'New Rental'), onEmptyAction: () => navigate('/rentals/new') }
                : {})}
            >
              {isRequestsTab ? (
                <div style={{ padding: 'var(--sp-md)' }}>
                  <OnlineRequestsQueue />
                </div>
              ) : (
                <>
                  {view === 'Timeline' && (
                    <RentalTimeline rows={rowsWithIntel.map(({ row }) => row)} returnLinkProps={rentalLinkProps} />
                  )}

              {view !== 'Timeline' && ((view === 'Cards' && tabular) || !tabular) && (
                <div
                  style={
                    view === 'Cards' && tabular
                      ? {
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
                          gap: 'var(--sp-md)',
                          padding: 'var(--sp-md)',
                        }
                      : { display: 'flex', flexDirection: 'column' }
                  }
                >
                  {rowsWithIntel.map(({ row: r, glance, detail }) => (
                    <div
                      key={r.id}
                      className={
                        view === 'Cards' && tabular
                          ? `rentals-card-item ${selectedIds.has(r.id) ? 'is-selected' : ''} ${r.isOverdue ? 'is-overdue' : ''}`
                          : undefined
                      }
                      style={
                        view === 'Cards' && tabular
                          ? {
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: 'var(--sp-sm)',
                              padding: 'var(--sp-md)',
                              background: 'var(--card)',
                              border: '1.5px solid var(--border)',
                              borderRadius: 'var(--r-card)',
                              boxShadow: 'var(--shadow-card)',
                              ...externalRowStyle(r.isExternal),
                            }
                          : {
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 'var(--sp-sm)',
                              padding: '13px 14px',
                              borderBottom: '1.5px solid var(--border)',
                              // §4.1 — "gold outline row = external gear". Fires
                              // only on a real `true`; `null` is "not answered" and
                              // leaves the row unmarked (§11.1, Law 11).
                              ...externalRowStyle(r.isExternal),
                            }
                      }
                    >
                      <span className="rental-card-status">
                        <IntelCard
                          glance={glance}
                          detail={detail}
                          detailTitle={r.bookingNo}
                          detailSubtitle={`${r.client} · ${r.status}`}
                          entityType="rental"
                          entityId={r.id}
                          context="rental-list"
                          gateContext={gctx}
                          actionContext={user ? { userId: user.id, role: user.role } : null}
                        >
                          <Link
                            data-intel-identifier
                            to={(r.status as string) === 'Draft' ? `/rentals?action=new&draft=${r.id}` : `/rentals/${r.bookingNo}`} {...rentalLinkProps(r)}
                            className="identifier module-table__code-badge"
                            style={{ fontSize: 'var(--t-meta)', fontWeight: 700, textDecoration: 'none' }}
                          >
                            {(r.status as string) === 'Draft' ? r.bookingNo : formatBookingNo(r.bookingNo)}
                          </Link>
                        </IntelCard>
                        {/* §8 step 2 — the stage block belongs to <Badge>, not
                            to this row. It was `--r-badge` (999, which §3.3
                            reserves for numeric count badges) at weight 600,
                            reading `STATUS[r.statusKey]` off the token wall
                            directly. Handing <Badge> the `status` lets it
                            resolve the §4 hue, the word and the glyph together,
                            so Law 11 can no longer be half-satisfied by a call
                            site forgetting one of the three. */}
                        <Badge status={r.status} size="sm" />
                        {r.isOverdue && <Tag text="Overdue" status="danger" />}
                        {r.isCancelled && <Tag text="Cancelled" status="danger" />}
                        {/* Law 11 — the gold outline never travels alone. */}
                        {r.isExternal === true && <ExternalGearMark />}
                      </span>

                      <span className="rental-card-client">
                        <Avatar row={r} />
                        <span className="rental-card-client-name">
                          <ClientIntelFromId clientId={r.clientId} name={r.client} context="rental-list" gateContext={gctx} actionContext={user ? { userId: user.id, role: user.role } : null}>
                            <span style={{ display: 'block', fontSize: 'var(--t-ui)', fontWeight: 700, color: 'var(--text)' }}>{r.client}</span>
                          </ClientIntelFromId>
                          <span style={{ display: 'block', fontSize: 'var(--t-meta)', color: 'var(--text2)', marginTop: 1 }}>
                            {r.project ?? '—'}
                          </span>
                          {/* Spec §15 — type directly under client/project name. */}
                          <span style={{ display: 'block', fontSize: 'var(--t-meta)', color: 'var(--muted)', marginTop: 1 }}>
                            {r.projectTypeDisplay}
                          </span>
                        </span>
                        {/* §8.3 — omitted, never shown blank. `totalAmount` is
                            null when the query did not ask, which is the
                            money-blind case. */}
                        {show('Total Amount') && (
                          <span className="rental-card-amount">
                            <span className="figure" style={{ display: 'block', fontSize: 'var(--t-meta)', fontWeight: 700, color: 'var(--text)' }}>
                              {typeof r.totalAmount === 'number' ? formatMoney(r.totalAmount) : '—'}
                            </span>
                            <span style={{ display: 'block', fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
                              Total Amount
                            </span>
                          </span>
                        )}
                      </span>

                      <div className="rental-card-dates" role="group" aria-label="Rental schedule">
                        <div className="rental-card-date">
                          <span><Icon name="calendar" size={12} /> Pickup</span>
                          <strong className="figure">{r.pickup.date} {r.pickup.time}</strong>
                        </div>
                        {r.ret.date && (
                          <div className="rental-card-date">
                            <span><Icon name="return_arrow" size={12} /> Return</span>
                            <strong className="figure">{r.ret.date} {r.ret.time}</strong>
                          </div>
                        )}
                      </div>
                      <div className="rental-card-meta">
                        <span><Icon name="box" size={12} /> <span className="figure">{r.itemCount}</span> item{r.itemCount === 1 ? '' : 's'}</span>
                        <span>Created <span className="figure">{formatCreatedDate(r.createdOn)}</span></span>
                      </div>

                      {/* §7: "one primary button each" on a phone card row. */}
                      <span className="rental-card-actions">
                        <Link
                          to={(r.status as string) === 'Draft' ? `/rentals?action=new&draft=${r.id}` : `/rentals/${r.bookingNo}`} {...rentalLinkProps(r)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 6,
                            minHeight: 44,
                            height: 44,
                            flex: 1,
                            borderRadius: 'var(--r-btn, 8px)',
                            border: '1.5px solid var(--border)',
                            background: 'var(--card2)',
                            color: 'var(--text)',
                            fontSize: 'var(--t-ui)',
                            fontWeight: 600,
                            textDecoration: 'none',
                            transition: 'all var(--dur-fast) var(--ease)',
                          }}
                        >
                          <Icon name="external_link" size={14} />
                          {(r.status as string) === 'Draft' ? 'Edit Draft' : 'Open Booking'}
                        </Link>
                        <span style={{ flexShrink: 0 }}>
                          <RowOperations row={r} onCancel={canWriteDesk ? setCancellingRental : undefined} onInspect={setInspectingRental} showDraftAction={false} returnLinkProps={rentalLinkProps} />
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {view === 'Table' && tabular && (
                /*
                  §4.1, last line of the desktop box:
                  "← action column stays visible; table scrolls horizontally"

                  That is a real requirement, not decoration — the row's `⋮`
                  is the only way to reach an operation from the list, and a
                  1040px-wide table on a 900px tablet scrolls it off the
                  right edge exactly when the floor needs it.

                  `position: sticky` on the last cell of each row pins it to
                  the scroller's right edge. Two details make it work rather
                  than merely apply:
                    - the cell needs its OWN opaque background, or the
                      columns sliding underneath show through it;
                    - `borderCollapse: collapse` drops a sticky cell's own
                      border in several engines, so the divider is a
                      `boxShadow` instead.
                  `minWidth` narrows at tablet because two columns are
                  dropped there (see `NARROW_COLUMNS`).
                */
                <DataTableShell ariaLabel="Rentals" data-table-scroll style={{ overflowX: 'auto' }}>
                  <table
                    className="data-table operations-table"
                    aria-label="Rentals"
                    style={{
                      width: '100%',
                      tableLayout: viewport === 'desktop' ? 'fixed' : 'auto',
                      borderCollapse: 'collapse',
                      minWidth: viewport === 'tablet' ? 720 : 0,
                    }}
                  >
                    {viewport === 'desktop' && <colgroup>
                      <col style={{ width: 44 }} />
                      {/* The shares split what the two fixed columns leave, so a hidden
                          column's width goes to the others instead of padding the
                          checkbox and ⋮ columns. (Chrome ignores calc(% − px) on <col>.) */}
                      {headers.map((h) => (
                        <col key={h} style={{ width: `${(DATA_COLS_PCT * (RENTAL_COLUMN_SHARES[h] ?? 0.1)) / shareSum}%` }} />
                      ))}
                      <col style={{ width: ACTION_COL_W }} />
                    </colgroup>}
                    <thead>
                      <tr style={{ background: 'var(--th-bg)' }}>
                        <th style={{ ...th, width: 44, paddingLeft: 12 }}>
                          <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={allSelected}
                              ref={(el) => {
                                if (el) el.indeterminate = !allSelected && someSelected
                              }}
                              onChange={toggleSelectAll}
                              aria-label="Select all bookings on this page"
                              className="h-4 w-4 rounded border-white/20 bg-slate-900/80 checked:bg-blue-600 cursor-pointer"
                              style={{ width: 16, height: 16, accentColor: 'var(--primary)', cursor: 'pointer' }}
                            />
                          </label>
                        </th>
                        {headers.map((h) => (
                          <th
                            key={h}
                            style={{
                              ...th,
                              whiteSpace: 'nowrap',
                              ...(h === 'Project Type' ? { minWidth: 120 } : {}),
                              ...(h === 'Pickup' || h === 'Return' ? { minWidth: 140 } : {}),
                            }}
                            className="whitespace-nowrap"
                          >
                            {h === 'Booking ID' ? (
                              <span title="Booking ID">
                                <span className="sr-only">Booking </span>ID
                              </span>
                            ) : h === 'Created Date' ? (
                              <span title="Created Date">
                                Created<span className="sr-only"> Date</span>
                              </span>
                            ) : (
                              h
                            )}
                          </th>
                        ))}
                        <th style={stickyTh}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {/* The column is named for assistive tech; on screen the ⋮ in each row says it. */}
                            <span className="sr-only">Actions</span>
                            <ColumnMenu
                              columns={optionalColumns}
                              hidden={hiddenCols}
                              toggle={(c) =>
                                setHiddenCols((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(c)) next.delete(c)
                                  else next.add(c)
                                  return next
                                })
                              }
                            />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rowsWithIntel.map(({ row: r, glance, detail }) => (
                        <tr
                          key={r.id}
                          className="data-table-row press"
                          style={{
                            borderBottom: '1px solid var(--border)',
                            background: activeRental?.id === r.id ? 'var(--active-row)' : selectedIds.has(r.id) ? 'var(--hover-card)' : undefined,
                            boxShadow: activeRental?.id === r.id ? 'inset 3px 0 0 var(--primary)' : undefined,
                            cursor: 'pointer',
                            ...externalRowStyle(r.isExternal),
                          }}
                          onClick={(e) => {
                            const target = e.target as HTMLElement
                            if (target.closest('input, button, a, [role="button"], [data-intel-identifier]')) return
                            setInspectingRental(r)
                          }}
                        >
                          <td style={{ ...rowTd, width: 44, paddingLeft: 12 }}>
                            <label className="data-table-selection-hit">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(r.id)}
                                onChange={() => toggleSelectRow(r.id)}
                                aria-label={`Select booking ${r.bookingNo}`}
                                className="h-4 w-4 rounded border-white/20 bg-slate-900/80 checked:bg-blue-600 cursor-pointer"
                                style={{ width: 16, height: 16, accentColor: 'var(--primary)', cursor: 'pointer' }}
                              />
                            </label>
                          </td>
                          <td style={rowTd}>
                            <IntelCard
                              glance={glance}
                              detail={detail}
                              detailTitle={r.bookingNo}
                              detailSubtitle={`${r.client} · ${r.status}`}
                              entityType="rental"
                              entityId={r.id}
                              context="rental-list"
                              gateContext={gctx}
                              actionContext={user ? { userId: user.id, role: user.role } : null}
                            >
                              {/* Booking Detail exists, so this is a real link. */}
                              <Link
                                data-intel-identifier
                                to={(r.status as string) === 'Draft' ? `/rentals?action=new&draft=${r.id}` : `/rentals/${r.bookingNo}`} {...rentalLinkProps(r)}
                                className="identifier module-table__code-badge"
                                style={{
                                  fontSize: 'var(--t-meta)',
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                }}
                              >
                                {(r.status as string) === 'Draft' ? r.bookingNo : formatBookingNo(r.bookingNo)}
                              </Link>
                              {/* RULING 2026-10-15: lateness is named once per row — the Status
                                  cell's "N days late", with the amber Return date showing where —
                                  not again as a tag here. */}
                              {(r.isCancelled || r.isExternal === true) && (
                                <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                  {r.isCancelled && <Tag text="Cancelled" status="danger" />}
                                  {/* Law 11 — outline + icon + label, never
                                      the gold on its own. */}
                                  {r.isExternal === true && <ExternalGearMark />}
                                </div>
                              )}
                              {r.tags && r.tags.length > 0 && (
                                <div style={{ marginTop: 4, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                  {r.tags.map((tag) => (
                                    <button
                                      key={tag}
                                      type="button"
                                      onClick={(e) => {
                                        e.preventDefault()
                                        e.stopPropagation()
                                        toggleTag(tag)
                                      }}
                                      title={`Filter by tag: ${tag}`}
                                      aria-label={`Filter by tag: ${tag}`}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '1px 6px',
                                        fontSize: '11px',
                                        fontWeight: 600,
                                        borderRadius: 'var(--r-full, 9999px)',
                                        border: tagFilter.has(tag) ? '1px solid var(--primary)' : '1px solid var(--border)',
                                        background: tagFilter.has(tag) ? 'var(--active-row)' : 'var(--card-bg, rgba(255, 255, 255, 0.05))',
                                        color: tagFilter.has(tag) ? 'var(--primary)' : 'var(--text2)',
                                        cursor: 'pointer',
                                      }}
                                    >
                                      #{tag}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </IntelCard>
                          </td>

                          <td style={rowTd}>
                            <span
                              className="figure"
                              title={r.createdOn}
                              style={{
                                fontSize: 'var(--t-meta)',
                                color: 'var(--text)',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatCreatedDate(r.createdOn)}
                            </span>
                          </td>

                          <td style={rowTd}>
                            {/* RULING 2026-10-15 & Smart Compact: client + project are balanced.
                                In compact mode, both share one single line with ellipsis + tooltip. */}
                            <div
                              className="flex items-center gap-2"
                              style={{ display: 'flex', alignItems: 'center', gap: isCompact ? 8 : 12 }}
                            >
                              <Avatar row={r} size={isCompact ? 'compact' : 'normal'} />
                              <div
                                className="flex flex-col leading-tight min-w-0"
                                style={{ display: 'flex', flexDirection: 'column', minWidth: 0, lineHeight: 1.2, gap: isCompact ? 1 : 2 }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                                  <ClientIntelFromId clientId={r.clientId} name={r.client} context="rental-list" gateContext={gctx} actionContext={user ? { userId: user.id, role: user.role } : null}>
                                    <Link
                                      to={`/clients/${r.clientId}`}
                                      title={r.client}
                                      style={{
                                        ...(isCompact ? oneLine : twoLines),
                                        lineHeight: 1.2,
                                        fontWeight: 700,
                                        color: 'var(--text)',
                                        textDecoration: 'none',
                                      }}
                                    >
                                      {r.client}
                                    </Link>
                                  </ClientIntelFromId>
                                  {isCompact && r.project && r.project !== '—' && (
                                    <span
                                      title={r.project}
                                      style={{
                                        ...oneLine,
                                        lineHeight: 1.2,
                                        color: 'var(--text2)',
                                        fontSize: 'var(--t-meta)',
                                        fontWeight: 400,
                                      }}
                                    >
                                      · {r.project}
                                    </span>
                                  )}
                                </div>
                                {!isCompact && r.project && r.project !== '—' && (
                                  <span
                                    title={r.project}
                                    style={{
                                      ...oneLine,
                                      lineHeight: 1.2,
                                      color: 'var(--text2)',
                                      fontSize: 'var(--t-meta)',
                                    }}
                                  >
                                    {r.project}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td style={{ ...rowTd, minWidth: 130 }}>
                            {/* Project Type — neutral muted text (§11), never
                                stronger than a status pill (§3). Constrained
                                width with ellipsis + native tooltip (§12). */}
                            <span
                              title={r.projectTypeDisplay}
                              className="whitespace-nowrap min-w-[130px]"
                              style={{
                                display: 'inline-block',
                                fontSize: 'var(--t-meta)',
                                fontWeight: 500,
                                color: 'var(--text2)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                minWidth: 130,
                                maxWidth: 220,
                              }}
                            >
                              {r.projectTypeDisplay}
                            </span>
                          </td>

                          {show('Items') && (
                            <td style={rowTd}>
                              <span style={{ ...oneLine, color: 'var(--text)' }}>
                                {/* Units across live lines — `sum(qty)`, not
                                    a count of rows. */}
                                <span className="figure">{r.itemCount}</span> item{r.itemCount === 1 ? '' : 's'}
                              </span>
                            </td>
                          )}

                          {(['Pickup', 'Return'] as const)
                            .filter((c) => show(c))
                            .map((c) => {
                              const m = c === 'Pickup' ? r.pickup : r.ret
                              const isOverdueReturn = c === 'Return' && r.isOverdue
                              return (
                                <td key={c} style={rowTd}>
                                  {isOverdueReturn ? (
                                    <span
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 4,
                                        padding: '2px 8px',
                                        borderRadius: 'var(--r-badge)',
                                        /* §21 — no literal palette: chip-amber is the canonical
                                           soft caution pair, themed in both light and dark.
                                           `--amber-text` was never defined, so the pill
                                           silently fell back to light-mode #b45309. */
                                        background: 'var(--chip-amber-bg)',
                                        border: '1px solid color-mix(in srgb, var(--chip-amber-fg) 40%, transparent)',
                                        color: 'var(--chip-amber-fg)',
                                        fontWeight: 700,
                                        fontSize: 'var(--t-meta)',
                                      }}
                                      title="Overdue return"
                                      aria-label={`Overdue return: ${m.date}`}
                                    >
                                      <Icon name="timer" size={12} style={{ color: 'var(--chip-amber-fg)' }} />
                                      <BsAdDate date={m.ad} tone="booking" showTime />
                                    </span>
                                  ) : (
                                    /* §3 / Law 7 — AD rendering belongs to lib/bs.ts, in
                                       Kathmandu. RULING 2026-10-15: the time rides beside the AD
                                       date when the column has room; no per-line icons in data
                                       cells. */
                                    <BsAdDate date={m.ad} tone="booking" showTime />
                                  )}
                                  {/* RULING 2026-10-15: the pickup/return location is not printed in
                                      the list row; it stays on the booking hover card
                                      (rentalDetailGroups) and Booking Detail. Revert = render
                                      r.pickupLocation / r.returnLocation here as one muted line. */}
                                </td>
                              )
                            })}

                          <td style={rowTd}>
                            {/* The table's copy of the same block — see the card
                                row above. Two hand-rolled chips in one file is
                                how they came to differ by 2px and a radius. */}
                            <Badge status={r.status} size="sm" />
                            {/* The stage is one of Foundation's six; the only
                                note that survives is the one `overdue()`
                                defines. "Preparing" / "Ready for pickup" /
                                "Awaiting inspection" restated the pill. */}
                            {r.statusNote && (
                              <span
                                className="whitespace-nowrap text-[11px]"
                                title={r.statusNote}
                                style={{
                                  display: 'inline-block',
                                  marginTop: 4,
                                  fontSize: 11,
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  maxWidth: 130,
                                  color:
                                    (r.status as string) === 'Draft' || r.status === 'Quote' || r.statusNote.toLowerCase().includes('expired')
                                      ? 'var(--chip-amber-fg, #d97706)'
                                      : (r.status as string) === 'On Rent' || r.isOverdue
                                        ? 'var(--danger-text)'
                                        : 'var(--chip-amber-fg, #d97706)',
                                }}
                              >
                                {r.statusNote}
                              </span>
                            )}
                            {/* RULING 2026-10-15: the four-dot progress track under the pill
                                was aria-hidden decoration restating the pill; removed. */}
                          </td>

                          {/* §8.3 — the cell is omitted, not emptied. */}
                          {show('Total Amount') && (
                            <td style={rowTd}>
                              {typeof r.totalAmount === 'number' ? (
                                <span
                                  className="figure money"
                                  style={{
                                    display: 'block',
                                    fontSize: 'var(--t-meta)',
                                    fontWeight: 700,
                                    color: 'var(--text)',
                                  }}
                                >
                                  {formatMoney(r.totalAmount)}
                                </span>
                              ) : (
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '1px 6px',
                                    borderRadius: 'var(--r-xs, 4px)',
                                    background: 'var(--card2)',
                                    border: '1px solid var(--border)',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    color: 'var(--muted)',
                                  }}
                                  title={r.status === 'Quote' ? 'Quote estimate pending / TBD' : 'Amount unbilled / TBD'}
                                >
                                  TBD
                                </span>
                              )}
                            </td>
                          )}

                          {/* §4.1 — stays visible while the table scrolls. */}
                          <td style={stickyRowTd}>
                            <RowOperations row={r} onCancel={canWriteDesk ? setCancellingRental : undefined} onInspect={setInspectingRental} compact={isCompact} returnLinkProps={rentalLinkProps} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </DataTableShell>
              )}
                </>
              )}
            </PageBody>

            {/* The pager reports the SERVER's count, not the array's length.
                Rendered only once rows have arrived — "Showing 0 rentals"
                over a skeleton is a claim, not a placeholder. */}
            {!isRequestsTab && list.rows.length > 0 && total !== null && (
              <div style={{ padding: 'var(--sp-md)', borderTop: '1px solid var(--border)' }}>
                <Pagination
                  page={page}
                  total={total}
                  pageSize={perPage}
                  pageSizeOptions={ROWS_PER_PAGE}
                  onPageChange={setPage}
                  onPageSizeChange={setPerPage}
                />
              </div>
            )}
          </div>
      </div>

      <ContextDrawer
        id="rental-quick-view"
        docked
        open={activeRental !== null}
        onClose={() => setInspectingRental(null)}
        title={activeRental?.bookingNo ?? 'Rental'}
        subtitle={activeRental ? `${activeRental.client}${activeRental.project ? ` · ${activeRental.project}` : ''}` : undefined}
        status={activeRental ? <Badge status={activeRental.status} size="sm" /> : undefined}
        navigation={
          <InspectorNavigator
            active={activeRental !== null}
            position={rentalTraversal.position}
            index={rentalTraversal.index}
            total={rentalTraversal.total}
            canPrevious={rentalTraversal.canPrevious}
            canNext={rentalTraversal.canNext}
            onPrevious={rentalTraversal.previous}
            onNext={rentalTraversal.next}
          />
        }
        actions={activeRental ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <BookingOperationsMenu bookingNo={activeRental.bookingNo} bookingStatus={activeRental.status} unavailable={activeRental.isCancelled ? 'Cancelled rentals cannot run operations.' : null} />
            <Button
              variant="primary"
              onClick={() => {
                setInspectingRental(null)
                openBookingFromList(`/rentals/${activeRental.bookingNo}`)
              }}
            >
              Open rental →
            </Button>
          </div>
        ) : undefined}
      >
        {activeRental && (
          <div style={{ display: 'grid', gap: 'var(--space-4, 16px)' }}>
            {/* Title / Project Heading matching wireframe */}
            <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
                {activeRental.project && activeRental.project !== '—' ? activeRental.project : activeRental.client}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                <span className="font-mono font-bold" style={{ fontSize: '13px', color: 'var(--text2)' }}>
                  {activeRental.bookingNo}
                </span>
                <span style={{ color: 'var(--muted)' }}>·</span>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>
                  {activeRental.status}
                </span>
              </div>
            </div>

            {/* Status notice card matching wireframe */}
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 'var(--r-btn, 6px)',
                background: activeRental.status === 'Packed'
                  ? 'color-mix(in srgb, var(--primary) 12%, var(--card))'
                  : activeRental.status === 'On Rent'
                  ? 'color-mix(in srgb, var(--warn) 12%, var(--card))'
                  : 'var(--surface-2)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '13px',
                fontWeight: 600,
                color: activeRental.status === 'Packed'
                  ? 'var(--primary-text)'
                  : activeRental.status === 'On Rent'
                  ? 'var(--warn-text)'
                  : 'var(--text)',
              }}
            >
              <Icon
                name={activeRental.status === 'Packed' ? 'package' : activeRental.status === 'On Rent' ? 'truck' : 'info'}
                size={16}
              />
              <span>
                {activeRental.status === 'Packed'
                  ? 'Pending handover'
                  : activeRental.status === 'On Rent'
                  ? 'Currently active on production set'
                  : activeRental.status === 'Booked'
                  ? 'Confirmed booking — prep needed'
                  : activeRental.status === 'Returned'
                  ? 'Gear returned — inspection complete'
                  : `${activeRental.status} stage`}
              </span>
            </div>

            <InspectorFacts title="Schedule" facts={[
              { key: 'pickup', label: 'Pickup', value: `${activeRental.pickup.date} · ${activeRental.pickup.time}`, mono: true },
              { key: 'return', label: 'Return', value: `${activeRental.ret.date} · ${activeRental.ret.time}`, mono: true },
              { key: 'items', label: 'Items', value: `${activeRental.itemCount} item${activeRental.itemCount === 1 ? '' : 's'}`, strong: true },
            ]} />

            <InspectorFacts title="Client" facts={[
              { key: 'client', label: 'Client', value: activeRental.client, strong: true },
              ...(activeRental.shootLocation ? [{ key: 'shoot-location', label: 'Shoot location', value: activeRental.shootLocation }] : []),
              { key: 'pickup-location', label: 'Pickup location', value: activeRental.pickupLocation ?? 'Lalitpur Warehouse' },
            ]} />

            {/* Law 6 — the money fact is constructed AND mounted only when the
                role gate allows it; never hidden with CSS. */}
            {money && (
              <InspectorFacts title="Total Amount" facts={[
                { key: 'total', label: 'Total', value: typeof activeRental.totalAmount === 'number' ? formatMoney(activeRental.totalAmount) : '—', strong: true, mono: true, wide: true },
              ]} />
            )}
          </div>
        )}
      </ContextDrawer>

      {cancellingRental && (
        <CancelRentalModal
          isOpen={Boolean(cancellingRental)}
          onClose={() => setCancellingRental(null)}
          bookingId={cancellingRental.id}
          bookingNo={cancellingRental.bookingNo}
          stage={cancellingRental.status}
          onSuccess={() => {
            setCancellingRental(null)
            void list.refetch()
          }}
        />
      )}

      {!workspace && <FloatingBulkActionBar
        selectedCount={selectedIds.size}
        totalCount={list.rows.length}
        onClearSelection={() => setSelectedIds(new Set())}
        noun="rentals"
        actions={[
          {
            id: 'bulk-export',
            label: 'Export CSV',
            title: 'Export selected rows on this page, using the visible columns',
            icon: 'download',
            onClick: handleBulkExport,
            disabled: bulkProcessing,
          },
          ...(canOperate
            ? [
                {
                  id: 'bulk-return',
                  label: 'Fast Return',
                  icon: 'return_arrow' as const,
                  onClick: () => setFastReturnOpen(true),
                  disabled: bulkProcessing,
                },
              ]
            : []),
        ]}
      />}

      <FastReturnModal
        isOpen={fastReturnOpen}
        onClose={() => setFastReturnOpen(false)}
        onSuccess={() => {
          refreshAll()
        }}
      />

      <BarcodeLookupModal
        isOpen={barcodeModalOpen}
        onClose={() => setBarcodeModalOpen(false)}
      />

      {canRecord && (
        <RecordPaymentModal
          isOpen={paymentModalOpen}
          onClose={() => setPaymentModalOpen(false)}
          /* RULING 2026-10-14: with exactly one rental selected, its own payable invoice is the
             default; otherwise nothing is preselected (see `defaultInvoiceId`). */
          initialInvoiceId={
            (selectedHeaderRental && availableInvoices.find((inv) => inv.booking === selectedHeaderRental.bookingNo)?.id) || ''
          }
          invoices={availableInvoices}
          invoicesError={availableInvoicesError}
          onRetryInvoices={() => void fetchAvailableInvoices()}
          onSuccess={() => {
            setPaymentModalOpen(false)
            refreshAll()
            showSuccessToast('Payment Recorded', 'Payment recorded successfully')
          }}
        />
      )}

      <RentalSummaryModal
        isOpen={Boolean(summaryBookingNo)}
        onClose={() => setSummaryBookingNo(null)}
        bookingNo={summaryBookingNo ?? ''}
      />

      <CounterSaleModal
        isOpen={isCounterSale}
        onClose={() => {
          const p = new URLSearchParams(rawParams)
          p.delete('action')
          setRawParams(p)
        }}
        onSuccess={() => {
          refreshAll()
          const p = new URLSearchParams(rawParams)
          p.delete('action')
          setRawParams(p)
        }}
      />

    </PageShell>
  )
}
// RULINGS-2026-10-07: reserve action space so Amount remains visible with
// expanded navigation.
// RULING 2026-10-15: shares sized to what each cell holds at 1280px with the
// sidebar open (BS date ≈ 95px, money ≈ 85px), and the action column is the ⋮
// it holds (ACTION_COL_W) rather than 146px of empty space.
const RENTAL_COLUMN_SHARES: Record<string, number> = {
  'Booking ID': 0.075, ID: 0.075,
  'Created Date': 0.08, Created: 0.08,
  'Client / Project': 0.17,
  'Project Type': 0.10,
  Items: 0.065,
  Pickup: 0.135,
  Return: 0.135,
  Status: 0.11,
  'Total Amount': 0.11,
}

// 60 − 16px padding = the 44px Law 15 target of the row ⋮.
const ACTION_COL_W = 60

// ≈ 100% − (44 + ACTION_COL_W)px on the narrowest desktop table (975px at 1280
// with the sidebar open); wider tables spread the small remainder.
const DATA_COLS_PCT = 89

/** One line, ellipsized; pair it with a `title` carrying the full text. */
const oneLine = {
  display: 'block',
  fontSize: 'var(--t-meta)',
  whiteSpace: 'nowrap' as const,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
}

/** At most two lines (client names), ellipsized; pair it with a `title`. */
const twoLines = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical' as const,
  WebkitLineClamp: 2,
  fontSize: 'var(--t-meta)',
  overflow: 'hidden',
  overflowWrap: 'anywhere' as const,
}

const th = {
  textAlign: 'left' as const,
  padding: '9px 8px',
  fontSize: 'var(--t-meta)',
  fontWeight: 600,
  color: 'var(--text2)',
  whiteSpace: 'nowrap' as const,
  borderBottom: '1.5px solid var(--border)',
}

/*
 * `height` on a `<td>` behaves as a MINIMUM, so this is the §7.3 row floor
 * ("rows >= 56px") stated with the token rather than reached by padding
 * arithmetic; the 12px horizontal padding is untouched. `stickyTd` below
 * spreads this object, so the pinned action column inherits the same floor —
 * which is the column that matters, because it is the one holding the row
 * action.
 *
 * That action is `RowOperations`, and its trigger is a bare 26px button with no
 * inflated target — under Law 15's 44 today. Growing it is the obvious next
 * change and it is deliberately not made here, because it is only safe once the
 * row can hold it: a 44px target inside the old 11 + 17 + 11 = 39px row would
 * have overhung ~2.5px at each edge, neighbouring rows would have overlapped by
 * ~5px, and an absolutely positioned target wins the hit test with the LATER row
 * in the DOM taking the tap. The menu behind that trigger routes into Packing,
 * Handover, Return & Inspection and Reset, so a boundary tap would open the
 * wrong booking's menu and walk the wrong booking onto the floor. The floor
 * comes first; `components/ui/TouchTarget.tsx` records the same ordering on the
 * floor workspaces.
 *
 * `th`/`stickyTh` keep their own height. The header row carries no row action
 * and does not owe 56. Its sticky cell does hold a control — `ColumnMenu`'s
 * 24px trigger — and that CONTROL owes its own 44px target; that is a debt on
 * the button, not a reason to inflate the header.
 */
const td = {
  height: 'var(--row-min-h)',
  padding: '6px 8px',
  fontSize: 'var(--t-meta)',
  // RULING 2026-10-15: dense data rows read at 1.35, not the 1.5 body leading.
  lineHeight: 1.35,
  color: 'var(--text)',
  verticalAlign: 'middle' as const,
  whiteSpace: 'normal' as const,
}

/**
 * The action column, pinned to the right edge of the horizontal scroller —
 * §4.1's "action column stays visible; table scrolls horizontally".
 *
 * Each cell carries its own opaque background because a sticky cell floats over
 * the columns sliding beneath it; without one they read straight through. The
 * divider is a `boxShadow` rather than a `borderLeft` because
 * `borderCollapse: collapse` drops a sticky cell's own border in several
 * engines, and `zIndex` keeps the pinned cell above the scrolled ones without
 * competing with `RowOperations`' own menu (`zIndex: 30`).
 */
const stickyTh = {
  ...th,
  /* RULING 2026-10-15 (zoom audit): 12px on the right, because "Choose columns" is a 24px
     button with a 44px touch inset that reaches 10px past it. At 8px the inset overhung the
     scroller by 2px and gave every width a 2px horizontal scrollbar. */
  paddingRight: 12,
  width: ACTION_COL_W,
  minWidth: ACTION_COL_W,
  textAlign: 'right' as const,
  position: 'sticky' as const,
  right: 0,
  zIndex: 2,
  background: 'var(--th-bg)',
  boxShadow: 'inset 1.5px 0 0 var(--border)',
}

const stickyTd = {
  ...td,
  width: ACTION_COL_W,
  minWidth: ACTION_COL_W,
  textAlign: 'right' as const,
  position: 'sticky' as const,
  right: 0,
  zIndex: 1,
  background: 'var(--card)',
  boxShadow: 'inset 1.5px 0 0 var(--border)',
}

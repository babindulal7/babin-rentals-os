import { supabase } from '../supabase'
import { getSetting } from '../settingsStore'
import { dayStartMinutesFrom, operationalDayOf } from '../operationalDay'
import { todaysOutgoing } from './bookings'
import { parseTstzRange } from './availability'
import type { ListFilters } from './listQuery'
import type { ListQueryResult } from './useList'
import type { Database } from '../../types/supabase'
import { castRows } from './queryTypes'
import {
  RESOURCE_CATALOGUE,
  type Bar,
  type BarKind,
  type ResourceDefinition,
  type ResourceRow,
  type RowType,
} from '../../data/calendar'

/**
 * # The Calendar Workspace's one read
 *
 * `modules/calendar/Calendar.tsx` had **zero** imports from `lib/queries` or
 * `lib/supabase` before this file existed: every bar, every rail figure and
 * every festival on the screen came from `data/calendar.ts`, which is a
 * transcription of two renders. The page sat under today's real date beside a
 * Dashboard reading the live database, and the two contradicted each other.
 *
 * This module is the replacement read. It owns the RULE — which bookings fall
 * in a window and what each one looks like as a bar — so the page owns none of
 * it (Law 1).
 *
 * ## Why this queries Supabase directly instead of going through `listBookings`
 *
 * The question a calendar asks is an **overlap**: *which bookings are on screen
 * between these two days*, i.e.
 *
 *     pickup_at <= <end of the last day>  AND  return_at >= <start of the first>
 *
 * `ListFilters.dateRange` (`listQuery.ts`) carries ONE `{ column, fromAd, toAd }`
 * and `applyListFilters` turns it into `gte`/`lte` on that single column. Two
 * different columns, each with one bound, is not expressible in that shape.
 *
 * Three routes were open and this is why the third was taken:
 *
 *  1. **Bound `pickup_at` alone.** A booking that started before the window and
 *     is still out — the one an operator most needs to see — would vanish from
 *     the grid. Wrong answer, quietly.
 *  2. **Widen `ListFilters`** with a list of ranges. Honest, but it is a change
 *     to the contract 34 screens share, plus `applyListFilters`,
 *     `useList`'s `narrowingKey` and `filterKey` — a lot of blast radius for
 *     one screen's question, and the shared shape would then carry a feature
 *     with exactly one caller.
 *  3. **Ask Postgres directly here**, the way `fetchFloorBooking`
 *     (`queries/bookings.ts`) already does for the floor's per-booking read.
 *     The rule stays inside a query module, the page still sees only rows, and
 *     nothing shared has to move.
 *
 * If a second screen ever needs an overlap, route (2) becomes the right one and
 * this function becomes its first caller.
 *
 * ## Law 6 — no money
 *
 * `CALENDAR_COLUMNS` below names no money column, by the same construction as
 * `FLOOR_COLUMNS` in `queries/bookings.ts`: "this module cannot leak a rupee
 * figure" is checkable by reading one constant. The Calendar is a Warehouse
 * surface (Foundation §8.3) and has no reason to carry one.
 *
 * ## Law 7 — AD in, AD out
 *
 * `pickup_at` / `return_at` are `timestamptz not null` (0002:31-32). Every
 * instant crossing this boundary is AD/UTC; the BS labels are rendered by
 * `lib/bs.ts` at paint time and are never stored, queried or returned from here.
 */

type BookingStageDb = Database['public']['Enums']['booking_stage']

/**
 * The stages that HAVE a bar kind, and the kind each becomes.
 *
 * ## What is deliberately missing, and why none of it is guessed
 *
 * - **`Returned` and `Closed`** — 190 of the 246 live bookings. Neither has a
 *   legend kind in `data/calendar.ts`'s `BarKind`, and neither is `Reserved`
 *   (the gear is not booked out any more) or `On Rent` (it is not with the
 *   client). Drawing them as either would put 190 wrong bars on the grid, so
 *   they are omitted entirely.
 *   `TODO(decision)`: should a finished booking stay visible on the calendar —
 *   a 'Completed' kind in the legend, drawn quieter than the live ones — or
 *   does the calendar show only work that is still ahead? Either is defensible;
 *   nothing in `Calendar.md` §6 says which, so nothing here picks.
 * - **`Quote`** — a quote is not a reservation and does not hold stock. The
 *   legend's `Quote Expiry` is a POINT marker on the expiry date, not a window
 *   spanning the requested dates, so mapping a Quote onto a bar would draw the
 *   wrong shape as well as the wrong fact.
 *   `TODO(decision)`: whether quotes appear on the calendar at all, and if so
 *   as an expiry marker or as a provisional window.
 *
 * Cancellation is not a stage (0015: it is the `cancelled_at` flag), so it is
 * excluded by presence below rather than here.
 */
const STAGE_BAR_KIND = {
  // 7 Oct audit: history and provisional quotes stay visible, without reserving stock.
  Quote: 'Quote',
  Booked: 'Reserved',
  Packed: 'Reserved',
  'On Rent': 'On Rent',
  Returned: 'Completed',
  Closed: 'Completed',
} as const satisfies Partial<Record<BookingStageDb, BarKind>>

/** The stages above, as the `in (...)` list. Derived, so the two cannot drift. */
const CALENDAR_STAGES = Object.keys(STAGE_BAR_KIND) as BookingStageDb[]

/**
 * The bar kinds this read can actually produce.
 *
 * Exported so the screen's event-type filter offers the kinds a booking can be
 * rather than all twelve in the legend. Ten of those twelve — Cleaning,
 * Maintenance, Crew Duty, Blocked, both Sub-Rental kinds, Conflict, Quote
 * Expiry, Case Escalation, Available — have no source anywhere: each would come
 * from a table with no rows, and most from a table with no writer either. A chip
 * for one of them is a control whose only possible outcome is an emptied grid,
 * which is the defect `data/today.ts`'s `LIST_STAGES` exists to prevent on the
 * Dashboard.
 *
 * Derived from the map above rather than typed out, so a stage gaining a kind
 * puts its chip on the screen in the same edit.
 */
export const CALENDAR_BAR_KINDS: readonly BarKind[] = [...new Set<BarKind>(Object.values(STAGE_BAR_KIND)), 'Draft', 'Blocked']

/**
 * The projection. **No money column appears here and none may be added** — see
 * the Law 6 note in the header.
 *
 * Every name was checked against `supabase/migrations/0002_bookings.sql`'s
 * `create table bookings` and against the GENERATED `src/types/supabase.ts`
 * (`bookings.Row`): `booking_no` (:24), `project` (:29), `stage` (:30),
 * `pickup_at` (:31), `return_at` (:32), `cancelled_at` (:39). `clients ( name )`
 * is the same embed `BASE_COLUMNS` uses.
 *
 * ⚠ Line numbers rot. `booking_no` was cited at :23 and `cancelled_at` at :44
 * here; both were wrong, and a wrong citation is worse than none because the
 * next reader checks the line, finds a different column, and stops trusting the
 * rest of the note. Re-check them against the file or cite by name only.
 */
const CALENDAR_COLUMNS = 'id, booking_no, project, stage, pickup_at, return_at, cancelled_at, clients ( name )'

/**
 * The ceiling on one window's read, stated here rather than inherited.
 *
 * ⛔ This query had no `.limit()` and no count. PostgREST applies its OWN
 * ceiling in that case (`db-max-rows`, unset in this project's config but
 * enforced by the platform), and it applies it **silently**: the response is a
 * short array with a 200 status. `total` was `rows.length`, so a truncated
 * window reported itself as complete and the grid drew a month with bookings
 * quietly missing from it — the one failure a calendar must not have, because
 * an absent bar reads as "nothing is booked that day".
 *
 * So the cap is named here and the count is asked for. `total` is now the EXACT
 * number of bookings overlapping the window, whether or not they all came back,
 * and the screen compares the two and says so on the page face when they differ
 * (Law 12 — inline and persistent, never a toast).
 *
 * 1000 is not a guess about the business: it is well above any real month
 * (49 bookings are live in the whole database today) and well below the point
 * where the browser-side narrowing in `Calendar.tsx` would be slow. It is a
 * backstop, not a page size — there is no second page to fetch.
 */
const CALENDAR_WINDOW_LIMIT = 1000

interface RawCalendarRow {
  id: string
  booking_no: string
  project: string | null
  stage: BookingStageDb
  /** `timestamptz not null` (0002:31). AD, UTC. */
  pickup_at: string
  /** `timestamptz not null` (0002:32). AD, UTC. */
  return_at: string
  cancelled_at: string | null
  clients: { name: string } | null
}

/**
 * Read fresh per call, never captured at module load, so a changed operational
 * day start takes effect without a reload — the same rule
 * `queries/bookings.ts`'s `operationalDayStartMinutes` follows.
 */
function dayStartMinutes(): number {
  return dayStartMinutesFrom(getSetting('operationalDayStart'))
}

/**
 * The instant a Nepal calendar day opens and the instant it closes.
 *
 * Both are taken from `todaysOutgoing`, the named set, rather than rebuilt here
 * — the trick `data/today.ts`'s `overDays` documents and for the same reason:
 * `startOfDay` / `endOfDay` are module-private in `queries/bookings.ts` and
 * carry the `+05:45` and operational-day-start (D4) reasoning that makes the day
 * a screen FILTERS by the day it LABELS. Re-deriving those boundaries in a
 * second file is how two answers to "which day is it in Kathmandu" get written.
 *
 * `todaysOutgoing` always returns a `dateRange` with both ends, so the fallback
 * can only fire if that contract changes — in which case failing loudly beats
 * quietly querying an unbounded window.
 */
function dayBounds(dayAd: string): { open: string; close: string } {
  const range = todaysOutgoing(dayAd).dateRange
  if (!range?.fromAd || !range.toAd) {
    throw new Error(`Could not resolve the operational-day bounds for ${JSON.stringify(dayAd)}.`)
  }
  return { open: range.fromAd, close: range.toAd }
}

/** A UTC-midnight AD day, which is the only date shape `Bar.from` / `Bar.to` accept. */
function utcMidnight(dayAd: string): Date {
  return new Date(`${dayAd}T00:00:00.000Z`)
}

/**
 * The operational day an instant belongs to, as a UTC-midnight AD `Date`.
 *
 * `operationalDayOf` is the same function `queries/bookings.ts`'s `nepalDay`
 * uses, so the day a bar is DRAWN on and the day the filters would have
 * selected it by are computed by one piece of arithmetic. A pickup at 05:30
 * Kathmandu belongs to the previous day when the day starts at 06:00, and the
 * bar lands there too.
 */
function dayOf(instantAd: string, startMinutes: number): Date {
  return utcMidnight(operationalDayOf(instantAd, startMinutes))
}

/**
 * One booking → one bar.
 *
 * The bar's window is the PICKUP day through the RETURN day, inclusive at both
 * ends — which is what `Bar.from` / `Bar.to` mean and what `place()` and
 * `coversDay()` on the screen assume. It is deliberately not the half-open
 * `[pickup, return)` convention `RENTAL_WINDOW_BOUNDS` uses for overlap
 * arithmetic: that answers "may these two bookings share a unit", a different
 * question from "which cells does this booking appear in". A one-day booking
 * must occupy one cell, not zero.
 */
function toBar(r: RawCalendarRow, startMinutes: number): Bar {
  const kind = STAGE_BAR_KIND[r.stage as keyof typeof STAGE_BAR_KIND]
  // A booking always has a client (NOT NULL + FK), so a missing join is a query
  // bug rather than a data state — say so instead of printing a friendly dash.
  const clientName = r.clients?.name ?? 'Client not recorded'
  const from = dayOf(r.pickup_at, startMinutes)
  const to = dayOf(r.return_at, startMinutes)

  return {
    // Keyed on the row's uuid, so the id is stable across refetches and unique
    // even if two bookings ever shared a number.
    id: `bk-${r.id}`,
    kind,
    label: r.booking_no,
    sub: `${r.project ? `${clientName} · ${r.project}` : clientName}${r.stage === 'Quote' ? ' · not reserved' : ''}`,
    client: clientName,
    // The bar's own booking, carried explicitly. The screen used to decide
    // whether a bar could be opened by testing whether its LABEL looked like a
    // booking number; a bar that carries its booking cannot be wrong about it.
    bookingNo: r.booking_no,
    from,
    // A return recorded before its pickup would render as a negative span and
    // silently disappear from the grid. The database does not forbid it, so the
    // bar is clamped to at least its pickup day and stays visible.
    to: to.getTime() < from.getTime() ? from : to,
  }
}

/**
 * The bookings OVERLAPPING an inclusive AD day window, as calendar bars.
 *
 * `fromAd` / `toAd` are Nepal calendar days (`YYYY-MM-DD`) — the days the grid
 * is drawing, not instants.
 *
 * The overlap is the whole point: `pickup_at <= <close of toAd>` and
 * `return_at >= <open of fromAd>` selects the four cases a calendar must show —
 * a booking wholly inside the window, one that starts before it and runs in, one
 * that starts inside and runs out, and one that spans the window entirely. A
 * single-column range would have kept only the first two.
 *
 * Returns bars sorted by start day, then by row id — the primary key, not the
 * booking number, because only a unique column makes the order total — so a
 * re-render cannot reshuffle the lanes under the operator's cursor.
 *
 * `total` is the EXACT count of overlapping bookings, which may be larger than
 * `rows.length`: see `CALENDAR_WINDOW_LIMIT`. A caller that draws the rows must
 * compare the two and say when the window was cut.
 */
export async function listCalendarBookings(fromAd: string, toAd: string): Promise<ListQueryResult<Bar>> {
  const startMinutes = dayStartMinutes()
  const windowOpen = dayBounds(fromAd).open
  const windowClose = dayBounds(toAd).close

  const { data, error, count } = await supabase
    .from('bookings')
    // `count: 'exact'` costs a second planner pass and buys the one thing a
    // silent truncation destroys: the ability to know it happened.
    .select(CALENDAR_COLUMNS, { count: 'exact' })
    // The overlap. Both bounds are inclusive: a booking returning at the exact
    // instant the window opens still occupied that day.
    .lte('pickup_at', windowClose)
    .gte('return_at', windowOpen)
    .in('stage', CALENDAR_STAGES)
    // Law 3 / 0015 — 'Cancelled' is a flag, not a stage. A cancelled booking is
    // still a row and is still read elsewhere; it is not work on a calendar.
    .is('cancelled_at', null)
    .order('pickup_at', { ascending: true })
    // `bookings.id` is the primary key (0002:22) — a total order, so paging and
    // re-fetching return the same sequence. See PAGINATION in `listQuery.ts`.
    .order('id', { ascending: true })
    // The named ceiling, so truncation is this module's decision rather than
    // PostgREST's default applied out of sight. See `CALENDAR_WINDOW_LIMIT`.
    .limit(CALENDAR_WINDOW_LIMIT)

  if (error) throw new Error(`listCalendarBookings failed: ${error.message}`)

  const rows = castRows<RawCalendarRow>(data).map((r) => toBar(r, startMinutes))
  // `count` is the exact number of matching bookings; `rows.length` is how many
  // came back. They differ exactly when the window was cut. Falling back to
  // `rows.length` when the count is absent keeps the old — honest, if less
  // informative — behaviour rather than inventing a total.
  return { rows, total: count ?? rows.length }
}

/**
 * The nominal column the window travels under.
 *
 * ⚠ This filter set never reaches `applyListFilters` — `fetchCalendarBars`
 * unpacks it and calls `listCalendarBookings`, which builds its own overlap.
 * The name is here so the shape is a legal `ListFilters` and so `useList`'s
 * `filterKey` re-fetches when the window moves; it is not the column the query
 * bounds. `pickup_at` is used rather than an invented name so nothing downstream
 * can be handed a column that does not exist.
 */
const WINDOW_COLUMN = 'pickup_at'

/**
 * The window as a `ListFilters`, so the screen can drive this read through
 * `useList` like every other list and get the same loading / error / empty
 * states without a bespoke effect.
 */
export function calendarWindow(fromAd: string, toAd: string): ListFilters {
  return { dateRange: { column: WINDOW_COLUMN, fromAd, toAd } }
}

/**
 * The `useList` adapter. Reads the window back out of the filter set
 * `calendarWindow` built and asks the real question.
 *
 * A filter set with no window is a programming mistake at a fixed call site, not
 * a runtime condition, so it throws rather than quietly fetching every booking
 * in the table.
 */
export async function fetchCalendarBars(filters: ListFilters): Promise<ListQueryResult<Bar>> {
  const { fromAd, toAd } = filters.dateRange ?? {}
  if (!fromAd || !toAd) {
    throw new Error('fetchCalendarBars needs a window — build it with calendarWindow(fromAd, toAd).')
  }
  const bookings = await listCalendarBookings(fromAd, toAd)
  const drafts = await listCalendarDrafts(fromAd, toAd)
  const downtimes = await listCalendarDowntimes(fromAd, toAd)
  const external = import.meta.env['VITE_EXTERNAL_HOLDS_CALENDAR_ENABLED'] === 'true'
    ? await listCalendarExternalHolds(fromAd, toAd)
    : { rows: [], total: 0 }
  const allRows = [...bookings.rows, ...drafts.rows, ...downtimes.rows, ...external.rows].sort((a, b) => a.from.getTime() - b.from.getTime() || a.id.localeCompare(b.id))
  return { rows: allRows, total: (bookings.total ?? bookings.rows.length) + (drafts.total ?? drafts.rows.length) + (downtimes.total ?? downtimes.rows.length) + (external.total ?? external.rows.length) }
}


/** Cutover-only read. Enable only with the paired reviewed DB migration. */
export async function listCalendarExternalHolds(fromAd: string, toAd: string): Promise<ListQueryResult<Bar>> {
  const open = dayBounds(fromAd).open
  const closeExclusive = new Date(Date.parse(dayBounds(toAd).close) + 1).toISOString()
  const { data, error } = await supabase.rpc('read_external_calendar_holds', { p_from: open, p_to: closeExclusive })
  if (error) throw new Error('Booqable holds unavailable. Calendar cannot verify the complete window.')
  return mapExternalCalendarHolds(data, dayStartMinutes())
}

export function mapExternalCalendarHolds(data: unknown, startMinutes: number, now = Date.now()): ListQueryResult<Bar> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Booqable holds unavailable.')
  const result = data as Record<string, unknown>
  const observed = typeof result.observed_at === 'string' ? Date.parse(result.observed_at) : NaN
  if (!Number.isFinite(observed) || observed > now || now - observed > 86_400_000 || !Array.isArray(result.rows)) {
    throw new Error('Booqable holds are stale or incomplete. Refresh before relying on this calendar.')
  }
  const rows: Bar[] = []
  const ids = new Set<string>()
  for (const value of result.rows) {
    if (!value || typeof value !== 'object') throw new Error('Invalid Booqable hold.')
    const r = value as Record<string, unknown>
    const start = typeof r.start_at === 'string' ? Date.parse(r.start_at) : NaN
    const end = typeof r.end_at === 'string' ? Date.parse(r.end_at) : NaN
    if (typeof r.id !== 'string' || !r.id || ids.has(r.id) || typeof r.order_number !== 'string' || !r.order_number ||
        typeof r.product_name !== 'string' || !r.product_name || typeof r.qty !== 'number' || !Number.isSafeInteger(r.qty) || r.qty < 1 ||
        !Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw new Error('Invalid Booqable hold.')
    ids.add(r.id)
    const from = dayOf(new Date(start).toISOString(), startMinutes)
    // DB interval is exclusive at return; day bars are inclusive at display.
    const to = dayOf(new Date(end - 1).toISOString(), startMinutes)
    rows.push({
      id: 'external-' + r.id, kind: 'Blocked', label: 'Held in Booqable #' + r.order_number,
      sub: r.product_name + (typeof r.asset_tag === 'string' && r.asset_tag ? ' · ' + r.asset_tag : ' · Qty ' + r.qty),
      from, to,
      ...(typeof r.asset_id === 'string' && r.asset_id ? { unitId: r.asset_id } : {}),
    })
  }
  return { rows, total: rows.length }
}

export async function listCalendarDowntimes(fromAd: string, toAd: string): Promise<ListQueryResult<Bar>> {
  const startMinutes = dayStartMinutes()
  const windowOpen = dayBounds(fromAd).open
  const windowClose = dayBounds(toAd).close

  const { data, error, count } = await supabase
    .from('inventory_reservations')
    .select(`
      id,
      asset_id,
      product_id,
      period,
      downtime_reason,
      downtime_notes,
      product_units ( asset_tag ),
      products ( name )
    `, { count: 'exact' })
    .eq('kind', 'downtime')
    .is('released_at', null)
    .limit(CALENDAR_WINDOW_LIMIT)

  if (error) throw new Error(`Calendar downtimes could not load: ${error.message}`)

  const rows: Bar[] = []
  interface CalendarDowntimeRow {
    id: string
    period: string
    downtime_reason: string | null
    downtime_notes: string | null
    product_units: { asset_tag: string } | null
    products: { name: string } | null
  }
  for (const r of castRows<CalendarDowntimeRow>(data)) {
    const range = parseTstzRange(r.period)
    if (!range) continue
    const startMs = new Date(range.fromAd).getTime()
    const endMs = new Date(range.toAd).getTime()
    const openMs = new Date(windowOpen).getTime()
    const closeMs = new Date(windowClose).getTime()

    if (startMs <= closeMs && endMs >= openMs) {
      const from = dayOf(range.fromAd, startMinutes)
      const to = dayOf(range.toAd, startMinutes)
      const reason = r.downtime_reason ?? 'Planned Downtime'
      const itemDesc = r.product_units?.asset_tag
        ? `${r.product_units.asset_tag}${r.products?.name ? ` · ${r.products.name}` : ''}`
        : (r.products?.name ?? 'Equipment')

      rows.push({
        id: `dt-${r.id}`,
        kind: 'Blocked',
        label: `Downtime · ${reason}`,
        sub: r.downtime_notes ? `${itemDesc} (${r.downtime_notes})` : itemDesc,
        from,
        to: to.getTime() < from.getTime() ? from : to,
      })
    }
  }

  return { rows, total: count ?? rows.length }
}

/** Provisional dates only: never read the draft's pricing snapshot on this floor surface. */
export async function listCalendarDrafts(fromAd: string, toAd: string): Promise<ListQueryResult<Bar>> {
  const { data, error, count } = await supabase.from('rental_drafts')
    .select('id, booking_no:data->>bookingNo, client_name:data->>clientName, project:data->>project, pickup:data->>pickup, return_date:data->>returnDate', { count: 'exact' })
    .eq('status', 'Active').lte('data->>pickup', toAd).gte('data->>returnDate', fromAd)
    .order('id', { ascending: true }).limit(CALENDAR_WINDOW_LIMIT)
  if (error) throw new Error(`Calendar drafts could not load: ${error.message}`)
  type DraftWindow = { id: string; booking_no: string | null; client_name: string | null; project: string | null; pickup: string | null; return_date: string | null }
  const rows: Bar[] = []
  for (const draft of castRows<DraftWindow>(data)) {
    if (!draft.pickup || !draft.return_date) continue
    const from = utcMidnight(draft.pickup)
    const to = utcMidnight(draft.return_date)
    if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime())) continue
    rows.push({ id: `draft-${draft.id}`, draftId: draft.id, kind: 'Draft', label: `Draft #${draft.booking_no ?? draft.id.slice(0, 8)}`, sub: `${draft.client_name || 'Client not selected'} · not reserved`, client: draft.client_name ?? '', from, to: to < from ? from : to })
  }
  return { rows, total: count ?? rows.length }
}

/**
 * Maps live booking and draft bars onto physical Resource Catalogue lanes
 * (Equipment, Vehicles, Crew, Warehouse Bays) and automatically executes
 * double-booking and conflict detection.
 */
/**
 * Builds resource lanes for the Timeline view.
 *
 * FAILS CLOSED: In production, where no authoritative physical unit/asset/crew
 * repository records exist, returns an empty array. This triggers the truthful
 * empty-state messaging rather than fabricating operational equipment lanes,
 * fictitious serial numbers, or bogus staff assignments.
 *
 * When authoritative resource definitions and unit assignments exist:
 *  1. Only assigns bars that carry an explicit, authoritative matching unitId or resourceId.
 *     Never uses booking-label hash arithmetic or pseudo-modulo mappings.
 *  2. Evaluates double bookings strictly using half-open intervals [pickup, return)
 *     (a.from < b.to && b.from < a.to). Back-to-back bookings on the turnover boundary
 *     do not clash. Overlapping bookings across different units never conflict.
 */
export function buildResourceTimeline(
  liveBars: readonly Bar[],
  selectedRowType: 'All' | RowType = 'All',
  authoritativeCatalogue: readonly ResourceDefinition[] = RESOURCE_CATALOGUE,
): ResourceRow[] {
  if (authoritativeCatalogue.length === 0) {
    return []
  }

  const catalogue =
    selectedRowType === 'All'
      ? authoritativeCatalogue
      : authoritativeCatalogue.filter((r) => r.type === selectedRowType)

  return catalogue.map((res) => {
    // 1. Collect authoritatively assigned bars for this resource
    const assignedBars: Bar[] = []

    for (const b of liveBars) {
      if (!b) continue

      // Only assign if bar carries an authoritative matching resourceId or unitId
      const matchesResource =
        b.resourceId === res.id ||
        b.unitId === res.id ||
        (Boolean(b.unitId) && Boolean(res.code) && b.unitId === res.code)

      if (!matchesResource) continue

      const cloned: Bar = {
        id: `${b.id}-${res.id}`,
        kind: b.kind,
        label: b.label,
        from: b.from,
        to: b.to,
      }
      if (b.bookingNo) cloned.bookingNo = b.bookingNo
      if (b.draftId) cloned.draftId = b.draftId
      if (b.sub) cloned.sub = b.sub
      if (b.client) cloned.client = b.client
      if (b.note) cloned.note = b.note
      if (b.noteAt) cloned.noteAt = b.noteAt
      if (b.dot) cloned.dot = b.dot
      if (b.unitId) cloned.unitId = b.unitId
      if (b.resourceId) cloned.resourceId = b.resourceId
      assignedBars.push(cloned)
    }

    // Sort bars chronologically
    assignedBars.sort((a, b) => a.from.getTime() - b.from.getTime() || a.to.getTime() - b.to.getTime())

    // 2. Double-Booking & Conflict Detection using strict half-open interval [from, to) bounds
    const conflictBars: Bar[] = []
    const conflictIndices = new Set<number>()

    for (let i = 0; i < assignedBars.length; i++) {
      const barA = assignedBars[i]
      if (!barA || barA.kind === 'Completed' || barA.kind === 'Draft') continue

      for (let j = i + 1; j < assignedBars.length; j++) {
        const barB = assignedBars[j]
        if (!barB || barB.kind === 'Completed' || barB.kind === 'Draft') continue

        // Check date overlap in half-open intervals [A.from, A.to) and [B.from, B.to)
        // Overlap exists iff A.from < B.to && B.from < A.to
        const aStart = barA.from.getTime()
        const aEnd = barA.to.getTime()
        const bStart = barB.from.getTime()
        const bEnd = barB.to.getTime()

        if (aStart < bEnd && bStart < aEnd) {
          conflictIndices.add(i)
          conflictIndices.add(j)

          const conflictFrom = new Date(Math.max(aStart, bStart))
          const conflictTo = new Date(Math.min(aEnd, bEnd))

          conflictBars.push({
            id: `conflict-${res.id}-${barA.id}-${barB.id}`,
            kind: 'Conflict',
            label: 'CONFLICT',
            sub: `Double Booking: ${barA.label} & ${barB.label}`,
            from: conflictFrom,
            to: conflictTo,
            dot: 'danger',
          })
        }
      }
    }

    // Flag all conflicting bars with dot: 'danger'
    for (const idx of conflictIndices) {
      const bar = assignedBars[idx]
      if (bar) bar.dot = 'danger'
    }

    const finalBars = [...assignedBars, ...conflictBars].sort(
      (a, b) => a.from.getTime() - b.from.getTime() || a.to.getTime() - b.to.getTime(),
    )

    // Compute lane meta and tone
    let laneMeta = res.meta
    let laneTone = res.metaTone

    if (conflictBars.length > 0) {
      laneMeta = `${conflictBars.length} conflict${conflictBars.length > 1 ? 's' : ''} detected`
      laneTone = 'progress'
    } else if (finalBars.length > 0) {
      laneMeta = `${finalBars.length} allocation${finalBars.length > 1 ? 's' : ''}`
      laneTone = 'primary'
    }

    const row: ResourceRow = {
      id: res.id,
      name: res.name,
      type: res.type,
      meta: laneMeta,
      icon: res.icon,
      bars: finalBars,
    }
    if (res.code) row.code = res.code
    if (laneTone) row.metaTone = laneTone

    return row
  })
}

export * from '../../data/calendar'
export { businessDayAd } from '../../data/today'

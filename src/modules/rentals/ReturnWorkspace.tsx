import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import { Card, Button, cardStyle } from '../../components/ui/Page'
import { DataTableShell } from '../../components/ui/DataTable'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { OperationAside } from '../operations/FloorAside'
import { StickyFloorBar } from '../operations/StickyFloorBar'
import { EmptyState, ErrorBanner } from '../../components/ui/StateViews'
import { PageBody } from '../../components/ui/PageBody'
import { STATUS, jobStateChip } from '../../lib/status'
import type { StatusKey } from '../../lib/status'
import { statusToken } from '../../lib/workflow'
import type { BookingStatus, JobState } from '../../lib/workflow'
import { BarcodeScannerModal } from '../../components/ui/BarcodeScannerModal'
import { Input } from '../../components/ui/Input'
import { Unavailable } from '../../components/ui/Unavailable'
import { useFloorViewport } from '../operations/floorPanelContext'
import { nextRequirement } from '../operations/nextRequirement'
import { focusOperationTarget, type OperationWorkspaceActions } from '../operations/operationWorkspaceActions'
import { useOperationEvidence } from '../operations/useOperationEvidence'
import { OperationEvidenceStatus } from '../operations/OperationEvidenceStatus'
import { useAuth } from '../../lib/auth'
import { useToast } from '../../components/ui/Toast'
import { RentalIntelFromFloor } from '../../components/intel/RentalIntelFromFloor'
import { EquipmentIntelFromFloor } from '../../components/intel/EquipmentIntelFromFloor'
import { captureError } from '../../lib/monitoring'
import { formatBsOrAd, formatAd, formatAdDateTime } from '../../lib/bs'
import { canWriteBookingDesk } from '../../lib/rbac'
import { ExtendRentalModal } from './modals/ExtendRentalModal'
/* `lateBand` and its two formatters return no monetary value — that is the
   whole reason they exist. `lib/money.ts` stays unimported here (§8.3). */
import { lateBand, formatOverage, bandConsequence } from '../../lib/lateFee'
import { newClientUuid } from '../../lib/supabase'
import { fetchFloorBooking, type FloorBooking, type FloorLine } from '../../lib/queries/bookings'
import { fetchReturnQuantityFacts } from '../../lib/queries/returnQuantityFacts'
/* Law 1 — the engine owns the rule, this screen only renders it. `0003:399`'s
   "unresolved Not Returned" is answered in `floorVerb.ts`; re-listing the three
   decisions here would be a second copy to drift (RT-03). */
import { notReturnedDecisionEndsLine, type DamageFindingInput, type FloorLineInput, type SignatureInput } from '../../actions/rentals/floorVerb'
import type { CompleteReturnInput } from '../../actions/rentals/returnRental'
import type { ItemCondition, NotReturnedDecision } from '../../types/database'
import { CompactButton } from '../../components/ui/TouchTarget'
import { deliveryTypeLabel } from '../../lib/format'
import { formatGateError } from '../../lib/gates'
import { clearFloorScan, loadFloorScan, saveFloorScan, recordFloorScanEvent } from '../../lib/floorScanStorage'
import { bookingRentalDays } from '../../lib/rentalDays'
import { useBarcodeBurst } from '../../lib/barcodeBurst'
import { NON_PACKABLE_LINE_TYPES } from '../../lib/bookingLineTypes'
import {
  playScanSuccess,
  playScanError,
  playCaseComplete,
  playDamageAlert,
  unlockAudioContext,
} from '../../lib/acousticFeedback'
import { SignOnGlassModal, type DigitalSignature } from './modals/SignOnGlassModal'
import { exportReturnReportPdf, openPdfForPrint } from '../../lib/pdf/exportPdf'
import type { ReturnReportPdfLine } from '../../lib/pdf/generatePdf'
import { FloorOfflineStatus } from '../../components/ui/FloorOfflineStatus'
import './rentals.css'


/**
 * **Return & Inspection Workspace** — the floor-loop model
 * (`PackingWorkspace.tsx`) applied to the third floor verb. One screen for
 * receiving and inspecting, per `Inspection Workflow.md`'s own words
 * ("Inspection is not a separate workspace"). Three moves, in order:
 *
 *  1. **Read** — `fetchFloorBooking` (`lib/queries/bookings.ts`, Law 2's one
 *     floor read) resolves `:bookingNo` to the booking head plus its live
 *     `booking_lines` / `booking_line_units` / `product_units`. Every row on
 *     this screen is one of those rows; the 18-unit `data/returnInspection`
 *     seed is gone, and with it the `B-715`-only `BookingNotLoaded` guard.
 *  2. **Verify** — receipt, condition, damage detail, not-returned triage all
 *     live in a `marks` map KEYED ON the real rows. Local until dispatch,
 *     committed by the action, never the other way round.
 *  3. **Dispatch** — Complete Session collapses the marks onto their parent
 *     `booking_lines` (`buildReturnLines`) and dispatches `completeReturn`
 *     with the REAL ids the operator verified — the write that lands
 *     `operation_sessions`, `return_lines` and `session_line_movements`, and
 *     moves the stage to Returned only when every live line is terminal —
 *     which a Not Returned line is only once its decision ends it (`0003:399`;
 *     see the RT-03 note below). It used to send `lines: []`, which `validateFloorVerb`
 *     refuses unconditionally, so the one write on this page always failed.
 *     Navigation happens only on the resolved promise.
 *
 * **Engine constraints made explicit in code** (`FloorLineInput` carries one
 * outcome / one condition / one decision per booking LINE):
 *  · a MIXED line (some units received, some not) dispatches `done` with the
 *    received units' movements — `moved < required` lands the row
 *    `Outstanding` (`0003`, `return_line_state` has no partial member) — and
 *    the missing units' reasons and decisions ride the session notes;
 *  · a line whose received units carry DIFFERENT conditions is recorded at
 *    the WORST of them (erring toward flagging, never toward clearing), with
 *    the per-unit split carried on the session notes;
 *  · a line whose missing units carry different decisions is BLOCKED by a
 *    named gate rather than one decision being silently invented.
 *
 * **Return is multi-session by design** (`0003:129`, staggered collection;
 * `CLOSES_WHILE_INCOMPLETE.Return = true`), so — unlike Packing — "every item
 * resolved" is NOT a gate here. A session that received three of eighteen
 * items completes honestly, the booking stays On Rent, and `runFloorVerb`
 * reports the holding lines in `stageHeldBy`.
 *
 * **"Resolved" is not the same as "finished" (RT-03, 7 Sep 2026.)** A line
 * declared Not Returned with the decision `'Still expected'` is triaged, but
 * the item is by definition still out, so `0003:399` — "any unresolved Not
 * Returned blocks Stage 10 Completed" — keeps the booking at On Rent. The
 * engine decides that (`notReturnedDecisionEndsLine`); this screen imports the
 * answer rather than restating the rule, so its completion copy cannot promise
 * a stage move on the ground the verb will refuse.
 *
 * Be exact about the limit of that, because an earlier draft of this paragraph
 * was not: importing the predicate is NOT a guarantee the two agree. The verb
 * asks it of every live line of the booking — including lines this session
 * never saw — while the screen asks it only of the rows in front of the
 * operator. So a mixed booking can read "completing dispatches the Return" here
 * and still not move, and nothing on the screen corrects that after dispatch.
 * The copy is indicative; `runFloorVerb`'s answer is the one that counts, and
 * `allResolved` is deliberately never a gate.
 *
 * **No money, anywhere.** Foundation §8.3 — this is a warehouse floor screen.
 * `lib/money.ts` is not imported; the overrun renders through `lateBand`,
 * which exists precisely to answer "how late" without a rupee figure.
 *
 * **Signatures** are captured here (returning person by typed name, warehouse
 * staff as the signed-in operator, witness deliberately uncapturable — see
 * `WITNESS_UNAVAILABLE`) and ride the dispatch inside
 * `operation_sessions.notes`. No dedicated signature record exists on this
 * write path yet, and the panel says so instead of implying one.
 */

/** §13 sibling convention — the workspace primary is `--primary` in both themes, never green. */
/*
 * The primary action's paint. Was `background: 'var(--cat-1)', color: '#fff'`
 * — `--cat-1` is a CHART CATEGORY hue (#3b82d6), not the app's primary, and
 * the ink was a raw literal. Five workspaces carried byte-identical copies, so
 * five primary buttons were an off-palette blue that no token governed and
 * that never followed a theme change.
 *
 * v4.1 §5: primary is `--primary`, one per view. The --btn-primary-* pair is
 * the token that exists for exactly this and carries its own measured ink.
 */
const BLUE_PRIMARY = { background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)', border: '1px solid transparent' } as const

/** Spec 03 — one filled primary per workspace; the scan-first affordance keeps the accent as an outline. */
// Same correction as BLUE_PRIMARY above: --cat-1 is a chart hue, not the app
// primary. The text-safe primary is the readable ink on a card.
const ACCENT_OUTLINE = { background: 'transparent', color: 'var(--primary-text)', border: '1px solid var(--primary)' } as const

/**
 * The reason the Witness row cannot be signed. Stated on the control rather
 * than solved with a name, because the name would be invented — the fabricated
 * `'Bikash Thapa'` witness this file once shipped is the precedent.
 */
const WITNESS_UNAVAILABLE =
  /* No witness identity is captured on this screen, so a witness signature cannot be attested here. §9 makes the witness optional — this return is recorded with no witness rather than with an invented one. */ "Witness signatures are not captured here. The session is recorded without a witness signature."

/**
 * The three states a row can hold. `Outstanding` is the absence of a mark;
 * `Returned` and `Not Returned` are the two outcomes `FloorLineOutcome` can
 * carry ('done' | 'missing'). A unit the read reports as already `Returned`
 * (an earlier session's receipt) renders as Returned with no controls and is
 * excluded from this session's dispatch — received once, recorded once.
 */
type RowState = 'Outstanding' | 'Returned' | 'Not Returned'

const FILTERS = ['All', 'Outstanding', 'Returned', 'Not Returned'] as const

const ROW_TONE: Record<RowState, StatusKey> = {
  Outstanding: 'out', // §4.2 — solid green, "still out" with the client.
  Returned: 'in', // soft green, "back in".
  'Not Returned': 'danger',
}

const CONDITION_TONE: Record<ItemCondition, StatusKey> = {
  Excellent: 'in',
  Good: 'in',
  Fair: 'progress',
  Damaged: 'danger',
  Lost: 'danger',
}

/** Ordered mild → severe; `worstCondition` picks the highest index. */
const CONDITIONS: readonly ItemCondition[] = ['Excellent', 'Good', 'Fair', 'Damaged', 'Lost']

/** `0003:378` — mandatory on every Not Returned line. Members of `not_returned_decision`. */
const DECISIONS: readonly NotReturnedDecision[] = [
  'Still expected',
  'Charge replacement',
  'Insurance claim',
  'Write off',
]

/** Law 10's floor: the DB CHECK behind every `not_returned_reason` in migration 0003. */
const MIN_REASON = 10

const th = { textAlign: 'left' as const, padding: '8px 9px', fontSize: 'var(--t-th)', fontWeight: 600, color: 'var(--text2)', whiteSpace: 'nowrap' as const, borderBottom: '1px solid var(--border)' }
/*
 * `height` on a `<td>` behaves as a MINIMUM, so this is the §7.3 row floor
 * ("rows >= 56px") expressed with the token rather than with padding
 * arithmetic. It gives `--row-min-h` its first consumers; it had none.
 *
 * This is also a DATA-INTEGRITY fix, not a density preference. `CompactButton`
 * (RowAction on all four floor screens) is 22px tall and carries a 44px
 * TouchTarget, so its hit area overhung this row by ~3px at each edge while the
 * row was 8+22+8 = 38px. Vertically adjacent rows therefore overlapped by ~6px,
 * and the later row in the DOM wins a tap in that band — on Return, where the
 * two actions are "Mark Returned" and "Not Returned", a tap near a row boundary
 * could record a return against the WRONG line item.
 *
 * At 56px the 44px target sits inside the row with 6px of margin each side and
 * the overlap is gone. Fixing the row floor and the hit area turned out to be
 * one fix, which is why it is done here rather than by shrinking the target:
 * a smaller target on a gloved-tablet screen is the wrong trade.
 */
const td = { height: 'var(--row-min-h)', padding: '8px 9px', fontSize: 'var(--t-meta)', color: 'var(--text)', whiteSpace: 'nowrap' as const }

/**
 * One checklist row — one physical unit (`booking_line_units` row) on a
 * serialised line, or the whole line for a quantity-tracked line with no unit
 * assignments. `key` is the mark key; `lineId` is what the dispatch collapses
 * onto; `assetId` is `product_units.id`, what `session_line_movements.unit_id`
 * needs (null on quantity rows — a movement row is never invented for them).
 */
interface ReturnRow {
  key: string
  lineId: string
  assetId: string | null
  serial: string | null
  name: string
  /** Units this row stands for: 1 per physical unit, `booking_lines.qty` for a quantity row. */
  qty: number
  /** Verified earlier receipts and the quantity still out before this session. */
  priorReceived: number
  remainingQty: number | null
  location: string | null
  /** Bundle / flight-case parent grouping tag. */
  group: string
  /**
   * `booking_line_units.unit_state === 'Returned'` — this unit came back in an
   * EARLIER session. Rendered as Returned, offered no controls, and excluded
   * from this session's dispatch so a receipt is never recorded twice.
   */
  alreadyReturned: boolean
}

interface Mark {
  state: 'Returned' | 'Not Returned'
  returnedAtIso?: string
  /** §6.3 — a radio group's single value; supplying it is what marks the line Inspected. */
  condition?: ItemCondition
  /** This session's quantity, kept as typed so invalid/empty drafts remain visible. */
  receivedQty?: string
  damageDescription?: string
  /** Quantity rows only: how many of the received units are damaged, as typed (blank = all received). */
  damagedQty?: string
  /** Quantity rows only: the saved damage photos, linked to the finding when Return is committed (0345). */
  damageEvidenceFileIds?: string[]
  /** Replaced by the verified saved-file count before validation and dispatch. */
  damagePhotos?: number
  reason?: string
  decision?: NotReturnedDecision
}

interface ReturnCompletionAttempt {
  draftFingerprint: string
  input: CompleteReturnInput
}

/**
 * Flatten the booking's lines into checklist rows. The group tag is rendered
 * inline because Return has no separate bundle rail.
 */
function buildRows(floor: FloorBooking, receivedQuantities: ReadonlyMap<string, number> | null): ReturnRow[] {
  const lineById = new Map(floor.lines.map((l) => [l.id, l]))
  const groupOf = (line: FloorLine): string => {
    const parent = line.parentLineId !== null ? lineById.get(line.parentLineId) : undefined
    const src = parent ?? line
    return src.productName ?? src.description ?? `${src.lineType} bundle`
  }

  const rows: ReturnRow[] = []
  for (const line of floor.lines) {
    if (NON_PACKABLE_LINE_TYPES.has(line.lineType)) continue
    /* RULING 2026-09-29 (Option A, OPEN_DECISIONS.md #4; gate 0141):
       Consumable-tracked lines are consumed at Handover (0142) and never come
       back, so they are not triaged here — same exemption the Return gate and
       the floor verb apply. trackingMode arrives null when the line names no
       product; null is not Consumable, so such a line stays listed. */
    if (line.trackingMode === 'Consumable') continue
    const name = line.productName ?? line.description ?? `${line.lineType} line`
    if (line.unitsPresence === 'present' && line.units.length > 0) {
      line.units.forEach((u, i) => {
        rows.push({
          key: u.id,
          lineId: line.id,
          assetId: u.assetId,
          serial: u.serial ?? u.assetTag,
          name: line.units.length > 1 ? `${name} · unit ${i + 1}` : name,
          qty: 1,
          priorReceived: u.unitState === 'Returned' ? 1 : 0,
          remainingQty: u.unitState === 'Returned' ? 0 : 1,
          location: u.location,
          group: groupOf(line),
          alreadyReturned: u.unitState === 'Returned',
        })
      })
    } else {
      // A quantity-tracked line (or one whose units are simply unassigned):
      // one row for the whole line, triaged as one. `unitsPresence === 'absent'`
      // is handled before this function is called — an absent embed must never
      // read as "no units" (the defect bookingQuery.ts:110-113 records).
      const received = receivedQuantities?.get(line.id)
      rows.push({
        key: `line:${line.id}`,
        lineId: line.id,
        assetId: null,
        serial: null,
        name,
        qty: line.qty,
        priorReceived: received ?? 0,
        remainingQty: received === undefined ? null : line.qty - received,
        location: null,
        group: groupOf(line),
        alreadyReturned: received === line.qty,
      })
    }
  }
  return rows
}

/** Validate a whole-number form input against the persisted remaining quantity. */
function receivedThisSession(row: ReturnRow, mark: Mark | undefined): number | null {
  if (mark?.state !== 'Returned') return 0
  if (row.assetId !== null) return 1
  if (row.remainingQty === null || !/^\d+$/.test(mark.receivedQty ?? '')) return null
  const quantity = Number(mark.receivedQty)
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= row.remainingQty ? quantity : null
}

/**
 * Quantity rows only — how many of this pass's received units are damaged.
 * Blank means all of them; anything else must be a whole number from 1 to the
 * received quantity, because damaged units count as returned (R-1222.13).
 */
function damagedThisSession(row: ReturnRow, mark: Mark | undefined): number | null {
  if (row.assetId !== null || mark?.state !== 'Returned' || mark.condition !== 'Damaged') return null
  const received = receivedThisSession(row, mark)
  if (received === null || received < 1) return null
  const typed = (mark.damagedQty ?? '').trim()
  if (typed === '') return received
  if (!/^\d+$/.test(typed)) return null
  const quantity = Number(typed)
  return Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= received ? quantity : null
}

/** The most severe of the given conditions, or null when none was recorded. */
function worstCondition(conds: readonly ItemCondition[]): ItemCondition | null {
  let worst: ItemCondition | null = null
  for (const c of conds) {
    if (worst === null || CONDITIONS.indexOf(c) > CONDITIONS.indexOf(worst)) worst = c
  }
  return worst
}

/**
 * Collapse the operator's marks back onto booking lines — the dispatch payload.
 *
 * One entry per line (`validateFloorVerb` refuses duplicates), and a line
 * nobody touched is NOT named: absence is never converted into a state
 * (0003:630). Rows already returned in an earlier session are excluded — their
 * receipt is on record. Per line:
 *
 *  - only Not Returned marks → `outcome: 'missing'` with the reasons joined
 *    (each already ≥ 10 chars by the gate) and the ONE decision the gate
 *    guarantees the line's units share (`0003:378` demands one per line);
 *  - any Returned marks → `outcome: 'done'` carrying the scanned
 *    `product_units.id`s (one movement row each), the received quantity, and
 *    the WORST condition among the received units — `return_lines` carries one
 *    condition per line, and recording the worst errs toward flagging. A
 *    MIXED line (some received, some not) lands `done` short of its required
 *    qty — `return_lines.state = 'Outstanding'` — with the missing units'
 *    reasons and decisions carried on the session notes so nothing is dropped;
 *    the stage is held truthfully, which `runFloorVerb` reports in
 *    `stageHeldBy`.
 *
 * Damage on a serialised unit is now a `damage_findings` row, raised by the
 * verb against the unit and parented on this line's `return_lines` row
 * (BUG_AUDIT_LIFECYCLE RT-02). It used to ride the session notes and vanish
 * into free text. Two things still ride the notes, because they have nowhere
 * else to go: damage on a QUANTITY line, which names no unit and so cannot
 * parent a finding (`damage_findings.unit_id` is NOT NULL), and the photo
 * reference summary. Evidence counts come from persisted booking/unit links.
 */
function buildReturnLines(
  lines: readonly FloorLine[],
  rows: readonly ReturnRow[],
  marks: Record<string, Mark>,
): { payload: FloorLineInput[]; extraNotes: string[] } {
  const byLine = new Map<string, ReturnRow[]>()
  for (const r of rows) {
    if (r.alreadyReturned) continue
    const bucket = byLine.get(r.lineId)
    if (bucket) bucket.push(r)
    else byLine.set(r.lineId, [r])
  }

  const payload: FloorLineInput[] = []
  const extraNotes: string[] = []

  for (const line of lines) {
    const lineRows = byLine.get(line.id) ?? []
    const returned = lineRows.filter((r) => marks[r.key]?.state === 'Returned')
    const missing = lineRows.filter((r) => marks[r.key]?.state === 'Not Returned')
    if (returned.length === 0 && missing.length === 0) continue

    const lineName = line.productName ?? line.description ?? line.id

    if (returned.length === 0) {
      const decisions = [...new Set(missing.map((r) => marks[r.key]?.decision).filter((d): d is NotReturnedDecision => d !== undefined))]
      payload.push({
        bookingLineId: line.id,
        outcome: 'missing',
        reason: missing.map((r) => (marks[r.key]?.reason ?? '').trim()).join('; '),
        // The gate blocks a mixed-decision line, so at most one arrives here.
        ...(decisions[0] === undefined ? {} : { notReturnedDecision: decisions[0] }),
      })
      continue
    }

    const conds = returned
      .map((r) => marks[r.key]?.condition)
      .filter((c): c is ItemCondition => c !== undefined)
    const worst = worstCondition(conds)
    const scanned = returned.filter((r) => r.assetId !== null)

    /* One finding per damaged or lost UNIT — `return_lines` carries the line's
       worst condition, which cannot say which unit it was. */
    const damage: DamageFindingInput[] = returned
      .filter((r) => {
        const c = marks[r.key]?.condition
        return r.assetId !== null && (c === 'Damaged' || c === 'Lost')
      })
      .map((r) => ({
        unitId: r.assetId as string,
        condition: marks[r.key]?.condition as 'Damaged' | 'Lost',
        description: (marks[r.key]?.damageDescription ?? '').trim(),
      }))
    /* RULING 2026-12-22 (R-1222.16): a damaged QUANTITY row raises one finding with
       the product and how many (0345); the verb validates it and the database
       bounds it. Lost quantity stays a Not Returned matter, as before. */
    for (const r of returned) {
      const m = marks[r.key]
      if (r.assetId !== null || m?.condition !== 'Damaged') continue
      damage.push({
        productId: line.productId ?? '',
        qty: damagedThisSession(r, m) ?? 0,
        condition: 'Damaged',
        description: (m.damageDescription ?? '').trim(),
        evidenceFileIds: m.damageEvidenceFileIds ?? [],
      })
    }

    payload.push({
      bookingLineId: line.id,
      ...(scanned.length > 0
        ? {
            unitIds: scanned.map((r) => r.assetId as string),
            serials: scanned.map((r) => r.serial ?? ''),
          }
        : {}),
      qty: returned.reduce((n, r) => n + (receivedThisSession(r, marks[r.key]) ?? 0), 0),
      ...(worst === null ? {} : { condition: worst }),
      ...(damage.length > 0 ? { damage } : {}),
    })

    if (new Set(conds).size > 1) {
      extraNotes.push(
        `${lineName}: mixed conditions — the line is recorded at the worst (${worst}); per unit: ` +
          returned.map((r) => `${r.serial ?? r.name}: ${marks[r.key]?.condition ?? '—'}`).join('; '),
      )
    }
    if (missing.length > 0) {
      extraNotes.push(
        `${lineName}: ${missing.length} of ${lineRows.length} unit(s) not returned — ` +
          missing
            .map((r) => `${r.serial ?? r.name}: ${(marks[r.key]?.reason ?? '').trim()} (decision: ${marks[r.key]?.decision ?? 'none'})`)
            .join('; '),
      )
    }
  }

  for (const r of rows) {
    const m = marks[r.key]
    if (!m || m.state !== 'Returned') continue
    if (m.condition !== 'Damaged' && m.condition !== 'Lost') continue
    const photos = `${m.damagePhotos ?? 0} saved photo(s) linked to this returned unit.`
    extraNotes.push(
      r.assetId === null && m.condition === 'Damaged'
        ? `${r.name}: ${String(damagedThisSession(r, m) ?? 0)} returned Damaged — a damage finding was raised for the ` +
            `quantity, pending approval. ${m.damageEvidenceFileIds?.length ?? 0} saved photo(s) linked to it.`
        : r.assetId === null
        ? `${r.name} returned ${m.condition}: ${(m.damageDescription ?? '').trim()} — this line tracks a quantity, ` +
            `not serialised units, so no damage finding could be raised against a unit and this note is the only ` +
            `record. ${photos}`
        : `${r.name}${r.serial ? ` (${r.serial})` : ''} returned ${m.condition} — a damage finding was raised ` +
            `against the unit, pending approval. ${photos}`,
    )
  }

  return { payload, extraNotes }
}

/** The AD span between two instants in whole days, floored at 1 (Law 9's days-explicit floor). */
function rentalDays(pickupIso: string, returnIso: string, rentalDayStart: number | undefined): number {
  return bookingRentalDays(pickupIso, returnIso, rentalDayStart) ?? 1
}

/**
 * BS where the engine can name it, the **English date** otherwise.
 *
 * The dash survives for `!iso` — no instant, nothing to render. It no longer
 * survives the second case: an instant outside `bs.ts`'s BS table is still a
 * date, and dashing it hid a known return date on every row once the clock left
 * Shrawan 2083. `formatBsOrAd` owns that fallback.
 */
function bsLabel(iso: string | null): string {
  if (!iso) return '—'
  return formatBsOrAd(new Date(iso))
}

/** A local signature capture — name + instant. Rides the session notes on dispatch. */
interface Sig {
  name: string
  atIso: string
  role?: string | undefined
  dataUrl?: string | undefined
  mode?: string | undefined
  evidenceFileId?: string | null | undefined
}


/*
 * ⭐ RULED 12 Aug 2026 (Rulings §3): operations are ROUTES.
 * `/rentals/:bookingNo/return` is the only mount, and `bookingNo` comes off
 * the route for ANY booking — resolved by `fetchFloorBooking`, not compared
 * against a seed.
 */
export interface ReturnWorkspaceProps {
  bookingNo?: string
  embedded?: boolean
  onConfirmSuccess?: () => void
  onCancel?: () => void
  onRegisterActions?: (actions: OperationWorkspaceActions) => void
}

/** Determines cinema-specific optical or sensor inspection requirements */
export function getCinemaQcItem(name: string): { label: string; passedLabel: string; failedLabel: string; type: 'sensor' | 'optics' | 'motor' | 'rf' } | null {
  const lower = name.toLowerCase()
  if (lower.includes('fx3') || lower.includes('camera') || lower.includes('body') || lower.includes('sensor') || lower.includes('red') || lower.includes('arri') || lower.includes('komodo')) {
    return { label: 'Sensor QC', passedLabel: 'Sensor Clean ✓', failedLabel: 'Sensor Dust / Scratch ✕', type: 'sensor' }
  }
  if (lower.includes('lens') || lower.includes('zoom') || lower.includes('prime') || lower.includes('anamorphic') || lower.includes('optics') || lower.includes('collimator')) {
    return { label: 'Optics QC', passedLabel: 'Optics Clear ✓', failedLabel: 'Glass Scratched / Hazy ✕', type: 'optics' }
  }
  if (lower.includes('ronin') || lower.includes('gimbal') || lower.includes('stabilizer')) {
    return { label: 'Motor QC', passedLabel: 'Motor Balanced ✓', failedLabel: 'Motor Stalled / Loose ✕', type: 'motor' }
  }
  if (lower.includes('monitor') || lower.includes('wireless') || lower.includes('teradek') || lower.includes('transmitter')) {
    return { label: 'RF QC', passedLabel: 'RF Linked ✓', failedLabel: 'No Link / Broken Antenna ✕', type: 'rf' }
  }
  return null
}

export default function ReturnWorkspace({

  bookingNo: bookingNoProp,
  embedded = false,
  onConfirmSuccess,
  onCancel,
  onRegisterActions,
}: ReturnWorkspaceProps = {}) {
  const navigate = useNavigate()
  const { bookingNo: bookingNoParam } = useParams()
  const id = bookingNoProp ?? bookingNoParam ?? ''
  /** The one identity every dispatch on this screen may act as. No fallback. */
  const { user } = useAuth()
  const { showSuccessToast } = useToast()
  /* Law 13/14 — width decides, at v4.1 §7.7's 768 / 1280. */
  const viewport = useFloorViewport()
  const phone = viewport === 'phone'

  /* ── the read — fetchFloorBooking, same cancellation rule as BookingDetail ── */
  const [floor, setFloor] = useState<FloorBooking | null>(null)
  const [floorLoading, setFloorLoading] = useState(true)
  const [floorError, setFloorError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let cancelled = false
    setFloorLoading(true)
    setFloorError(null)
    fetchFloorBooking(id)
      .then((b) => {
        if (cancelled) return
        setFloor(b)
        setFloorLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setFloorError(err instanceof Error ? err.message : String(err))
        setFloorLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, reload])

  interface PersistedReturnScan {
    marks: Record<string, Mark>
    scanLog: string[]
    sessionNotes: string
    returningName: string
    sigReturning: Sig | null
    sigWarehouse: Sig | null
    refusedToSign?: boolean
    refusalReason?: string
    completionKey?: string
    completionAttempt?: ReturnCompletionAttempt | null
  }

  /* ── triage state, keyed on the real rows ────────────────────────────────
   * `marks` holds only rows the operator touched; absence is Outstanding.
   * Local until Complete Session dispatches — dispatch-then-commit, where
   * "commit" is the navigation away on the resolved promise. */
  const [marks, setMarks] = useState<Record<string, Mark>>({})
  const savedEvidence = useOperationEvidence(floor?.id ?? null)
  const [restoredFromStorage, setRestoredFromStorage] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  const [showExtendModal, setShowExtendModal] = useState(false)
  const canExtend = user ? canWriteBookingDesk(user.role) : false
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Outstanding')
  const [query, setQuery] = useState('')
  const [scanLog, setScanLog] = useState<string[]>([])
  const [sessionNotes, setSessionNotes] = useState('')
  /** §9 — captured on this screen, written into the session notes with the dispatch. */
  const [returningName, setReturningName] = useState('')
  const [sigReturning, setSigReturning] = useState<Sig | null>(null)
  const [sigWarehouse, setSigWarehouse] = useState<Sig | null>(null)
  /** T2-19 (B19) — returning person refusal when damage or missing gear is found */
  const [refusedToSign, setRefusedToSign] = useState(false)
  const [refusalReason, setRefusalReason] = useState('')
  /**
   * Law 12 — a dispatch failure is inline and persistent, and navigation
   * happens only on a resolved promise. A blocked gate is never a toast.
   */
  const [dispatchError, setDispatchError] = useState<string | null>(null)
  const [dispatching, setDispatching] = useState(false)
  /**
   * Law 8 — the idempotency key for THIS return session, minted when the
   * booking loads (the point the user starts acting), not at send time. A
   * double-press replays the same key and resolves to the first write.
   */
  const [completionKey, setCompletionKey] = useState(() => newClientUuid())
  const [completionAttempt, setCompletionAttempt] = useState<ReturnCompletionAttempt | null>(null)
  const completionAttemptRef = useRef<ReturnCompletionAttempt | null>(null)
  const submitLock = useRef(false)
  const [hydratedDraftFor, setHydratedDraftFor] = useState<string | null>(null)
  const draftFingerprint = JSON.stringify({ marks, sessionNotes, returningName, sigReturning, sigWarehouse, refusedToSign, refusalReason })
  const retryingSavedAttempt = completionAttempt !== null && completionAttempt.draftFingerprint === draftFingerprint
  const [returnQuantities, setReturnQuantities] = useState<{ bookingId: string; received: Map<string, number> } | null>(null)
  const [quantityError, setQuantityError] = useState<string | null>(null)
  const [quantityReload, setQuantityReload] = useState(0)
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true)

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  useEffect(() => {
    let active = true
    setReturnQuantities(null)
    setQuantityError(null)
    if (!floor || !buildRows(floor, null).some(row => row.assetId === null)) return
    const expected = floor.lines.filter(line => line.productId !== null && !NON_PACKABLE_LINE_TYPES.has(line.lineType) && line.trackingMode !== 'Consumable')
    void fetchReturnQuantityFacts(floor.id, expected).then(received => {
      if (active) setReturnQuantities({ bookingId: floor.id, received })
    }).catch((error: unknown) => {
      if (active) setQuantityError(error instanceof Error ? error.message : 'Prior received quantities could not be verified.')
    })
    return () => { active = false }
  }, [floor, quantityReload])

  const floorId = floor?.id ?? null
  useEffect(() => {
    setDispatchError(null)
    setDispatching(false)
    submitLock.current = false

    if (floorId) {
      const persisted = loadFloorScan<PersistedReturnScan>('return', floorId)
      if (
        persisted &&
        (Object.keys(persisted.payload.marks || {}).length > 0 ||
          (persisted.payload.sessionNotes || '').trim() !== '' ||
          (persisted.payload.returningName || '').trim() !== '' ||
          persisted.payload.sigReturning !== null ||
          persisted.payload.sigWarehouse !== null)
      ) {
        setMarks(persisted.payload.marks || {})
        // Damaged/lost units need photo evidence before completion. The default
        // Outstanding filter hides rows already marked Returned, so reveal those
        // restored rows rather than hiding the controls needed to unblock Return.
        if (Object.values(persisted.payload.marks || {}).some((mark) =>
          mark.state === 'Returned' && (mark.condition === 'Damaged' || mark.condition === 'Lost'),
        )) {
          setFilter('All')
        }
        setScanLog(persisted.payload.scanLog || [])
        setSessionNotes(persisted.payload.sessionNotes || '')
        setReturningName(persisted.payload.returningName || '')
        setSigReturning(persisted.payload.sigReturning ?? null)
        setSigWarehouse(persisted.payload.sigWarehouse ?? null)
        setRefusedToSign(Boolean(persisted.payload.refusedToSign))
        setRefusalReason(persisted.payload.refusalReason ?? '')
        const attempt = persisted.payload.completionAttempt ?? null
        setCompletionKey(attempt?.input.clientUuid ?? persisted.payload.completionKey ?? newClientUuid())
        setCompletionAttempt(attempt)
        completionAttemptRef.current = attempt
        setRestoredFromStorage(true)
        setHydratedDraftFor(floorId)
        return
      }
    }

    // No persisted scans: start fresh
    setMarks({})
    setScanLog([])
    setSessionNotes('')
    setReturningName('')
    setSigReturning(null)
    setSigWarehouse(null)
    setRefusedToSign(false)
    setRefusalReason('')
    setCompletionKey(newClientUuid())
    setCompletionAttempt(null)
    completionAttemptRef.current = null
    setRestoredFromStorage(false)
    setHydratedDraftFor(floorId)
  }, [floorId])

  // Auto-save active scanning state to local storage
  useEffect(() => {
    if (!floorId || hydratedDraftFor !== floorId) return
    const hasContent =
      Object.keys(marks).length > 0 ||
      sessionNotes.trim().length > 0 ||
      returningName.trim().length > 0 ||
      sigReturning !== null ||
      sigWarehouse !== null ||
      refusedToSign ||
      refusalReason.trim().length > 0
    if (hasContent) {
      saveFloorScan<PersistedReturnScan>('return', floorId, {
        marks,
        scanLog,
        sessionNotes,
        returningName,
        sigReturning,
        sigWarehouse,
        refusedToSign,
        refusalReason,
        completionKey,
        completionAttempt,
      })
    } else {
      clearFloorScan('return', floorId)
    }
  }, [floorId, hydratedDraftFor, marks, scanLog, sessionNotes, returningName, sigReturning, sigWarehouse, refusedToSign, refusalReason, completionKey, completionAttempt])

  const discardRestoredScan = () => {
    if (floorId) clearFloorScan('return', floorId)
    setMarks({})
    setScanLog([])
    setSessionNotes('')
    setReturningName('')
    setSigReturning(null)
    setSigWarehouse(null)
    setRefusedToSign(false)
    setRefusalReason('')
    setSigWarehouse(null)
    setRestoredFromStorage(false)
    setQcStatusMap({})
    setActiveSigningRole(null)
    setCompletionKey(newClientUuid())
    setCompletionAttempt(null)
    completionAttemptRef.current = null
    submitLock.current = false
    setDispatchError(null)
    setQuantityReload(value => value + 1)
  }

  const rows = useMemo<ReturnRow[]>(() => (floor ? buildRows(floor, returnQuantities?.bookingId === floor.id ? returnQuantities.received : null) : []), [floor, returnQuantities])
  const quantitiesVerified = rows.every(row => row.remainingQty !== null)
  const [printing, setPrinting] = useState(false)

  const handlePrintReturnReport = async () => {
    if (!floor) return
    setPrinting(true)
    try {
      const reportLines: ReturnReportPdfLine[] = rows.map((r) => {
        const mark = marks[r.key]
        let outcome = 'Pending Return'
        let problemRoute = 'Intake Pending'
        if (r.alreadyReturned) {
          outcome = 'Received (Prior Session)'
          problemRoute = 'Ready for Reset'
        } else if (mark?.state === 'Returned') {
          if (mark.condition === 'Damaged') {
            outcome = 'Damaged'
            problemRoute = 'Service & Repair'
          } else {
            outcome = 'Received'
            problemRoute = 'Ready for Reset'
          }
        } else if (mark?.state === 'Not Returned') {
          // A Not Returned unit always counts as missing on the report; the decision only picks the route.
          const decision = mark.decision ?? 'Still expected'
          outcome = `Not Returned (${decision})`
          problemRoute = decision === 'Still expected' ? 'Rental Extension Review' : 'Missing Item Investigation'
        }

        return {
          id: r.key,
          name: r.name,
          serialNo: r.serial,
          quantity: r.qty,
          outcome,
          problemRoute,
          notes: mark?.damageDescription || mark?.reason || null,
        }
      })

      const returnedCount = reportLines.filter((l) => l.outcome.startsWith('Received')).length
      const damagedCount = reportLines.filter((l) => l.outcome === 'Damaged').length
      const missingCount = reportLines.filter((l) => l.outcome.startsWith('Not Returned')).length

      const flags: string[] = []
      if (damagedCount > 0) flags.push(`${damagedCount} unit(s) recorded damaged / requiring repair`)
      if (missingCount > 0) flags.push(`${missingCount} unit(s) recorded not returned`)

      const result = await exportReturnReportPdf({
        bookingNo: floor.bookingNo,
        clientName: floor.clientName ?? 'Client',
        pickupAtAd: floor.pickupAtAd,
        expectedReturnAtAd: floor.returnAtAd,
        actualReturnAtAd: floor.actualReturnAtAd,
        inspectedBy: user?.name ?? 'Warehouse Staff',
        totalUnits: reportLines.length,
        returnedUnits: returnedCount,
        missingUnits: missingCount,
        damagedUnits: damagedCount,
        photosCount: savedEvidence.evidence?.files ?? 0,
        flags,
        lines: reportLines,
        returningPersonSignature: sigReturning
          ? { signerName: sigReturning.name, signedAt: sigReturning.atIso, refused: false }
          : refusedToSign
            ? { signerName: returningName || floor.clientName || 'Client', refused: true }
            : null,
      })

      openPdfForPrint(result.blob, `Return_Report_${floor.bookingNo}`)
      showSuccessToast('Return Report Ready', `Opened printable return report for ${floor.bookingNo}.`)
    } catch (err) {
      captureError(err as Error, { where: 'handlePrintReturnReport', bookingNo: floor.bookingNo })
    } finally {
      setPrinting(false)
    }
  }
  const verifiedMarks = useMemo<Record<string, Mark>>(() => Object.fromEntries(Object.entries(marks).map(([key, mark]) => {
    const row = rows.find(item => item.key === key)
    // A quantity row's photos are the ones saved for it here; they are linked to its finding on commit.
    const photos = row && row.assetId === null
      ? (mark.condition === 'Damaged' ? mark.damageEvidenceFileIds?.length ?? 0 : 0)
      : savedEvidence.evidence?.filesByUnit[row?.assetId ?? ''] ?? 0
    return [key, { ...mark, damagePhotos: photos }]
  })), [marks, rows, savedEvidence.evidence])
  const actionable = useMemo(() => rows.filter((r) => !r.alreadyReturned), [rows])
  const stateOf = (r: ReturnRow): RowState => (r.alreadyReturned ? 'Returned' : (marks[r.key]?.state ?? 'Outstanding'))

  /* ── derived tallies, all unit-weighted over the real rows ─────────────── */
  const totalUnits = rows.reduce((n, r) => n + r.qty, 0)
  const returnedRows = actionable.filter((r) => marks[r.key]?.state === 'Returned')
  const missingRows = actionable.filter((r) => marks[r.key]?.state === 'Not Returned')
  const outstandingRows = actionable.filter((r) => marks[r.key] === undefined || (marks[r.key]?.state === 'Returned' && (receivedThisSession(r, marks[r.key]) ?? 0) < (r.remainingQty ?? r.qty)))
  const backUnits = rows.reduce((n, r) => n + r.priorReceived + (r.alreadyReturned ? 0 : receivedThisSession(r, marks[r.key]) ?? 0), 0)
  const outstandingUnits = outstandingRows.reduce((n, r) => n + (r.remainingQty ?? r.qty) - (receivedThisSession(r, marks[r.key]) ?? 0), 0)
  const pct = totalUnits > 0 ? Math.round((backUnits / totalUnits) * 100) : 0

  const filterCounts = useMemo<Record<(typeof FILTERS)[number], number>>(
    () => ({
      All: rows.length,
      Outstanding: outstandingRows.length,
      Returned: rows.filter((r) => r.alreadyReturned || marks[r.key]?.state === 'Returned').length,
      'Not Returned': missingRows.length,
    }),
    [rows, outstandingRows.length, missingRows.length, marks],
  )

  /*
   * §1.5 — Return runs at status **On Rent**; the badge shows the CANONICAL
   * stage (never a seventh name). Mid-return is the Return *job* being In
   * Progress — a separate axis, a separate chip.
   */
  const stage = (floor?.stage ?? 'On Rent') as BookingStatus
  const jobState: JobState =
    returnedRows.length + missingRows.length === 0 ? 'Not Started' : outstandingRows.length === 0 ? 'Complete' : 'In Progress'
  /**
   * Rows the operator has triaged as Not Returned whose decision does NOT end
   * the line — today that is `'Still expected'`, and the engine is what says so
   * (`notReturnedDecisionEndsLine`, `0003:399`). Their line stays short of
   * terminal, so the booking stays On Rent however completely this session was
   * triaged. RT-03: the screen used to call that "all items resolved" and
   * promise a move to Returned that the verb then made — stranding the item.
   */
  const stillExpectedRows = missingRows.filter((r) => {
    const decision = marks[r.key]?.decision
    return decision !== undefined && !notReturnedDecisionEndsLine(decision)
  })
  /**
   * Will completing this session move the booking to Returned? Local and
   * indicative only — `runFloorVerb` asks the same question of every live line
   * of the booking, including lines this session never saw, and its answer is
   * the one that counts. So this decides WORDING, never a gate.
   */
  const allResolved = actionable.length > 0 && outstandingRows.length === 0 && stillExpectedRows.length === 0

  /*
   * How that job state is PAINTED. `jobState` above answers `'Complete'` once
   * nothing is Outstanding — which is right, the triage IS finished — but a
   * session whose every line is 'Still expected' was then drawn in
   * `--success-text` with a checklist, two lines above the copy this change
   * corrected to say the booking is NOT moving. `jobStateChip` is Packing's
   * fix, shared rather than copied: same rule, the exception word differs.
   */
  const jobChip = jobStateChip(jobState, stillExpectedRows.length, 'still expected')

  /* ── the session gates — a checklist, every condition named ──────────────
   * The conditions `validateFloorVerb` / the 0003 CHECKs enforce, evaluated
   * here first so the refusal is readable before it is a rejection — plus the
   * signature and damage-evidence gates §12.1 keeps on the workspace. "Every
   * item resolved" is deliberately NOT among them: Return is multi-session
   * (0003:129) and a partial session completes honestly. */
  const anythingResolved = returnedRows.length > 0 || missingRows.length > 0
  const invalidQuantities = returnedRows.filter(row => receivedThisSession(row, marks[row.key]) === null)
  const conditionMissing = returnedRows.filter((r) => marks[r.key]?.condition === undefined)
  const damagedRows = returnedRows.filter((r) => {
    const c = marks[r.key]?.condition
    return c === 'Damaged' || c === 'Lost'
  })
  const damageIncomplete = damagedRows.filter(
    (r) => (marks[r.key]?.damageDescription ?? '').trim() === '' || (verifiedMarks[r.key]?.damagePhotos ?? 0) === 0
      || (r.assetId === null && marks[r.key]?.condition === 'Damaged' && damagedThisSession(r, marks[r.key]) === null),
  )
  const shortReasons = missingRows.filter((r) => (marks[r.key]?.reason ?? '').trim().length < MIN_REASON)
  const noDecision = missingRows.filter((r) => marks[r.key]?.decision === undefined)
  const decisionsByLine = new Map<string, Set<NotReturnedDecision>>()
  for (const r of missingRows) {
    const d = marks[r.key]?.decision
    if (d === undefined) continue
    const set = decisionsByLine.get(r.lineId) ?? new Set<NotReturnedDecision>()
    set.add(d)
    decisionsByLine.set(r.lineId, set)
  }
  const mixedDecisionLines = [...decisionsByLine.entries()].filter(([, set]) => set.size > 1).map(([lineId]) => lineId)
  const hasFlaggedItems = damagedRows.length > 0 || missingRows.length > 0

  const gates: Array<{ label: string; pass: boolean; detail: string | null }> = [
    {
      label: 'Previously attempted receipt matches this draft',
      pass: completionAttempt === null || completionAttempt.draftFingerprint === draftFingerprint,
      detail: completionAttempt === null || retryingSavedAttempt ? null : 'This receipt was already attempted with different details. Restore the original details to retry, or check the saved quantities and discard this draft before starting another receipt.',
    },
    {
      label: 'Prior received quantities verified',
      pass: quantitiesVerified,
      detail: quantitiesVerified ? null : quantityError ?? 'Verify the quantities still out before recording this return.',
    },
    {
      label: 'At least one item received or declared Not Returned',
      pass: anythingResolved || retryingSavedAttempt,
      detail: anythingResolved ? null : 'Nothing has been triaged yet — a session claiming work on nothing is refused.',
    },
    {
      label: 'Received quantities are whole numbers within the remaining quantity',
      // The original request may already have committed, reducing the visible
      // remainder. Replaying its persisted key reconciles that receipt; it
      // never builds a fresh request from these now-stale marks.
      pass: invalidQuantities.length === 0 || retryingSavedAttempt,
      detail: invalidQuantities.length === 0 ? null : 'Enter a received quantity from 1 to the verified remaining quantity for each received line.',
    },
    {
      label: 'Every received item carries a condition',
      pass: conditionMissing.length === 0,
      detail:
        conditionMissing.length === 0
          ? null
          : `${conditionMissing.length} item${conditionMissing.length > 1 ? 's' : ''} received but not inspected — supplying the condition is what marks a line Inspected`,
    },
    {
      label: 'Damaged or Lost items carry a description and a photo',
      pass: damageIncomplete.length === 0,
      detail:
        damageIncomplete.length === 0
          ? null
          : `${damageIncomplete.length} damaged/lost item${damageIncomplete.length > 1 ? 's' : ''} without a description or a counted photo`,
    },
    {
      label: `Not Returned items carry a reason (≥ ${MIN_REASON} characters)`,
      pass: shortReasons.length === 0,
      detail:
        shortReasons.length === 0
          ? null
          : `${shortReasons.length} item${shortReasons.length > 1 ? 's need' : ' needs'} a fuller reason — that is a database CHECK, not a form rule`,
    },
    {
      label: 'Not Returned items carry one decision per line',
      pass: noDecision.length === 0 && mixedDecisionLines.length === 0,
      detail:
        noDecision.length > 0
          ? `${noDecision.length} item${noDecision.length > 1 ? 's' : ''} without a decision (0003:378 demands one)`
          : mixedDecisionLines.length > 0
            ? `${mixedDecisionLines.length} line${mixedDecisionLines.length > 1 ? 's carry' : ' carries'} conflicting decisions — the engine records ONE decision per booking line, so its units must agree`
            : null,
    },
    ...(hasFlaggedItems
      ? [
          {
            label: 'Returning person signature or recorded refusal under flagged items (B19)',
            pass: sigReturning !== null || (refusedToSign && refusalReason.trim().length >= MIN_REASON),
            detail:
              sigReturning !== null
                ? null
                : refusedToSign
                  ? refusalReason.trim().length >= MIN_REASON
                    ? null
                    : `Refusal reason must be at least ${MIN_REASON} characters (currently ${refusalReason.trim().length})`
                  : 'At least one item is flagged damaged or missing — the returning person must sign under the flagged items list, or staff must record a refusal reason (≥10 chars)',
          },
        ]
      : []),
  ]
  const firstBlockedGate = gates.find((g) => !g.pass) ?? null
  const canComplete = firstBlockedGate === null && !dispatching

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        const s = r.alreadyReturned ? 'Returned' : (marks[r.key]?.state ?? 'Outstanding')
        if (filter !== 'All' && s !== filter && !(filter === 'Outstanding' && marks[r.key]?.state === 'Returned' && !r.alreadyReturned && (receivedThisSession(r, marks[r.key]) ?? 0) < (r.remainingQty ?? r.qty))) return false
        if (query && !`${r.group} ${r.name} ${r.serial ?? ''}`.toLowerCase().includes(query.toLowerCase())) return false
        return true
      }),
    [rows, marks, filter, query],
  )
  const groupedVisible = useMemo(() => {
    const groups = new Map<string, ReturnRow[]>()
    for (const row of visible) {
      const groupRows = groups.get(row.group) ?? []
      groupRows.push(row)
      groups.set(row.group, groupRows)
    }
    return [...groups.values()].flat()
  }, [visible])

  /* ── mark helpers ────────────────────────────────────────────────────── */
  const markReturned = (key: string) => {
    const row = rows.find(item => item.key === key)
    if (!row || row.remainingQty === null || row.alreadyReturned) return
    // Keep the received row visible for its separate inspection choice.
    setFilter('All')
    setMarks((p) => ({
      ...p,
      [key]: {
        state: 'Returned',
        returnedAtIso: new Date().toISOString(),
        ...(row.assetId === null ? { receivedQty: p[key]?.receivedQty ?? String(row.remainingQty) } : {}),
        ...(p[key]?.condition ? { condition: p[key]?.condition } : {}),
      },
    }))
  }
  const markNotReturned = (key: string) => setMarks((p) => ({ ...p, [key]: { state: 'Not Returned', reason: '' } }))
  const clearMark = (key: string) =>
    setMarks((p) => {
      const next = { ...p }
      delete next[key]
      return next
    })
  const patchMark = (key: string, patch: Partial<Mark>) =>
    setMarks((p) => {
      const cur = p[key]
      if (!cur) return p
      return { ...p, [key]: { ...cur, ...patch } }
    })

  /* A damaged quantity row: how many, and the photos saved for its finding (0345). */
  const quantityDamageProps = (r: ReturnRow, mark: Mark): QuantityDamageProps | undefined =>
    r.assetId !== null || mark.condition !== 'Damaged'
      ? undefined
      : {
          received: receivedThisSession(r, mark),
          damagedQty: mark.damagedQty ?? '',
          valid: damagedThisSession(r, mark) !== null,
          photos: mark.damageEvidenceFileIds?.length ?? 0,
          onDamagedQty: (value) => patchMark(r.key, { damagedQty: value }),
          onPhotoSaved: (fileId) => setMarks((p) => {
            const cur = p[r.key]
            if (!cur) return p
            const ids = cur.damageEvidenceFileIds ?? []
            return ids.includes(fileId) ? p : { ...p, [r.key]: { ...cur, damageEvidenceFileIds: [...ids, fileId] } }
          }),
        }

  const [ambientBarcode, setAmbientBarcode] = useState('')
  const barcodeInputRef = useRef<HTMLInputElement>(null)
  const [activeSigningRole, setActiveSigningRole] = useState<'returning' | 'warehouse' | null>(null)
  const [scanPulse, setScanPulse] = useState<'success' | 'error' | null>(null)
  const [qcStatusMap, setQcStatusMap] = useState<Record<string, boolean>>({})
  // Held in a ref so the pulse's timeout is cancelled on unmount — an
  // uncleared timer fires `setState` after the environment is gone.
  const scanPulseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (scanPulseTimer.current !== null) clearTimeout(scanPulseTimer.current)
    },
    [],
  )

  const triggerScanPulse = (verdict: 'success' | 'error') => {
    setScanPulse(verdict)
    if (scanPulseTimer.current !== null) clearTimeout(scanPulseTimer.current)
    scanPulseTimer.current = setTimeout(() => {
      setScanPulse((cur) => (cur === verdict ? null : cur))
      scanPulseTimer.current = null
    }, 600)
  }

  const handleSignComplete = (sig: DigitalSignature) => {
    if (!activeSigningRole) return
    const newSig: Sig = {
      name: sig.name,
      atIso: sig.atIso,
      role: sig.role,
      dataUrl: sig.dataUrl,
      mode: sig.mode,
    }
    if (activeSigningRole === 'returning') {
      setSigReturning(newSig)
      setReturningName(sig.name)
    } else {
      setSigWarehouse(newSig)
    }
    setActiveSigningRole(null)
  }

  const toggleQcStatus = (key: string, name: string, passed: boolean) => {
    setQcStatusMap((p) => ({ ...p, [key]: passed }))
    if (passed) {
      triggerScanPulse('success')
      playScanSuccess()
      patchMark(key, { condition: 'Good' })
    } else {
      triggerScanPulse('error')
      playDamageAlert()
      patchMark(key, {
        condition: 'Damaged',
        damageDescription: (marks[key]?.damageDescription || `Optical inspection failure on ${name}. Front/rear element or sensor flagged.`).trim(),
      })
    }
  }

  const handleConditionChange = (key: string, condition: ItemCondition) => {
    if (condition === 'Damaged' || condition === 'Lost') {
      triggerScanPulse('error')
      playDamageAlert()
    } else {
      triggerScanPulse('success')
      playScanSuccess()
    }
    patchMark(key, { condition })
  }

  const receive = (key: string, via: 'scan' | 'manual' = 'manual') => {
    if (!quantitiesVerified) return
    unlockAudioContext()
    const row = rows.find((r) => r.key === key)
    if (!row) {
      if (via === 'scan') {
        triggerScanPulse('error')
        playScanError()
        if (floor?.id) {
          void recordFloorScanEvent({
            bookingId: floor.id,
            context: 'return',
            code: key,
            result: 'rejected',
            resultReason: 'is not on this booking',
          })
        }
      }
      return
    }
    if (row.alreadyReturned) {
      if (via === 'scan') {
        triggerScanPulse('error')
        playScanError()
        if (floor?.id) {
          void recordFloorScanEvent({
            bookingId: floor.id,
            context: 'return',
            code: row.serial ?? row.name,
            result: 'warning',
            resultReason: 'was returned in an earlier session',
            resolvedUnitId: row.assetId,
          })
        }
      }
      setScanLog((p) => [`• ${row.name} was returned in an earlier session — nothing to record`, ...p].slice(0, 5))
      return
    }
    if (marks[key]?.state === 'Returned') {
      if (via === 'scan') {
        triggerScanPulse('error')
        playScanError()
        if (floor?.id) {
          void recordFloorScanEvent({
            bookingId: floor.id,
            context: 'return',
            code: row.serial ?? row.name,
            result: 'warning',
            resultReason: 'already received in this session',
            resolvedUnitId: row.assetId,
          })
        }
      }
      setScanLog((p) => [`• ${row.name} already received in this session`, ...p].slice(0, 5))
      return
    }
    markReturned(key)
    if (floor?.id) {
      void recordFloorScanEvent({
        bookingId: floor.id,
        context: 'return',
        code: row.serial ?? row.name,
        codeType: via === 'scan' ? 'barcode' : 'manual_entry',
        result: 'accepted',
        resolvedUnitId: row.assetId,
        actorId: user?.id,
      })
    }
    if (via === 'scan') {
      triggerScanPulse('success')
      const remaining = actionable.filter((r) => r.key !== key && marks[r.key]?.state !== 'Returned')
      if (remaining.length === 0) {
        playCaseComplete()
      } else {
        playScanSuccess()
      }
    }
    setScanLog((p) =>
      [`✓ ${row.name}${row.serial ? ` (${row.serial})` : ''} received — recorded when the session completes`, ...p].slice(0, 5),
    )
  }

  const processScannedCode = (rawCode: string) => {
    unlockAudioContext()
    const code = rawCode.trim().toLowerCase()
    if (!code) return

    // 1. Direct equipment item match
    const match = rows.find(
      (r) =>
        (r.serial && r.serial.toLowerCase() === code) ||
        r.key.toLowerCase() === code ||
        (r.name && r.name.toLowerCase() === code) ||
        (r.assetId && r.assetId.toLowerCase() === code)
    )

    if (match) {
      receive(match.key, 'scan')
      setAmbientBarcode('')
      return
    }

    // 2. Flight Case Master Tag match (Booqable audit §11 & Gemma Option C: Scan-to-Verify)
    const isFlightCaseScan =
      code.startsWith('pel-') ||
      code.startsWith('case-') ||
      rows.some((r) => r.group.toLowerCase().replace(/[^a-z0-9]/g, '').includes(code.replace(/[^a-z0-9]/g, '')))

    if (isFlightCaseScan) {
      const caseRows = rows.filter(
        (r) =>
          r.group.toLowerCase().replace(/[^a-z0-9]/g, '').includes(code.replace(/[^a-z0-9]/g, '')) ||
          code.replace(/[^a-z0-9]/g, '').includes(r.group.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6))
      )
      if (caseRows.length > 0) {
        const pendingInCase = caseRows.filter((r) => !r.alreadyReturned && marks[r.key]?.state !== 'Returned')
        if (pendingInCase.length === 0) {
          triggerScanPulse('error')
          playScanError()
          if (floor?.id) {
            void recordFloorScanEvent({
              bookingId: floor.id,
              context: 'return',
              code,
              result: 'warning',
              resultReason: `Flight Case "${caseRows[0]?.group}" is already fully returned`,
            })
          }
          setScanLog((p) => [`• Flight Case "${caseRows[0]?.group}" is already fully returned`, ...p].slice(0, 5))
        } else {
          triggerScanPulse('success')
          playScanSuccess()
          if (floor?.id) {
            void recordFloorScanEvent({
              bookingId: floor.id,
              context: 'return',
              code,
              result: 'accepted',
              resultReason: `Flight Case "${caseRows[0]?.group}" identified`,
            })
          }
          setScanLog((p) => [
            `📦 Flight Case "${caseRows[0]?.group}" identified (${pendingInCase.length}/${caseRows.length} items to receive). Scan items to inspect.`,
            ...p,
          ].slice(0, 5))
        }
        setAmbientBarcode('')
        return
      }
    }

    triggerScanPulse('error')
    playScanError()
    if (floor?.id) {
      void recordFloorScanEvent({
        bookingId: floor.id,
        context: 'return',
        code: rawCode.trim(),
        result: 'rejected',
        resultReason: `No equipment matching "${rawCode.trim()}" in this booking`,
      })
    }
    setScanLog((p) => [`✕ No equipment matching "${rawCode.trim()}" in this booking`, ...p].slice(0, 5))
    setAmbientBarcode('')
  }

  // Hardware Bluetooth & USB scanner burst listener at the return bench (T2-09, S14)
  useBarcodeBurst({
    onScan: processScannedCode,
    enabled: Boolean(floor) && !floorLoading && floorError === null && !showScanner && !dispatching,
    targetInputRef: barcodeInputRef,
    cooldownMs: 1200,
  })

  const handleAmbientBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    processScannedCode(ambientBarcode)
  }

  /** Bulk receipt records item marks only; QC and signatures require their own explicit capture. */
  const checkInAllClean = () => {
    if (!quantitiesVerified) return
    unlockAudioContext()
    const at = new Date().toISOString()
    const outstanding = actionable.filter((r) => marks[r.key]?.state !== 'Returned')
    if (outstanding.length === 0) {
      setScanLog((p) => ['• Nothing is outstanding — all items already received', ...p].slice(0, 5))
      return
    }
    setFilter('All')

    setMarks((p) => {
      const next = { ...p }
      for (const r of outstanding) {
        const prevCond = next[r.key]?.condition
        const mark: Mark = prevCond !== undefined
          ? { state: 'Returned', returnedAtIso: at, condition: prevCond }
          : { state: 'Returned', returnedAtIso: at }
        if (r.assetId === null) mark.receivedQty = next[r.key]?.receivedQty ?? String(r.remainingQty)
        next[r.key] = mark
      }
      return next
    })

    triggerScanPulse('success')
    playCaseComplete()
    setScanLog((p) => [
      `• ${outstanding.length} item(s) marked received by hand — QC and signatures unchanged`,
      ...p,
    ].slice(0, 5))
  }

  const declareNotReturned = (key: string) => {
    if (!quantitiesVerified) return
    const row = rows.find((r) => r.key === key)
    if (!row || row.alreadyReturned) return
    triggerScanPulse('error')
    playDamageAlert()
    markNotReturned(key)
    setScanLog((p) => [`✕ ${row.name} declared Not Returned — reason and decision required`, ...p].slice(0, 5))
  }

  const captureReturning = () => {
    setActiveSigningRole('returning')
  }

  const captureWarehouse = () => {
    if (!user || user.name.trim() === '') return
    setActiveSigningRole('warehouse')
  }

  const scannableUnits = rows.map((r) => ({
    id: r.key,
    name: r.name,
    ...(r.serial ? { serial: r.serial } : {}),
    // Quantity rows have no serial to scan — the modal treats them as accessories.
    isAccessory: r.serial === null,
  }))

  /* ── the dispatch — real line ids, dispatch-then-commit ────────────────── */
  const completeSession = () => {
    if (!canComplete || !floor || submitLock.current) return
    // The identity is the signed-in operator or there is no dispatch — never a
    // made-up `{ userId: 'USR-001' }` on a floor record.
    if (!user) {
      setDispatchError('You are not signed in, so this return cannot be recorded against anyone. Nothing was written.')
      return
    }
    submitLock.current = true
    setDispatchError(null)
    setDispatching(true)

    const { payload, extraNotes } = buildReturnLines(floor.lines, rows, verifiedMarks)
    const signaturesInput: SignatureInput[] = []
    if (sigReturning) {
      signaturesInput.push({
        role: 'Returning person',
        signerName: sigReturning.name,
        signedAt: sigReturning.atIso,
        isRequired: true,
        evidenceFileId: sigReturning.evidenceFileId ?? null,
      })
    }
    if (sigWarehouse) {
      signaturesInput.push({
        role: 'Warehouse staff',
        signerName: sigWarehouse.name,
        signedAt: sigWarehouse.atIso,
        isRequired: false,
        evidenceFileId: sigWarehouse.evidenceFileId ?? null,
      })
    }
    const sigNotes = [
      sigReturning ? `Returning person signature: ${sigReturning.name} at ${formatAdDateTime(sigReturning.atIso)}` : null,
      refusedToSign ? `Returning person signature REFUSED: "${refusalReason.trim()}"` : null,
      sigWarehouse ? `Warehouse staff signature: ${sigWarehouse.name} at ${formatAdDateTime(sigWarehouse.atIso)}` : null,
    ].filter((n): n is string => n !== null)
    const notes = [sessionNotes.trim(), ...sigNotes, ...extraNotes].filter((n) => n !== '').join('\n')
    const attempt = completionAttemptRef.current ?? {
      draftFingerprint,
      input: {
        rentalId: floor.id,
        lines: payload,
        clientUuid: completionKey,
        occurredAt: new Date().toISOString(),
        ...(notes === '' ? {} : { notes }),
        ...(signaturesInput.length > 0 ? { signatures: signaturesInput } : {}),
        ...(refusedToSign ? { signatureRefused: true, signatureRefusalReason: refusalReason.trim() } : {}),
      },
    }
    completionAttemptRef.current = attempt
    setCompletionAttempt(attempt)
    // Persist before starting the request: a reload or lost response must replay
    // this exact request identity and payload, including its original timestamp.
    saveFloorScan<PersistedReturnScan>('return', floor.id, {
      marks, scanLog, sessionNotes, returningName, sigReturning, sigWarehouse,
      refusedToSign, refusalReason,
      completionKey, completionAttempt: attempt,
    })

    /*
     * ⚠ `navigate` is INSIDE `.then`. This dispatch used to send `lines: []`,
     * which `validateFloorVerb` refuses unconditionally, so the one write on
     * this page always failed. It now carries the real booking-line ids the
     * operator triaged, and leaving the workspace happens on success only.
     */
    return import('../../actions/rentals/index')
      .then((m) =>
        m.completeReturn(
          attempt.input,
          { userId: user.id, role: user.role },
        ),
      )
      .then(() => {
        discardRestoredScan()
        setDispatching(false)
        showSuccessToast('Return session saved', `Received items recorded for ${floor.bookingNo}. Cleaning and QC tasks remain tracked separately.`)
        if (onConfirmSuccess) {
          onConfirmSuccess()
        } else {
          navigate(`/rentals/${id}`)
        }
      })
      .catch((err: unknown) => {
        captureError(err, { where: 'ReturnWorkspace.return', bookingId: id })
        setDispatchError(formatGateError(err))
        setDispatching(false)
        submitLock.current = false
        setQuantityReload(value => value + 1)
      })
  }

  const completeRef = useRef(completeSession)
  completeRef.current = completeSession
  const isDirty = Object.keys(marks).length > 0 || sessionNotes.trim().length > 0 || sigReturning !== null || sigWarehouse !== null || refusedToSign || refusalReason.trim().length > 0
  const blockedReason = nextRequirement(gates.filter((g) => !g.pass).map((g) => g.label))
  const blockerTarget = !quantitiesVerified ? '#return-quantity-verification'
    : !anythingResolved ? '.floor-scanner-input'
    : invalidQuantities.length > 0 ? '[data-operation-target="return-quantity"]'
    : conditionMissing.length > 0 ? '[data-operation-target="return-condition"]'
      : damageIncomplete.length > 0 ? '[data-operation-target="return-damage"]'
        : shortReasons.length > 0 ? '[data-operation-target="return-reason"]'
          : noDecision.length > 0 || mixedDecisionLines.length > 0 ? '[data-operation-target="return-decision"]'
            : hasFlaggedItems && !sigReturning && (!refusedToSign || refusalReason.trim().length < MIN_REASON)
              ? (refusedToSign ? '[aria-label="Refusal reason"]' : '[data-operation-signature="Returning person (Client / Courier)"]')
              : '#return-complete-actions'
  const focusBlocker = (scope: HTMLElement) => {
    setFilter('All')
    setQuery('')
    focusOperationTarget(scope, blockerTarget)
  }
  useEffect(() => {
    onRegisterActions?.({
      canComplete: isOnline && canComplete,
      blockedReason: !isOnline ? 'Needs connection to complete' : blockedReason,
      dispatching,
      complete: () => completeRef.current(),
      isDirty,
      label: 'Confirm Return session',
      error: dispatchError,
      focusBlocker,
      discard: discardRestoredScan,
      progress: quantitiesVerified ? { done: backUnits, total: totalUnits } : undefined,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focusBlocker and discardRestoredScan are re-created each render; listing them would re-register the action bag on every render
  }, [onRegisterActions, isOnline, canComplete, dispatching, isDirty, dispatchError, blockedReason, blockerTarget, backUnits, totalUnits, quantitiesVerified])

  /* ── honest degradations, before any workspace chrome ──────────────────── */

  const notFound = !floorLoading && floorError === null && floor === null

  /*
   * Return runs at `On Rent` (`JOBS.Return.runsAt`) — `runFloorVerb` would
   * refuse any other stage by name, so the workspace says so up front instead
   * of letting the operator triage eighteen items into a guaranteed refusal.
   * The `BookingNotLoaded` pattern, kept: an honest named state, not an error,
   * and never another booking's gear under this number.
   */
  const stageBlock =
    floor === null
      ? null
      : floor.isCancelled
        ? `${floor.bookingNo} is cancelled. Return does not run on a cancelled booking.`
        : floor.isClosed
          ? `${floor.bookingNo} is Closed. Closed is final — nothing further is recorded.`
          : floor.stage !== 'On Rent'
            ? `Return runs at stage On Rent; ${floor.bookingNo} is at ${floor.stage}. ` +
              (floor.stage === 'Returned'
                ? 'This booking is already returned.'
                : floor.stage === 'Booked' || floor.stage === 'Packed'
                  ? 'The gear has not been handed over yet, so there is nothing to receive.'
                  : 'Nothing can be received here.')
            : null

  /* Money-free by construction — `lateBand` returns minutes and a band name,
     never a Paisa (§8.3). Computed against the render instant: while the gear
     is still out, "how late" is a question about now. */
  const overrun = floor?.returnAtAd && stageBlock === null ? lateBand(new Date(floor.returnAtAd), new Date()) : null

  // Floor scale (DEVICES.md item 3) is applied automatically by route in App.tsx's Shell, not here.
  return (
    <div className="floor-workspace-container floor-layout-container" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
      <PageBody
        loading={floorLoading}
        error={floorError}
        onRetry={() => setReload((n) => n + 1)}
        empty={notFound}
        noun={`booking ${id}`}
        skeleton="card"
        emptyTitle={`No booking matches ${id}`}
        emptyMessage="Check the booking number — nothing with this number exists, so there is nothing to receive."
      >
        {floor !== null && stageBlock !== null && (
          <EmptyState
            title={`Return is not available for ${floor.bookingNo}`}
            description={stageBlock}
            actionLabel={`Open booking ${floor.bookingNo}`}
            onAction={() => navigate(`/rentals/${id}`)}
          />
        )}

        {floor !== null && stageBlock === null && floor.linesPresence === 'absent' && (
          /* An absent embed is NOT an empty booking — the two must never be
             collapsed (bookingQuery.ts:110-113 records that defect). */
          <ErrorBanner
            title="Could not load this booking's lines"
            message="The booking loaded but its lines did not come back with it, so the checklist cannot be trusted. Retry before receiving anything."
            onRetry={() => setReload((n) => n + 1)}
          />
        )}

        {floor !== null && stageBlock === null && floor.linesPresence === 'present' && rows.length === 0 && (
          <EmptyState
            title={`${floor.bookingNo} has no live lines`}
            description="Every line on this booking is voided or none were added, so there is nothing to receive."
            actionLabel={`Open booking ${floor.bookingNo}`}
            onAction={() => navigate(`/rentals/${id}`)}
          />
        )}

        {floor !== null && stageBlock === null && floor.linesPresence === 'present' && rows.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
            {rows.some(row => row.assetId === null) && (
              <div id="return-quantity-verification">
                <p role={quantityError ? 'alert' : 'status'} style={{ margin: 0, color: quantityError ? 'var(--danger-text)' : 'var(--muted)' }}>
                  {quantityError ?? (quantitiesVerified ? 'Prior received quantities verified. Enter only the quantity received in this session.' : 'Verifying prior received quantities…')}
                </p>
                {!quantitiesVerified && <Button onClick={() => setQuantityReload(value => value + 1)}>Retry return quantities</Button>}
              </div>
            )}
            {restoredFromStorage && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                  borderRadius: 'var(--r-card)',
                  background: 'var(--select-bg)',
                  border: '1px solid color-mix(in srgb, var(--primary) 30%, transparent)',
                  fontSize: 'var(--t-meta)',
                  color: 'var(--select-fg)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="refresh" size={14} style={{ color: 'var(--primary)' }} />
                  <span>Restored in-progress return session from this device.</span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={discardRestoredScan}
                  style={{ fontSize: 'var(--t-meta)', padding: '0 8px' }}
                >
                  Start Fresh
                </Button>
              </div>
            )}
            {/* RULING 2026-10-25: inside the Operations popup the header's stage bar shows this progress and the shell's
                booking actions already carry View Booking, so the whole row is dropped there. */}
            {/* ── header ─────────────────────────────────────────────────── */}
            {!embedded && (
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--sp-lg)', flexWrap: 'wrap' }}>
              {!embedded && (
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                    <h1 style={{ margin: 0, fontSize: 'var(--t-h1)', fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.015em' }}>
                      Return &amp; Inspection Workspace
                    </h1>
                    {/*
                      ⭐ RULED (Rulings §7): the badge shows the CANONICAL stage —
                      never a seventh name, and never the seed build's
                      unconditional "Equipment In" chip. The mid-return signal is
                      the *job* chip beside it. Two axes, two chips. Law 11 on
                      both: icon + label + colour.
                    */}
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 'var(--sp-xs)',
                        height: 22,
                        padding: '0 9px',
                        // §3.3 — a status is --r-chip; --r-badge (999) is for
                        // numeric count badges only.
                        borderRadius: 'var(--r-chip)',
                        background: STATUS[statusToken(stage)].bg,
                        color: STATUS[statusToken(stage)].fg,
                        fontSize: 'var(--t-meta)',
                        fontWeight: 700,
                      }}
                    >
                      <Icon name="dot" size={9} />
                      {stage}
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 'var(--sp-xs)',
                        height: 22,
                        padding: '0 9px',
                        borderRadius: 'var(--r-badge)',
                        border: '1px solid var(--border)',
                        background: 'var(--card2)',
                        color: jobChip.tone,
                        fontSize: 'var(--t-meta)',
                        fontWeight: 700,
                      }}
                    >
                      <Icon name={jobChip.icon} size={11} />
                      Return job: {jobChip.label}
                    </span>
                  </div>
                  <div style={{ margin: '5px 0 0', fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>
                    <RentalIntelFromFloor floor={floor} context="return" role={user?.role ?? 'Client'}>
                      <Link to={`/rentals/${id}`} style={{ color: 'var(--link)', fontWeight: 600, textDecoration: 'none' }} className="identifier">
                        {floor.bookingNo}
                      </Link>
                    </RentalIntelFromFloor>
                    {floor.project ? ` · ${floor.project}` : ''}
                    {floor.clientName ? ` · ${floor.clientName}` : ''}
                  </div>
                </div>
              )}

              <div style={{ minWidth: 260, flex: 1 }}>
                <div style={{ display: 'flex', gap: 10, fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>
                  <span>Return Progress</span>
                  <span className="figure" style={{ marginLeft: 'auto', fontWeight: 700, color: 'var(--text)' }}>
                    {backUnits} / {totalUnits} ({pct}%)
                  </span>
                </div>
                <div aria-hidden style={{ height: 8, borderRadius: 'var(--r-badge)', background: 'var(--card2)', marginTop: 6, overflow: 'hidden' }}>
                  <div style={{ width: '100%', height: '100%', background: 'var(--success)', borderRadius: 'var(--r-badge)', transform: `scaleX(${pct / 100})`, transformOrigin: 'left', transition: 'transform var(--dur) var(--ease)' }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, fontSize: 'var(--t-meta)', color: outstandingUnits ? 'var(--progress-text)' : 'var(--success-text)', fontWeight: 600 }}>
                  <Icon name={outstandingUnits ? 'alert_triangle' : 'checklist'} size={12} />
                  {/* "Triaged", not "resolved": every row carries a mark, which
                      is not the same as every line being finished — a Not
                      Returned line is unresolved while it is still expected
                      (0003:399, RT-03). The rail's Session Gates card says which
                      of the two this session is. */}
                  {outstandingUnits ? `${outstandingUnits} unit${outstandingUnits > 1 ? 's' : ''} still outstanding` : 'Every item triaged'}
                  {missingRows.length > 0 && <span style={{ color: 'var(--danger-text)' }}>· {missingRows.length} not returned</span>}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 'var(--sp-sm)', alignItems: 'center', marginLeft: 'auto', alignSelf: 'flex-start', flexShrink: 0 }}>
                {/*
                  RT-06 / PK-22 — the same dead control PK-08 fixed on Packing,
                  given the same treatment: `Unavailable` + `disabled`, which is
                  the house pattern for an unbuilt control (`Header.tsx`'s
                  Notifications and Help, `Warehouses.tsx`'s Print Labels) and
                  states its reason on hover AND on a long-press, which is what
                  the warehouse tablet has.

                  Each clause of the reason was checked before it was written,
                  on 7 Sep 2026:
                   · nothing generates a return-report document — `grep -rn
                     "@media print" src/` is empty, so `window.print()` would
                     send this workspace's rails, filters and buttons to the
                     printer rather than a report;
                   · no PDF library is in `package.json` (dependencies and
                     devDependencies both scanned for pdf/jspdf/html2canvas/
                     docx/puppeteer — none);
                   · the one document generator that does exist,
                     `lib/printSlip.ts`, is an 80mm thermal RENTAL SLIP that
                     imports `formatMoney` and prints totals, deposit and
                     outstanding. It has no caller in `src/` outside its own
                     test, and wiring it here would put money on a warehouse
                     floor screen — Law 6, and §8.3 is why this file does not
                     import `lib/money` at all.
                */}
                {!embedded && (
                  <Button
                    icon="file"
                    onClick={handlePrintReturnReport}
                    loading={printing}
                    disabled={printing}
                  >
                    Print Return Report
                  </Button>
                )}
                <Link to={`/rentals/${id}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 12px', borderRadius: 'var(--r-btn)', border: '1px solid var(--btn-secondary-border)', background: 'var(--btn-secondary-bg)', color: 'var(--text)', fontSize: 'var(--t-meta)', fontWeight: 600, textDecoration: 'none' }}>
                  <Icon name="external_link" size={14} />
                  View Booking
                </Link>
              </div>
            </div>
            )}

            {/* ── §4 booking strip — read-only, no money (§8.3). Every cell is
                a real column off `fetchFloorBooking`; the seed build's
                hardcoded 2026-07-19 dates and invented times are gone. ── */}
            {/* RULING 2026-10-14 (R14-4): inside the shell/dock the sheet title and booking strip already say this. */}
            {!embedded && (
            <div className="floor-summary-bar">
              {[
                { l: 'Client', v: floor.clientName ?? '—', big: true },
                { l: 'Pickup', v: bsLabel(floor.pickupAtAd), s: floor.pickupAtAd ? formatAd(new Date(floor.pickupAtAd)) : undefined },
                { l: 'Expected Return', v: bsLabel(floor.returnAtAd), s: floor.returnAtAd ? formatAd(new Date(floor.returnAtAd)) : undefined },
                {
                  l: 'Actual Return',
                  v: bsLabel(floor.actualReturnAtAd),
                  s: floor.actualReturnAtAd ? formatAd(new Date(floor.actualReturnAtAd)) : 'not recorded yet',
                },
                {
                  l: 'Days',
                  v: floor.pickupAtAd && floor.returnAtAd ? String(rentalDays(floor.pickupAtAd, floor.returnAtAd, floor.rentalDayStart)) : '—',
                  s: 'Rental days',
                },
                { l: 'Status', v: floor.stage, big: true },
                { l: 'Return job', v: jobState },
                { l: 'Units', v: String(totalUnits) },
                { l: 'Delivery', v: deliveryTypeLabel(floor.deliveryType) },
              ].map((f) => (
                <div key={f.l} className="floor-summary-cell">
                  <div className="floor-summary-label">{f.l}</div>
                  <div className={`floor-summary-value ${f.big ? 'is-primary' : ''}`} style={{ color: ['Pickup', 'Return', 'Expected Return', 'Due back'].includes(f.l) && f.s ? 'var(--booking-date-text)' : undefined }}>
                    {f.v}
                  </div>
                  {f.s && <div className="floor-summary-sub" style={{ color: ['Pickup', 'Return', 'Expected Return', 'Due back'].includes(f.l) ? 'var(--booking-date-text)' : undefined }}>{f.s}</div>}
                </div>
              ))}
            </div>
            )}

            {/* §4 — overrun as informational text, never a fabricated "Late
                Return" flag. Computed by `lib/lateFee.lateBand` against the
                booking's REAL expected-return instant, so the floor and
                Finance can never disagree about how late a return is running.
                No monetary value comes back — that is why `lateBand` exists. */}
            {overrun !== null && overrun.band !== 'None' && (
              <div style={{ margin: '-6px 2px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <p style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--danger-text)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <Icon name="timer" size={12} />
                  {formatOverage(overrun.overageMinutes)} past expected return
                  <span style={{ fontWeight: 500, color: 'var(--text2)' }}>· {bandConsequence(overrun)}</span>
                </p>
                {canExtend && (
                  <CompactButton
                    label="Extend rental"
                    onClick={() => setShowExtendModal(true)}
                  />
                )}
              </div>
            )}

            {/* ── §5 scan bar ──────────────────────────────────────────────── */}
            <Card>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {/*
                  RT-08 — one control, because there was only ever one
                  behaviour. This was two buttons, `Scan Barcode` and `Scan QR`,
                  both calling `setShowScanner(true)`: the QR button did not
                  select QR, so one of the two labels was a promise the app did
                  not keep.

                  Checked before choosing which way to fix it, 7 Sep 2026:
                  `BarcodeScannerModalProps` has no initial-mode prop (its
                  `mode` is the workspace — 'pack' | 'handover' | 'return' |
                  'reset'), so no prop added by the packing batch is waiting to
                  be passed; `PackingWorkspace.tsx:1136-1137` still carries the
                  identical pair. And inside the modal the Serial / Barcode / QR
                  segmented control changes the input placeholder and nothing
                  else — `handleScanSubmit` matches on id, serial or asset tag
                  whichever mode is selected. So a QR button here could not have
                  selected a real mode even with a prop to pass; it would have
                  named a distinction that does not exist.

                  One button opens the scanner, where the mode selector lives.
                */}
                <button type="button" onClick={() => setShowScanner(true)} aria-label="Scan an item to mark it received" style={{ ...bigScanBtn, ...ACCENT_OUTLINE }}>
                  <Icon name="queues" size={16} /> Scan Item
                </button>
                <div style={{ flex: 1, minWidth: 180, display: 'flex', alignItems: 'center' }}>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search Equipment"
                    aria-label="Search equipment"
                    style={{ width: '100%', height: 44, padding: '0 12px', borderRadius: 'var(--r-btn)', border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)', fontSize: 'var(--t-ui)', fontFamily: 'inherit' }}
                  />
                </div>
              </div>
              <p style={{ margin: '9px 0 0', fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
                Scan any item to mark it received and record its condition. Nothing is written until the session completes.
              </p>
            </Card>

            <div className="operation-workspace-grid"
              data-floor-narrow={phone ? 'true' : undefined}
            >
              {/* ── centre — the triage list over the real rows ─────────────── */}
              <div style={{ minWidth: 0 }}>
                <FloorOfflineStatus verb="return" />
                <Card
                  title="Equipment Checklist"
                  bodyStyle={{ padding: 0 }}
                  action={
                    phone ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <Button icon="zap" onClick={checkInAllClean} disabled={!quantitiesVerified}>Check In All</Button>
                        <Button icon="camera" onClick={() => setShowScanner(true)}>Scan</Button>
                      </div>
                    ) : (
                      <>
                        <Button icon="zap" onClick={checkInAllClean} disabled={!quantitiesVerified}>Check In All Clean</Button>
                        <Button icon="camera" onClick={() => setShowScanner(true)}>Scan / Camera</Button>
                      </>
                    )
                  }
                >
                  <div className="floor-scanner-hud">
                    <form
                      onSubmit={handleAmbientBarcodeSubmit}
                      style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-xs)', width: '100%' }}
                    >
                      <div
                        className="floor-scanner-input-wrap"
                        style={{
                          outline:
                            scanPulse === 'success'
                              ? '2px solid var(--success, #22c55e)'
                              : scanPulse === 'error'
                              ? '2px solid var(--danger, #ef4444)'
                              : 'none',
                          boxShadow:
                            scanPulse === 'success'
                              ? '0 0 12px color-mix(in srgb, var(--success, #22c55e) 40%, transparent)'
                              : scanPulse === 'error'
                              ? '0 0 12px color-mix(in srgb, var(--danger, #ef4444) 40%, transparent)'
                              : 'none',
                          transition: 'outline var(--dur) var(--ease), box-shadow var(--dur) var(--ease)',
                        }}
                      >

                        <span className="floor-scanner-icon">
                          <Icon name="barcode" size={18} />
                        </span>
                        <Input
                          type="text"
                          ref={barcodeInputRef}
                          value={ambientBarcode}
                          onChange={(e) => setAmbientBarcode(e.target.value)}
                          placeholder="Scan or type barcode/serial number to check in gear…"
                          aria-label="Scan or type barcode to receive"
                          className="floor-scanner-input"
                        />
                        <span className="floor-scanner-enter-hint"><kbd>↵</kbd> Check In</span>
                      </div>
                      <Button type="submit" variant="secondary" style={{ minHeight: 44, padding: '0 16px', fontWeight: 600 }}>
                        {/* RULING 2026-09-23: one filled primary per workspace, and it is the completion gate. The ambient scan-to-check-in control is auxiliary — secondary, not primary. */}
                        Check In
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setShowScanner(true)}
                        style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
                      >
                        <Icon name="camera" size={16} />
                        Camera
                      </Button>
                    </form>
                  </div>
                  <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)' }}>
                    <SegmentedControl
                      ariaLabel="Filter return checklist items"
                      size="sm"
                      options={FILTERS.map((f) => ({
                        id: f,
                        label: f,
                        badge: filterCounts[f],
                      }))}
                      value={filter}
                      onChange={(val) => setFilter(val as (typeof FILTERS)[number])}
                    />
                  </div>

                  {phone ? (
                    /* Shell rule: tables become card rows below 768. One card
                       per row: serial + status + full-width triage buttons. */
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)', padding: 'var(--sp-sm)' }}>
                      {groupedVisible.map((r, i) => {
                        const s = stateOf(r)
                        const mark = verifiedMarks[r.key]
                        const tone = STATUS[ROW_TONE[s]]
                        return (
                          <Fragment key={r.key}>
                            {(i === 0 || groupedVisible[i - 1]?.group !== r.group) && (
                              <div style={{ padding: '10px 12px', background: 'var(--card2)', border: '1px solid var(--border)', borderRadius: 'var(--r-btn)', fontWeight: 700, color: 'var(--text)' }}>
                                <Icon name="package" size={16} /> {r.group}
                              </div>
                            )}
                            <article
                            className={`floor-card-item ${s === 'Returned' ? 'is-packed' : s === 'Not Returned' ? 'is-missing' : ''}`}
                            style={{ opacity: r.alreadyReturned ? 0.75 : 1 }}
                          >
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                                {r.name}
                                {r.qty > 1 && <span className="figure" style={{ fontWeight: 500, fontSize: 'var(--t-meta)', color: 'var(--muted)' }}> ×{r.qty}</span>}
                              </div>
                              {r.serial && (
                                <div style={{ marginTop: 4 }}>
                                  <EquipmentIntelFromFloor serial={r.serial} name={r.name} location={r.location} context="return" role={user?.role ?? 'Client'}>
                                    <Link to={`/inventory/${r.serial}`} className="floor-serial-badge" style={{ textDecoration: 'none' }}>
                                      <Icon name="barcode" size={11} />
                                      <span>{r.serial}</span>
                                    </Link>
                                  </EquipmentIntelFromFloor>
                                </div>
                              )}
                            </div>
                            {r.assetId === null && <ReturnQuantityControl row={r} mark={mark} disabled={dispatching} onChange={value => patchMark(r.key, { receivedQty: value })} />}
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 22, padding: '0 8px', borderRadius: 'var(--r-badge)', background: tone.bg, color: tone.fg, fontSize: 'var(--t-meta)', fontWeight: 600 }}>
                                <Icon name={s === 'Not Returned' ? 'alert_triangle' : s === 'Returned' ? 'return_arrow' : 'truck'} size={11} />
                                {s}
                              </span>
                              {r.alreadyReturned && (
                                <span style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', alignSelf: 'center' }}>earlier session</span>
                              )}
                              {mark?.condition && (
                                <span style={{ display: 'inline-flex', alignItems: 'center', height: 22, padding: '0 8px', borderRadius: 'var(--r-badge)', background: STATUS[CONDITION_TONE[mark.condition]].bg, color: STATUS[CONDITION_TONE[mark.condition]].fg, fontSize: 'var(--t-meta)', fontWeight: 600 }}>
                                  {mark.condition}
                                </span>
                              )}
                            </div>

                            {!r.alreadyReturned && s === 'Outstanding' && (
                              /* Full width, per the drawing: Mark Returned is
                                 the OK half; Not Returned is the Flag half. */
                              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--sp-sm)' }}>
                                <button
                                  type="button"
                                  onClick={() => receive(r.key)}
                                  disabled={!quantitiesVerified}
                                  style={{ minHeight: 44, borderRadius: 'var(--r-btn)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text)', fontSize: 'var(--t-meta)', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}
                                >
                                  Mark Returned
                                </button>
                                <button
                                  type="button"
                                  onClick={() => declareNotReturned(r.key)}
                                  disabled={!quantitiesVerified}
                                  style={{ minHeight: 44, borderRadius: 'var(--r-btn)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--danger-text)', fontSize: 'var(--t-meta)', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}
                                >
                                  Not Returned
                                </button>
                              </div>
                            )}
                            {!r.alreadyReturned && s !== 'Outstanding' && (
                              <button
                                type="button"
                                onClick={() => clearMark(r.key)}
                                style={{ minHeight: 44, borderRadius: 'var(--r-btn)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--text2)', fontSize: 'var(--t-meta)', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}
                              >
                                Undo
                              </button>
                            )}

                            {mark?.state === 'Returned' && (
                              <>
                                {getCinemaQcItem(r.name) && (
                                  <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="tap"
                                      onClick={() => toggleQcStatus(r.key, r.name, qcStatusMap[r.key] !== true)}
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 5,
                                        minHeight: 44,
                                        padding: '0 10px',
                                        borderRadius: 6,
                                        border: `1px solid ${qcStatusMap[r.key] === true ? 'var(--success, #22c55e)' : qcStatusMap[r.key] === false ? 'var(--danger, #ef4444)' : 'var(--border)'}`,
                                        background: qcStatusMap[r.key] === true ? 'color-mix(in srgb, var(--success, #22c55e) 15%, transparent)' : qcStatusMap[r.key] === false ? 'color-mix(in srgb, var(--danger, #ef4444) 15%, transparent)' : 'var(--card2)',
                                        color: qcStatusMap[r.key] === true ? 'var(--success-text, #22c55e)' : qcStatusMap[r.key] === false ? 'var(--danger-text, #ef4444)' : 'var(--text2)',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      <Icon name={qcStatusMap[r.key] === true ? 'check' : qcStatusMap[r.key] === false ? 'x' : 'camera'} size={12} />
                                      {qcStatusMap[r.key] === true
                                        ? getCinemaQcItem(r.name)!.passedLabel
                                        : qcStatusMap[r.key] === false
                                        ? getCinemaQcItem(r.name)!.failedLabel
                                        : `${getCinemaQcItem(r.name)!.label} (Tap to verify)`}
                                    </button>
                                  </div>
                                )}
                                <ConditionPicker
                                  value={mark.condition}
                                  onChange={(c) => handleConditionChange(r.key, c)}
                                  name={r.name}
                                />
                              </>
                            )}
                            {mark?.state === 'Returned' && (mark.condition === 'Damaged' || mark.condition === 'Lost') && (
                              <DamagePanel
                                mark={mark}
                                name={r.name}
                                onDescription={(v) => patchMark(r.key, { damageDescription: v })}
                                bookingId={floor?.id ?? null}
                                itemId={r.assetId}
                                evidenceStatus={savedEvidence}
                                quantity={quantityDamageProps(r, mark)}
                              />
                            )}
                            {mark?.state === 'Returned' && mark.returnedAtIso && (
                              <span style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
                                received {formatAdDateTime(mark.returnedAtIso)}
                              </span>
                            )}
                            </article>
                          </Fragment>
                        )
                      })}
                      {visible.length === 0 && (
                        <EmptyState
                          title="No items match these filters"
                          actionLabel="Clear all filters"
                          onAction={() => { setFilter('All'); setQuery('') }}
                        />
                      )}
                    </div>
                  ) : (
                    <DataTableShell ariaLabel="Items to return">
                      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
                        <thead>
                          <tr style={{ background: 'var(--th-bg)' }}>
                            {['#', 'Item', 'Serial', 'Qty', 'Status', 'Condition', 'Location', ''].map((h, i) => (
                              <th key={h || i} style={th}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {groupedVisible.map((r, i) => {
                            const s = stateOf(r)
                            const mark = verifiedMarks[r.key]
                            const tone = STATUS[ROW_TONE[s]]
                            const damaged = mark?.state === 'Returned' && (mark.condition === 'Damaged' || mark.condition === 'Lost')
                            return (
                              <Fragment key={r.key}>
                                {(i === 0 || groupedVisible[i - 1]?.group !== r.group) && (
                                  <tr style={{ background: 'var(--card2)' }}>
                                    <th colSpan={8} scope="rowgroup" style={{ ...th, height: 44, color: 'var(--text)' }}>
                                      <Icon name="package" size={16} /> {r.group}
                                    </th>
                                  </tr>
                                )}
                                <tr
                                  className={`floor-table-row ${s === 'Returned' ? 'is-packed' : s === 'Not Returned' ? 'is-missing' : ''}`}
                                  style={{ borderBottom: damaged ? undefined : '1px solid var(--border)', opacity: r.alreadyReturned ? 0.75 : 1 }}
                                >
                                  <td className="figure" style={{ ...td, width: 26, color: 'var(--muted)' }}>{i + 1}</td>
                                  <td style={td}>
                                    <span style={{ fontWeight: 600 }}>{r.name}</span>
                                    {getCinemaQcItem(r.name) && mark?.state === 'Returned' && (
                                      <div style={{ marginTop: 4 }}>
                                        <button
                                          type="button"
                                          onClick={() => toggleQcStatus(r.key, r.name, qcStatusMap[r.key] !== true)}
                                          style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 4,
                                            minHeight: 44,
                                            padding: '2px 8px',
                                            borderRadius: 4,
                                            border: `1px solid ${qcStatusMap[r.key] === true ? 'var(--success, #22c55e)' : qcStatusMap[r.key] === false ? 'var(--danger, #ef4444)' : 'var(--border)'}`,
                                            background: qcStatusMap[r.key] === true ? 'color-mix(in srgb, var(--success, #22c55e) 15%, transparent)' : qcStatusMap[r.key] === false ? 'color-mix(in srgb, var(--danger, #ef4444) 15%, transparent)' : 'var(--card2)',
                                            color: qcStatusMap[r.key] === true ? 'var(--success-text, #22c55e)' : qcStatusMap[r.key] === false ? 'var(--danger-text, #ef4444)' : 'var(--text2)',
                                            fontSize: 10,
                                            fontWeight: 700,
                                            textTransform: 'uppercase',
                                            letterSpacing: '0.04em',
                                            cursor: 'pointer',
                                          }}
                                          title="Toggle Optical / Sensor QC pass or flag damage"
                                        >
                                          <Icon name={qcStatusMap[r.key] === true ? 'check' : qcStatusMap[r.key] === false ? 'x' : 'camera'} size={10} />
                                          <span>
                                            {qcStatusMap[r.key] === true
                                              ? getCinemaQcItem(r.name)!.passedLabel
                                              : qcStatusMap[r.key] === false
                                              ? getCinemaQcItem(r.name)!.failedLabel
                                              : getCinemaQcItem(r.name)!.label}
                                          </span>
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ ...td, fontSize: 'var(--t-meta)' }}>
                                    {r.serial ? (
                                      <EquipmentIntelFromFloor serial={r.serial} name={r.name} location={r.location} context="return" role={user?.role ?? 'Client'}>
                                        <Link to={`/inventory/${r.serial}`} className="floor-serial-badge" style={{ textDecoration: 'none' }}>
                                          <Icon name="barcode" size={11} />
                                          <span>{r.serial}</span>
                                        </Link>
                                      </EquipmentIntelFromFloor>
                                    ) : (
                                      <span style={{ color: 'var(--muted)' }}>—</span>
                                    )}
                                  </td>
                                  <td className="figure" style={td}>
                                    {r.assetId === null ? <ReturnQuantityControl row={r} mark={mark} disabled={dispatching} onChange={value => patchMark(r.key, { receivedQty: value })} /> : r.qty}
                                  </td>
                                  <td style={td}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 20, padding: '0 8px', borderRadius: 'var(--r-badge)', background: tone.bg, color: tone.fg, fontSize: 'var(--t-meta)', fontWeight: 600 }}>
                                      <Icon name={s === 'Not Returned' ? 'alert_triangle' : s === 'Returned' ? 'return_arrow' : 'truck'} size={11} />
                                      {s}
                                    </span>
                                    {r.alreadyReturned && (
                                      <div style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', marginTop: 2 }}>earlier session</div>
                                    )}
                                    {mark?.state === 'Returned' && mark.returnedAtIso && (
                                      <div className="figure" style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', marginTop: 2 }}>
                                        {formatAdDateTime(mark.returnedAtIso)}
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ ...td, minWidth: 150 }}>
                                    {mark?.state === 'Returned' ? (
                                      <ConditionPicker
                                        value={mark.condition}
                                        onChange={(c) => handleConditionChange(r.key, c)}
                                        name={r.name}
                                        compact
                                      />
                                    ) : (
                                      <span style={{ color: 'var(--muted)' }}>—</span>
                                    )}
                                  </td>

                                  <td className="figure" style={{ ...td, fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>{r.location ?? '—'}</td>
                                  <td style={{ ...td, width: 186 }}>
                                    {/*
                                      `--sp-sm` (8px), not `--sp-xs` (4px), and the column
                                      widened 170 → 186 to absorb it.

                                      This is the one row in the four floor workspaces that
                                      renders TWO actions at once, and they are opposite
                                      outcomes: "Mark Returned" beside "Not Returned". At 4px
                                      apart their 44px `TouchTarget` hit areas would OVERLAP,
                                      and the later one in the DOM would win the tap — a
                                      worse failure than the small target it replaced,
                                      because it is invisible. The siblings in Packing,
                                      Handover and Reset keep `--sp-xs`: their pairs are
                                      mutually exclusive, so only one ever renders.
                                    */}
                                    <span style={{ display: 'flex', gap: 'var(--sp-sm)', justifyContent: 'flex-end' }}>
                                      {!r.alreadyReturned && s === 'Outstanding' && (
                                        <>
                                          <RowAction label="Mark Returned" disabled={!quantitiesVerified} onClick={() => receive(r.key)} />
                                          <RowAction label="Not Returned" disabled={!quantitiesVerified} onClick={() => declareNotReturned(r.key)} />
                                        </>
                                      )}
                                      {!r.alreadyReturned && s !== 'Outstanding' && <RowAction label="Undo" onClick={() => clearMark(r.key)} />}
                                    </span>
                                  </td>
                                </tr>
                                {damaged && mark && (
                                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                    <td colSpan={8} style={{ padding: '0 9px 10px', background: 'var(--card2)' }}>
                                      <DamagePanel
                                        mark={mark}
                                        name={r.name}
                                        onDescription={(v) => patchMark(r.key, { damageDescription: v })}
                                        bookingId={floor?.id ?? null}
                                        itemId={r.assetId}
                                        evidenceStatus={savedEvidence}
                                        quantity={quantityDamageProps(r, mark)}
                                      />
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            )
                          })}
                          {visible.length === 0 && (
                            <tr>
                              <td colSpan={8} style={{ padding: 'var(--sp-xl)', textAlign: 'center' }}>
                                <EmptyState
                                  title="No items match these filters"
                                  actionLabel="Clear all filters"
                                  onAction={() => { setFilter('All'); setQuery('') }}
                                />
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </DataTableShell>
                  )}

                  {/* §6.5 — two counters, never merged: units are not accessories.
                      The seed's accessory checklist had no real data source, so
                      the second counter is gone rather than faked. */}
                  <div style={{ margin: 12, padding: '10px 12px', borderRadius: 'var(--r-btn)', background: 'var(--card2)', border: '1px solid var(--border)', display: 'flex', gap: 'var(--sp-xl)', flexWrap: 'wrap', fontSize: 'var(--t-meta)' }}>
                    <span>
                      Items Not Returned: <b className="figure" style={{ color: missingRows.length ? 'var(--danger-text)' : 'var(--text)' }}>{missingRows.length}</b>
                    </span>
                    <span>
                      Damaged / Lost: <b className="figure" style={{ color: damagedRows.length ? 'var(--danger-text)' : 'var(--text)' }}>{damagedRows.length}</b>
                    </span>
                    <span style={{ color: 'var(--muted)' }}>
                      {outstandingRows.length > 0
                        ? `${outstandingRows.length} row(s) still outstanding — the booking stays On Rent until every line is terminal.`
                        : stillExpectedRows.length > 0
                          ? `All rows triaged — but ${stillExpectedRows.length} is still expected, so completing records this session and leaves the booking On Rent.`
                          : 'All rows resolved — completing this session dispatches the Return.'}
                    </span>
                  </div>
                </Card>
              </div>

              {/* ── right rail — progress, the gate checklist, the completion gate ── */}
              <OperationAside label="Return summary">
                {/* RULING 2026-10-25: inside the Operations popup the header's stage bar already shows this progress. */}
                {!embedded && (
                <Card title="Progress">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-md)' }}>
                    <Ring pct={pct} />
                    <div style={{ minWidth: 0 }}>
                      <div className="figure" style={{ fontSize: 'var(--t-h3)', fontWeight: 700, color: 'var(--text)' }}>
                        {totalUnits} units · {backUnits} back
                      </div>
                      <div style={{ fontSize: 'var(--t-meta)', color: 'var(--text2)', marginTop: 2 }}>
                        Return job: {jobChip.label}
                      </div>
                    </div>
                  </div>
                </Card>
                )}

                {/*
                  §12.1's session gates — every condition named, pass or fail,
                  inline in the rail. A blocked gate is never a toast (Law 12);
                  the reason stays on screen while the block lasts.
                */}
                <Card title="Session Gates">
                  <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {gates.map((g) => (
                      <div key={g.label} className={`floor-gate-row ${g.pass ? 'is-pass' : 'is-pending'}`}>
                        <Icon
                          name={g.pass ? 'checklist' : 'alert_triangle'}
                          size={14}
                          style={{ color: g.pass ? 'var(--success-text)' : 'var(--progress-text)', flexShrink: 0, marginTop: 1 }}
                        />
                        <span style={{ minWidth: 0, flex: 1 }}>
                          <span style={{ display: 'block', fontWeight: 600, color: g.pass ? 'var(--text)' : 'var(--progress-text)' }}>
                            {g.label}
                          </span>
                          {g.detail && <span style={{ display: 'block', color: 'var(--muted)', marginTop: 2 }}>{g.detail}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                  {/* §12.2 — information, not a gate: Return is multi-session.
                      RT-03 — the middle branch is the one that was missing: a
                      line declared Not Returned / Still expected is triaged but
                      not finished, and this used to read "All items resolved"
                      and promise a move to Returned. */}
                  <p style={{ margin: '9px 0 0', paddingTop: 9, borderTop: '1px solid var(--border)', fontSize: 'var(--t-meta)', color: 'var(--muted)', lineHeight: 1.45 }}>
                    {outstandingRows.length > 0
                      ? `${outstandingRows.length} item(s) still outstanding — this session can complete without them; the booking stays On Rent for a later session.`
                      : stillExpectedRows.length > 0
                        ? `${stillExpectedRows.length} item(s) are Not Returned and still expected back — this session completes and records them, and the booking stays On Rent so a later session can receive them. It moves to Returned once they arrive, or once their decision changes to one that ends the line.`
                        : missingRows.some((r) => marks[r.key]?.decision === undefined)
                          ? 'Every row is triaged, but a Not Returned row has no decision yet — choose one before completing, or the line cannot be ended.'
                          : 'Every item is received or its line is ended — completing dispatches the Return and moves the booking to Returned if the write is accepted.'}
                  </p>
                </Card>

                {!embedded && (
                  <button
                    type="button"
                    disabled={!isOnline || !canComplete || dispatching}
                    onClick={completeSession}
                    title={!isOnline ? 'Custody transitions require an internet connection (R-40)' : undefined}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      width: '100%',
                      minHeight: 56,
                      padding: '0 16px',
                      borderRadius: 'var(--r-btn)',
                      fontSize: 'var(--t-ui)',
                      fontWeight: 600,
                      fontFamily: 'inherit',
                      cursor: isOnline && canComplete ? 'pointer' : 'not-allowed',
                      ...(isOnline && canComplete ? BLUE_PRIMARY : { background: 'var(--card2)', color: 'var(--muted)', border: '1px solid var(--border)' }),
                    }}
                  >
                    <Icon name={isOnline ? 'checklist' : 'alert_triangle'} size={15} />
                    {dispatching
                      ? 'Recording…'
                      : !isOnline
                      ? 'Needs connection to complete'
                      : allResolved ? 'Complete Return' : 'Complete Session'}
                  </button>
                )}

                {/* Law 12 — inline and persistent, never a toast. This is what
                    the operator sees instead of being navigated away from a
                    session that was never recorded. */}
                {dispatchError && <ErrorBanner title="This return was not recorded" message={dispatchError} />}

                {/* RULING 2026-10-25: inside the Operations popup an empty "No items are Not Returned" card is not drawn. */}
                {(!embedded || missingRows.length > 0) && (
                <Card title="Items Not Returned">
                  {missingRows.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>No items are Not Returned.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {missingRows.map((r) => {
                        const mark = marks[r.key]
                        const reason = mark?.reason ?? ''
                        return (
                          <div key={r.key}>
                            <div style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>{r.name}</div>
                            {r.serial && <div className="identifier" style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>{r.serial}</div>}
                            <input
                              value={reason}
                              onChange={(e) => patchMark(r.key, { reason: e.target.value })}
                              placeholder={`Reason (min ${MIN_REASON} characters)`}
                              aria-label={`Reason ${r.name} was not returned`}
                              data-operation-target={reason.trim().length < MIN_REASON ? 'return-reason' : undefined}
                              /* Law 15 — a typed field on a touch device, inside a
                                 blocking gate: the Law 10 reason is entered here. */
                              style={{ width: '100%', minHeight: 44, marginTop: 5, padding: '0 8px', borderRadius: 'var(--r-input)', border: `1px solid ${reason.trim().length < MIN_REASON ? 'var(--danger)' : 'var(--input-border)'}`, background: 'var(--input-bg)', color: 'var(--text)', fontSize: 'var(--t-meta)', fontFamily: 'inherit' }}
                            />
                            {/* §8.5 — a decision, never a rupee figure, on this screen. */}
                            <select
                              value={mark?.decision ?? ''}
                              onChange={(e) => {
                                if (e.target.value === '') return
                                patchMark(r.key, { decision: e.target.value as NotReturnedDecision })
                              }}
                              aria-label={`Decision for ${r.name}`}
                              data-operation-target={!mark?.decision || mixedDecisionLines.includes(r.lineId) ? 'return-decision' : undefined}
                              style={{ width: '100%', minHeight: 44, marginTop: 6, borderRadius: 'var(--r-input)', border: `1px solid ${mark?.decision ? 'var(--input-border)' : 'var(--danger)'}`, background: 'var(--input-bg)', color: 'var(--text)', fontSize: 'var(--t-meta)', fontFamily: 'inherit' }}
                            >
                              <option value="" disabled>Choose a decision…</option>
                              {DECISIONS.map((d) => (
                                <option key={d} value={d}>{d}</option>
                              ))}
                            </select>
                            {/* RT-03 — what this decision does to the booking,
                                said where it is chosen. Icon + words, never
                                colour alone (Law 11). The engine answers it. */}
                            {mark?.decision !== undefined && !notReturnedDecisionEndsLine(mark.decision) && (
                              <p style={{ margin: '5px 0 0', display: 'flex', gap: 5, alignItems: 'flex-start', fontSize: 'var(--t-meta)', color: 'var(--progress-text)', lineHeight: 1.45 }}>
                                <Icon name="timer" size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                                <span>
                                  “{mark.decision}” keeps this line open and the booking On Rent. Choose a decision
                                  that ends the line if the item is not coming back.
                                </span>
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </Card>
                )}

                <Card title="Signatures & Attestation (B19, R-39)">
                  {hasFlaggedItems ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div
                        style={{
                          padding: '12px 14px',
                          borderRadius: 'var(--r-card)',
                          background: 'rgba(239, 68, 68, 0.08)',
                          border: '1px solid var(--danger-border, #fca5a5)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger, #dc2626)', fontWeight: 600, fontSize: 'var(--t-body)' }}>
                          <Icon name="alert_triangle" size={16} />
                          <span>Flagged Items Detected ({damagedRows.length + missingRows.length})</span>
                        </div>
                        <p style={{ margin: '6px 0 0', fontSize: 'var(--t-meta)', color: 'var(--text2)', lineHeight: 1.45 }}>
                          At least one unit is flagged damaged or missing. The returning person must sign once under the list of flagged items before Return can complete (B19).
                        </p>
                        <div style={{ margin: '8px 0 0', padding: '8px 10px', background: 'var(--card, #ffffff)', borderRadius: 'var(--r-subtle)', border: '1px solid var(--border)' }}>
                          <div style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>
                            Flagged items summary:
                          </div>
                          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>
                            {damagedRows.map((r) => (
                              <li key={r.key}>
                                <strong>{r.name}</strong> {r.serial ? `(${r.serial})` : ''} — Damaged: {marks[r.key]?.damageDescription || 'Pending description'}
                              </li>
                            ))}
                            {missingRows.map((r) => (
                              <li key={r.key}>
                                <strong>{r.name}</strong> {r.serial ? `(${r.serial})` : ''} — Not Returned ({marks[r.key]?.decision || 'Pending decision'}): {marks[r.key]?.reason || 'Pending reason'}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <p style={{ margin: '8px 0 0', fontSize: 'var(--t-meta)', fontStyle: 'italic', color: 'var(--text)' }}>
                          “returned by {sigReturning?.name || returningName || floor?.clientName || 'the returning person'} for {floor?.clientName || 'the client'}; the flagged items are as shown”
                        </p>
                      </div>

                      <SigRow
                        label="Returning person (Client / Courier)"
                        sig={sigReturning}
                        required={!refusedToSign}
                        onCapture={captureReturning}
                      />

                      {/* Refused to sign option */}
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--r-subtle)',
                          background: 'var(--bg-subtle, #f8fafc)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 'var(--t-body)', fontWeight: 500, color: 'var(--text)' }}>
                          <input
                            type="checkbox"
                            checked={refusedToSign}
                            onChange={(e) => setRefusedToSign(e.target.checked)}
                            aria-label="Client refused to sign"
                          />
                          <span>Client refused to sign (record refusal)</span>
                        </label>
                        {refusedToSign && (
                          <div style={{ marginTop: 8 }}>
                            <textarea
                              value={refusalReason}
                              onChange={(e) => setRefusalReason(e.target.value)}
                              placeholder="Reason client refused to sign (minimum 10 characters required)…"
                              aria-label="Refusal reason"
                              rows={2}
                              style={{
                                width: '100%',
                                minHeight: 48,
                                padding: '6px 8px',
                                borderRadius: 'var(--r-input)',
                                border: `1px solid ${refusalReason.trim().length >= MIN_REASON ? 'var(--input-border)' : 'var(--danger, #dc2626)'}`,
                                background: 'var(--input-bg)',
                                color: 'var(--text)',
                                fontSize: 'var(--t-meta)',
                                fontFamily: 'inherit',
                              }}
                            />
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 'var(--t-caption)', color: refusalReason.trim().length >= MIN_REASON ? 'var(--text-muted)' : 'var(--danger)' }}>
                              <span>Audited refusal allows Return to complete without stalling the floor.</span>
                              <span>{refusalReason.trim().length}/{MIN_REASON} chars min</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div style={{ padding: '8px 12px', borderRadius: 'var(--r-subtle)', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.25)', color: 'var(--success-text, #166534)', fontSize: 'var(--t-meta)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Icon name="check_circle" size={16} />
                      <span>Clean return — 0 flagged items. No signature is required (R-39).</span>
                    </div>
                  )}

                  <div style={{ marginTop: 12 }}>
                    <SigRow
                      label="Warehouse staff"
                      sig={sigWarehouse}
                      required={false}
                      {...(user && user.name.trim() !== ''
                        ? { onCapture: captureWarehouse }
                        : {
                            unavailable:
                              'The signed-in account carries no name, so a warehouse signature cannot be attested. The identity is the signed-in operator or there is no signature.',
                          })}
                    />
                  </div>
                  {/* §9 — optional, and uncapturable: no witness identity exists on this screen to sign as. */}
                  <SigRow label="Witness" sig={null} required={false} unavailable={WITNESS_UNAVAILABLE} />
                </Card>

                <Card title="Return Notes">
                  <textarea
                    value={sessionNotes}
                    onChange={(e) => setSessionNotes(e.target.value)}
                    placeholder="Notes for this return session (saved onto the session when it completes)…"
                    aria-label="Return session notes"
                    rows={3}
                    style={{ width: '100%', minHeight: 64, padding: '8px 9px', borderRadius: 'var(--r-input)', border: '1px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text)', fontSize: 'var(--t-meta)', fontFamily: 'inherit', resize: 'vertical' }}
                  />
                </Card>

                {/* Evidence counts come from saved files linked to the booking and units. */}
                <Card title="Evidence">
                  <OperationEvidenceStatus status={savedEvidence} bookingId={floor?.id} stage="Return" category="Inspection" />
                  <Link
                    to={`/rentals/${id}/evidence`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--link)', textDecoration: 'none' }}
                  >
                    <Icon name="external_link" size={14} />
                    Compare in Evidence
                  </Link>
                  <p style={{ margin: '5px 0 0', fontSize: 'var(--t-meta)', color: 'var(--muted)', lineHeight: 1.45 }}>
                    Damage photo counts include saved photos linked to each unit. Use Take / Upload Photo above to record return evidence.
                  </p>
                </Card>

                {scanLog.length > 0 && (
                  <div style={{ ...cardStyle, padding: 11 }}>
                    <div style={{ fontSize: 'var(--t-meta)', fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>Scan log</div>
                    {/* §8.3 — results are announced to screen readers. */}
                    <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-xs)' }}>
                      {scanLog.map((l, i) => (
                        <span key={i} style={{ fontSize: 'var(--t-meta)', color: l.startsWith('✕') ? 'var(--danger-text)' : 'var(--text2)' }}>
                          {l}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </OperationAside>
            </div>

            {/* §11 — footer. The single EXIT, and nothing else: the completion
                gate lives in the rail beside its blockers (spec 03 — exactly
                one primary per workspace). */}
            {!embedded && (
              <div style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 'var(--sp-md)', padding: '12px 14px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => (onCancel ? onCancel() : navigate(`/rentals/${id}`))}
                  style={{ minHeight: 44, padding: '0 14px', borderRadius: 'var(--r-btn)', border: '1px solid var(--border)', background: 'transparent', color: 'var(--danger-text)', fontSize: 'var(--t-meta)', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
                >
                  Cancel Return
                </button>
                {/* Was "Saving is automatic". Nothing on this screen autosaves —
                    triage lives in React state until the session dispatches —
                    and a false persistence claim beside a completion gate is the
                    worst place for one. */}
                <span style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
                  {/* Same correction as the header strip: this counts marks, not
                      finished lines (RT-03). */}
                  {outstandingRows.length
                    ? `${outstandingRows.length} item${outstandingRows.length > 1 ? 's' : ''} outstanding`
                    : 'Every item triaged'}
                  {' · Nothing is saved until the session completes — cancelling discards this triage'}
                </span>
              </div>
            )}

            <BarcodeScannerModal
              isOpen={showScanner}
              onClose={() => setShowScanner(false)}
              mode="return"
              bookingId={id}
              items={scannableUnits}
              onItemScanned={(item) => {
                receive(item.id, 'scan')
              }}
            />

            {activeSigningRole && (
              <SignOnGlassModal
                isOpen={Boolean(activeSigningRole)}
                onClose={() => setActiveSigningRole(null)}
                role={activeSigningRole}
                defaultName={
                  activeSigningRole === 'returning'
                    ? (returningName || floor?.clientName || '')
                    : (user?.name ?? 'Warehouse Staff')
                }
                bookingId={floor?.id}
                userId={user?.id}
                bookingNo={floor?.bookingNo ?? id}
                clientName={floor?.clientName}
                deliveryType={floor?.deliveryType}
                onSignComplete={handleSignComplete}
              />
            )}

            {showExtendModal && floor && (
              <ExtendRentalModal
                isOpen={showExtendModal}
                onClose={() => setShowExtendModal(false)}
                bookingId={floor.id}
                bookingNo={floor.bookingNo}
                client={floor.clientName}
                currentReturnDate={floor.returnAtAd}
                lines={floor.lines}
                onSuccess={(ext) => {
                  showSuccessToast('Rental Extended', `${ext.days} day${ext.days === 1 ? '' : 's'} added — new return ${ext.newReturnDate}`)
                  setShowExtendModal(false)
                  setReload((r) => r + 1)
                }}
              />
            )}

            {phone && !embedded && (
              <StickyFloorBar
                progress={{
                  current: backUnits,
                  total: totalUnits,
                  label: outstandingUnits ? `${outstandingUnits} remaining` : 'All items returned',
                  complete: allResolved,
                }}
                onScan={() => setShowScanner(true)}
                primaryAction={{
                  label: dispatching
                    ? 'Recording…'
                    : !isOnline
                    ? 'Needs connection to complete'
                    : allResolved ? 'Complete Return' : 'Complete Session',
                  onClick: completeSession,
                  disabled: !isOnline || !canComplete,
                  loading: dispatching,
                  icon: isOnline ? 'checklist' : 'alert_triangle',
                }}
              />
            )}
          </div>
        )}
      </PageBody>
    </div>
  )
}

const bigScanBtn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 'var(--sp-sm)', height: 44, padding: '0 18px', borderRadius: 'var(--r-btn)', fontSize: 'var(--t-ui)', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' } as const

/**
 * §6.3 — condition is a radio group, one value, never two. Supplying it is
 * what marks the line Inspected on the write side (`return_lines` CHECK :382
 * takes condition, inspector and time together).
 */
function ReturnQuantityControl({ row, mark, disabled, onChange }: {
  row: ReturnRow
  mark: Mark | undefined
  disabled: boolean
  onChange: (value: string) => void
}) {
  const valid = receivedThisSession(row, mark) !== null
  return <div style={{ whiteSpace: 'normal', minWidth: 140, fontSize: 'var(--t-meta)' }}>
    <p style={{ margin: '4px 0', color: 'var(--muted)' }}>
      {row.remainingQty === null ? 'Remaining quantity not verified' : `Previously received: ${row.priorReceived} · Remaining: ${row.remainingQty} of ${row.qty}`}
    </p>
    {!row.alreadyReturned && mark?.state === 'Returned' && <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      Received quantity
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={row.remainingQty ?? undefined}
        step={1}
        value={mark.receivedQty ?? ''}
        disabled={disabled || row.remainingQty === null}
        onChange={event => onChange(event.target.value)}
        aria-label={`Received quantity for ${row.name}`}
        aria-invalid={!valid}
        data-operation-target={!valid ? 'return-quantity' : undefined}
        style={{ minHeight: 44, width: 120, padding: '0 8px', borderRadius: 'var(--r-input)', border: `1px solid ${valid ? 'var(--input-border)' : 'var(--danger)'}`, background: 'var(--input-bg)', color: 'var(--text)', fontFamily: 'inherit' }}
      />
      {!valid && <span role="status" style={{ color: 'var(--danger-text)' }}>Enter a whole number from 1 to {row.remainingQty ?? 'the verified remaining quantity'}.</span>}
    </label>}
  </div>
}

function ConditionPicker({
  value,
  onChange,
  name,
  compact,
}: {
  value: ItemCondition | undefined
  onChange: (c: ItemCondition) => void
  name: string
  compact?: boolean
}) {
  return (
    <div role="radiogroup" aria-label={`Condition of ${name}`} data-operation-target={value === undefined ? 'return-condition' : undefined} style={{ display: 'flex', flexWrap: 'wrap', gap: compact ? 4 : 6 }}>
      {CONDITIONS.map((c) => {
        const on = value === c
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c)}
            style={{
              height: 'var(--tap)',
              minWidth: 'var(--tap)',
              padding: compact ? '0 7px' : '0 10px',
              borderRadius: 'var(--r-xs)',
              border: `1px solid ${on ? STATUS[CONDITION_TONE[c]].fg : 'var(--border)'}`,
              background: on ? STATUS[CONDITION_TONE[c]].bg : 'transparent',
              color: on ? STATUS[CONDITION_TONE[c]].fg : 'var(--text2)',
              fontSize: 'var(--t-meta)',
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {c}
          </button>
        )
      })}
    </div>
  )
}

interface QuantityDamageProps {
  /** This pass's received quantity, or null while it is not a valid number. */
  received: number | null
  damagedQty: string
  valid: boolean
  photos: number
  onDamagedQty: (value: string) => void
  onPhotoSaved: (evidenceFileId: string) => void
}

/**
 * A damaged/lost physical unit needs its OWN persisted evidence reference.
 * Damage-stage evidence is intentionally session-free: the photo is captured
 * before Return is committed and must not mint a second Return session.
 *
 * A damaged QUANTITY row has no unit to link a photo to, so its photos are kept
 * on the mark and linked to its quantity finding when Return is committed
 * (R-1222.16, 0345). Lost quantity still has no finding and stays blocked here.
 */
function DamagePanel({
  mark,
  name,
  onDescription,
  bookingId,
  itemId,
  evidenceStatus,
  quantity,
}: {
  mark: Mark
  name: string
  onDescription: (v: string) => void
  bookingId: string | null
  itemId: string | null
  evidenceStatus: ReturnType<typeof useOperationEvidence>
  quantity?: QuantityDamageProps | undefined
}) {
  const photos = mark.damagePhotos ?? 0
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 0 0' }}>
      <textarea
        value={mark.damageDescription ?? ''}
        onChange={(e) => onDescription(e.target.value)}
        placeholder={`Describe the ${mark.condition === 'Lost' ? 'loss' : 'damage'}`}
        aria-label={`Damage description for ${name}`}
        data-operation-target={!(mark.damageDescription ?? '').trim() ? 'return-damage' : undefined}
        style={{ width: '100%', minHeight: 46, padding: 7, borderRadius: 'var(--r-input)', border: `1px solid ${(mark.damageDescription ?? '').trim() === '' ? 'var(--danger)' : 'var(--input-border)'}`, background: 'var(--input-bg)', color: 'var(--text)', fontSize: 'var(--t-meta)', fontFamily: 'inherit', resize: 'vertical' }}
      />
      {quantity && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 'var(--t-meta)' }}>
          Damaged quantity
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={quantity.received ?? undefined}
            step={1}
            value={quantity.damagedQty}
            placeholder={quantity.received === null ? '' : String(quantity.received)}
            onChange={(event) => quantity.onDamagedQty(event.target.value)}
            aria-label={`Damaged quantity for ${name}`}
            aria-invalid={!quantity.valid}
            data-operation-target={!quantity.valid ? 'return-damage' : undefined}
            style={{ minHeight: 44, width: 120, padding: '0 8px', borderRadius: 'var(--r-input)', border: `1px solid ${quantity.valid ? 'var(--input-border)' : 'var(--danger)'}`, background: 'var(--input-bg)', color: 'var(--text)', fontFamily: 'inherit' }}
          />
          {quantity.valid
            ? <span style={{ color: 'var(--muted)' }}>Damaged units count as returned. They stay out of stock until repaired or written off.</span>
            : <span role="status" style={{ color: 'var(--danger-text)' }}>Enter a whole number from 1 to {quantity.received ?? 'the received quantity'}.</span>}
        </label>
      )}
      <div data-operation-target={!photos ? 'return-damage' : undefined}>
        {itemId ? (
          <OperationEvidenceStatus
            status={evidenceStatus}
            bookingId={bookingId}
            itemId={itemId}
            itemLabel={name}
            stage="Damage"
            category="Damage"
          />
        ) : quantity ? (
          <OperationEvidenceStatus
            status={evidenceStatus}
            bookingId={bookingId}
            itemLabel={name}
            stage="Damage"
            category="Damage"
            savedText={`${quantity.photos} damage photo(s) saved for ${name}.`}
            onPhotoUploaded={(saved) => { if (saved) quantity.onPhotoSaved(saved.id) }}
          />
        ) : (
          <p role="alert" style={{ fontSize: 'var(--t-meta)', color: 'var(--danger-text)' }}>
            This quantity-tracked line has no individual unit ID. A per-unit damage photo cannot be attached;
            keep Return blocked and ask inventory staff to resolve the unit assignment.
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * `unavailable` is the reason a row can never be signed on this screen (the
 * Witness, which has no identity to capture; the Warehouse row when the staff
 * record carries no name). It takes precedence over `onCapture`, which such a
 * row is not given at all — the Capture control renders through `Unavailable`
 * so the reason is attached on hover AND on a warehouse tablet's long-press,
 * rather than the row silently signing someone.
 */
function SigRow({
  label,
  sig,
  onCapture,
  required,
  disabled,
  unavailable,
}: {
  label: string
  sig: Sig | null
  onCapture?: (() => void) | undefined
  required: boolean
  disabled?: boolean | undefined
  unavailable?: string | undefined
}) {
  const capture = {
    minHeight: 44,
    padding: '0 12px',
    borderRadius: 'var(--r-xs, 6px)',
    border: '1px solid var(--border)',
    background: 'var(--card2)',
    fontSize: 'var(--t-meta)',
    fontWeight: 600,
    fontFamily: 'inherit',
    whiteSpace: 'nowrap' as const,
  }
  return (
    <div data-operation-signature={label} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-sm)', padding: '10px 0', borderBottom: '1px solid var(--border)' }}>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>{label}</span>
          {sig && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '1px 6px',
                borderRadius: 'var(--r-chip, 4px)',
                background: 'color-mix(in srgb, var(--success, #22c55e) 15%, transparent)',
                color: 'var(--success-text, #22c55e)',
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              <Icon name="check" size={10} />
              Sign-on-Glass
            </span>
          )}
        </div>
        {sig ? (
          <div style={{ marginTop: 4 }}>
            {sig.dataUrl ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                <div
                  style={{
                    height: 38,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: 'var(--input-bg, #090d16)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <img src={sig.dataUrl} alt={`Signature for ${sig.name}`} style={{ height: 32, maxWidth: 140, objectFit: 'contain' }} />
                </div>
                <div style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text)' }}>{sig.name}</div>
                  <div style={{ fontSize: 11 }}>{formatAdDateTime(sig.atIso)}</div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 'var(--t-meta)', color: 'var(--success-text)', marginTop: 2 }}>
                Signed · {sig.name} · {formatAdDateTime(sig.atIso)}
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize: 'var(--t-meta)', color: required ? 'var(--progress-text)' : 'var(--muted)', marginTop: 2 }}>
            {required ? 'Required before completion' : unavailable ? 'Optional — no witness recorded' : 'Optional'}
          </div>
        )}
      </div>
      {sig ? (
        <button
          type="button"
          onClick={onCapture}
          disabled={disabled}
          title="Re-sign"
          style={{
            ...capture,
            minHeight: 44,
            padding: '0 10px',
            fontSize: 'var(--t-meta)',
            color: 'var(--text2)',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          Re-sign
        </button>
      ) : unavailable ? (
        <Unavailable reason={unavailable}>
          <button type="button" disabled style={{ ...capture, color: 'var(--muted)', cursor: 'not-allowed' }}>
            Sign on Glass
          </button>
        </Unavailable>
      ) : (
        <button
          type="button"
          onClick={onCapture}
          disabled={disabled}
          style={{
            ...capture,
            color: 'var(--primary, #38bdf8)',
            border: '1px solid color-mix(in srgb, var(--primary, #2563eb) 40%, transparent)',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          Sign on Glass
        </button>
      )}
    </div>
  )
}


/**
 * The floor workspaces' compact row action.
 *
 * Was a private 22px-tall `<button>` with NO hit-area expansion, duplicated
 * byte-for-byte across ReturnWorkspace, PackingWorkspace, HandoverWorkspace and
 * ResetWorkspace — half of Law 15's 44px floor, on the four screens most often
 * used with gloves on a tablet. Replaced 25 Aug 2026 by the shared
 * `CompactButton`, which keeps the 22px paint and adds the 44px target.
 *
 * Aliased rather than renamed so the call sites below read unchanged.
 */
const RowAction = CompactButton

function Ring({ pct }: { pct: number }) {
  const r = 26
  const c = 2 * Math.PI * r
  return (
    <svg width={64} height={64} role="img" aria-label={`${pct}% returned`} style={{ flexShrink: 0 }}>
      <circle cx={32} cy={32} r={r} fill="none" stroke="var(--card2)" strokeWidth={7} />
      <circle
        cx={32}
        cy={32}
        r={r}
        fill="none"
        stroke="var(--success)"
        strokeWidth={7}
        strokeLinecap="round"
        strokeDasharray={`${(pct / 100) * c} ${c}`}
        transform="rotate(-90 32 32)"
      />
      <text x={32} y={36} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--text)">
        {pct}%
      </text>
    </svg>
  )
}

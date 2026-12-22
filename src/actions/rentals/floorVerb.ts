import { supabase } from '../../lib/supabase'
import { freshRead } from '../../lib/freshRead'
import { generateClientUuid, idempotentInsert, safeUpdate } from '../../lib/dataAccess'
import { deterministicUuid, operationSessionId } from '../../lib/deterministicId'
import { applyBookingTransition } from '../../lib/bookingTransition'
import { logAuditEvent } from '../../lib/audit'
import { captureError } from '../../lib/monitoring'
import { NON_PACKABLE_LINE_TYPES } from '../../lib/bookingLineTypes'
import { fetchHandoverPickupTotals, fetchResumableHandoverSession } from '../../lib/queries/handoverPickupTotals'
import { JOBS, type BookingStatus, type JobName } from '../../lib/workflow'
import type { ActionContext } from '../core'
import type {
  CleaningProblemState,
  Database,
  DeliveryMethod,
  HandoverLineState,
  ItemCondition,
  ItemQuantityState,
  NotReturnedDecision,
  OperationKind,
  PackingLineState,
  ReturnLineState,
} from '../../types/database'

/**
 * The update shape for one cleaning-queue entry.
 *
 * Added 25 Aug 2026. `CleaningQueueUpdate` was referenced at the `fields`
 * declaration below but declared nowhere, and `Database` sat imported and
 * unused directly above — the two halves of an alias that was never written.
 * Derived from the generated table type rather than hand-listed, so a column
 * added or renamed in a migration reaches this call site through `tsc` instead
 * of through a runtime PostgREST error.
 */
type CleaningQueueUpdate = Database['public']['Tables']['cleaning_queue_entries']['Update']

/**
 * # The four floor verbs, as one shape
 *
 * `Pack · Handover · Return · Reset` are not four transactions. They are one
 * transaction parameterised by `JOBS` (`src/lib/workflow.ts` §1.5), which
 * already holds every difference between them as data:
 *
 * ```
 *          runsAt      sets        so this file
 * Pack     Booked      Packed      guards the stage, writes a Packing session, advances
 * Handover Packed      On Rent     guards the stage, writes a Handover session, advances
 * Return   On Rent     Returned    guards the stage, writes a Return session, advances
 * Reset    Returned    null        guards the stage, writes the queue, advances NOTHING
 * ```
 *
 * The body is therefore written once:
 *
 *  1. **Resolve** the booking from a uuid or a `B-` number, reading no money.
 *  2. **Refuse** unless `bookings.stage === JOBS[job].runsAt`. That one clause
 *     is also the replay guard for the three session verbs: completing one
 *     advances the stage, so a double-submit finds the booking already past
 *     `runsAt` and is refused **by name** rather than writing a second session.
 *  3. **Write the operational record** — an `operation_sessions` row plus its
 *     line table and `session_line_movements`; for Reset the per-item
 *     `cleaning_queue_entries` rows, because Reset has no session at all.
 *  4. **Advance the stage** through `applyBookingTransition`, i.e. an INSERT
 *     into `booking_stage_transitions`, whose trigger (`0021`) is the only
 *     writer of `bookings.stage`.
 *
 *     ⚠ Corrected 6 Sep 2026. This said `0021:199` revokes that column from
 *     `authenticated` "so a hand-written UPDATE would be rejected anyway".
 *     That revoke is **inert** — `0094`'s header reproduces it: a column-level
 *     REVOKE cannot subtract from a table-level GRANT, every signed-in user is
 *     the same Postgres role, and a `PATCH /bookings {stage}` returned 204 and
 *     skipped three stages. `0094`'s `trg_bookings_stage_write_guard` is what
 *     actually shuts that door, and it was written today — check
 *     `schema_migrations` before assuming it is live. Going through the
 *     transition row was never merely tidy; it was the only thing keeping this
 *     file honest.
 *
 * ## Law 6 — nothing here reads or writes money
 *
 * These are the warehouse-facing verbs and Warehouse is money-blind. Every
 * SELECT below names its columns, and none of them is a money column:
 * `booking_lines.rate`, `discount_amount`, `supplier_cost` and `markup_amount`
 * are never selected, so a later `select('*')` cannot leak one by accident.
 *
 * ## Why the session is opened, filled, moved, then closed — in that order
 *
 * `0003_operations.sql:174` wants session close to be one transaction, and
 * PostgREST offers no client-side transaction to put it in. Rather than pretend,
 * the write order is chosen so that **every partial failure leaves a truthful
 * residue**: the session is inserted `'In Progress'`, its lines and movements
 * are written into it — which is also what `0003:235` requires, movements may
 * only be written while the parent session is In Progress — then the stage is
 * moved, and the session is sealed `'Completed'` **last**. A failure half-way
 * leaves an open session someone can see and finish. It never leaves a booking
 * that changed stage on work that was not recorded.
 *
 * ### The seal moved behind the stage on 6 Sep 2026 (PK-05)
 *
 * This deliberately overturns the earlier order, which sealed first and moved
 * the stage after, on the reading that a sealed-but-unmoved session was the
 * safer residue. It is not, and for Pack it is unrecoverable.
 * `operation_sessions_one_packing_per_booking` (`0003:152`) is a unique index
 * on `booking_id where operation = 'Packing'` — one Packing session per
 * booking, ever — and step 4 resumes only a session whose state is still
 * `'In Progress'`. So a transition refused *after* the seal left a `'Completed'`
 * session that cannot be resumed, a booking still at `Booked`, and a second
 * session the unique index refuses: the booking could never be packed again,
 * and the refusal an operator eventually saw was a constraint name.
 *
 * Sealing last inverts that. A refused transition now leaves the session open,
 * the next attempt resumes it, and nothing has been spent.
 *
 * The reverse failure is NEW and worth stating precisely, because the old order
 * could not produce it: `safeUpdate` throws, so if the stage moves and the seal
 * write then fails, the verb throws on a booking that HAS advanced, leaving its
 * session `'In Progress'` for a stage the job is finished with. Two questions
 * follow, and both were checked rather than assumed:
 *
 *   - Is the session recoverable? It is not spent — the unique index counts
 *     rows, not states, and step 4 will resume it. But the retry re-enters at
 *     the new stage, so whether `runFloorVerb` accepts it depends on the job's
 *     own gate; for Pack it will not, and the session simply stays open.
 *   - Does an open session harm anything? No, and this is the load-bearing
 *     claim: **nothing in `src/` reads `operation_sessions` outside this
 *     file** — verified by grep on 6 Sep 2026; every other mention is a comment
 *     naming the table, not a query. So an orphaned open session gates no
 *     screen, blocks no verb, and is visible to whoever looks at the row.
 *     `operation_sessions_one_in_progress` would refuse a SECOND open session
 *     for the same booking and operation, and nothing needs one.
 *
 * That is a strictly better trade than the one it replaced — an orphaned open
 * row against a permanently unpackable booking — but it is a trade, not a free
 * win, and the day something starts reading `operation_sessions` it needs
 * re-checking.
 *
 * What did **not** change is the half of the order the residue argument is
 * really about: lines and movements are still written before either the stage
 * or the seal, so no booking advances on work that was not recorded.
 *
 * That residue is only useful if the next attempt picks it up, so step 4 resumes
 * an `'In Progress'` session instead of opening a second one —
 * `operation_sessions_one_in_progress` (`0003:150`) would refuse a second one
 * anyway. And a session is closed only when the verb's own close gate is met
 * *and* the stage move it belongs to actually landed, except where the operation
 * is explicitly multi-session; see `CLOSES_WHILE_INCOMPLETE`, which is where the
 * Pack case is argued.
 *
 * ### A booking does not reach Returned on an item that is still expected (RT-03)
 *
 * Added 7 Sep 2026, and the same family as PK-05: a booking could reach a state
 * it could not leave. `TERMINAL_LINE_STATES.Return` answered terminality from
 * the line's STATE alone, so a line declared Not Returned carrying the decision
 * `'Still expected'` — the one member of `not_returned_decision` (`0001:96`)
 * that says the item is coming back later — counted as finished. The booking
 * advanced to Returned, `bookings.actual_return_at` was stamped on gear that was
 * still out, and every later Return was refused at step 1 by the stage guard
 * ("Return runs at stage On Rent"). The item the operator had just said was
 * still expected then had no verb left that could receive it.
 *
 * The rule is `0003:399`, not a preference: *"any unresolved Not Returned blocks
 * Stage 10 Completed"*. `Stage 10 Completed` is a retired 12-stage name;
 * `0015:116` maps `'Completed'` onto `'Returned'` and `workflow.ts`'s §1.4 table
 * (`Completed: { status: 'Returned' }`) says the same, so on the canonical six
 * it reads: an unresolved Not Returned line blocks the booking reaching
 * **Returned**. Terminality therefore reads the decision as well as the state —
 * `NOT_RETURNED_DECISION_ENDS_LINE`, asked through `lineIsTerminal`.
 *
 * ⚠ **What the DATABASE does about this today: nothing, in either direction.**
 * This matters because changing an engine gate that the database also enforces
 * would leave the two disagreeing. It does not, because the database enforces
 * neither half: `0003:161-171`'s close gates and `:340` / `:399`'s stage
 * conditions are all `TRIGGER REQUIRED` notes that no migration has ever
 * implemented, and `return_lines` is named in no migration outside `0003`
 * itself, a comment in `0016`, `0026`'s policies and `0042`'s FK additions
 * (grepped 7 Sep 2026). So this engine is not overruling a live rule; it is the
 * only place the rule exists at all.
 *
 * The exit is the screen the operator is already on. The booking stays On Rent,
 * so the Return workspace still opens, and a later session either receives the
 * line (`writeReturnLine` UPDATEs the row it already wrote) or re-declares it
 * with one of the three decisions that do end it. That is the difference from
 * the trap this replaces: unfinished, not unreachable.
 *
 * ## What this file deliberately does NOT do
 *
 * - **It does not evaluate the six session gates** (`0003:161-171`). Receiver
 *   verification, payment and deposit clearance, signatures and mandatory
 *   evidence are the workspace's gates, and three of them are money facts a
 *   money-blind verb may not read. They belong in the triggers `0003` marks
 *   `TRIGGER REQUIRED` and has never had. `TODO(decision)` — until those exist,
 *   this writes what the caller states happened and nothing more.
 * - ~~It does not set `bookings.actual_return_at`~~ — **it does, since 3 Sep
 *   2026** (BUG_AUDIT_LIFECYCLE RT-01), once, at the session that moves the
 *   booking to Returned. The earlier refusal read `dataAccess.ts`'s table-level
 *   switch as "bookings is Booqable's"; the integration spec masters at FIELD
 *   level ("every mapped field has exactly one master"), `booqable/map` maps no
 *   actual-return instant (only `planned_stops_at`), and the column's own
 *   comment names its writer: "Set by the Return workspace" (`0002:86`). So the
 *   stamp is an OS-native write to an OS-native field on a shared table, done
 *   with the action key like every other write here. `pushOrderStop` (the
 *   Booqable status write-back) stays unruled — PLAN §4.16 — and is not called.
 * - **It does not write a `Partial Pickup` flag.** `0003:340` wants one when a
 *   handover leaves lines Remaining; `0015:52-59` records that flag storage does
 *   not exist in this schema — `booking_flags`' CHECK admits four values and
 *   that is not one of them. The partial handover records itself fully and the
 *   stage simply stays at Packed. `TODO(decision)`.
 */

/* ── Input ──────────────────────────────────────────────────────────────── */

/** What happened to one booking line under this verb. Two outcomes, no third. */
export type FloorLineOutcome = 'done' | 'missing'

/**
 * One booking line, as the floor resolved it — the same shape for Pack,
 * Handover and Return, each mapping `outcome` onto its own line-state enum.
 *
 * Nothing here is inferred from the booking. A line the caller does not name is
 * a line nobody touched, and `0003:630` is explicit that absence is never
 * converted into a state.
 */
export interface FloorLineInput {
  /** `booking_lines.id` — a uuid. Must be a live line of this booking. */
  bookingLineId: string
  /** Default `'done'`. `'missing'` requires `reason`. */
  outcome?: FloorLineOutcome
  /** `product_units.id` per scanned serialised unit — one movement row each. */
  unitIds?: readonly string[]
  /** Serials, paired positionally with `unitIds` when both are given. */
  serials?: readonly string[]
  /**
   * Non-serialised lines only — the manually entered count. Ignored when
   * `unitIds`/`serials` are present, because then the count is the scan count.
   * Omitted on a `'done'` line means the line's whole required quantity.
   */
  qty?: number
  /** ≥ 10 characters — the DB CHECK behind every `missing_reason` in `0003`. */
  reason?: string
  /** Return only. Single-select; supplying it marks the line Inspected. */
  condition?: ItemCondition
  /** Return only, and mandatory on a `'missing'` line (`0003:378`). */
  notReturnedDecision?: NotReturnedDecision
  /**
   * Return only — the damage found on this line: one finding per damaged unit
   * of a serialised line, or ONE quantity finding (product + qty, no unit) on a
   * quantity line.
   *
   * `return_lines` carries ONE condition for the whole line (the worst), which
   * is why this rides alongside it: a finding names the unit, or for quantity
   * stock the product and how many (0345), and cannot be derived from the
   * line's condition. Before this existed the description and photo tally rode
   * `operation_sessions.notes` and no finding was ever raised
   * (BUG_AUDIT_LIFECYCLE RT-02).
   */
  damage?: readonly DamageFindingInput[]
  /** Pack only — the shelf the items came off. */
  warehouseLocation?: string
}

/**
 * One `cleaning_queue_entries` row as the reset floor resolved it.
 *
 * `unitIds` alone says *which* items were reset and nothing else, and the
 * screen that dispatches Reset has always known more than that: who cleaned the
 * unit, who checked it, whether the check was skipped and why, and whether the
 * item carries a problem. Every one of those is a column on
 * `cleaning_queue_entries` (`0003:859-887`), so it is carried here rather than
 * collected on screen and dropped at the boundary.
 *
 * ⚠ `cleaned_by` and `qc_by` are `users.id` — uuids, not names. There is no
 * text column for a person on this table, so a typed name has nowhere truthful
 * to go and must not be sent.
 */
/**
 * One damage finding, as the floor stated it.
 *
 * Deliberately carries no cost: `damage_findings.estimated_cost` is "NULL until
 * a Manager or Billing user enters it at approval. Warehouse has no cost field
 * at all" (`0003:488`), and `0034` revokes SELECT on that column from
 * `authenticated` outright. A money-blind verb neither reads nor writes it.
 */
export type DamageFindingInput = UnitDamageFindingInput | QuantityDamageFindingInput

/** Damage on one serialised unit — unchanged since RT-02. */
export interface UnitDamageFindingInput {
  /** `product_units.id`. */
  unitId: string
  /** What the floor recorded on the unit. Written to `damage_type`; see `SEVERITY_NOT_ASSESSED`. */
  condition: 'Damaged' | 'Lost'
  /** Free text from the floor — `damage_findings.description` is NOT NULL (`0003:457`). */
  description: string
}

/**
 * Damage on quantity (non-serialised) stock: no unit, the product and how many.
 *
 * RULING 2026-12-22 (R-1222.13, R-1222.16): the damaged units count as returned
 * (the line's receipt includes them, so the booking's hold on them is released),
 * the open finding blocks Close, and the units stay out of availability until a
 * repair or write-off clears the finding (0345).
 */
export interface QuantityDamageFindingInput {
  /** `products.id` — must be the line's own product (`GATE:damage.quantity.line`). */
  productId: string
  /** How many of the units received in this pass are damaged; 1 or more. */
  qty: number
  /** Only Damaged: lost quantity is still a Not Returned line, not a finding. */
  condition: 'Damaged'
  description: string
  /** `evidence_files.id` of the damage photos, linked to the finding by its id (0345 photo gate). */
  evidenceFileIds: readonly string[]
}

export function isQuantityDamage(d: DamageFindingInput): d is QuantityDamageFindingInput {
  return (d as QuantityDamageFindingInput).productId !== undefined
}

/** The one quantity finding a line carries, if any. */
function quantityDamageOf(line: FloorLineInput): QuantityDamageFindingInput | undefined {
  return (line.damage ?? []).find(isQuantityDamage)
}

export interface ResetEntryInput {
  /** `cleaning_queue_entries.unit_id` — a `product_units.id`. Optional for quantity rows. */
  unitId?: string
  /** `booking_lines.id` for quantity rows. */
  lineId?: string
  /** `users.id` of whoever ticked the cleaning checklist. Stamps `clean_completed_at` with it. */
  cleanedBy?: string
  /** `users.id` of whoever performed QC. */
  qcBy?: string
  /**
   * `0003:887` — a self-approved check is not a check. QC by the cleaner is
   * legal only when it is declared skipped and given a reason; anything else
   * with `qc_by = cleaned_by` is rejected by the CHECK.
   */
  qcSkipped?: boolean
  /**
   * W43, L7, T2-13: True when the cleaner passed their own QC because they were
   * alone on shift ("I am alone on shift" ticked). Replaces the hard refusal of
   * `qc_by = cleaned_by` when `qcSkipped` is false. Audited.
   */
  qcSelfChecked?: boolean
  /** Mandatory when `qcSkipped`, and written to audit (`0003:882`). */
  qcSkipReason?: string
  /** The reason an earlier QC pass failed, carried onto the record that finally passed. */
  qcFailReason?: string
  /**
   * `0003:881`. Anything other than `'No Problems'` routes the item out of the
   * batch, so it records the problem and **no** `reset_completed_at` — the item
   * was not reset, it was routed.
   */
  problemState?: CleaningProblemState
  /**
   * The damage the cleaner found, when `problemState` is `'Damaged'`.
   *
   * Written as a `damage_findings` row with `source = 'Cleaning'`, parented on
   * the queue entry (`damage_findings_parent_matches_source`, `0003:474`).
   * Before this existed an exception row was never even dispatched, so a unit
   * marked Damaged at reset left no record anywhere
   * (BUG_AUDIT_LIFECYCLE RS-03).
   *
   * Unlike the Return path, the cleaning screen collects a real type and a real
   * severity from fixed lists (`data/reset.ts` — Cosmetic/Functional/Structural
   * and Low/Medium/High), so these columns take the floor's own words rather
   * than the "no scale is ruled" placeholder. `TODO(decision)`: those two lists
   * live in the UI, and `0003:486` still wants the severity scale ruled before
   * the column becomes an enum.
   */
  damageType?: string
  damageSeverity?: string
  /** The cleaner's description. `damage_findings.description` is NOT NULL (`0003:457`). */
  problemReason?: string
}

export interface FloorVerbInput {
  /**
   * **R-06 — the named reason for handing over with money outstanding.**
   *
   * Since `0090` the database no longer blocks handover on an unpaid balance or
   * an unpaid deposit; it asks for a reason, records it in `audit_events` with
   * both amounts as they stood, and still refuses when none is given. Passing it
   * here is what turns "blocked" into "allowed, and attributable".
   *
   * Ignored by every verb except the one that moves a booking to On Rent — the
   * other stages have no money gate to override.
   */
  overrideReason?: string

  /**
   * `bookings.id` (uuid) or `bookings.booking_no` (`B-` + digits).
   *
   * ⚠ Corrected 15 Aug 2026 — this said `BK-YYYY-NNNN`. See the same correction
   * in `confirmRental.ts` above `UUID_RE` for the live CHECK it was read
   * against; nothing here depended on the shape, only on "uuid or not".
   */
  bookingRef: string
  /** Pack / Handover / Return. Required — an empty list is refused. */
  lines?: readonly FloorLineInput[]
  /** Finish an existing handover with recorded pickup movements, without new marks. */
  resumeSessionId?: string
  /** Reset only: `cleaning_queue_entries.unit_id` for each item that was reset. */
  unitIds?: readonly string[]
  /** Reset only: `booking_lines.id` for each quantity line that was reset. */
  lineIds?: readonly string[]
  /**
   * Handover only — gate 1's two facts, checked against the receiver's physical
   * ID at the counter. They ride `operation_sessions.government_id_verified` /
   * `booking_authorization_verified` (0003:66-67). Both columns are NOT NULL
   * DEFAULT false, and until this field existed every session recorded both as
   * false while the screen said they "ride the session as gate 1"
   * (BUG_AUDIT_LIFECYCLE HO-02).
   */
  governmentIdVerified?: boolean
  bookingAuthorizationVerified?: boolean
  /**
   * Handover only — Gate 1 override reason when receiver ID/authorization cannot be checked (T2-04, D2).
   * Any staff member allowed to hand over may override with a reason of at least 10 characters.
   */
  gate1OverrideReason?: string
  /**
   * Reset only, and the fuller form of `unitIds`: the same items with the
   * record the floor actually made. When both are given this one wins; a caller
   * that passes only `unitIds` gets `{ unitId }` entries and stamps nothing but
   * the reset time, which is exactly what it used to do.
   */
  resetEntries?: readonly ResetEntryInput[]
  /** Free text onto `operation_sessions.notes` (`0003:80`). Ignored by Reset, which has no session. */
  notes?: string
  /** Law 8 — the action key, minted where the user acted, not at send time. */
  clientUuid?: string
  /** AD/UTC (Law 7). Defaults to now. */
  occurredAt?: string
  /**
   * Handover and Return signatures captured at session close.
   * - Handover: gate.handover.agreement_unsigned
   * - Return: gate.return.damage_unsigned (T2-19, B19, R-39)
   */
  signatures?: readonly SignatureInput[]
  /** Return only (T2-19, B19) — staff ticks "Refused to sign" if person refuses to sign under flagged items. */
  signatureRefused?: boolean
  /** Mandatory reason when signatureRefused is true (≥10 chars). */
  signatureRefusalReason?: string
}

/**
 * One signature captured at the handover or return session close.
 *
 * The `signatures` table (`0003:518`) requires a row for at least one signatory
 * before the DB stage-gate (`0115:325`, `0116:226`) will let the booking move to
 * On Rent. For Return with flagged damage/missing items (`0242`), a 'Returning person'
 * signature is required before completing Return (or recorded refusal).
 */
export interface SignatureInput {
  /** `'Receiver'`, `'Warehouse staff'`, `'Driver'`, or `'Returning person'`. */
  role: 'Receiver' | 'Warehouse staff' | 'Driver' | 'Returning person'
  /** Signer's display name from real records (client name or operator name). */
  signerName: string
  /** ISO-8601 UTC — the instant the operator tapped "Sign". Law 7. */
  signedAt: string
  /** Whether this role is required. Receiver and Warehouse staff are always required. */
  isRequired: boolean
  /** Stored signature PNG evidence file reference (T2-02). */
  evidenceFileId?: string | null | undefined
}

export interface FloorVerbResult {
  success: true
  /** The booking's uuid, whatever form `bookingRef` arrived in. */
  bookingId: string
  /** `operation_sessions.id`, or `null` for Reset, which has no session. */
  sessionId: string | null
  /**
   * Whether that session was closed. `false` means it was deliberately left
   * `'In Progress'` because lines remain — the Pack case (`0003:174`), where the
   * same session is resumed rather than a second one opened — and `null` for
   * Reset, which has no session to close. Stated rather than implied: a caller
   * that read `success: true` as "the session is finished" would be wrong.
   */
  sessionClosed: boolean | null
  /** Rows written or updated in this verb's line table. */
  lines: number
  /** Rows written to `session_line_movements`. */
  movements: number
  /** Queue entries whose `reset_completed_at` was set. Reset only. */
  unitsReset: number
  /** `damage_findings` rows raised — Return only, one per damaged or lost unit. */
  damageFindings: number
  /**
   * `cleaning_queue_entries` rows raised by this call — Return only, one per
   * serialised unit that actually came back. Zero on the other three verbs, and
   * zero on a Return that re-received lines already queued.
   */
  queued: number
  /** The stage move that landed, or `null` when none was made. */
  stage: { from: BookingStatus; to: BookingStatus } | null
  /**
   * `booking_lines.id`s that are not yet at a terminal state for this verb, and
   * are therefore why `stage` is `null`. Empty when the stage moved, and always
   * empty for Reset, which sets no stage by design (§1.5).
   */
  stageHeldBy: readonly string[]
}

/* ── Static per-verb facts ──────────────────────────────────────────────── */

/**
 * `operation_sessions.operation` for each verb.
 *
 * ⚠ Deliberately NOT `JOBS[job].sessions`. `workflow.ts:90` says "Handover and
 * Return are session-based; Pack and Reset are not", but `0003_operations.sql`
 * disagrees for Pack: `operation_sessions_operation_is_a_session` (:88) admits
 * `'Packing'`, and `operation_sessions_one_packing_per_booking` (:152) exists
 * precisely to cap Packing at **one** session per booking. Read together,
 * `sessions: false` on Pack means "not multi-session", not "no row" — Reset is
 * the only verb with genuinely no session (`0003:855-857`). This file writes to
 * the database, so it is keyed on the database. `TODO(decision)`:
 * `workflow.ts`'s wording should be narrowed to say that.
 */
const SESSION_OPERATION: Record<JobName, OperationKind | null> = {
  Pack: 'Packing',
  Handover: 'Handover',
  Return: 'Return',
  Reset: null,
}

/** The line table each session verb owns. Reset owns none — it has no lines. */
const LINE_TABLE = {
  Pack: 'packing_lines',
  Handover: 'handover_lines',
  Return: 'return_lines',
} as const

/**
 * RULING 2026-10-23 (P0-B second half, migration 0171): the floor-verb slug the
 * operations_grants table keys on. The three custody verbs are ALSO gated
 * fail-closed inside apply_booking_stage_transition, so this mapping only
 * decides what the early, truthful assert below asks about.
 */
const GRANT_SLUG: Record<JobName, 'pack' | 'handover' | 'return' | 'reset'> = {
  Pack: 'pack',
  Handover: 'handover',
  Return: 'return',
  Reset: 'reset',
}

/**
 * The line states that satisfy this verb. A line short of one of these is why a
 * stage does not move — and, for Pack alone, why its session also stays open.
 *
 * ⚠ Corrected 7 Sep 2026. This said all three came "straight out of `0003`'s own
 * **close gates**". Only Pack's did. `0003:170` is a close gate — "a Packing
 * session may not close unless every required `packing_lines` row is Packed,
 * Missing-with-reason, or Replaced". The other two citations are STAGE
 * conditions, and `0003:172` says so in as many words: *"'Items Handed Over' /
 * 'Items Returned' must never block a close - they are booking conditions
 * deciding the stage, not session gates."* `:340` is "the booking reaches Stage
 * 6 On Rent only when every line is Picked Up or Missing-with-reason"; `:399` is
 * "any unresolved Not Returned blocks Stage 10 Completed". The behaviour was
 * already right — `CLOSES_WHILE_INCOMPLETE` is what keeps the two questions
 * apart — but the prose named the wrong rule, which is how the Return entry came
 * to be read as a complete answer when it is not one.
 *
 * ⚠ **Necessary, not sufficient — RT-03, 7 Sep 2026.** `:399` blocks the stage
 * on an *unresolved* Not Returned line, and a line's state cannot say whether it
 * is resolved; `not_returned_decision` says that. Membership in this list is now
 * the first half of the question and `lineIsTerminal` is the whole of it. Ask it
 * through that function, never by testing this list directly.
 */
const TERMINAL_LINE_STATES: Record<keyof typeof LINE_TABLE, readonly string[]> = {
  Pack: ['Packed', 'Missing', 'Not Required', 'Replaced'],
  Handover: ['Picked Up', 'Missing'],
  Return: ['Returned', 'Not Returned'],
}

/**
 * Which `not_returned_decision` ENDS a line, and which leaves it open.
 *
 * `0001:96`'s enum has four members and only one of them resolves nothing:
 * `'Still expected'` states, in words, that the item is coming back later. The
 * other three each end the line's return by naming what happens instead of a
 * return. That reading is what `0003:399`'s "unresolved" turns on, and it is the
 * only part of this the specs settle.
 *
 * Written as a `Record` keyed on the enum rather than as a list of the three, so
 * a fifth member added to `not_returned_decision` fails `tsc` here instead of
 * quietly defaulting to "finished" — which is the exact shape of the defect this
 * replaces.
 *
 * `TODO(decision)` — what the specs do NOT settle, and this deliberately does not
 * invent:
 *   - how long a booking may sit at On Rent on a 'Still expected' line, and what
 *     surfaces it. Today the only escape is an operator opening the Return
 *     workspace again and either receiving the line or re-declaring it. There is
 *     no reminder, and `booking_flags` has no writer in `src/`.
 *   - whether 'Charge replacement' / 'Insurance claim' / 'Write off' are also
 *     "unsettled" for the LATER gate — `0003:399`'s second clause, "any unsettled
 *     Damaged blocks Stage 11 Closed" — which is a Close question, not this one.
 *     They end the line here because they end the *return*; nothing in this file
 *     claims the money behind them is settled, and it may not read it (Law 6).
 */
const NOT_RETURNED_DECISION_ENDS_LINE: Record<NotReturnedDecision, boolean> = {
  'Still expected': false,
  'Charge replacement': true,
  'Insurance claim': true,
  'Write off': true,
}

/**
 * Does this decision finish the line, or is the item still expected back?
 *
 * Exported so `ReturnWorkspace` can tell the operator what completing will do
 * without answering the question a second time (Law 1 — the engine owns the
 * rule, the page renders it). A screen that re-listed the three would drift the
 * day a fifth member is added.
 *
 * `null` — a `'Not Returned'` row with no decision, which
 * `return_lines_not_returned_needs_reason_and_decision` (`0003:378`) does not
 * allow to exist — answers `false`. Nothing has been decided, so nothing is
 * resolved, and holding the booking at On Rent is the recoverable side of that
 * call: the line can still be received or re-declared.
 */
/*
 * ⚠ TODO(decision) — the SECOND question RT-03's fix answers, which nobody ruled.
 *
 * Holding the booking at On Rent for one 'Still expected' line also holds every
 * unit that DID come back. `enqueueReturnedUnits` writes their
 * `cleaning_queue_entries` rows before the stage decision, but `JOBS.Reset.runsAt`
 * is `'Returned'` (`lib/workflow.ts`), so Reset refuses the booking by name and
 * those units sit in the cleaning queue, out of stock, until the last item
 * physically arrives or its decision is changed.
 *
 * 'Still expected' is the everyday case — "the client is bringing it tomorrow" —
 * so this trades one late item against a whole booking's returned gear. That is
 * a business call, and it was made HERE, in code, by fixing RT-03: it is not in
 * `0003:399` (which only says an unresolved Not Returned blocks the stage) and
 * no ruling covers it.
 *
 * The alternative — let Reset run per unit rather than per booking stage — is a
 * real design, not a tweak, and is filed as RT-09. Recorded rather than decided.
 */
export function notReturnedDecisionEndsLine(decision: NotReturnedDecision | null): boolean {
  if (decision === null) return false
  return NOT_RETURNED_DECISION_ENDS_LINE[decision]
}

/**
 * May this verb's session close while lines are still short of the states above?
 *
 * **Pack: no, and this is not a preference.** `0003:170` — "a Packing session
 * may not close unless every required `packing_lines` row is Packed,
 * Missing-with-reason, or Replaced" — and `operation_sessions_one_packing_per_booking`
 * (`0003:152`, corrected 6 Sep 2026 from `:156`, which is the unrelated
 * forward-only-session comment) is a unique index allowing a booking exactly
 * **one** Packing session, ever. Closing a partial pack therefore spends the
 * only session the booking is allowed and leaves it permanently unpackable: the
 * next Complete Packing is refused by a unique-constraint violation, not by any
 * rule an operator can read. The session stays `'In Progress'` and the next pack
 * resumes it — which is also what `0003:235` requires, since movements may only
 * be written while the parent session is In Progress.
 *
 * That same index is why the stage move is now attempted **before** the seal
 * rather than after it — this constant closed one route to a spent Packing
 * session and PK-05 closed the other. See the header.
 *
 * **Handover and Return: yes.** They are multi-session by design — `0003:129`,
 * the morning collection is 1 and the evening collection is 2 — so a collection
 * that leaves lines Remaining closes on its own and the next one opens beside
 * it. `0003:181` is explicit that "Items Handed Over"/"Items Returned" are
 * booking conditions deciding the stage and "must never block a close".
 */
const CLOSES_WHILE_INCOMPLETE: Record<keyof typeof LINE_TABLE, boolean> = {
  Pack: false,
  Handover: true,
  Return: true,
}

/** `0003:224-227` — the resulting item state is fixed by the parent operation. */
const MOVEMENT_STATE: Record<JobName, ItemQuantityState | null> = {
  Pack: null, // "Packing does not move the item out of the warehouse."
  Handover: 'Picked Up',
  Return: 'Returned', // narrowed per line by `returnMovementState`
  Reset: null,
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIN_REASON = 10

/**
 * `damage_findings.severity` is NOT NULL and has no ruled scale — the column's
 * own comment says so: *"no spec states the severity scale values, so this
 * stays text until Babin sets them. It becomes an enum the moment the scale is
 * decided"* (`0003:486`).
 *
 * So the row says the scale does not exist rather than inventing a value for
 * it. `TODO(decision)` — when the scale is ruled, this constant becomes the
 * assessment the floor (or the approver) actually makes, and these rows are
 * the ones to migrate.
 */
const SEVERITY_NOT_ASSESSED = 'Not assessed — no severity scale is ruled (0003:486)'

/**
 * `unitIds` and `resetEntries` are the same list at two levels of detail, so
 * every Reset path reads it through here and none of them has to know which
 * form the caller used.
 */
function resetEntriesOf(input: FloorVerbInput): readonly ResetEntryInput[] {
  if (input.resetEntries !== undefined) return input.resetEntries
  const unitEntries = (input.unitIds ?? []).map((unitId) => ({ unitId }))
  const lineEntries = (input.lineIds ?? []).map((lineId) => ({ lineId }))
  return [...unitEntries, ...lineEntries]
}

/**
 * Gate 1's two facts as `operation_sessions` columns — only the ones the
 * caller actually stated. An omitted field is left to the column default
 * (false) on insert and untouched on a resumed session; `undefined` is never
 * written as a value.
 */
function gateOneFacts(input: FloorVerbInput): { government_id_verified?: boolean; booking_authorization_verified?: boolean } {
  return {
    ...(input.governmentIdVerified === undefined ? {} : { government_id_verified: input.governmentIdVerified }),
    ...(input.bookingAuthorizationVerified === undefined
      ? {}
      : { booking_authorization_verified: input.bookingAuthorizationVerified }),
  }
}

type SessionJob = keyof typeof LINE_TABLE

function isSessionJob(job: JobName): job is SessionJob {
  return SESSION_OPERATION[job] !== null
}

/* ── Reads. Every one names its columns; none names a money column. ─────── */

interface BookingHead {
  id: string
  booking_no: string
  branch_id: string
  stage: BookingStatus
  /**
   * `bookings.delivery_type` (`0002:34`), copied onto
   * `operation_sessions.delivery_method` (`0003:61`), which a Handover session
   * must carry (CHECK :91). The two enums were renamed in separate
   * migrations (0113 and 0137), so older databases may still require the
   * original operation-session pickup member.
   */
  delivery_type: DeliveryMethod
  cancelled_at: string | null
  closed_at: string | null
}

interface BookingLineHead {
  id: string
  qty: number
  line_type: string
  product_id: string | null
  /**
   * Joined `products.tracking_mode`, flattened off the embed. Null when the
   * line names no product — which is never Consumable, so such a line stays
   * fail-closed (still awaited) exactly like the 0141 gate's coalesce.
   */
  tracking_mode: string | null
}

async function readBooking(bookingRef: string): Promise<BookingHead> {
  const column = UUID_RE.test(bookingRef) ? 'id' : 'booking_no'
  const { data, error } = await supabase
    .from('bookings')
    .select('id, booking_no, branch_id, stage, delivery_type, cancelled_at, closed_at')
    .eq(column, bookingRef)
    .maybeSingle()

  if (error) throw new Error(`Could not read booking ${bookingRef}: ${error.message}`)
  if (!data) throw new Error(`No booking matches ${bookingRef}. Nothing was written.`)
  return data as BookingHead
}

/** Live lines only — `voided_at` is Law 3's terminal state, and a voided line is not packed. */
async function readBookingLines(bookingId: string): Promise<BookingLineHead[]> {
  /* The products embed carries tracking_mode only — never rate, discount,
     supplier_cost or markup (Law 6: this verb runs on floor screens). */
  const { data, error } = await supabase
    .from('booking_lines')
    .select('id, qty, line_type, product_id, products ( tracking_mode )')
    .eq('booking_id', bookingId)
    .is('voided_at', null)

  if (error) throw new Error(`Could not read the lines of booking ${bookingId}: ${error.message}`)
  return (
    (data ?? []) as unknown as Array<{
      id: string
      qty: number
      line_type: string
      product_id: string | null
      products: { tracking_mode: string | null } | Array<{ tracking_mode: string | null }> | null
    }>
  ).map((l) => ({
    id: l.id,
    qty: l.qty,
    line_type: l.line_type,
    product_id: l.product_id,
    tracking_mode: (Array.isArray(l.products) ? l.products[0] : l.products)?.tracking_mode ?? null,
  }))
}

/** One existing row of this verb's line table, as terminality and the writers need it. */
interface LineRow {
  id: string
  state: string
  /**
   * Return only — `null` on Pack and Handover, whose tables have no such column
   * and are not asked for it.
   */
  notReturnedDecision: NotReturnedDecision | null
}

/**
 * The verb's existing line rows, keyed by `booking_line_id`.
 *
 * All three line tables carry `unique (booking_line_id)` — `0003:271`, `:323`,
 * `:376` — so a line has **one** row for the whole booking, not one per session.
 * Handover and Return can run several sessions (`0003:129`, staggered
 * collection), so the second session must UPDATE the row the first one wrote.
 * Inserting again would hit that unique constraint, and because it is not the
 * `client_uuid` constraint, `idempotentInsert` would throw rather than resolve.
 *
 * Return asks for one column more than the other two, and the branch is real
 * rather than a widened shared list: `not_returned_decision` exists on
 * `return_lines` only, so naming it against `packing_lines` would be a
 * PostgREST error at runtime. It is read because `lineIsTerminal` cannot answer
 * `:399`'s "unresolved" from the state (RT-03). Law 6 — both column lists are
 * spelled out and neither names a money column, which is the whole reason
 * `select('*')` never appears in this file.
 */
async function readLineRows(job: SessionJob, bookingLineIds: readonly string[]): Promise<Map<string, LineRow>> {
  if (bookingLineIds.length === 0) return new Map()
  const ids = [...bookingLineIds]
  const table = supabase.from(LINE_TABLE[job])
  const { data, error } =
    job === 'Return'
      ? await table.select('id, booking_line_id, state, not_returned_decision').in('booking_line_id', ids)
      : await table.select('id, booking_line_id, state').in('booking_line_id', ids)

  if (error) throw new Error(`Could not read existing ${LINE_TABLE[job]}: ${error.message}`)
  const rows = (data ?? []) as Array<{
    id: string
    booking_line_id: string
    state: string
    not_returned_decision?: NotReturnedDecision | null
  }>
  return new Map(
    rows.map((r) => [
      r.booking_line_id,
      { id: r.id, state: r.state, notReturnedDecision: r.not_returned_decision ?? null },
    ]),
  )
}

/**
 * The booking's most recent session for this operation, or `null` when it has
 * none. Two facts come off that one row, and both are read rather than assumed:
 *
 *  - `session_no` is 1-based within `(booking_id, operation)` and carries a
 *    unique constraint (`0003:85`) — the morning collection is 1, the evening
 *    collection is 2 — so the next one is this one plus one.
 *  - `state`, because a session still `'In Progress'` is **resumed, not
 *    replaced**. `operation_sessions_one_in_progress` (`0003:150`) is a unique
 *    index on `(booking_id, operation) where state = 'In Progress'`, so opening
 *    a second one beside it is not something the database offers.
 */
async function readLatestSession(
  bookingId: string,
  operation: OperationKind,
): Promise<{ id: string; client_uuid: string; session_no: number; state: string; notes: string | null } | null> {
  const { data, error } = await supabase
    .from('operation_sessions')
    // `notes` so a resumed session can keep what the earlier pass wrote; no
    // money column appears here or anywhere else in this file (Law 6).
    .select('id, client_uuid, session_no, state, notes')
    .eq('booking_id', bookingId)
    .eq('operation', operation)
    .order('session_no', { ascending: false })
    .limit(1)

  if (error) throw new Error(`Could not read existing ${operation} sessions: ${error.message}`)
  const rows = (data ?? []) as Array<{ id: string; client_uuid: string; session_no: number; state: string; notes: string | null }>
  return rows[0] ?? null
}

interface ExistingReturnSession {
  id: string
  client_uuid: string
  session_no: number
  state: 'In Progress' | 'Completed'
  notes: string | null
}

/** Resolve the original receipt before deriving the next session sequence. */
async function readReturnSessionForAction(bookingId: string, actionUuid: string): Promise<ExistingReturnSession | null> {
  const { data, error } = await supabase.from('operation_sessions')
    .select('id, booking_id, operation, client_uuid, session_no, state, notes')
    .eq('client_uuid', actionUuid).maybeSingle()
  if (error) throw new Error(`Return receipt retry could not be verified: ${error.message}. Nothing was written.`)
  if (data === null) return null
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Return receipt retry is incomplete. Nothing was written.')
  }
  const row = data as Record<string, unknown>
  if (typeof row.id !== 'string' || !row.id || row.booking_id !== bookingId || row.operation !== 'Return' ||
    row.client_uuid !== actionUuid || typeof row.session_no !== 'number' || !Number.isSafeInteger(row.session_no) ||
    row.session_no <= 0 || (row.state !== 'In Progress' && row.state !== 'Completed') ||
    (row.notes !== null && typeof row.notes !== 'string')) {
    throw new Error('Return receipt retry does not match this booking and completion key. Nothing was written.')
  }
  return { id: row.id, client_uuid: actionUuid, session_no: row.session_no, state: row.state, notes: row.notes }
}

async function completedReturnResult(booking: BookingHead, session: ExistingReturnSession): Promise<FloorVerbResult> {
  return {
    success: true,
    bookingId: booking.id,
    sessionId: session.id,
    sessionClosed: true,
    lines: 0,
    movements: 0,
    damageFindings: 0,
    unitsReset: 0,
    queued: 0,
    stage: null,
    stageHeldBy: booking.stage === 'On Rent' ? await linesShortOfTerminal('Return', await readBookingLines(booking.id)) : [],
  }
}

/* ── Validation — everything judgeable without a round trip ─────────────── */

/** Runs inside each action's `validate`, so it fires before `execute` and before any write. */
export function validateFloorVerb(job: JobName, input: FloorVerbInput): void {
  if (!input.bookingRef || input.bookingRef.trim() === '') {
    throw new Error('A booking reference is required — pass the booking uuid or its B- number.')
  }

  if (!isSessionJob(job)) {
    const entries = resetEntriesOf(input)
    if (entries.length === 0) {
      throw new Error(
        'Reset is recorded per item, not per booking (0003:899), so it needs the unit or line ids that were reset. ' +
          'None were supplied, so nothing was written.',
      )
    }

    const seenTargets = new Set<string>()
    for (const entry of entries) {
      const targetId = entry.unitId || entry.lineId
      if (!targetId) throw new Error('Reset: every entry must name a product_units id or a booking_lines id.')
      if (seenTargets.has(targetId)) {
        throw new Error(
          `Reset: target ${targetId} appears twice. A target holds one open queue entry per booking, ` +
            'so the second would be written over the first.',
        )
      }
      seenTargets.add(targetId)

      if (entry.problemState === 'Damaged') {
        if ((entry.problemReason ?? '').trim() === '') {
          throw new Error(
            `Reset: target ${targetId} is marked Damaged with no description. A damage finding's ` +
              'description is a NOT NULL column (0003:457), not a form rule — nothing was written.',
          )
        }
      }

      if (entry.qcSkipped === true) {
        if ((entry.qcSkipReason ?? '').trim() === '') {
          throw new Error(
            `Reset: target ${targetId} declares a skipped QC with no reason. ` +
              'CHECK cleaning_queue_entries_qc_is_a_second_pair_of_eyes (0003:887) rejects that row.',
          )
        }
      } else if (
        entry.qcBy !== undefined &&
        entry.cleanedBy !== undefined &&
        entry.qcBy === entry.cleanedBy
      ) {
        if (entry.qcSelfChecked !== true) {
          throw new Error(
            `Reset: target ${targetId} was checked by the person who cleaned it. A self-approved check is ` +
              'not a check (0003:887) — unless you are alone on shift (W43, L7), either a second person ' +
              'checks it, or record it as a skipped QC with a reason. Nothing was written.',
          )
        }
      }
    }
    return
  }

  const lines = input.lines ?? []
  if (lines.length === 0 && !(job === 'Handover' && input.resumeSessionId)) {
    throw new Error(
      `${job} needs the booking lines it resolved — an empty list would open a session claiming work on nothing.`,
    )
  }

  const seen = new Set<string>()
  for (const line of lines) {
    if (!line.bookingLineId) throw new Error(`${job}: every line must name a booking_lines id.`)
    if (seen.has(line.bookingLineId)) {
      throw new Error(
        `${job}: booking line ${line.bookingLineId} appears twice. Each line table holds one row per ` +
          'booking line (0003:271/:323/:376), so the second would be rejected by the database.',
      )
    }
    seen.add(line.bookingLineId)

    const outcome = line.outcome ?? 'done'
    if (outcome === 'missing') {
      if ((line.reason ?? '').trim().length < MIN_REASON) {
        throw new Error(
          `${job}: a missing line needs a reason of at least ${MIN_REASON} characters ` +
            `(booking line ${line.bookingLineId}). That is a database CHECK, not a form rule.`,
        )
      }
      if (job === 'Return' && line.notReturnedDecision === undefined) {
        throw new Error(
          'Return: a Not Returned line needs both a reason and a decision (0003:378) — booking line ' +
            `${line.bookingLineId} has no decision. One of 'Still expected', 'Charge replacement', ` +
            "'Insurance claim', 'Write off'.",
        )
      }
    }

    if (line.qty !== undefined && line.qty <= 0) {
      throw new Error(`${job}: qty must be greater than zero (booking line ${line.bookingLineId}).`)
    }
    if (line.condition !== undefined && job !== 'Return') {
      throw new Error(`${job}: a condition is recorded at Return inspection only (0003:387).`)
    }

    const damage = line.damage ?? []
    if (damage.length > 0 && job !== 'Return') {
      throw new Error(`${job}: a damage finding is raised at Return inspection only (0003:475).`)
    }
    const seenDamage = new Set<string>()
    const quantityDamage = damage.filter(isQuantityDamage)
    if (quantityDamage.length > 0) {
      const d = quantityDamage[0]!
      if (quantityDamage.length > 1 || damage.length > 1) {
        throw new Error(`Return: booking line ${line.bookingLineId} carries more than one quantity damage finding. Record one with the total damaged.`)
      }
      if (scannedUnits(line).length > 0) {
        throw new Error(`Return: booking line ${line.bookingLineId} names scanned units, so its damage is recorded per unit, not as a quantity.`)
      }
      if ((line.outcome ?? 'done') !== 'done') {
        throw new Error(`Return: booking line ${line.bookingLineId} is Not Returned, so nothing on it can be recorded damaged.`)
      }
      if (line.condition !== 'Damaged' || d.condition !== 'Damaged') {
        throw new Error(`Return: quantity damage on booking line ${line.bookingLineId} needs the line inspected as Damaged.`)
      }
      if (!d.productId) {
        throw new Error(`Return: quantity damage on booking line ${line.bookingLineId} must name the product.`)
      }
      if (!Number.isSafeInteger(d.qty) || d.qty < 1) {
        throw new Error(`Return: the damaged quantity on booking line ${line.bookingLineId} must be a whole number of at least 1.`)
      }
      if (line.qty !== undefined && d.qty > line.qty) {
        throw new Error(
          `Return: ${d.qty} damaged on booking line ${line.bookingLineId}, but only ${line.qty} received in this pass. ` +
            'Damaged units count as received.',
        )
      }
      if ((d.description ?? '').trim() === '') {
        throw new Error(`Return: the damaged quantity on booking line ${line.bookingLineId} has no description — nothing was written.`)
      }
      if (d.evidenceFileIds.length === 0) {
        throw new Error(`Return: the damaged quantity on booking line ${line.bookingLineId} needs at least one saved damage photo.`)
      }
      continue
    }
    for (const d of damage as readonly UnitDamageFindingInput[]) {
      if (!d.unitId) {
        throw new Error(
          `Return: a damage finding must name the product_units id it is against — damage_findings.unit_id ` +
            `is NOT NULL (0003:455). Booking line ${line.bookingLineId}.`,
        )
      }
      if (seenDamage.has(d.unitId)) {
        throw new Error(`Return: unit ${d.unitId} carries two damage findings on one line. Merge them into one description.`)
      }
      seenDamage.add(d.unitId)
      if ((d.description ?? '').trim() === '') {
        throw new Error(
          `Return: the damage finding on unit ${d.unitId} has no description. That is a NOT NULL column ` +
            '(0003:457), not a form rule — nothing was written.',
        )
      }
    }
  }

  if (job === 'Handover') {
    if (input.gate1OverrideReason !== undefined && input.gate1OverrideReason.trim().length > 0) {
      if (input.gate1OverrideReason.trim().length < 10) {
        throw new Error('Gate 1 override requires a reason of at least 10 characters.')
      }
    }
  }

  if (job === 'Return') {
    if (input.signatureRefused && (input.signatureRefusalReason ?? '').trim().length < 10) {
      throw new Error('Return: signature refusal requires a reason of at least 10 characters.')
    }
  }
}

/* ── Per-line derivation ────────────────────────────────────────────────── */

interface ScannedUnit {
  unitId: string | null
  serial: string | null
}

/**
 * The units this line moved. A serialised line names them; a non-serialised line
 * resolves no `unit_id` at all (`0003:238`) and moves as one quantity entry.
 */
function scannedUnits(line: FloorLineInput): ScannedUnit[] {
  const unitIds = line.unitIds ?? []
  const serials = line.serials ?? []
  if (unitIds.length > 0) {
    return unitIds.map((unitId, i) => ({ unitId, serial: serials[i] ?? null }))
  }
  return serials.map((serial) => ({ unitId: null, serial }))
}

/** Scans first, then a stated count, then the line's full required quantity. */
function movedQty(line: FloorLineInput, required: number): number {
  const scans = scannedUnits(line).length
  if (scans > 0) return scans
  if (line.qty !== undefined) return line.qty
  return required
}

/** `0003:225` — a Return movement lands in one of three states, chosen by what the line says. */
function returnMovementState(line: FloorLineInput): ItemQuantityState {
  if ((line.outcome ?? 'done') === 'missing') return 'Missing'
  // RULING 2026-12-22 (R-1222.13): damaged quantity stock counts as returned; the
  // finding (not the movement) keeps it out of availability and blocks Close.
  if (quantityDamageOf(line) !== undefined) return 'Returned'
  if (line.condition === 'Damaged') return 'Damaged'
  if (line.condition === 'Lost') return 'Missing'
  return 'Returned'
}

/* ── The one body ───────────────────────────────────────────────────────── */

export async function runFloorVerb(
  job: JobName,
  input: FloorVerbInput,
  ctx: ActionContext,
): Promise<FloorVerbResult> {
  const meta = JOBS[job]
  const occurredAt = input.occurredAt ?? new Date().toISOString()
  const actionUuid = input.clientUuid ?? generateClientUuid()

  /* 1 — the booking, and the three refusals that precede every write. */
  const booking = await readBooking(input.bookingRef)

  if (booking.cancelled_at !== null) {
    throw new Error(`${booking.booking_no} was cancelled on ${booking.cancelled_at}. ${job} does not run on it.`)
  }
  if (booking.closed_at !== null) {
    throw new Error(`${booking.booking_no} is Closed. Closed is final (0002:96) — nothing further is recorded.`)
  }
  const assertStage = () => {
    if (booking.stage !== meta.runsAt) {
      throw new Error(
        `${job} runs at stage ${meta.runsAt}; ${booking.booking_no} is at ${booking.stage}. ` +
          'Nothing was written. If this is a repeat submit, the first one already landed.',
      )
    }
  }
  // A stable Return key can prove that a sealed session already succeeded,
  // including when the final stage changed before its response was lost.
  const recoverHandover = job === 'Handover' && booking.stage === 'On Rent' &&
    input.resumeSessionId !== undefined && (input.lines?.length ?? 0) === 0
  if (!recoverHandover && (job !== 'Return' || input.clientUuid === undefined)) assertStage()

  // RULING 2026-10-24: integrate guarded preflight in live AND mock paths.
  // Reset's queue/task policies (0172) also enforce scope inside Postgres;
  // this assertion gives early feedback before any write, not sole authority.
  const { error: grantError } = await supabase.rpc('assert_operation_branch_grant', {
    p_operation: GRANT_SLUG[job],
    p_booking_id: booking.id,
  })
  if (grantError) {
    throw new Error(`${job} authorization could not be confirmed: ${grantError.message}. Nothing was written.`)
  }

  if (recoverHandover && input.resumeSessionId) {
    const { data, error } = await supabase.rpc('finish_handover_after_transition', {
      p_booking_id: booking.id, p_session_id: input.resumeSessionId,
    })
    if (error) throw new Error(`Could not finish the recorded handover: ${error.message}`)
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
      data['booking_id'] !== booking.id || data['session_id'] !== input.resumeSessionId || data['state'] !== 'Completed') {
      throw new Error('The handover completion could not be verified. Refresh and try again.')
    }
    // Review M2 (#575 GLM-F06): the database trigger (0154/0156) remains the
    // audit of record — the RPC updated the session — but the supplementary
    // trail (reason, device context) must not skip this path. Same policy as
    // below: a failed supplementary row never loses the completed handover,
    // it is logged and reported instead.
    const recoveryAudit = await logAuditEvent({
      eventClass: 'session',
      category: 'Rentals',
      module: 'Operations',
      action: 'Update',
      severity: 'Informational',
      tableName: 'operation_sessions',
      recordId: input.resumeSessionId,
      actorId: ctx.userId,
      actorRole: ctx.role,
      branchId: booking.branch_id,
      newValues: { operation: 'Handover', state: 'Completed', lines: 0, movements: 0, recovery: true },
    })
    if (!recoveryAudit.ok) {
      console.error(
        `[floorVerb] Handover recovery on ${booking.booking_no} completed with NO supplementary audit row for session ${input.resumeSessionId}.`,
        recoveryAudit.error,
      )
      captureError(recoveryAudit.error, {
        where: 'floorVerb.recoveryAudit',
        job,
        bookingId: booking.id,
        sessionId: input.resumeSessionId,
      })
    }
    return { success: true, bookingId: booking.id, sessionId: input.resumeSessionId, sessionClosed: true,
      lines: 0, movements: 0, unitsReset: 0, damageFindings: 0, queued: 0, stage: null, stageHeldBy: [] }
  }

  const originalReturnSession = job === 'Return' && input.clientUuid !== undefined
    ? await readReturnSessionForAction(booking.id, actionUuid)
    : null
  if (originalReturnSession?.state === 'Completed') return completedReturnResult(booking, originalReturnSession)
  assertStage()

  /* 2 — Reset has no session. It is the queue, per item. */
  if (!isSessionJob(job)) {
    const resetOutcome = await completeResetQueue(booking, resetEntriesOf(input), ctx, occurredAt, actionUuid)
    return {
      success: true,
      bookingId: booking.id,
      sessionId: null,
      sessionClosed: null,
      lines: 0,
      movements: 0,
      // Damage found at cleaning is its own source (0003:484), parented on the
      // queue entry rather than a return line — RS-03.
      damageFindings: resetOutcome.findings,
      unitsReset: resetOutcome.reset,
      queued: 0,
      stage: null,
      stageHeldBy: [],
    }
  }

  const operation = SESSION_OPERATION[job] as OperationKind
  const lines = input.lines ?? []

  /* 3 — every named line must be a live line of THIS booking. */
  const live = await readBookingLines(booking.id)
  const requiredByLine = new Map(live.map((l) => [l.id, l.qty]))
  const strangers = lines.filter((l) => !requiredByLine.has(l.bookingLineId)).map((l) => l.bookingLineId)
  if (strangers.length > 0) {
    throw new Error(
      `${job}: ${strangers.length} line id(s) are not live lines of ${booking.booking_no} — ` +
        `${strangers.join(', ')}. Nothing was written.`,
    )
  }

  /* 4 — open the session, or resume the one that is already open.
   *
   *     A session left `'In Progress'` — by a pack that could not finish every
   *     line, or by a failure half-way through step 5 — is exactly the residue
   *     the write order below exists to leave, and `operation_sessions_one_in_progress`
   *     (`0003:150`) means the database will not accept a second one beside it.
   *     So it is resumed, not replaced. When a new session IS opened its id is
   *     minted here rather than read back, so the child rows can point at it even
   *     on the offline path, where `idempotentInsert` queues the write and
   *     returns the payload instead of a server-assigned row. */
  const latest = originalReturnSession ?? await readLatestSession(booking.id, operation)
  const resumed = latest !== null && latest.state === 'In Progress' ? latest : null
  if (job === 'Handover' && resumed !== null && (typeof resumed.client_uuid !== 'string' || !resumed.client_uuid)) {
    throw new Error('The open handover session identity could not be verified. Nothing was written.')
  }
  if (lines.length === 0) {
    const eligible = job === 'Handover' ? await fetchResumableHandoverSession(booking.id) : null
    if (!resumed || !input.resumeSessionId || resumed.id !== input.resumeSessionId || eligible !== resumed.id) {
      throw new Error('The handover session has no recorded pickup available to finish. Nothing was written.')
    }
  }

  /* 4a — a Packing session that cannot be resumed is the only one this booking
   *      will ever get, already spent.
   *
   *      `operation_sessions_one_packing_per_booking` (`0003:152`) is a unique
   *      index on `booking_id where operation = 'Packing'`, so the insert below
   *      would be refused by Postgres with a constraint name and nothing an
   *      operator can act on. Refused here by name instead — Law 12: a floor
   *      that cannot pack a booking must be told which fact stops it.
   *
   *      The way this codebase produced the state is an earlier pack that sealed
   *      its session and then failed to move the stage — the failure PK-05
   *      closed by sealing last. A session written out of band (a seed, an
   *      import) reaches it too, which is the other reason the message has to
   *      say what it found rather than assume how it got there.
   *
   *      Either way the booking stays stranded: `0003:156-158`
   *      makes `session_state` forward-only and admits a reversal only through a
   *      Manager `override_records` row, and nothing in `src/` writes that table
   *      (it appears only in the generated types). `TODO(decision)` — how a
   *      booking already in this state is recovered, and by whom. */
  if (job === 'Pack' && latest !== null && resumed === null) {
    throw new Error(
      `${booking.booking_no} already holds a Packing session (no. ${latest.session_no}, ${latest.state}), and a ` +
        'booking is allowed exactly one, ever (0003:152). Only an In Progress session can be resumed, and a ' +
        'second one would be refused by the database. Nothing was written. Reopening that session is a ' +
        'backwards move on session_state, which 0003:156 allows only as a Manager override — a path this ' +
        'application does not yet have.',
    )
  }

  /**
   * The session's number, hoisted above the id because the id is now derived
   * from it (PLAN.md §4.43(d).3, `lib/deterministicId.ts`).
   *
   * `session_no` is 1-based within `(booking_id, operation)` and carries
   * `operation_sessions_session_no_unique` (`0003:85`), so id and constraint
   * agree by construction.
   */
  const nextSessionNo = (latest?.session_no ?? 0) + 1

  /**
   * **Deterministic, not random.** Two devices working this booking in the dead
   * zone compute the same id and their child rows merge; `crypto.randomUUID()`
   * gave them two sessions, and the loser's whole shift referenced one that the
   * unique index would never let exist.
   *
   * Note what this does NOT change: `client_uuid` above stays random per action.
   * That is Law 8's idempotency key for *this press*, and two devices genuinely
   * pressing twice are two actions. Only the row's identity is shared.
   *
   * A consequence worth stating: because the id is now shared, a second device's
   * insert collides on the PRIMARY KEY rather than on `client_uuid`, so
   * `idempotentInsert` throws instead of resolving. That is the intended trade —
   * a loud sync conflict over a silently detached shift — but it means the
   * replay path must treat a PK collision on `operation_sessions` as "already
   * landed", not as a failure. Filed with the oplog work (Phase 3), which is the
   * first thing that will replay these.
   */
  // RULING 2026-09-07 (R-22): key is (booking_id, operation, session_no), not
  // §4.43(d).3's operational_day — that key is wider than one_packing_per_booking,
  // merges the morning and evening collections, and reads a localStorage-only
  // setting. Revert: restore `generateClientUuid()` here.
  const sessionId = resumed?.id ?? (await operationSessionId(booking.id, operation, nextSessionNo))

  // Pickup and return receipts are immutable. An exact retry may finish an open session,
  // but a changed count needs an explicit correction instead of silently
  // leaving the old receipt behind while rewriting its line state.
  const resumedReturnMovements = (job === 'Return' || job === 'Handover') && resumed !== null
    ? await readSessionMovements(sessionId, lines.map((line) => line.bookingLineId), job)
    : null
  if (resumedReturnMovements !== null) {
    for (const line of lines) {
      const prior = resumedReturnMovements.get(line.bookingLineId)?.qtyRow
      if (prior && scannedUnits(line).length === 0) {
        if (prior.qty !== movedQty(line, requiredByLine.get(line.bookingLineId) ?? 0)) {
          throw new Error(
            `${job}: booking line ${line.bookingLineId} already recorded ${prior.qty} in this session. ` +
              'A changed quantity requires an explicit correction; retry with the recorded quantity. Nothing was written.',
          )
        }
        const requestedState = job === 'Return' ? returnMovementState(line) : MOVEMENT_STATE.Handover
        if ((line.outcome ?? 'done') !== 'done' || prior.resultingState !== requestedState) {
          throw new Error(
            `${job}: booking line ${line.bookingLineId} already has a recorded receipt condition. ` +
              'A changed condition or outcome requires an explicit correction. Nothing was written.',
          )
        }
      }
    }
  }

  if (resumed === null) {
    const sessionPayload = {
      id: sessionId,
      client_uuid: actionUuid,
      booking_id: booking.id,
      operation,
      session_no: nextSessionNo,
      state: 'In Progress',
      started_at: occurredAt,
      started_by: ctx.userId,
      warehouse_staff_id: ctx.userId,
      // CHECK :91 is an equivalence — non-null on Handover, null on everything else.
      delivery_method: operation === 'Handover' ? booking.delivery_type : null,
      ...(input.notes === undefined ? {} : { notes: input.notes }),
      ...(operation === 'Handover' ? gateOneFacts(input) : {}),
      created_by: ctx.userId,
    } satisfies Database['public']['Tables']['operation_sessions']['Insert']
    try {
      const inserted = await idempotentInsert('operation_sessions', sessionPayload, job === 'Return' || job === 'Handover' ? { queueOnFailure: false } : undefined)
      const insertedRow: unknown = inserted.data
      const insertedId = insertedRow && typeof insertedRow === 'object' && 'id' in insertedRow ? insertedRow.id : null
      if (job === 'Return' && insertedId !== sessionId) {
        // Another request can commit between the key lookup and this insert.
        // Never attach children to the uncommitted, newly derived session ID.
        const committed = await readReturnSessionForAction(booking.id, actionUuid)
        if (committed?.state === 'Completed') return completedReturnResult(booking, committed)
        throw new Error('The original Return session must be retried before recording more items. Nothing further was written.')
      }
    } catch (error) {
      // 0113 renamed bookings.delivery_type before the separate
      // operation_sessions.delivery_method enum. Retry only this known enum
      // rejection so handover also works until migration 0137 reaches the DB.
      const legacyPickupEnum = operation === 'Handover' && booking.delivery_type === 'Client Pickup' &&
        error instanceof Error &&
        error.message.includes('invalid input value for enum delivery_method: "Client Pickup"')
      if (!legacyPickupEnum) throw error
      await idempotentInsert('operation_sessions', {
        ...sessionPayload,
        delivery_method: 'Customer Pickup' as DeliveryMethod,
      }, { queueOnFailure: false })
    }
  } else {
    // A resumed Handover session re-checks the receiver: the facts from THIS
    // pass are the current ones, so they are written over the earlier pass.
    const facts = operation === 'Handover' ? gateOneFacts(input) : {}
    if (Object.keys(facts).length > 0) {
      await safeUpdate('operation_sessions', sessionId, { ...facts, updated_at: occurredAt }, actionUuid, { queueOnFailure: false })
    }
  }
  if (resumed !== null && input.notes !== undefined) {
    // The resumed session already exists, so a note typed on THIS pass has no
    // insert to ride in on and would otherwise be dropped on the floor. Appended
    // rather than written over: both passes' words are the operator's own.
    const merged = [resumed.notes, input.notes].filter((n) => n !== null && n !== '').join('\n')
    await safeUpdate('operation_sessions', sessionId, { notes: merged, updated_at: occurredAt }, actionUuid,
      job === 'Handover' || job === 'Return' ? { queueOnFailure: false } : undefined)
  }

  /* 5 — the line rows and their movements. */
  const existing = await readLineRows(
    job,
    lines.map((l) => l.bookingLineId),
  )
  let movements = 0
  let findings = 0
  const queueCandidates: ResetQueueCandidate[] = []
  /* Law 8 — a resumed session must not append a second movement for a unit
     the earlier pass already moved. Read once, consult per line. */
  const priorMovements = resumedReturnMovements ?? await readSessionMovements(sessionId, lines.map((l) => l.bookingLineId), job)

  for (const line of lines) {
    const required = requiredByLine.get(line.bookingLineId) ?? 0
    const moved = movedQty(line, required)
    const priorId = existing.get(line.bookingLineId)?.id ?? null

    if (job === 'Pack') await writePackingLine(sessionId, line, required, moved, ctx, occurredAt, priorId, actionUuid)
    else if (job === 'Return') {
      const returnLineId = await writeReturnLine(
        sessionId,
        line,
        required,
        moved,
        ctx,
        occurredAt,
        priorId,
        actionUuid,
      )
      queueCandidates.push(...resetQueueCandidates(line, returnLineId))
      findings += await writeDamageFindings(line, returnLineId, ctx, { bookingId: booking.id, sessionId, actionUuid })
    }

    // Absence is never converted into a state (0003:630): a line marked missing,
    // or one nothing moved on, produces no movement row.
    if ((line.outcome ?? 'done') === 'done' && moved > 0) {
      movements += await writeMovements(job, sessionId, line, moved, ctx, occurredAt, priorMovements.get(line.bookingLineId))
    }

    if (job === 'Handover' && (line.outcome ?? 'done') === 'missing') {
      const totals = await fetchHandoverPickupTotals([line.bookingLineId])
      const picked = totals.get(line.bookingLineId) ?? 0
      // Same predicate as the database guard (0301): a fully picked line can
      // no longer be recorded Missing, so the inline refusal must fire on
      // equality too, not only on over-pickup.
      if (picked >= required) throw new Error('Recorded pickup quantity exceeds the booking; ask a manager to review it.')
      await writeHandoverLine(sessionId, line, required, picked, ctx, occurredAt, priorId, actionUuid)
    }

    /* The per-unit state (0002:225-262) — the row Booking Detail's Packed /
       Missing / Returned counters and Handover's "recorded by an earlier
       session" read from. Nothing wrote it before this call; see writeUnitStates. */
    if (job !== 'Handover' || (line.outcome ?? 'done') === 'missing') {
      await writeUnitStates(job, sessionId, line, required, moved, ctx, occurredAt, actionUuid)
    }
  }

  /* 5b — the reset queue, which nothing in this codebase used to fill.
   *
   *     `0003:855-857` calls a `cleaning_queue_entries` row "one item in the
   *     cleaning/reset queue", and `completeResetQueue` below has always
   *     required one to exist before it will record a reset. Nothing raised
   *     them, so Complete Reset was refused on every real booking and a
   *     rental could not be closed. Gear that comes back is what puts an item
   *     in the queue, so Return is where the row belongs. */
  const queued = await enqueueReturnedUnits(booking, queueCandidates, ctx, occurredAt)

  /* 5c — signatures for Handover (gate.handover.agreement_unsigned) and Return
   *     (gate.return.damage_unsigned, T2-19, B19), written BEFORE the stage advance.
   *
   *     The DB gates refuse the transition unless at least one row exists in `signatures`
   *     for the session. The stage transition at step 7 is what fires the trigger, so
   *     signatures must land here — after the session is open (so we have a valid
   *     `sessionId`) and before the transition is attempted.
   *
   *     idempotent: `signatures_one_per_role_per_session` (`0003:545`) is a
   *     unique index on `(session_id, signature_role)` WHERE role <> 'Witness',
   *     so a double-submit does nothing rather than double-inserting. */
  if ((job === 'Handover' || job === 'Return') && input.signatures && input.signatures.length > 0) {
    await writeSignatures(sessionId, input.signatures, ctx, occurredAt)

    if (job === 'Return') {
      const returningSig = input.signatures.find((s) => s.role === 'Returning person')
      if (returningSig && returningSig.signerName.trim() !== '') {
        await safeUpdate(
          'operation_sessions',
          sessionId,
          {
            returning_person_name: returningSig.signerName.trim(),
            updated_at: occurredAt,
          },
          actionUuid,
          { queueOnFailure: false },
        )
      }
    }
  }

  /* 5d — Return signature refusal (T2-19, B19).
   *     If the returning person will not sign under flagged items, staff records
   *     "Refused to sign" with a reason of >=10 characters.
   *     Written before stage advance so gate.return.damage_unsigned admits the transition. */
  if (job === 'Return' && input.signatureRefused) {
    const reason = (input.signatureRefusalReason ?? '').trim()
    if (reason.length < 10) {
      throw new Error('Return: signature refusal requires a reason of at least 10 characters.')
    }
    await safeUpdate(
      'operation_sessions',
      sessionId,
      {
        signature_refused: true,
        signature_refusal_reason: reason,
        updated_at: occurredAt,
      },
      actionUuid,
      { queueOnFailure: false },
    )

    await logAuditEvent({
      eventClass: 'session',
      category: 'Rentals',
      module: 'Operations',
      action: 'Update',
      severity: 'Informational',
      tableName: 'operation_sessions',
      recordId: sessionId,
      actorId: ctx.userId,
      actorRole: ctx.role,
      branchId: booking.branch_id,
      reason,
      newValues: {
        gate: 'gate.return.damage_unsigned',
        override_type: 'Signature refusal',
        signature_refused: true,
      },
    })
  }

  /* 5e — Gate 1 override when receiver ID/authorization cannot be verified (T2-04, D2).
   *     Written before stage advance so apply_booking_stage_transition admits the transition. */
  if (job === 'Handover' && input.gate1OverrideReason && input.gate1OverrideReason.trim().length >= 10) {
    await writeGate1Override(sessionId, input.gate1OverrideReason.trim(), ctx, booking.branch_id)
  }

  /* 6 — one question, asked once, answering two things: has every live line of
   *     the booking reached a state this verb calls terminal? It decides whether
   *     the session may close AND whether the stage may move, and asking it once
   *     is what keeps those two from ever disagreeing. */
  const heldBy = await linesShortOfTerminal(job, live)
  const complete = heldBy.length === 0


  /* 7 — the stage, through the transition trigger and nothing else — and
   *     BEFORE the session is sealed. The header argues the order (PK-05); the
   *     short version is that a transition refused after the seal spends the one
   *     Packing session a booking is allowed (`0003:152`) and the booking can
   *     never be packed again.
   *
   *     A refusal arrives three ways and all land in this catch: `advanceStage`
   *     throws when `planTransition` refuses, when `idempotentInsert` throws in
   *     the database's name — `0021`'s from_stage / no-skip / causal-order checks,
   *     `0090`'s R-06 money gate on the move to On Rent, or the insert policy
   *     `0021` gave the table — and, since 21 Sep 2026 (RULING, Audit-01 P0-01),
   *     when the stage cannot be READ BACK at the new value afterwards. The
   *     transition insert itself can no longer queue: `booking_stage_transitions`
   *     is written with `queueOnFailure: false`, so an offline device or a dropped
   *     answer surfaces HERE as a refusal, never as a queued success that seals
   *     the session over a stage nobody reached.
   *
   *     `0094` (6 Sep 2026) does not make this call more likely to be refused:
   *     it guards *direct* writes to `bookings.stage`, and exempts
   *     `apply_booking_stage_transition`, which is SECURITY DEFINER and so
   *     arrives as `postgres`. What it removes is the workaround. Before it, a
   *     refused transition could still be papered over with a PATCH on
   *     `bookings.stage`, because `0021`'s column REVOKE was inert against the
   *     table-level GRANT. It is not any more, so a refusal here is now simply a
   *     booking that did not move — which is exactly why what it costs matters.
   *
   *     It is caught rather than thrown straight out because two things must
   *     still happen first: the session must not be sealed on a move that did not
   *     land, and the pass that DID happen must still leave its audit row. It is
   *     rethrown at 8b, once both are true. */
  let stage: { from: BookingStatus; to: BookingStatus } | null = null
  let stageMoved = false
  let stageRefusal: Error | null = null
  if (complete) {
    try {
      const transitionKey = job === 'Handover' && resumed !== null ? resumed.client_uuid : actionUuid
      stage = await advanceStage(job, booking, ctx, transitionKey, occurredAt, input.overrideReason)
      stageMoved = true
    } catch (err) {
      stageRefusal = err instanceof Error ? err : new Error(String(err))
    }
  }

  /* 8 — seal the session, and only for a reason that is true of it.
   *
   *     Two reasons, never conflated. A verb whose every line is terminal seals
   *     because the stage it sets has landed. A verb that may close short seals
   *     because a partial collection is a finished collection — Handover and
   *     Return only, which `0003:129` makes multi-session; see
   *     `CLOSES_WHILE_INCOMPLETE`, where the Pack case is argued.
   *
   *     A complete verb whose transition was refused qualifies under neither, so
   *     it stays `'In Progress'` and the next attempt resumes it. Only a closed
   *     session is a completed fact; an open one is work someone can still see
   *     and finish. */
  const closed = complete ? stageMoved : CLOSES_WHILE_INCOMPLETE[job]
  if (closed) {
    try {
      await safeUpdate(
        'operation_sessions',
        sessionId,
        { state: 'Completed', completed_at: occurredAt, completed_by: ctx.userId, updated_at: occurredAt },
        actionUuid,
        job === 'Return' || job === 'Handover' ? { queueOnFailure: false } : undefined,
      )
    } catch (sealError) {
      if (job !== 'Handover') throw sealError
      // A failed response is not proof of a failed write. Only acknowledge it
      // when both the exact session and the resulting booking stage read back.
      const [sessionRead, bookingRead] = await Promise.all([
        supabase.from('operation_sessions').select('id, booking_id, operation, state').eq('id', sessionId).maybeSingle(),
        supabase.from('bookings').select('id, stage').eq('id', booking.id).maybeSingle(),
      ])
      const session = sessionRead.data as { id?: string; booking_id?: string; operation?: string; state?: string } | null
      const current = bookingRead.data as { id?: string; stage?: string } | null
      const expectedStage = stageMoved ? JOBS.Handover.sets : booking.stage
      if (sessionRead.error || bookingRead.error || session?.id !== sessionId || session.booking_id !== booking.id ||
          session.operation !== 'Handover' || session.state !== 'Completed' ||
          current?.id !== booking.id || current.stage !== expectedStage) throw sealError
    }
  }

  /* RULING 2026-10-06 (§4.36): the audit of record for `operation_sessions` is the database trigger
   * (0154/0156), written in the SAME transaction as the session, so if that insert fails the session
   * write fails with it — "fail with it" is enforced atomically, below the app. This app-side row is
   * supplementary (reason, device context). If it fails the verb PROCEEDS — a floor operator must not
   * lose a completed return to an audit outage — but never silently: logged and sent to monitoring
   * below. Revert = return early here when `!sessionAudit.ok`. */
  const sessionAudit = await logAuditEvent({
    eventClass: 'session',
    category: 'Rentals',
    module: 'Operations',
    action: 'Update',
    severity: 'Informational',
    tableName: 'operation_sessions',
    recordId: sessionId,
    actorId: ctx.userId,
    actorRole: ctx.role,
    branchId: booking.branch_id,
    // The state the session is actually in, not the one the verb was aiming at.
    newValues: { operation, state: closed ? 'Completed' : 'In Progress', lines: lines.length, movements },
  })
  if (!sessionAudit.ok) {
    console.error(
      `[floorVerb] ${operation} on ${booking.booking_no} completed with NO audit row for session ${sessionId}.`,
      sessionAudit.error,
    )
    captureError(sessionAudit.error, {
      where: 'floorVerb.sessionAudit',
      operation,
      bookingNo: booking.booking_no,
      sessionId,
    })
  }

  /* 8b — the refused transition, rethrown now that the session sits in its
   *      truthful state and the pass it recorded has its audit row.
   *
   *      This is still a failure and the caller still sees one — `success: true`
   *      on a booking that did not move would be the "success announced before
   *      dispatch" this file exists to prevent. What the message adds is the one
   *      fact the floor needs next: the session is open, so pressing Complete
   *      again resumes it. */
  if (stageRefusal !== null) {
    throw new Error(
      `${stageRefusal.message} The ${operation} session is still open, so the next ${job} on ` +
        `${booking.booking_no} resumes it rather than opening a second one — nothing has been spent.`,
      { cause: stageRefusal },
    )
  }

  /* 9 — `bookings.actual_return_at` (0002:33,86): set once, by the session
     that moved the booking to Returned, to the instant that session recorded.
     Never on a partial session (the gear is still out), never overwritten
     (`0002:86` compares it to `return_at` once, at the return session). See the
     header for why this is the OS's field to write. */
  if (job === 'Return' && stage !== null && stage.to === 'Returned') {
    await safeUpdate('bookings', booking.id, { actual_return_at: occurredAt, updated_at: occurredAt }, actionUuid, { queueOnFailure: false })
  }

  return {
    success: true,
    bookingId: booking.id,
    sessionId,
    sessionClosed: closed,
    lines: lines.length,
    movements,
    damageFindings: findings,
    unitsReset: 0,
    queued,
    stage,
    stageHeldBy: heldBy,
  }
}

/* ── Line writers, one per verb ─────────────────────────────────────────── */

async function writePackingLine(
  sessionId: string,
  line: FloorLineInput,
  required: number,
  moved: number,
  ctx: ActionContext,
  at: string,
  priorId: string | null,
  actionUuid: string,
): Promise<void> {
  const outcome = line.outcome ?? 'done'
  // `0003:289` — Packed only at full quantity, Partial strictly between.
  const state: PackingLineState = outcome === 'missing' ? 'Missing' : moved >= required ? 'Packed' : 'Partial'
  /**
   * ⚠ An INFERENCE, and the only one in this file — named so nobody mistakes it
   * for a fact. `0003:292` wants `qty_packed_entered` NULL on serialised booking
   * lines and non-null on non-serialised ones, but the tracking mode lives on
   * `products.tracking_mode`, which a money-blind verb is not reading here.
   * "The caller named units" is used as the stand-in. It is right whenever a
   * serialised line was actually scanned, and wrong for a serialised line packed
   * without scanning — which is the case `0003:292`'s trigger exists to reject,
   * and it does not exist yet. `TODO(decision)`: either read the tracking mode
   * on the line query or let the trigger be the arbiter, but do not leave a
   * heuristic standing in for a column indefinitely.
   */
  const serialised = scannedUnits(line).some((u) => u.unitId !== null)

  const fields = {
    state,
    qty_required: required,
    // `0003:280` — the manually entered count, non-serialised lines only. A
    // serialised line's packed count is summed from session_line_movements.
    qty_packed_entered: serialised || outcome === 'missing' ? null : moved,
    ...(line.warehouseLocation === undefined ? {} : { warehouse_location: line.warehouseLocation }),
    ...(outcome === 'missing'
      ? { missing_reason: line.reason ?? null }
      : { packed_at: at, packed_by: ctx.userId }),
  }

  if (priorId !== null) {
    await safeUpdate('packing_lines', priorId, { ...fields, updated_at: at }, actionUuid)
    return
  }
  await idempotentInsert('packing_lines', {
    client_uuid: generateClientUuid(),
    session_id: sessionId,
    booking_line_id: line.bookingLineId,
    created_by: ctx.userId,
    ...fields,
  })
}

async function writeHandoverLine(
  sessionId: string,
  line: FloorLineInput,
  required: number,
  moved: number,
  ctx: ActionContext,
  at: string,
  priorId: string | null,
  actionUuid: string,
): Promise<void> {
  const outcome = line.outcome ?? 'done'
  // `0003:336` — Picked Up is reachable only at full quantity. Short of that the
  // line stays Remaining for a later session; staggered collection is normal.
  const state: HandoverLineState = outcome === 'missing' ? 'Missing' : moved >= required ? 'Picked Up' : 'Remaining'

  const fields = {
    state,
    qty_required: required,
    ...(outcome === 'missing' ? { missing_reason: line.reason ?? null } : {}),
    // `0003:331` — the session that took the LAST unit, so only a completed line stamps it.
    ...(state === 'Picked Up' ? { completed_session_id: sessionId, picked_up_at: at } : {}),
  }

  if (priorId !== null) {
    // `first_session_id` is deliberately not in the update: the first session
    // that touched this line is a fact the second session must not overwrite.
    await safeUpdate('handover_lines', priorId, {
      ...fields,
      ...(state === 'Picked Up' ? {} : { completed_session_id: null, picked_up_at: null }),
      updated_at: at,
    }, actionUuid, { queueOnFailure: false })
    return
  }
  await idempotentInsert('handover_lines', {
    client_uuid: generateClientUuid(),
    booking_line_id: line.bookingLineId,
    first_session_id: sessionId,
    created_by: ctx.userId,
    ...fields,
  }, { queueOnFailure: false })
}

/**
 * Returns `return_lines.id`, because the reset queue hangs off it
 * (`cleaning_queue_entries.return_line_id`, `0003:862`). On a fresh row the id
 * is minted here rather than read back — the same reason the session's is
 * (`runFloorVerb` step 4): on the offline path `idempotentInsert` queues the
 * write and hands back the payload, never a server-assigned row.
 */
async function writeReturnLine(
  sessionId: string,
  line: FloorLineInput,
  required: number,
  moved: number,
  ctx: ActionContext,
  at: string,
  priorId: string | null,
  actionUuid: string,
): Promise<string> {
  const outcome = line.outcome ?? 'done'
  // `return_line_state` has no partial member (`0001:74`), so a part-received
  // line is still Outstanding — which is exactly what it is.
  const state: ReturnLineState = outcome === 'missing' ? 'Not Returned' : moved >= required ? 'Returned' : 'Outstanding'
  const condition = line.condition

  const fields = {
    state,
    qty_expected: required,
    // `0003:391` — the session that received the line, the last one where
    // receipt is split across loads, so this IS overwritten on a later session.
    session_id: sessionId,
    ...(state === 'Returned' ? { returned_at: at } : {}),
    // CHECK :382 — Inspected needs condition, inspector and time together or not at all.
    ...(condition === undefined
      ? {}
      : {
          inspection_state: 'Inspected' as const,
          condition,
          inspected_by: ctx.userId,
          inspected_at: at,
        }),
    /*
     * Both directions, not just the missing one.
     *
     * ⛔ The `else` branch was `{}`, so these two were written on the missing
     * path and never cleared on its twin — and `safeUpdate` patches only the
     * fields it is given. RT-03's whole point is that a 'Still expected' line
     * COMES BACK: when it does, `priorId` is reused and the row became
     * `state: 'Returned'` still carrying `not_returned_decision: 'Still expected'`
     * and a reason saying the item never arrived. The row contradicted itself
     * about the one fact it exists to record.
     *
     * The database does not catch it: `return_lines_not_returned_needs_reason_and_decision`
     * (`0003:378`) only REQUIRES the pair when `state = 'Not Returned'` — it does
     * not forbid it on any other state, so the contradiction is legal and silent.
     * Clearing is therefore the writer's job, and it has to be explicit.
     */
    ...(outcome === 'missing'
      ? { not_returned_reason: line.reason ?? null, not_returned_decision: line.notReturnedDecision ?? null }
      : { not_returned_reason: null, not_returned_decision: null }),
  }

  if (priorId !== null) {
    await safeUpdate('return_lines', priorId, { ...fields, updated_at: at }, actionUuid, { queueOnFailure: false })
    return priorId
  }
  const rowId = generateClientUuid()
  await idempotentInsert('return_lines', {
    id: rowId,
    client_uuid: generateClientUuid(),
    booking_line_id: line.bookingLineId,
    created_by: ctx.userId,
    ...fields,
  }, { queueOnFailure: false })
  return rowId
}

/**
 * One movement per scanned serialised unit, or one quantity movement for a
 * non-serialised line. `0003:190` states exactly that split and adds that every
 * partial-quantity counter in all three workspaces sums from this table.
 */
async function writeMovements(
  job: SessionJob,
  sessionId: string,
  line: FloorLineInput,
  moved: number,
  ctx: ActionContext,
  at: string,
  prior: PriorMovements | undefined,
): Promise<number> {
  const resulting = job === 'Return' ? returnMovementState(line) : MOVEMENT_STATE[job]
  const scans = scannedUnits(line)

  if (scans.length === 0) {
    /* One quantity movement per (session, line). An exact retry reuses its
       immutable receipt; subsequent partial Returns use a new session. */
    if (prior?.qtyRow) {
      /* `session_line_movements` is append-only (its Update type is `never`),
         so Handover and Return refuse a changed count before any write above. */
      return 0
    }
    await idempotentInsert('session_line_movements', {
      client_uuid: generateClientUuid(),
      session_id: sessionId,
      booking_line_id: line.bookingLineId,
      qty: moved,
      resulting_item_state: resulting,
      moved_at: at,
      created_by: ctx.userId,
    }, job === 'Return' || job === 'Handover' ? { queueOnFailure: false } : undefined)
    return 1
  }

  let written = 0
  for (const scan of scans) {
    // A unit the earlier pass of this session already moved is not moved again.
    if (scan.unitId !== null && prior?.unitIds.has(scan.unitId)) continue
    if (scan.unitId === null && scan.serial !== null && prior?.serials.has(scan.serial)) continue
    await idempotentInsert('session_line_movements', {
      client_uuid: generateClientUuid(),
      session_id: sessionId,
      booking_line_id: line.bookingLineId,
      unit_id: scan.unitId,
      serial: scan.serial,
      qty: 1,
      resulting_item_state: resulting,
      moved_at: at,
      created_by: ctx.userId,
    }, job === 'Return' || job === 'Handover' ? { queueOnFailure: false } : undefined)
    written += 1
  }
  return written
}

/**
 * **The damage findings a return session raised** (`0003:449-481`).
 *
 * One row per damaged or lost unit, parented on the `return_lines` row this
 * verb just wrote — `damage_findings_exactly_one_parent` and
 * `damage_findings_parent_matches_source` require exactly that pairing for
 * `source = 'Return inspection'`.
 *
 * What is deliberately NOT set:
 *   - `estimated_cost` — the approver's field, and money-blind here (0003:488).
 *   - `approval_state` — the column default is `'Pending Approval'`, which is
 *     what a finding raised on the floor is.
 *   - `disposition` / `case_id` / `charge_id` — decisions, not observations.
 *     A 'Cleaning' finding raises a Manager case (0003:484); a return-inspection
 *     one does not, because the client has not signed off yet.
 */
async function writeDamageFindings(
  line: FloorLineInput,
  returnLineId: string,
  ctx: ActionContext,
  where: { bookingId: string; sessionId: string; actionUuid: string },
): Promise<number> {
  const damage = line.damage ?? []
  const quantity = quantityDamageOf(line)
  if (quantity !== undefined) {
    await writeQuantityDamageFinding(quantity, returnLineId, ctx, where)
    return 1
  }
  for (const d of damage as readonly UnitDamageFindingInput[]) {
    await idempotentInsert(
      'damage_findings',
      {
        client_uuid: generateClientUuid(),
        source: 'Return inspection',
        return_line_id: returnLineId,
        unit_id: d.unitId,
        /* The floor's own word for what it found. There is no ruled damage-type
           vocabulary anywhere in the specs, and inventing one ('Scratch',
           'Water', …) would be inventing the vocabulary. TODO(decision). */
        damage_type: d.condition,
        description: d.description.trim(),
        severity: SEVERITY_NOT_ASSESSED,
        created_by: ctx.userId,
      },
      /* 0130: `damage_findings.estimated_cost` is ungranted once Law 6 arms
         this table — a default `RETURNING *` would throw 42501 after the row
         commits. The caller counts finds; it never reads the row. */
      { returnRow: false, queueOnFailure: false },
    )
  }
  return damage.length
}

/** Namespace of the deterministic ids a quantity damage finding and its photo links carry. */
export const QUANTITY_DAMAGE_NAMESPACE = 'babin-rentals-os:quantity-damage-finding'

/**
 * RULING 2026-12-22 (R-1222.16): one finding with the product and quantity and no
 * unit, parented on this line's `return_lines` row, then each damage photo linked
 * to it by `damage_finding_id` — the 0345 photo gate reads exactly that link.
 *
 * Both ids are derived from the action's client_uuid and the return line, so a
 * retry of the same Return writes the same rows once (Law 8) instead of a second
 * finding that would double the damaged count.
 */
async function writeQuantityDamageFinding(
  d: QuantityDamageFindingInput,
  returnLineId: string,
  ctx: ActionContext,
  where: { bookingId: string; sessionId: string; actionUuid: string },
): Promise<void> {
  const findingId = await deterministicUuid(QUANTITY_DAMAGE_NAMESPACE, `${where.actionUuid}:${returnLineId}`)
  await idempotentInsert(
    'damage_findings',
    {
      id: findingId,
      client_uuid: findingId,
      source: 'Return inspection',
      return_line_id: returnLineId,
      unit_id: null,
      product_id: d.productId,
      qty: d.qty,
      damage_type: d.condition,
      description: d.description.trim(),
      severity: SEVERITY_NOT_ASSESSED,
      created_by: ctx.userId,
    },
    { returnRow: false, queueOnFailure: false },
  )
  for (const fileId of new Set(d.evidenceFileIds)) {
    const linkId = await deterministicUuid(QUANTITY_DAMAGE_NAMESPACE, `${findingId}:photo:${fileId}`)
    await idempotentInsert(
      'evidence_references',
      {
        id: linkId,
        client_uuid: linkId,
        evidence_file_id: fileId,
        operation_stage: 'Damage' as const,
        booking_id: where.bookingId,
        session_id: where.sessionId,
        return_line_id: returnLineId,
        damage_finding_id: findingId,
        created_by: ctx.userId,
      },
      { returnRow: false, queueOnFailure: false },
    )
  }
}

/**
 * Writes captured signatures to `signatures` table for a Handover session.
 *
 * Must be called AFTER the session row exists (so `session_id` FK is valid) and
 * BEFORE the stage transition (`advanceStage`), because the DB gate at
 * `0115:320-326` and `0116:221-227` refuses the move to On Rent if no signature
 * row exists for the session.
 *
 * Uses `idempotentInsert` keyed on `client_uuid` so a double-submit writes once,
 * not twice. The unique index `signatures_one_per_role_per_session` (`0003:545`)
 * provides a second guard at the DB level — it rejects a second row for the same
 * `(session_id, signature_role)` pair, so even without idempotency the worst
 * outcome is a harmless constraint error on the second attempt.
 */
async function writeSignatures(
  sessionId: string,
  signatures: readonly SignatureInput[],
  ctx: ActionContext,
  occurredAt: string,
): Promise<void> {
  for (const sig of signatures) {
    const rowId = generateClientUuid()
    try {
      await idempotentInsert(
        'signatures',
        {
          id: rowId,
          client_uuid: rowId,
          session_id: sessionId,
          signature_role: sig.role,
          signer_name: sig.signerName,
          signed_at: sig.signedAt,
          device: 'Web',
          signature_evidence_file_id: sig.evidenceFileId ?? null,
          is_required: sig.isRequired,
          created_by: ctx.userId,
          created_at: occurredAt,
        },
        { returnRow: false },
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      // A duplicate-key error means the signature already exists — idempotent.
      if (!msg.includes('duplicate') && !msg.includes('unique') && !msg.includes('signatures_one_per_role_per_session')) {
        throw new Error(`Could not write ${sig.role} signature for session ${sessionId}: ${msg}`)
      }
    }
  }
}

/**
 * Persists an audited Gate 1 override record to `override_records` and `audit_events` (T2-04, D2).
 * Allows any staff member allowed to hand over to release gear when receiver ID cannot be checked.
 */
async function writeGate1Override(
  sessionId: string,
  reason: string,
  ctx: ActionContext,
  branchId: string,
): Promise<void> {
  const auditId = generateClientUuid()
  await idempotentInsert(
    'audit_events',
    {
      id: auditId,
      client_uuid: generateClientUuid(),
      event_class: 'session',
      category: 'Rentals',
      module: 'Rentals',
      action: 'Approve',
      severity: 'Informational',
      status: 'Success',
      table_name: 'operation_sessions',
      record_id: sessionId,
      actor_id: ctx.userId,
      actor_role: ctx.role,
      branch_id: branchId,
      reason,
      new_values: {
        gate: 'gate.handover.receiver_unverified',
        gate_number: 1,
        override_type: 'Gate override',
        approver_role: ctx.role,
      },
    },
    { queueOnFailure: false },
  )

  await idempotentInsert(
    'override_records',
    {
      client_uuid: generateClientUuid(),
      override_type: 'Gate override',
      subject_type: 'operation_sessions',
      subject_id: sessionId,
      gate_number: 1,
      reason,
      approver_user_id: ctx.userId,
      approver_role: ctx.role,
      audit_event_id: auditId,
      created_by: ctx.userId,
    },
    { queueOnFailure: false },
  )
}

/** What an earlier pass of the SAME session already moved on a line. */
interface PriorMovements {
  unitIds: Set<string>
  serials: Set<string>
  qtyRow: { id: string; qty: number; resultingState: ItemQuantityState } | null
}

async function readSessionMovements(sessionId: string, lineIds: readonly string[], job: SessionJob): Promise<Map<string, PriorMovements>> {
  const out = new Map<string, PriorMovements>()
  if (lineIds.length === 0) return out
  const { data, error } = await supabase
    .from('session_line_movements')
    .select('id, booking_line_id, unit_id, serial, qty, resulting_item_state, reverses_movement_id')
    .eq('session_id', sessionId)
    .in('booking_line_id', [...lineIds])
  if (error) throw new Error(`Could not read the movements already recorded on session ${sessionId}: ${error.message}`)
  if (job === 'Handover' && !Array.isArray(data)) throw new Error('Could not verify previously recorded pickup movements.')
  type Movement = { id: string; booking_line_id: string; unit_id: string | null; serial: string | null; qty: number; resulting_item_state: ItemQuantityState; reverses_movement_id?: string | null }
  const rows = (data ?? []) as Movement[]
  if (job === 'Handover' && rows.length >= 1000) throw new Error('Too many session movements to verify safely; ask a manager to review the handover.')
  const originals = rows.filter((r) => r.reverses_movement_id == null)
  const reversed = new Map<string, number>()
  if (job === 'Handover' && originals.length > 0) {
    const { data: corrections, error: correctionError } = await supabase.from('session_line_movements')
      .select('id, booking_line_id, qty, reverses_movement_id')
      .in('reverses_movement_id', originals.map((r) => r.id)).limit(1000)
    if (correctionError || !Array.isArray(corrections) || corrections.length >= 1000) {
      throw new Error(`Could not verify pickup corrections: ${correctionError?.message ?? 'incomplete result'}`)
    }
    for (const correction of corrections as Array<{ reverses_movement_id?: string | null; qty: number }>) {
      const id = correction.reverses_movement_id
      if (id != null) {
        if (!Number.isSafeInteger(correction.qty) || correction.qty <= 0 || !originals.some((r) => r.id === id)) {
          throw new Error('Pickup correction data could not be verified; ask a manager to review it.')
        }
        reversed.set(id, (reversed.get(id) ?? 0) + correction.qty)
      }
    }
  }
  for (const r of originals) {
    if (job === 'Handover' && (!Number.isSafeInteger(r.qty) || r.qty <= 0)) throw new Error('Pickup movement quantity could not be verified.')
    const corrected = reversed.get(r.id) ?? 0
    if (corrected < 0 || corrected > r.qty) throw new Error('Pickup correction exceeds the recorded movement; ask a manager to review it.')
    if (corrected === r.qty) continue
    if (corrected > 0) throw new Error('A partially corrected pickup needs review before this session can be retried.')
    let p = out.get(r.booking_line_id)
    if (!p) {
      p = { unitIds: new Set(), serials: new Set(), qtyRow: null }
      out.set(r.booking_line_id, p)
    }
    if (r.unit_id !== null) p.unitIds.add(r.unit_id)
    else if (r.serial !== null) p.serials.add(r.serial)
    else {
      if (job === 'Handover' && p.qtyRow !== null) throw new Error('Multiple pickup receipts need review before this session can be retried.')
      p.qtyRow = { id: r.id, qty: r.qty, resultingState: r.resulting_item_state }
    }
  }
  return out
}

/**
 * **The per-unit state — `booking_line_units` (0002:225-262).**
 *
 * The table's own comment: "Ready / Picked Up / Returned / Missing / Damaged
 * lives here, per item." Before this function nothing in `src/` and no
 * migration trigger wrote `unit_state`, `packed`, `packed_at` or the three
 * `*_session_id` columns — only the 0047 seed. So Booking Detail's Packed /
 * Missing / Returned counters never moved after real floor work, and
 * HandoverWorkspace read "recorded by an earlier session" off a column that
 * was always 'Ready' (BUG_AUDIT_LIFECYCLE X-03, HO-01, driven 2 Sep 2026).
 *
 * What is written is exactly what the column comments define, nothing ruled
 * elsewhere:
 *   Pack     done    → packed / packed_at / packed_by / packing_session_id
 *            missing → unit_state 'Missing' + missing_reason (CHECK :258)
 *   Handover done    → unit_state 'Picked Up' + handover_session_id
 *   Return   done    → unit_state per `returnMovementState` + returned_at +
 *                      return_session_id (+ condition, damaged when Damaged)
 *            missing → unit_state 'Missing' + missing_reason
 *
 * Which rows: the scanned units (`asset_id` ∈ unitIds) when the line was
 * scanned; every not-yet-terminal unit of the line when a quantity line was
 * resolved in full. A short quantity line touches no unit — which physical
 * units moved is not a fact this call has. Idempotent by construction: the
 * same patch on the same rows lands the same state, so a resumed session or a
 * replayed action changes nothing a first pass did not.
 *
 * Authorization: `booking_line_units_all` (0024:40) admits Owner, Admin,
 * Manager, Coordinator and Warehouse — the floor set — so the write is not a
 * Law 6 question; the table carries no money column.
 */
async function writeUnitStates(
  job: SessionJob,
  sessionId: string,
  line: FloorLineInput,
  required: number,
  moved: number,
  ctx: ActionContext,
  at: string,
  actionUuid: string,
): Promise<void> {
  const outcome = line.outcome ?? 'done'
  const unitIds = scannedUnits(line).map((u) => u.unitId).filter((u): u is string => u !== null)
  const scoped = unitIds.length > 0 ? unitIds : null
  // A short quantity line names no unit — nothing per-unit can honestly be said.
  if (scoped === null && outcome === 'done' && moved < required) return

  let patch: Record<string, unknown>
  if (outcome === 'missing') {
    patch = { unit_state: 'Missing', missing_reason: line.reason ?? null }
  } else if (job === 'Pack') {
    patch = { packed: true, packed_at: at, packed_by: ctx.userId, packing_session_id: sessionId }
  } else if (job === 'Handover') {
    patch = { unit_state: 'Picked Up', handover_session_id: sessionId }
  } else {
    const state = returnMovementState(line)
    patch = {
      unit_state: state,
      returned_at: at,
      return_session_id: sessionId,
      ...(line.condition === undefined ? {} : { condition: line.condition }),
      ...(state === 'Damaged' ? { damaged: true } : {}),
    }
  }

  /* Read the live unit rows of the line, then write each by id through
     `safeUpdate` — the one update path every other floor write takes, so the
     action key rides along (Law 8) and the offline queue sees it. A released
     row (§4.39a) is history and is never touched. */
  const { data, error } = await supabase
    .from('booking_line_units')
    .select('id, asset_id, unit_state')
    .eq('booking_line_id', line.bookingLineId)
    .is('released_at', null)
  if (error) throw new Error(`Could not read the units of booking line ${line.bookingLineId}: ${error.message}`)
  const units = (data ?? []) as Array<{ id: string; asset_id: string | null; unit_state: string }>
  const targets = units.filter((u) => {
    if (scoped !== null) return u.asset_id !== null && scoped.includes(u.asset_id)
    if (outcome === 'missing') return u.unit_state !== 'Returned'
    return true
  })
  await Promise.all(targets.map((u) => safeUpdate('booking_line_units', u.id, patch, actionUuid, job === 'Return' || job === 'Handover' ? { queueOnFailure: false } : undefined)))
}

/* ── The reset queue: raised at Return, completed at Reset ──────────────── */

interface ResetQueueCandidate {
  unitId: string | null
  bookingLineId: string | null
  returnLineId: string
  qty: number
}

/**
 * Which units/lines on one returned line belong in the reset queue.
 *
 * Three exclusions, each because the row would otherwise be a claim nobody
 * made:
 *
 *  - a `'missing'` line — nothing came back, so nothing is waiting to be reset;
 *  - `condition: 'Lost'` — same fact, recorded on the line rather than the
 *    outcome, and `returnMovementState` already lands it in `'Missing'`;
 *  - items that did not return.
 *
 * Both serialised units and quantity-tracked lines are queued (0178).
 * A `'Damaged'` unit IS queued. Damage routes the item afterwards; it still
 * came back and it still has to be handled by the warehouse.
 */
function resetQueueCandidates(line: FloorLineInput, returnLineId: string): ResetQueueCandidate[] {
  if ((line.outcome ?? 'done') === 'missing') return []
  if (line.condition === 'Lost') return []

  const out: ResetQueueCandidate[] = []
  const scans = scannedUnits(line)
  let hasSerial = false
  for (const scan of scans) {
    if (scan.unitId !== null) {
      hasSerial = true
      out.push({ unitId: scan.unitId, bookingLineId: line.bookingLineId ?? null, returnLineId, qty: 1 })
    }
  }
  if (!hasSerial && line.bookingLineId) {
    out.push({ unitId: null, bookingLineId: line.bookingLineId, returnLineId, qty: line.qty ?? 1 })
  }
  return out
}

/**
 * One queue entry per serialised unit or quantity line this Return brought back.
 *
 * **`requires_reset` is set explicitly, and that is the whole point.** The
 * column defaults to `false` (`0003:868`) and `completeResetQueue` refuses any
 * entry carrying `false`, because CHECK `cleaning_queue_entries_reset_only_when_required`
 * (`0003:895`) would reject the write anyway. An insert that leaned on the
 * default would therefore fill the queue with rows that can never be completed
 * — the same dead end, one step further along. Ruled: every returned item
 * enters the queue requiring a reset, and `requires_clean` keeps the
 * column's own default of `true` — stated here rather than inherited, so a
 * later default change cannot silently retire the rule.
 *
 * **Idempotency.** Handover and Return are multi-session by design (`0003:129`,
 * staggered collection), so this runs again on the same booking with some items
 * already queued. Open entries for `(booking_id, unit_id)` and
 * `(booking_id, booking_line_id)` are read first and those items are skipped,
 * so a second collection queues only what it actually brought back and a
 * replayed one queues nothing.
 */
async function enqueueReturnedUnits(
  booking: BookingHead,
  candidates: readonly ResetQueueCandidate[],
  ctx: ActionContext,
  at: string,
): Promise<number> {
  if (candidates.length === 0) return 0

  const byUnit = new Map<string, ResetQueueCandidate>()
  const byLine = new Map<string, ResetQueueCandidate>()
  for (const candidate of candidates) {
    if (candidate.unitId) {
      if (!byUnit.has(candidate.unitId)) byUnit.set(candidate.unitId, candidate)
    } else if (candidate.bookingLineId) {
      if (!byLine.has(candidate.bookingLineId)) byLine.set(candidate.bookingLineId, candidate)
    }
  }
  const unitIds = [...byUnit.keys()]
  const lineIds = [...byLine.keys()]

  const { data, error } = await supabase
    .from('cleaning_queue_entries')
    .select('id, unit_id, booking_line_id')
    .eq('booking_id', booking.id)

  if (error) {
    throw new Error(
      `${booking.booking_no}'s return was recorded, but its reset queue could not be read: ${error.message}`,
    )
  }

  const existingRows = (data ?? []) as Array<{ unit_id: string | null; booking_line_id: string | null }>
  const queuedUnits = new Set(existingRows.filter((r) => r.unit_id !== null).map((r) => r.unit_id as string))
  const queuedLines = new Set(existingRows.filter((r) => r.booking_line_id !== null).map((r) => r.booking_line_id as string))
  let written = 0

  for (const unitId of unitIds) {
    if (queuedUnits.has(unitId)) continue
    const candidate = byUnit.get(unitId) as ResetQueueCandidate

    await idempotentInsert('cleaning_queue_entries', {
      client_uuid: generateClientUuid(),
      unit_id: unitId,
      booking_line_id: candidate.bookingLineId,
      booking_id: booking.id,
      return_line_id: candidate.returnLineId,
      qty: 1,
      state: 'Waiting',
      requires_clean: true,
      requires_reset: true,
      entered_queue_at: at,
      created_by: ctx.userId,
    }, { queueOnFailure: false })
    written += 1
  }

  for (const lineId of lineIds) {
    if (queuedLines.has(lineId)) continue
    const candidate = byLine.get(lineId) as ResetQueueCandidate

    await idempotentInsert('cleaning_queue_entries', {
      client_uuid: generateClientUuid(),
      unit_id: null,
      booking_line_id: lineId,
      booking_id: booking.id,
      return_line_id: candidate.returnLineId,
      qty: candidate.qty,
      state: 'Waiting',
      requires_clean: true,
      requires_reset: true,
      entered_queue_at: at,
      created_by: ctx.userId,
    }, { queueOnFailure: false })
    written += 1
  }

  return written
}

/* ── Reset — completing the queue, per item, no session ─────────────────── */

/**
 * `0003:855-857` — "Reset and Cleaning are two modes of this one workspace,
 * which is why neither has a session." So Reset writes onto the entries the
 * Return raised, and creates none: minting one here would be inventing the
 * work, and `enqueueReturnedUnits` above already records it where it happened.
 *
 * What it writes, per item and never per batch (`0003:911`):
 *
 *  - `reset_completed_at` — the fact the verb is named after;
 *  - `clean_completed_at` / `cleaned_by` — who ticked the checklist, when;
 *  - `qc_by` / `qc_at` / `qc_skipped` / `qc_skip_reason` / `qc_fail_reason` —
 *    the check, including the case where the cleaner was the only person on
 *    shift, which `0003:887` admits only as a declared skip with a reason;
 *  - `problem_state` — and on a problem entry, **no** `reset_completed_at`. The
 *    item was routed out of the batch, not reset, and the two must not read the
 *    same.
 *
 * What it still does NOT write:
 *
 *  - `state`. `0003:916` lets it reach `'Ready'` only when every required task
 *    in the item's **category checklist** is ticked for each required mode —
 *    `category_checklist_tasks` / `cleaning_task_results`, neither of which this
 *    verb is told about. Moving it would be asserting a checklist nobody ran.
 *    `TODO(decision)`: an item therefore stays `'Waiting'` with its completion
 *    times set, and every reader must judge completion off the timestamps.
 *  - `checklist_version`, for the same reason, and `first_task_at`, which is a
 *    moment on the floor no caller currently carries.
 */
async function completeResetQueue(
  booking: BookingHead,
  entries: readonly ResetEntryInput[],
  ctx: ActionContext,
  at: string,
  actionUuid: string,
): Promise<{ reset: number; findings: number }> {
  const byUnit = new Map(entries.filter((e) => Boolean(e.unitId)).map((e) => [e.unitId as string, e]))
  const byLine = new Map(entries.filter((e) => !e.unitId && Boolean(e.lineId)).map((e) => [e.lineId as string, e]))
  const unitIds = [...byUnit.keys()]
  const lineIds = [...byLine.keys()]

  const { data, error } = await supabase
    .from('cleaning_queue_entries')
    .select('id, unit_id, booking_line_id, requires_clean, requires_reset, clean_completed_at, reset_completed_at')
    .eq('booking_id', booking.id)

  if (error) throw new Error(`Could not read the reset queue for ${booking.booking_no}: ${error.message}`)

  const rows = (data ?? []) as Array<{
    id: string
    unit_id: string | null
    booking_line_id: string | null
    requires_clean: boolean
    requires_reset: boolean
    clean_completed_at: string | null
    reset_completed_at: string | null
  }>

  const foundUnits = new Set(rows.filter((r) => r.unit_id !== null).map((e) => e.unit_id as string))
  const foundLines = new Set(rows.filter((r) => r.booking_line_id !== null).map((e) => e.booking_line_id as string))

  const unqueued = unitIds.filter((u) => !foundUnits.has(u))
  if (unqueued.length > 0) {
    throw new Error(
      `${unqueued.length} unit(s) are not in ${booking.booking_no}'s reset queue — ${unqueued.join(', ')}. ` +
        'A reset is completed against a queued item; nothing was written.',
    )
  }

  // If a quantity line was returned but not yet queued in cleaning_queue_entries,
  // ensure it exists if it is a live booking line of this booking
  const unqueuedLines = lineIds.filter((l) => !foundLines.has(l))
  if (unqueuedLines.length > 0) {
    const liveLines = await readBookingLines(booking.id)
    const validBookingLineIds = new Set(liveLines.map((l) => l.id))
    for (const lineId of unqueuedLines) {
      if (!validBookingLineIds.has(lineId)) {
        throw new Error(
          `Line ${lineId} is not a valid booking line of ${booking.booking_no}. Nothing was written.`,
        )
      }
      const newEntryId = generateClientUuid()
      await idempotentInsert('cleaning_queue_entries', {
        id: newEntryId,
        client_uuid: generateClientUuid(),
        unit_id: null,
        booking_line_id: lineId,
        booking_id: booking.id,
        state: 'Waiting',
        requires_clean: true,
        requires_reset: true,
        entered_queue_at: at,
        created_by: ctx.userId,
      }, { queueOnFailure: false })
      rows.push({
        id: newEntryId,
        unit_id: null,
        booking_line_id: lineId,
        requires_clean: true,
        requires_reset: true,
        clean_completed_at: null,
        reset_completed_at: null,
      })
    }
  }

  const targetRows = rows.filter((r) =>
    (r.unit_id !== null && byUnit.has(r.unit_id)) || (r.booking_line_id !== null && byLine.has(r.booking_line_id)),
  )

  // CHECK :895 — reset_completed_at may only be set where requires_reset.
  const notRequired = targetRows.filter((e) => !e.requires_reset).map((e) => e.unit_id ?? e.booking_line_id ?? e.id)
  if (notRequired.length > 0) {
    throw new Error(
      `${notRequired.length} item(s) do not require a reset — ${notRequired.join(', ')}. ` +
        'The database rejects reset_completed_at on them (0003:895). Nothing was written.',
    )
  }

  const pending = targetRows.filter((e) => e.reset_completed_at === null)
  if (pending.length === 0) {
    throw new Error(
      `Every named item on ${booking.booking_no} was already reset. Nothing was written — this is a repeat submit.`,
    )
  }

  let reset = 0
  let findings = 0

  for (const row of pending) {
    const entry = (row.unit_id !== null ? byUnit.get(row.unit_id) : byLine.get(row.booking_line_id!)) as ResetEntryInput
    const problem = entry.problemState ?? 'No Problems'
    const routed = problem !== 'No Problems'

    // CHECK :893 mirrors :895 for the cleaning half — a stamp only where the
    // mode was required, and never a second one over a stamp already there.
    const stampsClean =
      !routed && entry.cleanedBy !== undefined && row.requires_clean !== false && row.clean_completed_at === null

    const fields: CleaningQueueUpdate = {
      updated_at: at,
      ...(routed ? { problem_state: problem } : { reset_completed_at: at }),
      ...(entry.cleanedBy === undefined ? {} : { cleaned_by: entry.cleanedBy }),
      ...(stampsClean ? { clean_completed_at: at } : {}),
      ...(entry.qcSkipped === true
        ? { qc_skipped: true, qc_skip_reason: entry.qcSkipReason ?? null, qc_at: at }
        : {}),
      ...(entry.qcSelfChecked !== undefined ? { qc_self_checked: entry.qcSelfChecked } : {}),
      ...(entry.qcBy === undefined ? {} : { qc_by: entry.qcBy, qc_at: at }),
      ...(entry.qcFailReason === undefined ? {} : { qc_fail_reason: entry.qcFailReason }),
    }

    // RC17-21: a queued stamp is not a written reset. Refuse the offline or
    // network-failed write so the unit is not counted as reset.
    await safeUpdate('cleaning_queue_entries', row.id, fields, actionUuid, { queueOnFailure: false })
    if (!routed) reset += 1

    /*
     * `0003:484` — "Damage found at cleaning is after the client signed off and
     * raises a Manager case instead of a direct charge decision." The FINDING is
     * written here, parented on the queue entry as the CHECK requires.
     *
     * Per Rulings W44 & W23 (Migration 0194, T2-15): Inserting a damage finding with
     * source = 'Cleaning' automatically triggers case creation in PostgreSQL, linked
     * to the booking it last came back from, defaulting to 'Charge Client' with
     * status 'Under Review' and assessed_amount = 0 until approved by Manager
     * (< Rs 25,000) or Owner (>= Rs 25,000).
     */
    if (problem === 'Damaged' && row.unit_id) {
      await idempotentInsert(
        'damage_findings',
        {
          client_uuid: generateClientUuid(),
          source: 'Cleaning',
          cleaning_queue_entry_id: row.id,
          unit_id: row.unit_id,
          damage_type: entry.damageType ?? 'Not stated',
          description: (entry.problemReason ?? '').trim(),
          severity: entry.damageSeverity ?? SEVERITY_NOT_ASSESSED,
          created_by: ctx.userId,
        },
        /* Same as the 'Return inspection' writer above: no read-back once the
           money grant mask (0130) makes RETURNING * unanswerable. */
        { returnRow: false, queueOnFailure: false },
      )
      findings += 1
    }

    // Per item, never per batch (`0003:911`) — and so is its audit row.
    const entryAudit = await logAuditEvent({
      eventClass: 'session',
      category: 'Rentals',
      module: 'Operations',
      action: 'Update',
      severity: 'Informational',
      tableName: 'cleaning_queue_entries',
      recordId: row.id,
      actorId: ctx.userId,
      actorRole: ctx.role,
      branchId: booking.branch_id,
      newValues: { ...fields, unit_id: row.unit_id, booking_line_id: row.booking_line_id },
    })
    if (!entryAudit.ok) {
      console.error(
        `[floorVerb] Reset committed on cleaning_queue_entries ${row.id} with NO audit row.`,
        entryAudit.error,
      )
      captureError(entryAudit.error, { where: 'floorVerb.entryAudit', entryId: row.id })
    }
  }

  return { reset, findings }
}

/* ── The stage, and the cases where it deliberately does not move ───────── */

/**
 * **Is this line finished, as far as this verb is concerned?**
 *
 * The whole of the question `TERMINAL_LINE_STATES` only starts. A row that is
 * absent has not been written at all, so it is not finished; a row whose state
 * is not in the list is not finished; and for Return there is a third clause,
 * because `0003:399` blocks the stage on an *unresolved* Not Returned line and
 * "unresolved" is a fact about `not_returned_decision`, not about the state
 * (RT-03 — see the header).
 *
 * Written as one predicate rather than inline in the filter below so that every
 * future caller asks the same question. The bug this replaces was not a wrong
 * list; it was a second reader of the list that did not know the list was half
 * an answer.
 */
function lineIsTerminal(job: SessionJob, row: LineRow | undefined): boolean {
  if (row === undefined) return false
  if (!TERMINAL_LINE_STATES[job].includes(row.state)) return false
  if (job !== 'Return' || row.state !== 'Not Returned') return true
  return notReturnedDecisionEndsLine(row.notReturnedDecision)
}

/**
 * Which of the booking's **live** lines have not reached a state this verb calls
 * terminal. Empty means the verb is finished.
 *
 * ⚠ Corrected 7 Sep 2026 alongside `TERMINAL_LINE_STATES`: this called itself
 * "the verb's close gate", and for two of the three verbs it is not one.
 * `0003:172` is explicit that the Handover and Return conditions cited below
 * "must never block a close"; they decide the STAGE. Only Pack reads this as a
 * close gate too, which is exactly what `CLOSES_WHILE_INCOMPLETE` encodes.
 *
 * One rule covering three real situations the specs describe separately: a
 * packing session that could not finish every line, a staggered collection that
 * leaves lines Remaining (`0003:340`), and a return with a line still
 * Outstanding or still expected back (`0003:399`). None of those is an error —
 * the session records itself in full and the booking simply stays where it is,
 * which the caller reads off `stage: null` plus `stageHeldBy`.
 *
 * Note it asks about every live line of the booking, not only the lines this
 * call named: a second collection finishes what the first one left.
 */
async function linesShortOfTerminal(job: SessionJob, live: readonly BookingLineHead[]): Promise<string[]> {
  /* RULING 2026-09-29 & 2026-10-03 (§4.59): non-physical lines (Service, Sub-rental,
     Manual item) have no physical equipment and need no Pack, Handover, or Return
     inventory receipts.
     0141 (Option A, OPEN_DECISIONS.md #4): Consumable-tracked lines are
     consumed at Handover and never come back, so they are not awaited either.
     tracking_mode is null when the line names no product — null is not
     Consumable, so such a line stays awaited (fail-closed, like the gate). */
  const liveIds = live
    .filter((line) => {
      if (NON_PACKABLE_LINE_TYPES.has(line.line_type)) return false
      if (job === 'Return' && line.tracking_mode === 'Consumable') return false
      return true
    })
    .map((line) => line.id)
  const rows = await readLineRows(job, liveIds)
  return liveIds.filter((id) => !lineIsTerminal(job, rows.get(id)))
}

/**
 * `JOBS[job].sets` decides whether a move is attempted at all, so Reset — §1.5's
 * "Reset blocks the *item* returning to Available, never the booking" — falls
 * out without a special case.
 *
 * Called only once `linesShortOfTerminal` came back empty.
 */
async function advanceStage(
  job: SessionJob,
  booking: BookingHead,
  ctx: ActionContext,
  actionUuid: string,
  occurredAt: string,
  /*
   * R-06 — the named reason for proceeding with money outstanding.
   *
   * `validate_booking_gates` no longer blocks handover on an unpaid balance or an
   * unpaid deposit (0090); it requires this reason instead, records it in
   * `audit_events` with both amounts as they stood, and still refuses when it is
   * absent. It rides `booking_stage_transitions.reason`, which is where the
   * database reads it from.
   */
  overrideReason?: string,
): Promise<{ from: BookingStatus; to: BookingStatus } | null> {
  const to = JOBS[job].sets
  if (to === null) return null

  const { ok, plan } = await applyBookingTransition({
    bookingId: booking.id,
    branchId: booking.branch_id,
    from: booking.stage,
    to,
    actorId: ctx.userId,
    actorRole: ctx.role,
    clientUuid: actionUuid,
    occurredAt,
    ...(overrideReason === undefined || overrideReason.trim() === ''
      ? {}
      : { reason: overrideReason.trim() }),
  })

  if (!ok) {
    throw new Error(
      `${booking.booking_no}'s ${job} was recorded, but the stage did not move to ${to}: ` +
        plan.blockers.map((b) => `${b.label}${b.blocking === null ? '' : ` (${b.blocking})`}`).join('; '),
    )
  }

  /* ── READ THE STAGE BACK — RL-08, fixed 21 Sep 2026 (Audit-01 P0-01) ──────
   *
   * `applyBookingTransition` now refuses the offline queue outright
   * (`queueOnFailure: false` in `bookingTransition.ts`), so a resolved
   * promise here means the INSERT committed — and the trigger that moves
   * `bookings.stage` runs inside that same INSERT. This read is the belt on
   * those braces: the same guard `confirmRental` (`readStage`) and
   * `closeRental` carry, applied to the floor. A stage the database cannot
   * be SEEN to have reached is reported the same as a refusal — it throws,
   * `stageRefusal` catches it, the session stays In Progress, and 8b tells
   * the floor operator the truth instead of sealing a Completed session
   * over a move nobody can find afterwards.
   *
   * `stage` only — Law 6: no money column is named, and the Warehouse-safe
   * column is all this check needs. */
  const { data: after, error: afterError } = await freshRead(supabase
    .from('bookings')
    .select('stage')
    .eq('id', booking.id))
    .maybeSingle()

  if (afterError || !after) {
    throw new Error(
      `${booking.booking_no}'s ${job} transition was submitted but the stage could not be read back, so treat ` +
        `it as NOT moved to ${to} and check the booking before retrying${afterError ? `: ${afterError.message}` : '.'}`,
    )
  }

  const stageNow = (after as { stage: string }).stage
  if (stageNow !== to) {
    throw new Error(
      `${booking.booking_no} is still ${stageNow} after its ${job} transition was submitted, so treat the stage ` +
        `as NOT moved to ${to}. The database refused the move — check the gates standing on the booking.`,
    )
  }

  return { from: booking.stage, to }
}

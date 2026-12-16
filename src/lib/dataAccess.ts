/**
 * Data Access Layer — Law 8 Idempotency & Mutation Wrapper
 *
 * Enforces:
 *   - Every user-written mutation automatically carries a unique `client_uuid` (UUIDv4)
 *   - Duplicate submissions / network retries are rejected cleanly
 *   - Immutable tables (payments, audit logs, deposit movements) reject UPDATE/DELETE at the API layer
 */

import { supabase } from './supabase'
import type { Database } from '../types/database'
import { ensureMutationQueued } from './offlineQueue'
import { getOfflineQueueIdentity, type OfflineIdentity } from './offlineIdentity'
import { captureError } from './monitoring'
import { IS_MOCK } from './supabase'
import { isNetworkFailure } from './networkFailure'

/**
 * Whether a write should be diverted into the Dexie outbox instead of being
 * sent now.
 *
 * ⛔ This used to be a bare `!navigator.onLine`, which was wrong the moment the
 * product went local-first (16 Aug 2026). The local corpus in `lib/mock/` is
 * **always reachable** — it is an in-memory store plus a localStorage overlay,
 * with no network between the caller and the data. Diverting a write into the
 * outbox because the laptop's wifi dropped would strand it in a queue destined
 * for a Supabase that is not currently the source of truth, and hand the caller
 * an optimistic success for a row the store never received.
 *
 * That is not theoretical. `BUG_SWEEP_ENGINES_v1.1` E-P1-1 records that
 * `enqueueMutation` dedupes on `table+action+clientUuid` and returns `false`,
 * which `safeUpdate` discards — so one action writing five booking lines
 * enqueues the first and silently drops four. E-P1-2 records that a mutation
 * left in `'syncing'` when a tab closes is never selected by any drain again.
 *
 * The Phase 0 outbox regressions cover those failures separately. This guard takes the
 * queue **off the write path entirely** while the store is local, which is
 * cheaper and safer than fixing a mechanism nothing currently needs. When
 * Supabase becomes the writer again, `IS_MOCK` goes false, the queue comes back
 * onto the path, and E-P1-1/2/3 must be closed **before** that happens.
 */
function shouldQueueOffline(): boolean {
  if (IS_MOCK) return false
  return typeof navigator !== 'undefined' && !navigator.onLine
}

/** Bind a possible fallback before the request can outlive its operator. */
async function captureQueueIdentity(queueAllowed: boolean): Promise<OfflineIdentity | null> {
  if (IS_MOCK || !queueAllowed) return null
  try {
    // bug-review #14: an expired token that cannot refresh offline still has a
    // stored session; its user labels queued work. Replay needs a fresh token.
    return await getOfflineQueueIdentity()
  } catch {
    // An online write can still be checked by RLS. An unverified submitting
    // identity must never be replaced with a later login for offline saving.
    return null
  }
}

function requireQueueIdentity(identity: OfflineIdentity | null): OfflineIdentity {
  if (!identity) throw new Error('OFFLINE_IDENTITY_REQUIRED: The submitting account could not be verified. Nothing was queued. Sign in and retry with the same action key.')
  return identity
}

/**
 * bug-review #13 — one `client_uuid` across retries of an unconfirmed insert.
 *
 * When a network failure leaves an insert UNCONFIRMED (it may have landed) and
 * the caller did not supply its own key, the key this call minted is kept in
 * memory, keyed by table + exact payload. A retry of the same insert (same
 * table, identical payload, no key of its own) reuses it, so if the first
 * request did commit, the retry hits the `client_uuid` 23505 branch and
 * resolves to that row instead of creating a second one. Callers that pass
 * their own `client_uuid` are untouched. The entry is dropped as soon as the
 * outcome is known (written, queued, duplicate found, or refused).
 */
const UNCONFIRMED_INSERT_TTL_MS = 15 * 60_000
const unconfirmedInsertKeys = new Map<string, { clientUuid: string; at: number }>()

function insertFingerprint(table: string, payload: Record<string, unknown>): string {
  return `${table}\u0000${JSON.stringify(payload, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value)}`
}

function reusableUnconfirmedKey(fingerprint: string): string | undefined {
  const entry = unconfirmedInsertKeys.get(fingerprint)
  if (!entry) return undefined
  if (Date.now() - entry.at > UNCONFIRMED_INSERT_TTL_MS) {
    unconfirmedInsertKeys.delete(fingerprint)
    return undefined
  }
  return entry.clientUuid
}

/** Generates standard UUIDv4 in browser/node */
export function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

/**
 * Migration 0062 granted non-money column lists for the four locked tables.
 * Defaulting to these columns when returningColumns is omitted prevents 42501
 * errors on PostgREST read-back for floor/money-blind sessions.
 */
export const NON_MONEY_RETURNING_COLUMNS: Readonly<Record<string, string>> = {
  // Original-file and signature bearer URLs require the protected document RPC.
  document_registry:
    'id, client_uuid, document_no, document_type, booking_id, client_id, lifecycle_status, file_size_bytes, generated_by, signed_at, signed_by_name, voided_at, void_reason, created_at, created_by, updated_at, updated_by',
  bookings:
    'id, client_uuid, booking_no, branch_id, client_id, contact_id, authorized_contact_id, project, project_type, project_type_other, pickup_at, return_at, actual_return_at, delivery_type, pickup_location, return_location, quote_expires_at, cancelled_at, cancelled_by, cancellation_reason, closed_at, locked_by, locked_at, version, created_at, created_by, updated_at, updated_by, stage',
  booking_lines:
    'id, client_uuid, booking_id, line_type, parent_line_id, product_id, bundle_id, description, qty, days, is_included, service_basis, supplier_id, line_note, sort_order, voided_at, voided_reason, created_at, created_by',
  products:
    'id, client_uuid, asset_code, name, short_name, category_id, brand, model, manufacturer, description, thumbnail_url, tracking_mode, status, total_quantity, reorder_level, quantity_unit, purchase_date, min_rental_days, rental_enabled, prep_time_minutes, cleaning_time_minutes, inspection_required, packing_required, is_subrental_only, weight_kg, case_capacity, supplier_id, notes_internal, notes_warehouse, notes_rental, is_active, created_at, created_by, updated_at, updated_by',
  product_units:
    'id, client_uuid, product_id, serial_no, asset_tag, barcode, qr_code, status, condition, branch_id, warehouse_id, storage_zone_id, rack, shelf, bin, container_id, purchase_date, warranty_expires_at, insurance_expires_at, running_hours, last_maintenance_at, next_maintenance_at, retired_at, retired_by, retirement_reason, created_at, created_by, updated_at, updated_by',
}

function stripProjectType(columns?: string): string | undefined {
  if (!columns) return columns
  return columns
    .replace('project_type, project_type_other, ', '')
    .replace('project_type, ', '')
    .replace(', project_type_other', '')
    .replace(', project_type', '')
}

export interface InsertOptions {
  /**
   * Read the inserted row back and return it. Defaults to `true`.
   *
   * ⛔ Pass `false` when the caller has INSERT on the table but not SELECT.
   * `.insert().select().single()` is **two permissions, not one**: PostgREST
   * runs the `RETURNING` clause as the same role, so a table that grants INSERT
   * broadly and SELECT narrowly makes every write by a narrow role *look* like
   * a failure — the row commits, the read-back is denied, and the error that
   * comes back describes the read.
   *
   * That is live on `audit_events`: INSERT is granted to all staff, SELECT to
   * Owner/Admin/Manager only, so a **Warehouse** actor's audit write threw on
   * the read-back and was swallowed (`PLAN.md` §4.36 / `BUG_SWEEP_ENGINES`
   * `R3-5`). The row is append-only and its id is never used by the caller, so
   * reading it back bought nothing and cost the audit trail.
   *
   * Not the default, because every other caller genuinely wants the row: the
   * DB assigns ids, record numbers and defaults the client cannot compute.
   */
  returnRow?: boolean
  /**
   * Column list for the read-back (`RETURNING`), e.g. `'id, asset_code'`.
   * Omitted = defaults to NON_MONEY_RETURNING_COLUMNS for locked tables, or `*` on others.
   */
  returningColumns?: string
  /**
   * ⛔ **Custody writes only. Defaults to `true` — the queue stays on.**
   *
   * When `false`, this insert is NEVER diverted into the offline outbox and
   * NEVER returns an optimistic success: it either commits to the database
   * (and, with `returnRow`, hands back the row the commit produced) or it
   * throws. This is the answer to RL-08 / Audit-01 P0-01: a queued write
   * returns `{ error: null }` for a row the database never saw, and a caller
   * that acts on that — sealing a Handover session, closing a Return — has
   * just reported a custody event that did not happen.
   *
   * RULING 2026-09-21: `booking_stage_transitions` is the sole writer of
   * `bookings.stage` (0021/0094), so it is the first and mandatory user of
   * this flag — a stage transition MUST NOT be queued. Ordinary operational
   * rows (session lines, movements, notes) keep the default: they may ride
   * the outbox and drain later, because nothing downstream of them claims a
   * stage moved.
   *
   * Retry safety is unchanged: the row still carries the caller's Law 8
   * `client_uuid`, so a retry after a network-cut commit hits the 23505
   * duplicate branch and resolves to the row that landed, not a second write.
   */
  queueOnFailure?: boolean
}

/** Read-back options for {@link safeUpdate} — same 0062 rationale as `InsertOptions`. */
export interface UpdateOptions {
  /** `false` skips the echo entirely; `data` comes back `null`. Defaults to `true`. */
  returnRow?: boolean
  /** Column list for the echo when `returnRow` is on. Omitted = NON_MONEY_RETURNING_COLUMNS or `*`. */
  returningColumns?: string
  /** Custody/critical writes: when false, refuses to queue offline and fails closed. */
  queueOnFailure?: boolean
}

/** Inserts a record with mandatory `client_uuid` injection for idempotency */
export async function idempotentInsert<
  TTable extends keyof Database['public']['Tables'],
  TInsert extends Database['public']['Tables'][TTable]['Insert'] = Database['public']['Tables'][TTable]['Insert']
>(
  table: TTable,
  payload: Omit<TInsert, 'client_uuid'> & { client_uuid?: string },
  options: InsertOptions = {}
) {
  const queueIdentity = await captureQueueIdentity(options.queueOnFailure !== false)
  const returnRow = options.returnRow !== false
  const callerKey = payload.client_uuid
  const fingerprint = callerKey ? null : insertFingerprint(String(table), payload as Record<string, unknown>)
  const finalPayload = {
    ...payload,
    client_uuid: callerKey || (fingerprint && reusableUnconfirmedKey(fingerprint)) || generateClientUuid(),
  }
  if (fingerprint) unconfirmedInsertKeys.delete(fingerprint)

  if (shouldQueueOffline()) {
    /* `queueOnFailure: false` — a custody write must fail loudly, not queue
       and smile. The caller's catch decides the truthful residue (floorVerb:
       the session stays In Progress; the stage is never claimed). */
    if (options.queueOnFailure === false) {
      throw new Error(
        `[DataAccess] The device is offline and ${String(table)} is not queueable (custody write — RULING ` +
          '2026-09-21). NOTHING was written. Retry when the connection is back.',
      )
    }
    console.warn(`[DataAccess] Device offline. Queuing insert for ${String(table)}.`)
    await ensureMutationQueued(String(table), 'insert', finalPayload, finalPayload.client_uuid, requireQueueIdentity(queueIdentity))
    return { data: finalPayload, error: null, queued: true as const } // Queued, not written — `queued` says so (Phase 9)
  }

  const defaultCols = NON_MONEY_RETURNING_COLUMNS[String(table)]
  const returningColumns = options.returningColumns ?? defaultCols

  const insert = supabase.from(table as string).insert(finalPayload)
  const { data, error, status } = returnRow
    ? await insert.select(returningColumns).single()
    : await insert

  if (error) {
    // A network failure (status 0 / TypeError-style message, bug-review #13):
    // queue it instead, under the SAME client_uuid this request carried.
    if (isNetworkFailure(error, status)) {
       /* Same custody rule on the second failure path: no queue, no
          optimistic success. If the line dropped AFTER the commit the row
          exists — which the unique `client_uuid` makes safe: the retry hits
          the 23505 branch above and resolves to the row that landed. */
       if (options.queueOnFailure === false) {
         if (fingerprint) unconfirmedInsertKeys.set(fingerprint, { clientUuid: finalPayload.client_uuid, at: Date.now() })
         throw new Error(
           `[DataAccess] The ${String(table)} write could not be confirmed (${error.message}) and is not ` +
             'queueable (custody write — RULING 2026-09-21). Treat it as NOT written; if the write did land ' +
             'before the drop, the retry\'s unchanged client_uuid rejects the duplicate and returns the ' +
             'original row.',
         )
       }
       console.warn(`[DataAccess] Network failure during insert. Queuing ${String(table)}.`)
       await ensureMutationQueued(String(table), 'insert', finalPayload, finalPayload.client_uuid, requireQueueIdentity(queueIdentity))
       return { data: finalPayload, error: null, queued: true as const }
    }

    // Detect duplicate idempotency violation
    if (error.code === '23505' && error.message.includes('client_uuid')) {
      console.warn(`[DataAccess] Idempotent request duplicate detected for table ${String(table)}. Fetching existing record.`)
      /* A duplicate means the row is already committed — which, for a caller
         that never wanted the row, is success and nothing more. Re-reading it
         would reintroduce the exact SELECT this option exists to avoid, and
         turn a satisfied idempotency guarantee back into a swallowed error. */
      if (!returnRow) return { data: null, error: null }
      let existing = await supabase.from(table as string)
        .select(returningColumns)
        .eq('client_uuid', finalPayload.client_uuid)
        .single()
      if (existing.error?.code === '42703' && returningColumns?.includes('project_type')) {
        existing = await supabase.from(table as string)
          .select(stripProjectType(returningColumns))
          .eq('client_uuid', finalPayload.client_uuid)
          .single()
      }
      return existing
    }

    if (error.code === '42703' && returningColumns?.includes('project_type')) {
      const stripped = stripProjectType(returningColumns)
      const retry = await supabase.from(table as string)
        .select(stripped)
        .eq('client_uuid', finalPayload.client_uuid)
        .single()
      if (!retry.error) {
        return { data: returnRow ? retry.data : null, error: null }
      }
    }
    throw new Error(`[DataAccess] Insert failed on ${String(table)}: ${error.message}`)
  }

  return { data: returnRow ? data : null, error: null }
}

/**
 * Updates a record (prohibited on immutable tables).
 *
 * `clientUuid` is Law 8's idempotency key **for this user action**, and must be
 * generated at the point the user acted — `newClientUuid()` in `./supabase`, whose
 * own contract says it plainly: "Generate once at the point the user acts, not at
 * send time — the whole point is that a replay of the SAME action carries the SAME
 * key." It is what the offline queue de-duplicates the envelope on, so a re-submitted
 * save queues once instead of twice.
 *
 * It is deliberately NOT written into the update payload. `<table>.client_uuid` is
 * the ROW's insert-time key and carries a unique constraint (`<table>_client_uuid_key`,
 * e.g. 0002_bookings.sql:31); stamping a new one on every edit would destroy the
 * insert-side dedup that `idempotentInsert` depends on and collide the instant two
 * rows were edited under one action key.
 *
 * Omitting it mints a fresh key, which keeps the envelope well-formed but gives the
 * call NO replay protection — a fallback for callers that have no action key of their
 * own (today: the Booqable pull bridge, `booqable/sync.ts`'s `updateBooqableRow`,
 * which replays are already guarded against by `external_refs`). Screens must always
 * pass one.
 */
export async function safeUpdate<
  TTable extends keyof Database['public']['Tables'],
  TUpdate extends Database['public']['Tables'][TTable]['Update']
>(
  table: TTable,
  id: string,
  payload: TUpdate,
  clientUuid?: string,
  options: UpdateOptions = {}
) {
  const returnRow = options.returnRow !== false
  // `booking_stage_transitions` joins the list on the same grounds as the other
  // three: `0002_bookings.sql:485` revokes update and delete on it for everyone
  // including Owner — "a wrong transition is corrected by inserting a reversal
  // row". Without this line the API layer would let an edit through and only
  // Postgres would stop it.
  const immutableTables = ['payments', 'deposit_movements', 'audit_events', 'booking_stage_transitions']
  if (immutableTables.includes(String(table))) {
    throw new Error(`[DataAccess] Mutation Law 4 Violation: ${String(table)} is immutable and cannot be updated.`)
  }

  const queueIdentity = await captureQueueIdentity(options.queueOnFailure !== false)

  // Resolved ONCE per call, not once per queueing branch: both branches below must
  // enqueue under the caller's stable action key when it supplied one.
  const actionUuid = clientUuid ?? generateClientUuid()
  if (clientUuid === undefined) {
    console.warn(`[DataAccess] safeUpdate('${String(table)}') was called without a client_uuid — this write has no replay protection (Law 8). Pass the action key from the point the user acted.`)
    captureError(new Error('safeUpdate without client_uuid'), { where: 'dataAccess.safeUpdate', table: String(table) })
  }

  const defaultCols = NON_MONEY_RETURNING_COLUMNS[String(table)]
  const returningColumns = options.returningColumns ?? defaultCols

  if (shouldQueueOffline()) {
    if (options.queueOnFailure === false) {
      throw new Error(
        `[DataAccess] The device is offline and update to ${String(table)} is not queueable (custody write). NOTHING was written. Retry when the connection is back.`,
      )
    }
    console.warn(`[DataAccess] Device offline. Queuing update for ${String(table)} id=${id}.`)
    await ensureMutationQueued(String(table), 'update', { ...payload, id }, `${actionUuid}:${id}`, requireQueueIdentity(queueIdentity))
    return { data: { ...payload, id }, error: null, queued: true as const } // Queued, not written — `queued` says so (Phase 9)
  }

  const update = supabase.from(table as string).update(payload).eq('id', id)
  const { data, error, status } = returnRow
    ? await update.select(returningColumns).single()
    : await update

  if (error) {
    if (isNetworkFailure(error, status)) {
       if (options.queueOnFailure === false) {
         throw new Error(
           `[DataAccess] The ${String(table)} update could not be confirmed (${error.message}) and is not queueable. Treat it as NOT written.`,
         )
       }
       await ensureMutationQueued(String(table), 'update', { ...payload, id }, `${actionUuid}:${id}`, requireQueueIdentity(queueIdentity))
       return { data: { ...payload, id }, error: null, queued: true as const }
    }

    if (error.code === '42703' && returningColumns?.includes('project_type')) {
      const stripped = stripProjectType(returningColumns)
      const retry = await supabase.from(table as string)
        .select(stripped)
        .eq('id', id)
        .single()
      if (!retry.error) {
        return { data: returnRow ? retry.data : null, error: null }
      }
    }
    throw new Error(`[DataAccess] Update failed on ${String(table)}: ${error.message}`)
  }

  return { data: returnRow ? data : null, error: null }
}

/* ═══════════════════════════════════════════════════════════════════════
 * The Booqable source switch USED TO LIVE HERE. Removed 9 Sep 2026, R-36.
 *
 * It classified eight tables as Booqable-owned — `products`, `bundles`,
 * `bundle_items`, `product_units`, `external_invoices` read-only, and
 * `clients`, `bookings`, `booking_lines` writable only through six push
 * functions in `src/lib/booqable/sync.ts` — and `insertViaSourceSwitch` /
 * `updateViaSourceSwitch` THREW for all eight, naming a bridge function to
 * call instead.
 *
 * Babin ruled the Booqable integration out entirely (R-36): this is a
 * standalone system, there is no bridge, and no table has a second owner. The
 * switch's own comment anticipated exactly this removal — *"Deletion at month
 * 7: everything below this comment is self-contained; deleting it (and
 * `src/lib/booqable/`) leaves `idempotentInsert`/`safeUpdate` and every other
 * export above completely unaffected."* That held: nothing in `src/` imported
 * either function, so this deletion changed no behaviour anywhere.
 *
 * **Every table is now os-native.** `idempotentInsert` and `safeUpdate` above
 * are the write path, for every table, with no exceptions and no second
 * system to defer to. Their own guards are unchanged — `immutableTables`
 * still refuses `payments`, `deposit_movements`, `audit_events` and
 * `booking_stage_transitions` (Law 4), and that has nothing to do with
 * Booqable.
 *
 * `external_refs` and `external_invoices` keep their rows: `external_refs`
 * records which Booqable order each of the 200 imported bookings came from,
 * and Law 3 does not delete history. Nothing writes them any more.
 * ═══════════════════════════════════════════════════════════════════════ */

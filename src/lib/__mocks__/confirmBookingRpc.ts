/*
 * MOCK ONLY (dev:mock). `confirm_booking_atomic` — the local half of migration 0253 as revised by
 * 0308 (surplus units are released, never deleted) and 0309 (free stock is measured over the
 * effective, turnaround-widened window).
 *
 * Confirm calls this RPC when a line's product is marked "Allow overbooking" (bug-review #9). Before
 * this file the mock answered "not implemented", so Confirm on such a booking failed in dev:mock.
 *
 * What is mirrored: the role, actor, idempotency-key, branch, stage and project-type gates; the
 * already-Booked answer; per line, free stock over the effective window, `short_quantity`, the
 * release of surplus serial assignments and the `booking_at_risk` row for an "Allow overbooking"
 * line, and the fail-closed refusal for any other line; then the one Quote -> Booked transition row,
 * which the store's own trigger emulation turns into the stage change.
 *
 * What is NOT: this store writes no `inventory_reservations` from a transition (see the
 * `applyTriggers` note in client.ts), so free stock here is measured from OTHER bookings' live
 * lines at Booked / Packed / On Rent (each line's qty less its own shortage, over that booking's
 * effective window), with owned stock only (partner stock, Booqable holds and temporary holds are
 * not modelled). The database stays the authority; this proves the SCREENS, not the rule, which
 * lifecycle steps L120, L140 and L141 check on PGlite.
 */

import { capacityFor, effectiveRentalWindow, type BoundConvention, type QuantityHold, type RentalWindow } from '../availability'
import type { PgError, Row, Store } from './engine'

type MockResult = Promise<{ data: unknown; error: PgError | null }>

export interface ConfirmBookingMockEnv {
  store: Store
  actorId: () => string | null
  /** The store's insert, so the transition row runs the stage trigger emulation and is persisted. */
  insert: (table: string, rows: Row[]) => { rows: Row[]; error: PgError | null }
  /** The store's update, persisted the same way. */
  update: (table: string, patch: Row, pred: (row: Row) => boolean) => Row[]
}

const CONFIRMERS = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse']
const BRANCH_SCOPED = ['Coordinator', 'Warehouse']
const HOLDING_STAGES = ['Booked', 'Packed', 'On Rent']
const UNIT_STATES_OUT = ['Maintenance', 'Missing', 'Retired']

function err(code: string, message: string): MockResult {
  return Promise.resolve({ data: null, error: { code, message, details: '', hint: '' } })
}

function rows(store: Store, table: string): Row[] {
  return store[table] ?? []
}

/** An org setting, read the way get_effective_rental_window reads it (`value#>>'{}'`). */
function orgSetting(store: Store, key: string): string | null {
  const row = rows(store, 'settings').find((s) => s['key'] === key && (s['scope'] ?? 'org') === 'org')
  const value = row?.['value']
  return typeof value === 'string' ? value.replace(/^"|"$/g, '') : null
}

function timeBetweenRentals(store: Store): string {
  return orgSetting(store, 'timeBetweenRentals') ?? 'Account-wide'
}

/** get_effective_rental_window returns a closed range only for Account-wide + "Turnaround required". */
function windowBounds(store: Store): BoundConvention {
  return timeBetweenRentals(store) !== 'Per product' && orgSetting(store, 'rentalTurnaround') === 'Turnaround required'
    ? 'closed'
    : 'half-open'
}

function effectiveWindow(store: Store, booking: Row, product: Row): RentalWindow {
  return effectiveRentalWindow(
    { fromAd: String(booking['pickup_at']), toAd: String(booking['return_at']) },
    Number(product['prep_time_minutes'] ?? 0),
    Number(product['cleaning_time_minutes'] ?? 0),
    timeBetweenRentals(store),
  )
}

function stockOnHand(store: Store, product: Row): number {
  if (product['tracking_mode'] !== 'Serialised') return Number(product['total_quantity'] ?? 0)
  return rows(store, 'product_units').filter((u) =>
    u['product_id'] === product['id'] &&
    u['is_partner_unit'] !== true &&
    u['retired_at'] == null &&
    !UNIT_STATES_OUT.includes(String(u['status'])),
  ).length
}

/** Live demand on this product from other bookings that hold stock, as quantity holds. */
function otherHolds(store: Store, product: Row, bookingId: string): QuantityHold[] {
  const bookings = new Map(rows(store, 'bookings').map((b) => [b['id'], b]))
  const holds: QuantityHold[] = []
  for (const line of rows(store, 'booking_lines')) {
    if (line['product_id'] !== product['id'] || line['voided_at'] != null || line['booking_id'] === bookingId) continue
    const other = bookings.get(line['booking_id'])
    if (!other || !HOLDING_STAGES.includes(String(other['stage'])) || other['cancelled_at'] != null) continue
    if (other['pickup_at'] == null || other['return_at'] == null) continue
    const qty = Number(line['qty'] ?? 0) - Number(line['short_quantity'] ?? 0)
    if (qty < 1) continue
    holds.push({ bookingId: String(other['id']), bookingNo: String(other['booking_no']), qty, window: effectiveWindow(store, other, product) })
  }
  return holds
}

export function mockConfirmBookingAtomic(args: Row, env: ConfirmBookingMockEnv): MockResult {
  const { store } = env
  const actor = env.actorId()
  const user = rows(store, 'users').find((u) => u['id'] === actor)
  const role = String(user?.['primary_role'] ?? '')
  if (!CONFIRMERS.includes(role)) {
    return err('42501', `Permission denied: role ${role || 'none'} cannot confirm bookings.`)
  }
  if (actor === null || args['p_actor_id'] !== actor) {
    return err('42501', 'Permission denied: confirmation actor must match the signed-in staff session.')
  }
  const clientUuid = args['p_client_uuid']
  if (typeof clientUuid !== 'string' || clientUuid === '') {
    return err('P0001', 'A confirmation idempotency key is required.')
  }
  const occurredAt = typeof args['p_occurred_at'] === 'string' ? args['p_occurred_at'] : new Date().toISOString()

  const booking = rows(store, 'bookings').find((b) => b['id'] === args['p_booking_id'])
  if (!booking) return err('P0001', `Booking ${String(args['p_booking_id'])} not found. Nothing was confirmed.`)
  const bookingNo = String(booking['booking_no'])

  if (BRANCH_SCOPED.includes(role) && (user?.['branch_id'] == null || booking['branch_id'] !== user['branch_id'])) {
    return err('42501', 'Permission denied: booking belongs to another branch.')
  }
  if (booking['cancelled_at'] != null) return err('P0001', `${bookingNo} was cancelled. A cancelled booking cannot be confirmed.`)
  if (booking['closed_at'] != null) return err('P0001', `${bookingNo} is Closed. A closed booking cannot be confirmed.`)
  if (booking['stage'] !== 'Quote') {
    if (booking['stage'] === 'Booked') {
      return Promise.resolve({
        data: { success: true, booking_id: booking['id'], booking_no: bookingNo, stage: 'Booked', already_confirmed: true },
        error: null,
      })
    }
    return err('P0001', `Confirm moves a booking from Quote to Booked; ${bookingNo} is at ${String(booking['stage'])}. Nothing was confirmed.`)
  }
  if (String(booking['project_type'] ?? '').trim() === '') {
    return err('P0001', `Select a project type before confirming this rental. ${bookingNo} has none recorded.`)
  }

  const liveLines = rows(store, 'booking_lines').filter((l) => l['booking_id'] === booking['id'] && l['voided_at'] == null)
  if (liveLines.length === 0) return err('P0001', `${bookingNo} has no live lines, so there is nothing to commit.`)

  const products = new Map(rows(store, 'products').map((p) => [p['id'], p]))
  const lines = liveLines
    .filter((l) => l['product_id'] != null && products.has(l['product_id']))
    .sort((a, b) => String(a['id']).localeCompare(String(b['id'])))

  /* Measure every line before writing anything, so a refusal leaves the store untouched — the
     database gets the same outcome from rolling the transaction back. */
  let plans: Array<{ line: Row; product: Row; free: number; short: number }>
  try {
    plans = lines.map((line) => {
      const product = products.get(line['product_id']) as Row
      const free = capacityFor({
        window: effectiveWindow(store, booking, product),
        holds: otherHolds(store, product, String(booking['id'])),
        totalQuantity: stockOnHand(store, product),
        qtyRequested: Math.max(1, Number(line['qty'] ?? 1)),
        bounds: windowBounds(store),
      }).free
      return { line, product, free, short: Math.max(0, Number(line['qty'] ?? 0) - free) }
    })
  } catch (e) {
    return err('P0001', `${bookingNo} was not confirmed: ${e instanceof Error ? e.message : String(e)}`)
  }
  const refused = plans.find((p) => p.product['allow_overbooking'] !== true && p.short > 0)
  if (refused) {
    return err('P0001', `Reservation rejected: product "${String(refused.line['description'])}" would have ${String(refused.line['qty'])} units held at once, but stock on hand is ${String(refused.free)}.`)
  }

  for (const { line, product, free, short } of plans) {
    env.update('booking_lines', { short_quantity: short }, (r) => r['id'] === line['id'])
    if (short === 0) continue

    if (product['tracking_mode'] === 'Serialised') {
      const live = rows(store, 'booking_line_units')
        .filter((u) => u['booking_line_id'] === line['id'] && u['released_at'] == null)
        .sort((a, b) => String(b['created_at'] ?? '').localeCompare(String(a['created_at'] ?? '')) || String(b['id']).localeCompare(String(a['id'])))
      // 0308: Law 3 — surplus assignments are released (the row stays), never deleted.
      const surplus = new Set(live.slice(0, Math.max(0, live.length - free)).map((u) => u['id']))
      if (surplus.size > 0) {
        env.update('booking_line_units', { released_at: occurredAt, released_by: actor }, (r) => surplus.has(r['id']))
      }
    }

    env.insert('booking_at_risk', [{
      client_uuid: crypto.randomUUID(),
      booking_id: booking['id'],
      booking_no: bookingNo,
      cause: 'overbooking_shortage',
      product_id: product['id'],
      product_name: line['description'],
      resolution_notes: `${String(short)} short — sub-rent or swap`,
      raised_by: actor,
    }])
  }

  const transition = env.insert('booking_stage_transitions', [{
    client_uuid: clientUuid,
    booking_id: booking['id'],
    branch_id: booking['branch_id'],
    from_stage: 'Quote',
    to_stage: 'Booked',
    actor_id: actor,
    actor_role: role,
    occurred_at: occurredAt,
    reason: args['p_reason'] ?? null,
  }])
  if (transition.error) return Promise.resolve({ data: null, error: transition.error })

  return Promise.resolve({
    data: {
      success: true,
      booking_id: booking['id'],
      booking_no: bookingNo,
      client_id: booking['client_id'],
      branch_id: booking['branch_id'],
      stage: 'Booked',
      lines: liveLines.length,
      units_reserved: 0,
      quantity_reserved: 0,
    },
    error: null,
  })
}

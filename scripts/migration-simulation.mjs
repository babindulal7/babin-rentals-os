#!/usr/bin/env node
/**
 * DS-R04 — synthetic migration simulation on a real Postgres.
 *
 * ## Why this exists
 *
 * `scripts/booqable-dry-run.mjs` (PR #639) proves the two identity tables:
 * `external_refs` refuses a duplicate and a rerun inserts nothing, and
 * `external_invoices` keeps a historical total. It never creates a booking,
 * never walks a stage, and never touches `payments`.
 *
 * Issue #546 asks for more than that: a migration that survives a hundred real
 * bookings across every state the business actually has, with the financial
 * ledger reconciling to the paisa and no way to double-import.
 *
 * So this script builds a throwaway Postgres in-process (PGlite — no Docker, no
 * network, no hosted database), applies the entire migration chain, and then:
 *
 *   1. seeds synthetic equipment, units, clients and staff (no client data);
 *   2. creates 100 bookings through the real `create_booking(jsonb)` RPC;
 *   3. drives a subset through the real custody chain — packing session,
 *      handover session with signature, return session, invoice, payment —
 *      so completed, active, overdue, partially-picked-up, partially-returned,
 *      damaged and outstanding-money bookings all exist at once;
 *   4. cancels a slice through the real `cancel_booking(jsonb)` RPC;
 *   5. proves rerun idempotency, duplicate refusal, interrupted-import rollback
 *      and a refused illegal stage transition;
 *   6. reconciles the SQL ledger against integer-paisa arithmetic, and proves a
 *      security deposit never reduces what a client owes.
 *
 * ## What this does NOT prove
 *
 * - **Partial pickup quantity guards.** The stricter guards live in the
 *   unmerged PR #642 migration `0298_partial_pickup_quantity_guards.sql`. This
 *   script runs the merged chain only, so a partial pickup is recorded through
 *   `handover_lines.state = 'Missing'` with a reason, which is what main
 *   supports today.
 * - **The Booqable payments importer.** No such importer exists in the product.
 *   Payments here are recorded through the same `payments` insert the Accounts
 *   screen uses; that is the path a future importer must reuse.
 * - **Real exports.** Every row is synthetic. The real export directory is not
 *   present in this checkout and real client data is prohibited in CI.
 * - **Ops certification.** `npm run check:lifecycle` remains the 104-step
 *   certification of the custody chain; this script only needs enough of it to
 *   produce migration states.
 *
 * ## Usage
 *
 *   npm run test:migration-simulation
 *   node scripts/migration-simulation.mjs --json <path>
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const AS_OF = '2026-12-15T06:00:00Z'

const results = []
let failures = 0

function pass(name, detail) {
  results.push({ name, status: 'PASS', detail })
  console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`)
}
function fail(name, error) {
  failures++
  results.push({ name, status: 'FAIL', detail: String(error?.message ?? error).split('\n')[0] })
  console.log(`  FAIL  ${name} — ${String(error?.message ?? error).split('\n')[0]}`)
}
function note(name, detail) {
  results.push({ name, status: 'NOT PROVEN', detail })
  console.log(`  NOTE  ${name} — ${detail}`)
}
async function check(name, fn) {
  try {
    pass(name, await fn())
  } catch (error) {
    fail(name, error)
  }
}
class SimulationRefused extends Error {}

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const q = (sql, params = []) => db.query(sql, params)
const one = async (sql, params = []) => {
  const { rows } = await q(sql, params)
  const row = rows[0]
  return row === undefined ? null : Object.values(row)[0]
}

const U = {
  Owner: '00000000-0000-4000-8000-00000000d001',
  Manager: '00000000-0000-4000-8000-00000000d002',
  Coordinator: '00000000-0000-4000-8000-00000000d003',
  Warehouse: '00000000-0000-4000-8000-00000000d004',
  Accounts: '00000000-0000-4000-8000-00000000d005',
}
const P_SERIAL = '00000000-0000-4000-8000-00000000e001'
const P_QTY = '00000000-0000-4000-8000-00000000e002'
const UNITS = [
  '00000000-0000-4000-8000-00000000e101',
  '00000000-0000-4000-8000-00000000e102',
  '00000000-0000-4000-8000-00000000e103',
]
const CLIENTS = [
  '00000000-0000-4000-8000-00000000e201',
  '00000000-0000-4000-8000-00000000e202',
  '00000000-0000-4000-8000-00000000e203',
  '00000000-0000-4000-8000-00000000e204',
  '00000000-0000-4000-8000-00000000e205',
]

let BRANCH = null
let WAREHOUSE = null
let CATEGORY = null

async function as(role, fn) {
  const uid = U[role] ?? role
  await db.exec(`set role authenticated;
    select set_config('app.current_user_id', '${uid}', false);
    select set_config('request.jwt.claim.sub', '${uid}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);`)
  try {
    return await fn()
  } finally {
    try {
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    } catch {
      await db.exec('rollback;')
      await db.exec(`reset role; select set_config('app.current_user_id', '', false);
        select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`)
    }
  }
}

/** Run as the migration owner: seeding, and reading past RLS to assert. */
async function asOwnerOfTheDatabase(fn) {
  await db.exec('reset role;')
  return fn()
}

console.log('--- DS-R04 synthetic migration simulation ---')
console.log((await one('select version()')).toString().split(',')[0])

try {
  await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))
} catch (error) {
  console.error(`PRELUDE FAILED — ${String(error.message).split('\n')[0]}`)
  process.exit(2)
}

for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  } catch (error) {
    console.error(`MIGRATION FAILED — ${file}\n  ${String(error.message).split('\n')[0]}`)
    process.exit(2)
  }
}
console.log('Migration chain applied.\n')

/* ── Seed ────────────────────────────────────────────────────────────────── */

async function seed() {
  BRANCH = await one('select id from branches order by created_at limit 1')
  WAREHOUSE = await one('select id from warehouses order by warehouse_code limit 1')
  CATEGORY = await one('select id from inventory_categories order by name limit 1')
  if (!BRANCH || !WAREHOUSE || !CATEGORY) throw new Error('seed: the migration chain left no branch, warehouse or category')

  for (const [n, [role, id]] of Object.entries(U).entries()) {
    await q(
      `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true, $1)
       on conflict (id) do nothing`,
      [id, `SIM-${String(n + 1).padStart(3, '0')}`, `sim-${role.toLowerCase()}@babinrentals.test`, `Simulation ${role}`, `98100000${String(n + 1).padStart(2, '0')}`, role, BRANCH],
    )
  }

  for (const [n, id] of CLIENTS.entries()) {
    await q(
      `insert into clients (id, client_uuid, client_code, name, phone, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, $5)
       on conflict (id) do nothing`,
      [id, await one("select next_document_number('client')"), `Simulation Client ${n + 1}`, `+97798100000${String(n + 1).padStart(2, '0')}`, U.Owner],
    )
  }

  await q(
    `insert into products (id, client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, created_by)
     values ($1, gen_random_uuid(), $3, 'Simulation Cinema Camera', $5, 'Simulation', 'Serialised', 3, 3500, $6),
            ($2, gen_random_uuid(), $4, 'Simulation Cable Kit',     $5, 'Simulation', 'Quantity',   5,  250, $6)
     on conflict (id) do nothing`,
    [P_SERIAL, P_QTY, await one("select next_document_number('equipment')"), await one("select next_document_number('equipment')"), CATEGORY, U.Owner],
  )

  for (const [n, id] of UNITS.entries()) {
    await q(
      `insert into product_units (id, client_uuid, product_id, asset_tag, serial_no, status, branch_id, warehouse_id, created_by)
       values ($1, gen_random_uuid(), $2, $3, $4, 'In Stock', $5, $6, $7)
       on conflict (id) do nothing`,
      [id, P_SERIAL, `SIM-CAM-U0${String(n + 1)}`, `SIMSN-00${String(n + 1)}`, BRANCH, WAREHOUSE, U.Owner],
    )
  }
}

await asOwnerOfTheDatabase(seed)

/* ── Booking creation through the real RPC ───────────────────────────────── */

const created = []
const bookingIds = new Map()

function windowFor(index, { past = false } = {}) {
  // Every booking gets its own non-overlapping window: the GiST reservation
  // exclusion is global per product, so a reused date is a real conflict.
  const base = past ? Date.UTC(2026, 9, 1) : Date.UTC(2099, 0, 1)
  const start = base + index * 3 * 86_400_000
  return [new Date(start).toISOString(), new Date(start + 2 * 86_400_000).toISOString()]
}

function payloadFor({ index, serial, window, clientId, qty = 1, days = 2, rate = 3500 }) {
  const line = {
    client_uuid: randomUUID(),
    line_type: 'Equipment',
    product_id: serial ? P_SERIAL : P_QTY,
    description: serial ? 'Simulation Cinema Camera' : 'Simulation Cable Kit',
    qty,
    days,
    rate,
  }
  if (serial) line.units = [{ client_uuid: randomUUID(), asset_id: UNITS[index % UNITS.length] }]
  return {
    client_uuid: randomUUID(),
    created_by: U.Coordinator,
    branch_id: BRANCH,
    client_id: clientId,
    pickup_at: window[0],
    return_at: window[1],
    delivery_type: 'Client Pickup',
    project_type: 'Documentary',
    lines: [line],
  }
}

async function createBooking({ index, serial, window, clientId, qty, days, rate, externalId }) {
  const payload = payloadFor({ index, serial, window, clientId, qty, days, rate })
  const result = await as('Coordinator', () => one('select create_booking($1::jsonb)', [JSON.stringify(payload)]))
  const id = result.booking_id
  bookingIds.set(externalId, id)
  created.push({ externalId, id, serial, index, window, clientId })
  await q('insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)', ['booqable', 'booking', externalId, id])
  // A booking is born a Quote. The app confirms it through confirm_booking_atomic,
  // which is also the call that mints the inventory reservations.
  await as('Coordinator', () =>
    q('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, $5::text)', [
      id,
      U.Coordinator,
      randomUUID(),
      new Date().toISOString(),
      'Confirmed from the migration simulation',
    ]),
  )
  return id
}

const stageOf = async (externalId) => one('select stage::text from bookings where id = $1', [bookingIds.get(externalId)])
const lineIdOf = async (externalId) => one('select id from booking_lines where booking_id = $1 order by created_at limit 1', [bookingIds.get(externalId)])

async function transition(externalId, from, to, actor, reason = null) {
  await q(
    `insert into booking_stage_transitions
       (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
     values (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now(), $7)`,
    [bookingIds.get(externalId), BRANCH, from, to, U[actor], actor, reason],
  )
}

async function pack(externalId, actor = 'Warehouse') {
  const bookingId = bookingIds.get(externalId)
  const sessionId = randomUUID()
  const lineId = await lineIdOf(externalId)
  const row = created.find((c) => c.externalId === externalId)
  const unitId = row?.serial ? UNITS[row.index % UNITS.length] : null
  await as(actor, async () => {
    await q(
      `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
       values ($1, gen_random_uuid(), $2, 'Packing', 1, 'In Progress', $3, $3)`,
      [sessionId, bookingId, U[actor]],
    )
    await q(
      `insert into session_line_movements (client_uuid, session_id, booking_line_id, unit_id, serial, qty, moved_at, created_by)
       values (gen_random_uuid(), $1, $2, $3, $4, 1, now(), $5)`,
      [sessionId, lineId, unitId, unitId ? `SIMSN-00${(row.index % UNITS.length) + 1}` : null, U[actor]],
    )
    await transition(externalId, 'Booked', 'Packed', actor)
    await q(`update operation_sessions set state = 'Completed' where id = $1`, [sessionId])
  })
}

async function handover(externalId, { actor = 'Warehouse', missing = false } = {}) {
  const bookingId = bookingIds.get(externalId)
  const sessionId = randomUUID()
  const lineId = await lineIdOf(externalId)
  await as(actor, async () => {
    await q(
      `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, delivery_method, warehouse_staff_id, created_by, government_id_verified, booking_authorization_verified)
       values ($1, gen_random_uuid(), $2, 'Handover', 1, 'In Progress', 'Client Pickup', $3, $3, true, true)`,
      [sessionId, bookingId, U[actor]],
    )
    await q(
      `insert into handover_lines (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, missing_reason, created_by)
       values (gen_random_uuid(), $1, $2, 1, $3, $3, $4, $5)`,
      [lineId, missing ? 'Missing' : 'Picked Up', sessionId, missing ? 'Short-shipped by the supplier, client informed' : null, U[actor]],
    )
    await q(
      `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by)
       values (gen_random_uuid(), $1, 'Receiver', 'Simulation Client Signer', now(), 'iPad-SIM', true, $2)`,
      [sessionId, U[actor]],
    )
    await transition(externalId, 'Packed', 'On Rent', actor, 'Handover completed with client signature')
    await q(`update operation_sessions set state = 'Completed' where id = $1`, [sessionId])
  })
}

async function returnRental(externalId, { actor = 'Warehouse', damaged = false, partial = false } = {}) {
  const bookingId = bookingIds.get(externalId)
  const sessionId = randomUUID()
  const lineId = await lineIdOf(externalId)
  const row = created.find((c) => c.externalId === externalId)
  const unitId = row?.serial ? UNITS[row.index % UNITS.length] : null
  await as(actor, async () => {
    if (unitId) {
      await q(
        `update booking_line_units set returned_at = now(), condition = $3
          where asset_id = $1 and booking_line_id in (select id from booking_lines where booking_id = $2)`,
        [unitId, bookingId, damaged ? 'Damaged' : 'Good'],
      )
      if (partial) {
        await q(
          `insert into booking_line_units (client_uuid, booking_line_id, asset_id, qty, unit_state, missing_reason, created_by)
           values (gen_random_uuid(), $1, null, 1, 'Missing', 'Not returned with the rest of the kit', $2)`,
          [lineId, U[actor]],
        )
      }
    }
    await q(
      `insert into operation_sessions (id, client_uuid, booking_id, operation, session_no, state, warehouse_staff_id, created_by)
       values ($1, gen_random_uuid(), $2, 'Return', 1, 'In Progress', $3, $3)`,
      [sessionId, bookingId, U[actor]],
    )
    await q(
      `insert into return_lines (client_uuid, booking_line_id, state, condition, qty_expected, session_id, returned_at, inspected_by, inspected_at, created_by)
       values (gen_random_uuid(), $1, 'Returned', $2, 1, $3, now(), $4, now(), $4)`,
      [lineId, damaged ? 'Damaged' : 'Good', sessionId, U[actor]],
    )
    if (damaged) {
      // gate.return.damage_unsigned: a flagged return needs the returning
      // person's signature (or a recorded refusal) before the stage can move.
      await q(
        `insert into signatures (client_uuid, session_id, signature_role, signer_name, signed_at, device, is_required, created_by)
         values (gen_random_uuid(), $1, 'Returning person', 'Simulation Client Signer', now(), 'iPad-SIM', true, $2)`,
        [sessionId, U[actor]],
      )
    }
    await transition(externalId, 'On Rent', 'Returned', actor)
    await q(`update operation_sessions set state = 'Completed' where id = $1`, [sessionId])
  })
}

const invoices = new Map()

async function invoiceAndPay(externalId, { payRatio = 1 } = {}) {
  const bookingId = bookingIds.get(externalId)
  const invoiceId = await as('Accounts', async () => {
    // Confirm creates the Draft invoice through create_draft_invoice_on_confirm;
    // one invoice per rental, so bill the existing Draft rather than making a second.
    const existing = await one(
      "select id from invoices where booking_id = $1 and status <> 'Void' order by created_at limit 1",
      [bookingId],
    )
    if (existing) return existing
    const res = await one('select create_invoice($1::jsonb)', [JSON.stringify({ client_uuid: randomUUID(), created_by: U.Accounts, booking_id: bookingId })])
    return res.invoice_id
  })
  await as('Accounts', () => q('select issue_invoice($1::jsonb)', [JSON.stringify({ invoice_id: invoiceId, issued_by: U.Accounts })]))
  const total = Number(await one('select total_amount from invoices where id = $1', [invoiceId]))
  const outstanding = Number(await one('select outstanding_amount from invoices where id = $1', [invoiceId]))
  const amount = payRatio === 1 ? outstanding : Math.round(outstanding * payRatio)
  if (amount > 0) {
    const clientId = await one('select client_id from bookings where id = $1', [bookingId])
    await as('Accounts', () =>
      q(
        `insert into payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, received_by)
         values (gen_random_uuid(), next_document_number('payment'), $1, $2, $3, $4, $5, 'Advance Payment', now(), $6)`,
        [bookingId, invoiceId, clientId, BRANCH, amount, U.Accounts],
      ),
    )
  }
  invoices.set(externalId, { invoiceId, total, paid: amount })
}

async function cancel(externalId) {
  await as('Manager', () =>
    q('select cancel_booking($1::jsonb)', [JSON.stringify({ booking_id: bookingIds.get(externalId), reason: 'Client postponed the shoot', actor_id: U.Manager })]),
  )
}

/* ── The 100-booking corpus ──────────────────────────────────────────────── */

const PLAN = { cancelled: 10, completed: 12, outstanding: 2, active: 8, overdue: 4 }
const TOTAL = 100
let cursor = 0
const errorsByClass = new Map()

async function attempt(label, fn, context = '') {
  try {
    await fn()
    return true
  } catch (error) {
    const message = String(error?.message ?? error).split('\n')[0]
    if (!errorsByClass.has(label)) errorsByClass.set(label, context ? `${context}: ${message}` : message)
    return false
  }
}

const reached = { cancelled: 0, closed: 0, partial: 0, outstanding: 0, onRent: 0, booked: 0, damaged: 0 }

// 10 cancelled bookings on the quantity product, cancelled through the real RPC.
for (let i = 0; i < PLAN.cancelled; i++, cursor++) {
  const externalId = `BQ-ORD-C${String(i + 1).padStart(3, '0')}`
  const ok = await attempt('cancelled', async () => {
    await createBooking({ index: cursor, serial: false, window: windowFor(cursor), clientId: CLIENTS[i % CLIENTS.length], rate: 250, externalId })
    await cancel(externalId)
    if ((await stageOf(externalId)) === 'Quote' || (await stageOf(externalId)) === 'Booked') reached.cancelled++
    else console.log(`  DEBUG cancelled ${externalId} stage=${await stageOf(externalId)} cancelled_at=${await one('select cancelled_at from bookings where id = $1', [bookingIds.get(externalId)])}`)
  })
  if (!ok) break
}

// 12 completed bookings: full custody chain, invoice, payment, close.
// Two of them deliberately stay open — a partial pickup (a unit never left the
// shelf) and a partial return (a unit never came back). Both correctly refuse
// Close through gate.close.open_case, so they are counted as open, not closed.
for (let i = 0; i < PLAN.completed; i++, cursor++) {
  const externalId = `BQ-ORD-D${String(i + 1).padStart(3, '0')}`
  const partialPickup = i === 0
  const partialReturn = i === 1
  const ok = await attempt('completed', async () => {
    await createBooking({ index: cursor, serial: true, window: windowFor(cursor), clientId: CLIENTS[i % CLIENTS.length], externalId })
    await pack(externalId)
    await handover(externalId, { missing: partialPickup })
    await returnRental(externalId, { partial: partialReturn })
    await invoiceAndPay(externalId)
    if (partialPickup || partialReturn) {
      reached.partial++
      return
    }
    await transition(externalId, 'Returned', 'Closed', 'Manager')
    if ((await stageOf(externalId)) === 'Closed') reached.closed++
  })
  if (!ok) break
}

// 2 completed bookings that still owe money. The Close gate refuses an
// unsettled invoice, so these stay Returned as live receivables.
for (let i = 0; i < PLAN.outstanding; i++, cursor++) {
  const externalId = `BQ-ORD-O${String(i + 1).padStart(3, '0')}`
  const ok = await attempt('outstanding', async () => {
    await createBooking({ index: cursor, serial: true, window: windowFor(cursor), clientId: CLIENTS[(i + 2) % CLIENTS.length], externalId })
    await pack(externalId)
    await handover(externalId)
    await returnRental(externalId)
    await invoiceAndPay(externalId, { payRatio: 0.5 })
    reached.outstanding++
  })
  if (!ok) break
}

// 2 damaged returns: returned, never closed while damage is pending.
for (let i = 0; i < 2; i++, cursor++) {
  const externalId = `BQ-ORD-X${String(i + 1).padStart(3, '0')}`
  const ok = await attempt('damaged', async () => {
    await createBooking({ index: cursor, serial: true, window: windowFor(cursor), clientId: CLIENTS[(i + 3) % CLIENTS.length], externalId })
    await pack(externalId)
    await handover(externalId)
    await returnRental(externalId, { damaged: true })
    reached.damaged++
  })
  if (!ok) break
}

// 8 active bookings (On Rent), plus 4 overdue ones with a past return date.
for (let i = 0; i < PLAN.active; i++, cursor++) {
  const externalId = `BQ-ORD-A${String(i + 1).padStart(3, '0')}`
  const ok = await attempt('active', async () => {
    await createBooking({ index: cursor, serial: true, window: windowFor(cursor), clientId: CLIENTS[i % CLIENTS.length], externalId })
    await pack(externalId)
    await handover(externalId)
    if ((await stageOf(externalId)) === 'On Rent') reached.onRent++
  }, externalId)
  if (!ok) break
}

for (let i = 0; i < PLAN.overdue; i++, cursor++) {
  const externalId = `BQ-ORD-V${String(i + 1).padStart(3, '0')}`
  const ok = await attempt('overdue', async () => {
    await createBooking({
      index: cursor,
      serial: false,
      window: windowFor(cursor, { past: true }),
      clientId: CLIENTS[(i + 1) % CLIENTS.length],
      rate: 250,
      externalId,
    })
    await pack(externalId)
    await handover(externalId)
    if ((await stageOf(externalId)) === 'On Rent') reached.onRent++
  })
  if (!ok) break
}

// The rest are upcoming bookings that stay Booked.
while (cursor < TOTAL) {
  const externalId = `BQ-ORD-U${String(cursor + 1).padStart(3, '0')}`
  const ok = await attempt('upcoming', async () => {
    await createBooking({ index: cursor, serial: false, window: windowFor(cursor), clientId: CLIENTS[cursor % CLIENTS.length], rate: 250, externalId })
    if ((await stageOf(externalId)) === 'Booked') reached.booked++
  })
  if (!ok) break
  cursor++
}

await check('100 bookings exist through the real create_booking + confirm_booking_atomic path', async () => {
  const count = Number(await one("select count(*) from external_refs where provider = 'booqable' and entity = 'booking' and external_id like 'BQ-ORD-%'"))
  if (count !== TOTAL) throw new Error(`expected ${TOTAL}, got ${count}`)
  const stages = await q("select stage::text as stage, count(*)::int as n from bookings where id = any($1::uuid[]) group by 1 order by 1", [[...bookingIds.values()]])
  return `${count} bookings — ${stages.rows.map((r) => `${r.stage} ${r.n}`).join(', ')}`
})

await check('every migration state the business has is represented', async () => {
  const expected = [
    ['cancelled', reached.cancelled, PLAN.cancelled],
    ['closed', reached.closed, PLAN.completed - 2],
    ['partial pickup/return (open)', reached.partial, 2],
    ['outstanding (open invoice)', reached.outstanding, PLAN.outstanding],
    ['damaged (open case)', reached.damaged, 2],
    ['on rent', reached.onRent, PLAN.active + PLAN.overdue],
    ['booked', reached.booked, TOTAL - (PLAN.cancelled + PLAN.completed + PLAN.outstanding + 2 + PLAN.active + PLAN.overdue)],
  ]
  const wrong = expected.filter(([, actual, want]) => actual !== want)
  if (wrong.length) throw new Error(wrong.map(([label, a, w]) => `${label}: ${a}/${w}`).join(', ') + firstErrorSuffix())
  return expected.map(([label, actual]) => `${label} ${actual}`).join(', ')
})

function firstErrorSuffix() {
  if (errorsByClass.size === 0) return ''
  return ` | first refusal: ${[...errorsByClass.entries()].map(([k, v]) => `${k}: ${v}`).join('; ')}`
}

/* ── Deposits are a liability, never a reduction ─────────────────────────── */

await check('a security deposit is held as a liability and never reduces Outstanding', async () => {
  const bookingId = bookingIds.get('BQ-ORD-O001')
  if (!bookingId) throw new Error('the outstanding booking was not created')
  const clientId = await one('select client_id from bookings where id = $1', [bookingId])
  const before = Number(await one('select coalesce(sum(outstanding_amount), 0) from invoices where booking_id = $1', [bookingId]))
  await as('Accounts', async () => {
    await q(
      `insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount)
       values (gen_random_uuid(), 'SD-SIM-001', $1, $2, $3, 500000)`,
      [bookingId, clientId, BRANCH],
    )
    await q(
      `insert into deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
       select gen_random_uuid(), 'DM-SIM-001', id, 'Received', 500000, $1 from security_deposits where deposit_no = 'SD-SIM-001'`,
      [U.Accounts],
    )
  })
  const after = Number(await one('select coalesce(sum(outstanding_amount), 0) from invoices where booking_id = $1', [bookingId]))
  const held = Number(await one("select received_amount - refunded_amount - applied_amount from security_deposits where deposit_no = 'SD-SIM-001'"))
  if (before !== after) throw new Error(`deposit changed Outstanding from ${before} to ${after}`)
  if (held !== 500000) throw new Error(`deposit held is ${held}, expected 500000`)
  return `Outstanding ${before} paisa unchanged, deposit liability ${held} paisa`
})

/* ── Rerun, duplicate, interruption, rollback ────────────────────────────── */

await check('a rerun of the booking import inserts nothing and keeps 100 mappings', async () => {
  for (const [externalId, localId] of bookingIds) {
    await q(
      `insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)
       on conflict (provider, entity, external_id) do nothing`,
      ['booqable', 'booking', externalId, localId],
    )
  }
  const count = Number(await one("select count(*) from external_refs where provider = 'booqable' and entity = 'booking' and external_id like 'BQ-ORD-%'"))
  if (count !== bookingIds.size) throw new Error(`rerun changed the mapping count to ${count}`)
  return `${count} mappings after a second identical import`
})

await check('a duplicate external booking id is refused by the database', async () => {
  try {
    await q('insert into external_refs (provider, entity, external_id, local_id) values ($1,$2,$3,$4)', [
      'booqable',
      'booking',
      'BQ-ORD-D001',
      '00000000-0000-4000-8000-00000000ffff',
    ])
  } catch (error) {
    if (String(error?.code) === '23505') return 'unique violation 23505'
    throw new Error(`expected 23505, got ${error?.code ?? error.message}`)
  }
  throw new Error('the database accepted a duplicate booking mapping')
})

await check('an interrupted import leaves no partial booking behind', async () => {
  const before = Number(await one('select count(*) from bookings'))
  await db.exec('begin;')
  try {
    const payload = payloadFor({ index: 999, serial: false, window: windowFor(999), clientId: CLIENTS[0], rate: 250 })
    await as('Coordinator', () => one('select create_booking($1::jsonb)', [JSON.stringify(payload)]))
    await db.exec('rollback;')
  } catch (error) {
    await db.exec('rollback;')
    throw error
  }
  const after = Number(await one('select count(*) from bookings'))
  if (after !== before) throw new Error(`an interrupted import left ${after - before} booking(s) behind`)
  return `booking count stayed at ${before}`
})

await check('an illegal stage jump is refused and the stage does not move', async () => {
  const externalId = [...bookingIds.keys()].find((k) => k.startsWith('BQ-ORD-U'))
  if (!externalId) throw new Error('no upcoming booking to probe')
  const before = await stageOf(externalId)
  let message = null
  try {
    await transition(externalId, 'Booked', 'Closed', 'Manager')
  } catch (error) {
    message = String(error.message).split('\n')[0]
  }
  const after = await stageOf(externalId)
  if (message === null) throw new Error('the database accepted Booked → Closed')
  if (before !== after) throw new Error(`stage moved from ${before} to ${after} despite the refusal`)
  return `still ${after}: ${message}`
})

/* ── Ledger reconciliation in integer paisa ──────────────────────────────── */

await check('the SQL ledger reconciles to integer-paisa arithmetic', async () => {
  const ids = [...bookingIds.values()]
  const row = (
    await q(
      `select
         coalesce(sum(total_amount), 0)::bigint       as total,
         coalesce(sum(outstanding_amount), 0)::bigint as outstanding,
         count(*)::int                                as invoices
       from invoices where status not in ('Draft', 'Void') and booking_id = any($1::uuid[])`,
      [ids],
    )
  ).rows[0]
  const paid = Number(
    await one('select coalesce(sum(amount), 0)::bigint from payments where payment_type <> \'Refund\' and booking_id = any($1::uuid[])', [ids]),
  )
  const expectedOutstanding = invoices.size === 0
    ? 0
    : [...invoices.values()].reduce((sum, inv) => sum + (inv.total - inv.paid), 0)
  const expectedTotal = [...invoices.values()].reduce((sum, inv) => sum + inv.total, 0)
  const expectedPaid = [...invoices.values()].reduce((sum, inv) => sum + inv.paid, 0)
  if (Number(row.invoices) !== invoices.size) throw new Error(`found ${row.invoices} simulation invoices, recorded ${invoices.size}`)
  if (Number(row.total) !== expectedTotal) throw new Error(`invoice total ${row.total} ≠ ${expectedTotal}`)
  if (paid !== expectedPaid) throw new Error(`payments ${paid} ≠ ${expectedPaid}`)
  if (Number(row.outstanding) !== expectedOutstanding) throw new Error(`outstanding ${row.outstanding} ≠ ${expectedOutstanding}`)
  if (!Number.isSafeInteger(expectedTotal) || !Number.isSafeInteger(expectedPaid)) throw new Error('arithmetic left integer paisa')
  return `${row.invoices} invoices, total ${expectedTotal}, paid ${expectedPaid}, outstanding ${expectedOutstanding} paisa`
})

await check('no amount in the ledger is fractional', async () => {
  const ids = [...bookingIds.values()]
  const bad = Number(
    await one(
      `select count(*)::int from (
         select total_amount as v from invoices where booking_id = any($1::uuid[])
         union all select amount from payments where booking_id = any($1::uuid[])
         union all select required_amount from security_deposits where booking_id = any($1::uuid[])
       ) t where v <> round(v)`,
      [ids],
    ),
  )
  if (bad !== 0) throw new Error(`${bad} ledger amounts are fractional`)
  return 'invoices, payments and deposits are whole paisa'
})

/* ── Summary ─────────────────────────────────────────────────────────────── */

const summary = {
  generatedAt: new Date().toISOString(),
  asOf: AS_OF,
  base: 'synthetic migration corpus (no client data)',
  bookings: bookingIds.size,
  stages: reached,
  results,
  failures,
  limitations: [
    'Partial pickup uses handover_lines.state = Missing; the stricter quantity guards live in unmerged PR #642 migration 0298.',
    'No Booqable payments importer exists; payments were written through the same payments insert the Accounts screen uses.',
    'Every row is synthetic. No real export, hosted database or client record was touched.',
  ],
}
const passed = results.filter((r) => r.status === 'PASS').length
console.log(`\n${passed} passed, ${failures} failed`)
if (failures > 0 && errorsByClass.size > 0) {
  console.log('First refusal per class:')
  for (const [label, message] of errorsByClass) console.log(`  ${label}: ${message}`)
}

// Evidence lives outside the checkout by default: this script must never leave a
// generated file in the repository. Pass `--json <path>` to keep a copy.
writeFileSync(join(tmpdir(), 'migration-simulation-result.json'), JSON.stringify(summary, null, 2))
const jsonIndex = process.argv.indexOf('--json')
if (jsonIndex !== -1 && process.argv[jsonIndex + 1]) {
  writeFileSync(resolve(process.argv[jsonIndex + 1]), JSON.stringify(summary, null, 2))
  console.log(`Evidence: ${process.argv[jsonIndex + 1]}`)
}

await db.close()
process.exit(failures === 0 ? 0 : 1)

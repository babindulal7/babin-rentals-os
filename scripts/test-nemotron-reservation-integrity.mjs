#!/usr/bin/env node
/**
 * scripts/test-nemotron-reservation-integrity.mjs
 *
 * NEM-01 additive DB proof, local only. PGlite, no Docker, no network, no
 * Supabase project. Every assertion below is about a guarantee that currently
 * exists only as a migration reading or as a mocked action test:
 *
 *  1. **Payment replay (QA-07).** `payments_client_uuid_key` and
 *     `payment_reversals_client_uuid_key` (0006:194, :223) are what make an
 *     offline outbox retry safe. `src/lib/__tests__` only proves the ACTION asks
 *     `idempotentInsert` to dedupe; nothing proved the DATABASE answers a replay
 *     with a refusal instead of a second row. Also asserts Law 4 immutability
 *     (0046) survives: a replay cannot become an UPDATE.
 *
 *  2. **Cancellation releases live holds, in the same transaction (QA-03).**
 *     `0109` calls `cancel_booking`, `0100:356-382` arms the release trigger.
 *     `e2e-lifecycle.mjs` L31 exercises the RPC but cancels a booking that is
 *     already back at Quote — zero live holds — so the release path was never
 *     observed firing. Here a Booked booking carries two real holds.
 *
 *  3. **An assignment release frees ONE unit (QA-03).** `0176:64-72` releases on
 *     `booking_line_units.released_at`. Proves it releases that unit and leaves
 *     the sibling on the same line held, and that the freed unit is then
 *     genuinely reservable by an overlapping booking.
 *
 * Scope, stated so the receipt cannot be over-read:
 *   • Runs as PGlite's superuser. RLS policies are NOT exercised here — a
 *     money-blind role check needs a real seat (see NEM-01 QA-09, BLOCKED).
 *   • Empty database built from the migration chain; no production rows.
 *   • Exit 0 only when every assertion passes.
 */

import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const started = Date.now()

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const sql = (statement, params = []) => db.query(statement, params)

/* PGlite surfaces a database error by printing its whole bundled chunk; a
   failed assertion must read as one line, or the receipt is unreadable. */
const die = (error) => {
  console.error(`\nFAIL: ${error?.message ?? error}`)
  process.exit(1)
}
process.on('unhandledRejection', die)
process.on('uncaughtException', die)

let passed = 0
const assert = (condition, message) => {
  if (!condition) {
    console.error(`  FAIL: ${message}`)
    process.exitCode = 1
    throw new Error(message)
  }
  console.log(`  PASS: ${message}`)
  passed++
}

/** Runs `fn`, returns the raised error (or null) — used for must-refuse cases. */
async function refusal(fn) {
  try {
    await fn()
    return null
  } catch (error) {
    return error
  }
}

console.log('NEM-01 reservation integrity — building PGlite from the migration chain…')
await db.exec(readFileSync(join(ROOT, 'supabase/pglite-prelude.sql'), 'utf8'))
const migrationDir = join(ROOT, 'supabase/migrations')
for (const file of readdirSync(migrationDir).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(migrationDir, file), 'utf8'))
}
console.log('Migration chain applied. Creating fixtures…')

/* ─────────────────────────── fixtures ─────────────────────────── */

const ownerId = '00000000-0000-0000-0000-000000000901'

let branch = (await sql('select id from branches order by created_at limit 1')).rows[0]?.id
if (!branch) {
  branch = (await sql(`insert into branches (client_uuid, branch_code, name, address, phone, email, pan_vat_no, is_headquarters, is_active)
    values (gen_random_uuid(), 'BR-KTM', 'Kathmandu HQ', 'Kathmandu', '+977-1-4444444', 'hq@example.invalid', '123456789', true, true)
    returning id`)).rows[0].id
}

await sql(`insert into users
  (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
  values ($1, gen_random_uuid(), 'EMP-NEM-901', 'nem-owner@example.invalid', 'NEM Owner', '+977-9800000901', 'Owner', $2, true, $1)
  on conflict (id) do update set primary_role = 'Owner'`, [ownerId, branch])

/*
 * Act as an Owner for the rest of the run, the way `e2e-lifecycle.mjs` does.
 * `auth_user_role()` reads `app.current_user_id` (0014:38), so without this the
 * session is a role-less caller: `auth_can_view_money()` answers false and
 * `trg_guard_booking_lines_money_insert` (0119:43) refuses a priced line. That
 * refusal is CORRECT — a fixture that smuggled the line in through
 * `app.in_create_booking` would be pretending to be `create_booking`, and this
 * script is not exercising that RPC.
 */
await sql('select set_config($1, $2, false)', ['app.current_user_id', ownerId])
await sql('select set_config($1, $2, false)', ['request.jwt.claim.sub', ownerId])

let warehouse = (await sql('select id from warehouses where branch_id = $1 limit 1', [branch])).rows[0]?.id
if (!warehouse) {
  warehouse = (await sql(`insert into warehouses (client_uuid, branch_id, warehouse_code, name)
    values (gen_random_uuid(), $1, 'WH-NEM', 'NEM Vault') returning id`, [branch])).rows[0].id
}

let client = (await sql('select id from clients order by created_at limit 1')).rows[0]?.id
if (!client) {
  client = (await sql(`insert into clients (client_uuid, name, type_parent, contact_person, phone, created_by)
    values (gen_random_uuid(), 'NEM Test Client', 'Business', 'Test Contact', '+977-9812345678', $1) returning id`, [ownerId])).rows[0].id
}

const category = (await sql('select id from inventory_categories order by name limit 1')).rows[0]?.id

const productId = (await sql(`insert into products
  (client_uuid, name, brand, category_id, tracking_mode, asset_code, total_quantity, daily_rate, created_by)
  values (gen_random_uuid(), 'NEM ARRI Alexa Mini', 'ARRI', $1, 'Serialised', 'EQ900001', 4, 1500000, $2) returning id`,
  [category, ownerId])).rows[0].id

async function makeUnit(serial, tag) {
  return (await sql(`insert into product_units
    (client_uuid, product_id, serial_no, asset_tag, branch_id, warehouse_id, status, condition, created_by)
    values (gen_random_uuid(), $1, $2, $3, $4, $5, 'In Stock', 'Good', $6) returning id`,
    [productId, serial, tag, branch, warehouse, ownerId])).rows[0].id
}

const unitA = await makeUnit('SN-NEM-ALPHA', 'NEM-001')
const unitB = await makeUnit('SN-NEM-BETA', 'NEM-002')
const unitC = await makeUnit('SN-NEM-GAMMA', 'NEM-003')
const unitD = await makeUnit('SN-NEM-DELTA', 'NEM-004')

/**
 * A booking that reaches `Booked` with one BLU per unit, which is what mints the
 * live `inventory_reservations` rows via `reservations_follow_stage_transition`.
 * Returns the booking id, its line id, and the BLU ids keyed by unit.
 */
async function bookWith(bookingNo, units, from = '2026-11-01T04:00:00Z', to = '2026-11-05T04:00:00Z') {
  const bookingId = (await sql(`insert into bookings
    (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
    values (gen_random_uuid(), $1, $2, $3, $4, $5, 'Client Pickup', 'Quote', $6, $6) returning id`,
    [bookingNo, client, branch, from, to, ownerId])).rows[0].id

  /* A real rate, not zero: `booking_estimate_total` (0118) sums
     `qty × days × rate`, and a zero estimate would make every payment fail
     `gate.payment.over_booking` before the replay question is even reached. */
  const lineId = (await sql(`insert into booking_lines
    (client_uuid, booking_id, product_id, line_type, qty, description, rate, days, created_by)
    values (gen_random_uuid(), $1, $2, 'Equipment', $3, $4, 150000, 4, $5) returning id`,
    [bookingId, productId, units.length, `${units.length}x NEM unit`, ownerId])).rows[0].id

  const bluByUnit = new Map()
  for (const unitId of units) {
    const bluId = (await sql(`insert into booking_line_units
      (client_uuid, booking_line_id, asset_id, qty, unit_state, created_by)
      values (gen_random_uuid(), $1, $2, 1, 'Ready', $3) returning id`,
      [lineId, unitId, ownerId])).rows[0].id
    bluByUnit.set(unitId, bluId)
  }

  await sql(`insert into booking_stage_transitions
    (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role)
    values (gen_random_uuid(), $1, $2, 'Quote', 'Booked', $3, 'Owner')`,
    [bookingId, branch, ownerId])

  return { bookingId, lineId, bluByUnit }
}

const liveHolds = async (bookingId) =>
  (await sql(`select asset_id, released_at, released_reason from inventory_reservations
    where booking_id = $1 order by asset_id`, [bookingId])).rows

/* ───────────── 1. QA-07 · a replayed payment mints no second row ───────────── */

console.log('\n--- 1. Payment replay is refused by the database, not deduped by hope ---')

const bookingA = await bookWith('9001', [unitA])
const sharedKey = crypto.randomUUID()

const insertPayment = (key, paymentNo, amount = 25000) => sql(`insert into payments
  (client_uuid, payment_no, booking_id, client_id, branch_id, amount, payment_type, status, payment_date, received_by)
  values ($1, $2, $3, $4, $5, $6, 'Advance Payment', 'Received', '2026-11-01T05:30:00+05:45', $7) returning id`,
  [key, paymentNo, bookingA.bookingId, client, branch, amount, ownerId])

const paymentId = (await insertPayment(sharedKey, 'PAY-NEM-0001')).rows[0].id
assert(typeof paymentId === 'string', 'First payment accepted with its client_uuid')

const paymentReplay = await refusal(() => insertPayment(sharedKey, 'PAY-NEM-0001-RETRY', 25000))
assert(paymentReplay !== null, 'Identical client_uuid replay is refused')
assert(paymentReplay?.code === '23505', `Refusal is the unique constraint, not a guard that might be bypassed (${paymentReplay?.code})`)

const paymentRows = await sql('select count(*)::int as n from payments where client_uuid = $1', [sharedKey])
assert(paymentRows.rows[0].n === 1, 'Exactly one payment row exists after the replay')

const paymentAmount = await sql('select amount::text as amount from payments where client_uuid = $1', [sharedKey])
assert(Number(paymentAmount.rows[0].amount) === 25000, 'Replay could not change the recorded amount (Law 4, no UPDATE path)')

const paymentUpdate = await refusal(() => sql('update payments set amount = 99000 where id = $1', [paymentId]))
assert(paymentUpdate !== null, 'A payment row cannot be corrected in place — 0046 backstop still refuses UPDATE')

/* ── the same guarantee on the compensating ledger ── */

const reversalKey = crypto.randomUUID()
const insertReversal = (key, reversalNo) => sql(`insert into payment_reversals
  (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by)
  values ($1, $2, $3, 5000, 'Client reduced the advance before pickup', $4, $4) returning id`,
  [key, reversalNo, paymentId, ownerId])

const reversalId = (await insertReversal(reversalKey, 'REV-NEM-0001')).rows[0].id
assert(typeof reversalId === 'string', 'First reversal accepted')

const reversalReplay = await refusal(() => insertReversal(reversalKey, 'REV-NEM-0002'))
assert(reversalReplay?.code === '23505', `Replayed reversal is refused by payment_reversals_client_uuid_key (${reversalReplay?.code})`)

const reversalRows = await sql('select count(*)::int as n from payment_reversals where client_uuid = $1', [reversalKey])
assert(reversalRows.rows[0].n === 1, 'Exactly one reversal row exists after the replay')

const netLedger = await sql(`select
    (select sum(amount) from payments where id = $1) - (select sum(amount) from payment_reversals where original_payment_id = $1) as net`,
  [paymentId])
assert(Number(netLedger.rows[0].net) === 20000, 'Reversal nets against the receipt without editing it (Law 4)')

/* ───────── 2. QA-03 · cancellation releases every live hold ───────── */

console.log('\n--- 2. Cancelling a Booked rental releases its live holds, in the same transaction ---')

const bookingB = await bookWith('9002', [unitB, unitC])
const beforeCancel = await liveHolds(bookingB.bookingId)
assert(beforeCancel.length === 2, 'Booking 9002 carries two hold rows after Booked')
assert(beforeCancel.every((row) => row.released_at === null), 'Both holds are LIVE before cancellation')

const cancelResult = await sql(`select cancel_booking($1::jsonb) as result`,
  [JSON.stringify({ booking_id: bookingB.bookingId, client_uuid: crypto.randomUUID(), reason: 'Client cancelled the shoot' })])
assert(cancelResult.rows[0].result?.success === true, 'cancel_booking reports success')

const afterCancel = await liveHolds(bookingB.bookingId)
assert(afterCancel.length === 2, 'Cancellation releases in place — nothing is deleted (Law 3)')
assert(afterCancel.every((row) => row.released_at !== null), 'Both holds are released by the cancellation trigger')
assert(afterCancel.every((row) => String(row.released_reason).startsWith('Released on cancellation of booking 9002')),
  `Release names the booking and the reason (${afterCancel[0]?.released_reason})`)

const cancelledRow = await sql('select cancelled_at, stage from bookings where id = $1', [bookingB.bookingId])
assert(cancelledRow.rows[0].cancelled_at !== null, 'bookings.cancelled_at is stamped')
assert(cancelledRow.rows[0].stage === 'Booked', 'Cancelled is a sixth state, not a stage value (0015)')

const secondCancel = await refusal(() => sql(`select cancel_booking($1::jsonb)`,
  [JSON.stringify({ booking_id: bookingB.bookingId, client_uuid: crypto.randomUUID(), reason: 'Cancelled twice by a stale tab' })]))
assert(secondCancel !== null, 'A second cancellation of the same booking is refused')
assert(/already cancelled/i.test(secondCancel?.message ?? ''), `Refusal names the existing cancellation (${secondCancel?.message})`)

const shortReason = await refusal(() => sql(`select cancel_booking($1::jsonb)`,
  [JSON.stringify({ booking_id: bookingA.bookingId, client_uuid: crypto.randomUUID(), reason: 'short' })]))
assert(shortReason !== null, 'A reason under 10 characters is refused')

/* The business consequence: the freed units are genuinely reservable again. */
const overlappingStart = '2026-11-02T04:00:00Z'
const overlappingEnd = '2026-11-04T04:00:00Z'
const bookingC = await bookWith('9003', [unitB, unitC], overlappingStart, overlappingEnd)
const reclaim = (await sql(`select count(*)::int as n from inventory_reservations
  where booking_id = $1 and released_at is null`, [bookingC.bookingId])).rows[0].n
assert(reclaim === 2, 'Both cancelled units were minted onto an overlapping booking — the stock really came back')

/* ── a booking already past handover must still refuse cancellation ── */

const bookingD = await bookWith('9004', [unitD])
await sql(`update bookings set stage = 'On Rent' where id = $1`, [bookingD.bookingId])
const onRentCancel = await refusal(() => sql(`select cancel_booking($1::jsonb)`,
  [JSON.stringify({ booking_id: bookingD.bookingId, client_uuid: crypto.randomUUID(), reason: 'Attempt while gear is with the client' })]))
assert(onRentCancel !== null, 'An On Rent booking cannot be cancelled')
assert(/cannot be cancelled/i.test(onRentCancel?.message ?? ''), `Refusal explains why (${onRentCancel?.message})`)
const stillHeld = await liveHolds(bookingD.bookingId)
assert(stillHeld.every((row) => row.released_at === null), 'The refused cancellation left its hold intact')

/* ───── 3. QA-03 · an assignment release frees exactly one unit ───── */

console.log('\n--- 3. Releasing one assignment frees one unit and leaves its sibling held ---')

const bookingE = await bookWith('9005', [unitA, unitD], '2026-12-01T04:00:00Z', '2026-12-05T04:00:00Z')
assert((await liveHolds(bookingE.bookingId)).every((row) => row.released_at === null), 'Both of 9005 holds are live')

const releasedAt = '2026-11-20T06:00:00Z'
/* `booking_line_units_release_pair` (0076:82) makes released_at and released_by
   both-or-neither — an unassign is a person, not a timestamp. */
await sql('update booking_line_units set released_at = $1, released_by = $2 where id = $3',
  [releasedAt, ownerId, bookingE.bluByUnit.get(unitA)])

const afterAssignmentRelease = await liveHolds(bookingE.bookingId)
const holdFor = (rows, assetId) => rows.find((row) => row.asset_id === assetId)
assert(holdFor(afterAssignmentRelease, unitA)?.released_at !== null, 'The unassigned unit’s hold is released')
assert(String(holdFor(afterAssignmentRelease, unitA)?.released_reason).startsWith('Released on Assignment Release'),
  `Release reason names the assignment path (${holdFor(afterAssignmentRelease, unitA)?.released_reason})`)
assert(holdFor(afterAssignmentRelease, unitD)?.released_at === null,
  'The sibling unit on the SAME booking line stays held — release is per unit, not per line')

/* Prove the freed unit is reservable and the held sibling is not. */
/* The probe needs a real line — `booking_lines.qty > 0` (Law 9). Unit B is free
   (its booking was cancelled), so minting its hold here collides with nothing. */
const probeBooking = await bookWith('9006', [unitB], '2026-12-02T04:00:00Z', '2026-12-04T04:00:00Z')
const mint = (assetId) => sql(`insert into inventory_reservations
  (client_uuid, booking_id, booking_line_id, asset_id, period, created_by)
  values (gen_random_uuid(), $1, $2, $3, tstzrange($4::timestamptz, $5::timestamptz, '[)'), $6) returning id`,
  [probeBooking.bookingId, probeBooking.lineId, assetId, '2026-12-02T04:00:00Z', '2026-12-04T04:00:00Z', ownerId])

const freedMint = await refusal(() => mint(unitA))
assert(freedMint === null, 'The release-freed unit accepts an overlapping reservation')

const heldMint = await refusal(() => mint(unitD))
assert(heldMint !== null, 'The still-held sibling refuses the same overlapping reservation')
assert(heldMint?.code === '23P01', `Refusal is the GiST exclusion, i.e. the live hold is what blocked it (${heldMint?.code})`)

console.log('\n========================================')
console.log(`All ${passed} NEM-01 reservation assertions PASSED (0 failures)`)
console.log(`Data source: PGlite (in-process Postgres, empty DB built from supabase/migrations)`)
console.log(`Duration: ${((Date.now() - started) / 1000).toFixed(1)}s`)
console.log('========================================')
await db.close()

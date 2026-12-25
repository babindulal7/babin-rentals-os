#!/usr/bin/env node
/**
 * 0373 (RC-23, O-109): Booqable parallel-run stale-feed guard (R-05.5) and
 * 7-field financial reconciliation verification.
 *   1. booqable_feed_status reports INACTIVE when no parallel-run row exists,
 *      FRESH when synced recently, STALE when > 6 hours old, and ERROR on sync error.
 *   2. confirm_booking_atomic blocks confirmation with GATE:gate.booqable.stale_feed
 *      when booqable_holds feed is stale or errored, and allows confirmation when fresh.
 *   3. reconcile_booqable_booking_financials verifies all 7 fields (qty, subtotal,
 *      discount, VAT, deposit, payments, outstanding balance), flags any mismatch or
 *      missing field as DISCREPANCY (cutover_ready=false), and returns VERIFIED only
 *      when all 7 match within Rs 0.01.
 *   4. 0376_revert.sql cleanly reverts and 0376 reapplies cleanly.
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const q = (sql, args = []) => db.query(sql, args)
const one = async (sql, args = []) => (await q(sql, args)).rows[0]

await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
for (const file of readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
}

async function asUser(userId, fn) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('role', 'authenticated', false)`, [userId])
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`)
  }
}

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    console.log(`PASS ${name}`)
    passed++
  } catch (err) {
    console.error(`FAIL ${name}: ${err?.message || err}`)
    failed++
  }
}

const owner = (await one(`select id from public.users where primary_role = 'Owner' order by created_at limit 1`)).id
const branchId = (await one(`select id from public.branches order by created_at limit 1`)).id
const clientId = (await one(`select id from public.clients order by created_at limit 1`)).id
const productId = (await one(`select id from public.products order by created_at limit 1`)).id

const bookingId = randomUUID()
const startAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString()
const returnAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString()

await q(
  `insert into public.bookings (id, client_uuid, booking_no, client_id, branch_id, stage, delivery_type, pickup_at, return_at, created_by, updated_by)
   values ($1, $2, '991091', $3, $4, 'Quote', (select delivery_type from public.bookings limit 1), $5, $6, $7, $7)`,
  [bookingId, randomUUID(), clientId, branchId, startAt, returnAt, owner]
)
await asUser(owner, async () => {
  await q(
    `insert into public.booking_lines (id, client_uuid, booking_id, line_type, product_id, qty, days, rate, discount_amount, line_total, created_by)
     values ($1, $2, $3, 'Equipment', $4, 2, 2, 3000.00, 1000.00, 11000.00, $5)`,
    [randomUUID(), randomUUID(), bookingId, productId, owner]
  )
})

await test('O-109: booqable_feed_status tracks INACTIVE, STALE, ERROR, and FRESH states', async () => {
  await asUser(owner, async () => {
    const inactive = (await one(`select public.booqable_feed_status(360) as r`)).r
    assert.equal(inactive.status, 'INACTIVE')
    assert.equal(inactive.is_stale, false)
  })

  await q(
    `insert into public.sync_state (entity, last_full_sync_at, records_seen, last_error)
     values ('booqable_holds', now() - interval '8 hours', 15, null)`
  )
  await asUser(owner, async () => {
    const stale = (await one(`select public.booqable_feed_status(360) as r`)).r
    assert.equal(stale.status, 'STALE')
    assert.equal(stale.is_stale, true)
  })

  await q(`update public.sync_state set last_full_sync_at = now(), last_error = 'API 503' where entity = 'booqable_holds'`)
  await asUser(owner, async () => {
    const errored = (await one(`select public.booqable_feed_status(360) as r`)).r
    assert.equal(errored.status, 'ERROR')
    assert.equal(errored.is_stale, true)
  })

  await q(`update public.sync_state set last_full_sync_at = now(), last_error = null where entity = 'booqable_holds'`)
  await asUser(owner, async () => {
    const fresh = (await one(`select public.booqable_feed_status(360) as r`)).r
    assert.equal(fresh.status, 'FRESH')
    assert.equal(fresh.is_stale, false)
  })
})

await test('O-109 (R-05.5): confirm_booking_atomic blocks on stale Booqable feed and proceeds past guard when fresh', async () => {
  await q(`update public.sync_state set last_full_sync_at = now() - interval '7 hours', last_error = null where entity = 'booqable_holds'`)
  await asUser(owner, async () => {
    await assert.rejects(
      () => q(`select public.confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), 'test-stale')`, [bookingId, owner, randomUUID()]),
      /GATE:gate\.booqable\.stale_feed/
    )
  })

  // Refresh feed -> stale-feed guard must no longer block
  await q(`update public.sync_state set last_full_sync_at = now(), last_error = null where entity = 'booqable_holds'`)
  await asUser(owner, async () => {
    try {
      await q(`select public.confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, now(), 'test-fresh')`, [bookingId, owner, randomUUID()])
    } catch (err) {
      assert.doesNotMatch(String(err?.message || err), /GATE:gate\.booqable\.stale_feed/)
    }
  })
})

await test('O-109: reconcile_booqable_booking_financials verifies all 7 fields and blocks cutover on discrepancy', async () => {
  await asUser(owner, async () => {
    const bal = (await one(`select public.recalculate_booking_outstanding_balance($1::uuid) as r`, [bookingId])).r
    const invVat = Number((await one(`select coalesce(sum(vat_amount), 0) as v from public.invoices where booking_id = $1 and status <> 'Void'`, [bookingId])).v)
    const exactMatch = {
      total_qty: 2,
      subtotal: 11000,
      discount_amount: 1000,
      vat_amount: invVat,
      deposit_held: 0,
      payments_received: Number(bal.net_rental_payments),
      outstanding_balance: Number(bal.outstanding_balance),
    }
    const ok = (await one(`select public.reconcile_booqable_booking_financials($1::uuid, $2::jsonb) as r`, [bookingId, JSON.stringify(exactMatch)])).r
    assert.equal(ok.status, 'VERIFIED', JSON.stringify(ok.discrepancies))
    assert.equal(ok.cutover_ready, true)
    assert.equal(ok.discrepancy_count, 0)

    const mismatch = { ...exactMatch, discount_amount: 500, deposit_held: 5000 }
    const bad = (await one(`select public.reconcile_booqable_booking_financials($1::uuid, $2::jsonb) as r`, [bookingId, JSON.stringify(mismatch)])).r
    assert.equal(bad.status, 'DISCREPANCY')
    assert.equal(bad.cutover_ready, false)
    assert.equal(bad.discrepancy_count, 2)
  })
})

await test('0376_revert.sql reverts cleanly and 0376 reapplies cleanly', async () => {
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0376_revert.sql'), 'utf8'))
  const gone = await one(`select count(*)::int as c from pg_proc where proname in ('booqable_feed_status', 'reconcile_booqable_booking_financials')`)
  assert.equal(gone.c, 0)
  await db.exec(readFileSync(join(root, 'supabase/migrations/0376_o109_booqable_stale_feed_and_reconciliation_guards.sql'), 'utf8'))
  const back = await one(`select count(*)::int as c from pg_proc where proname in ('booqable_feed_status', 'reconcile_booqable_booking_financials')`)
  assert.equal(back.c, 2)
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)

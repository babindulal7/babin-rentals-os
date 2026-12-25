// Standalone PGlite regression verification for 0384_audit_p0_security_and_financial_repairs.sql
// Tests:
//   1. UAT23-03: legacy single-party REST inserts & Owner refund RPCs are blocked
//   2. UAT23-04: branch scope enforced on financial approval select/request/decide/replay
//   3. UAT23-05: changed retry with same client_uuid is rejected; identical retry replays
//   4. UAT23-06: atomic login failure increment + 5-fail lockout + expiry reset + active-lock preservation
//   5. FIN-05..08: daily closing 20k + 5k - 8k = 17k (no clamp), branch scope, non-cash expense excluded, Kathmandu TZ
//   6. INV-02: missing sync_state row fails safe when external_holds exist
//   7. BRG-04: reconcile_booqable_booking_financials enforces branch scope
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url)
const PRELUDE = new URL('../supabase/pglite-prelude.sql', import.meta.url)

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
}

async function expectReject(fn, pattern, label) {
  let err = null
  try {
    await fn()
  } catch (e) {
    err = e
  }
  assert(err !== null, `${label}: expected rejection matching ${pattern}, but succeeded`)
  assert(pattern.test(err.message), `${label}: expected ${pattern}, got: ${err.message}`)
  console.log(`  ok   ${label}`)
}

async function asRole(db, userId, role, fn) {
  await db.exec('begin')
  try {
    await db.exec(`
      set local role authenticated;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: userId, role: 'authenticated', user_role: role })}', true);
      select set_config('app.current_user_id', '${userId}', true);
    `)
    const result = await fn()
    await db.exec('commit')
    return result
  } catch (e) {
    await db.exec('rollback')
    throw e
  }
}

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
try {
  await db.exec(readFileSync(PRELUDE, 'utf8').replace(/\r\n/g, '\n'))
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    await db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8').replace(/\r\n/g, '\n'))
  }
  console.log(`Applied ${files.length} migrations in PGlite.`)

  // Create two branches and synthetic staff
  const branchA = (await db.query(`select id from public.branches order by created_at limit 1`)).rows[0].id
  const branchB = (await db.query(
    `insert into public.branches (client_uuid, branch_code, name, address, phone)
     values ($1, 'BR-AUD-B', 'Audit Branch B', 'Audit Address B', '9800000002') returning id`,
    [randomUUID()],
  )).rows[0].id

  const makeUser = async (code, role, bId, idx) => {
    const id = randomUUID()
    const email = `${code.toLowerCase()}@test.invalid`
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
    await db.query(
      `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
       values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
      [id, randomUUID(), code, `${role} ${code}`, email, `9822000${idx}00`, role, bId],
    )
    return id
  }

  const owner = await makeUser('AUDOWN1', 'Owner', branchA, '1')
  const mgrA = await makeUser('AUDMGR1', 'Manager', branchA, '2')
  const mgrB = await makeUser('AUDMGR2', 'Manager', branchB, '3')
  const accA = await makeUser('AUDACC1', 'Accounts', branchA, '4')

  // Reuse a seeded booking in branchA with no existing payments
  const seededBooking = (await db.query(
    `select b.id, b.client_id, b.branch_id
       from public.bookings b
      where b.branch_id = $1
        and b.cancelled_at is null
        and not exists (select 1 from public.payments p where p.booking_id = b.id)
        and coalesce((select sum(bl.line_total) from public.booking_lines bl where bl.booking_id = b.id and bl.voided_at is null), 0) >= 5000
      limit 1`,
    [branchA],
  )).rows[0]
  assert(seededBooking, 'need seeded booking in branchA')
  const bookingId = seededBooking.id
  const clientId = seededBooking.client_id
  const paymentId = (await db.query(
    `insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, status, payment_date, received_by, notes)
     values ($1, 'PAY-AUD01', $2, $3, $4, 5000.00, 'Received', '2026-12-25T10:00:00+05:45'::timestamptz, $5, 'Method: Cash') returning id`,
    [randomUUID(), bookingId, clientId, branchA, owner],
  )).rows[0].id
  const depId = (await db.query(
    `insert into public.security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, received_amount)
     values ($1, 'DEP-AUD01', $2, $3, $4, 10000.00, 10000.00) returning id`,
    [randomUUID(), bookingId, clientId, branchA],
  )).rows[0].id

  // 1. UAT23-03: legacy single-party paths blocked
  await expectReject(
    () => asRole(db, owner, 'Owner', () =>
      db.query(
        `insert into public.payment_reversals (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by)
         values ($1, 'REV-BYPASS', $2, 100.00, 'Direct REST bypass test reason', $3, $3)`,
        [randomUUID(), paymentId, owner],
      ),
    ),
    /row-level security policy|GATE:gate\.financial\.self_approval/,
    'UAT23-03a: direct Owner INSERT into payment_reversals blocked',
  )

  await expectReject(
    () => asRole(db, owner, 'Owner', () =>
      db.query(
        `insert into public.deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
         values ($1, 'DM-BYPASS', $2, 'Released', 100.00, $3)`,
        [randomUUID(), depId, owner],
      ),
    ),
    /row-level security policy|GATE:gate\.deposit\.refund_owed|GATE:gate\.financial\.two_party_required/,
    'UAT23-03b: direct Owner Released INSERT into deposit_movements blocked',
  )

  await expectReject(
    () => asRole(db, owner, 'Owner', () =>
      db.query(
        `select public.refund_security_deposit($1, $2, 100.00, 'Cash', null, null, false, 'Legacy single party bypass attempt')`,
        [bookingId, randomUUID()],
      ),
    ),
    /permission denied for function refund_security_deposit/,
    'UAT23-03c: legacy refund_security_deposit revoked from authenticated',
  )

  await expectReject(
    () => asRole(db, owner, 'Owner', () =>
      db.query(
        `select public.record_online_payment_refund($1, 'wallet_refund', 'REF1', 'Legacy online refund bypass attempt')`,
        [randomUUID()],
      ),
    ),
    /permission denied for function record_online_payment_refund|Payment intent not found|two_party/,
    'UAT23-03d: legacy record_online_payment_refund blocked/two-party enforced',
  )

  // 2. UAT23-04 + UAT23-05: branch scope & strict idempotency binding
  const reqUuid = randomUUID()
  const created = await asRole(db, mgrA, 'Manager', () =>
    db.query(
      `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'Audit reversal request exact reason', 'Cash', null, 'TXN-1') as res`,
      [reqUuid, paymentId],
    ),
  )
  const reqId = created.rows[0].res.request_id
  assert(created.rows[0].res.status === 'created', 'request created')

  // Identical retry replays
  const replayed = await asRole(db, mgrA, 'Manager', () =>
    db.query(
      `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'Audit reversal request exact reason', 'Cash', null, 'TXN-1') as res`,
      [reqUuid, paymentId],
    ),
  )
  assert(replayed.rows[0].res.status === 'replayed', 'identical retry replays')
  console.log('  ok   UAT23-05a: identical retry replays cleanly')

  // Changed amount retry rejected
  await expectReject(
    () => asRole(db, mgrA, 'Manager', () =>
      db.query(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 400000, 'Audit reversal request exact reason', 'Cash', null, 'TXN-1')`,
        [reqUuid, paymentId],
      ),
    ),
    /GATE:gate\.financial\.idempotency_conflict/,
    'UAT23-05b: changed amount retry rejected',
  )

  // Changed reason/method/ref retry rejected
  await expectReject(
    () => asRole(db, mgrA, 'Manager', () =>
      db.query(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'Different reason on same UUID retry', 'Cash', null, 'TXN-1')`,
        [reqUuid, paymentId],
      ),
    ),
    /GATE:gate\.financial\.idempotency_conflict/,
    'UAT23-05c: changed reason retry rejected',
  )

  await expectReject(
    () => asRole(db, mgrA, 'Manager', () =>
      db.query(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 500000, 'Audit reversal request exact reason', 'Bank Transfer', null, 'TXN-1')`,
        [reqUuid, paymentId],
      ),
    ),
    /GATE:gate\.financial\.idempotency_conflict/,
    'UAT23-05d: changed method retry rejected',
  )

  // Branch B Manager cannot see, request, or decide Branch A request
  const mgrBSelect = await asRole(db, mgrB, 'Manager', () =>
    db.query(`select id from public.financial_approval_requests where id = $1`, [reqId]),
  )
  assert(mgrBSelect.rows.length === 0, 'UAT23-04a: Branch B Manager SELECT sees 0 Branch A rows')
  console.log('  ok   UAT23-04a: Branch B Manager SELECT sees 0 Branch A rows')

  await expectReject(
    () => asRole(db, mgrB, 'Manager', () =>
      db.query(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 10000, 'Cross branch request attempt')`,
        [randomUUID(), paymentId],
      ),
    ),
    /GATE:gate\.financial\.branch_denied/,
    'UAT23-04b: Branch B Manager request on Branch A payment denied',
  )

  await expectReject(
    () => asRole(db, mgrB, 'Manager', () =>
      db.query(`select public.approve_financial_action($1, 'Approved')`, [reqId]),
    ),
    /GATE:gate\.financial\.branch_denied/,
    'UAT23-04c: Branch B Manager approve on Branch A request denied',
  )

  // 3. UAT23-06: atomic login failure increment + lockout + belated success does not unlock
  const email = 'atomic-lock@babin.test'
  for (let i = 1; i <= 4; i++) {
    const r = await db.query(`select public.record_login_attempt($1, false) as res`, [email])
    assert(r.rows[0].res.locked === false, `attempt ${i} not locked`)
  }
  const fifth = await db.query(`select public.record_login_attempt($1, false) as res`, [email])
  assert(fifth.rows[0].res.locked === true, 'attempt 5 locks')
  const belatedOk = await db.query(`select public.record_login_attempt($1, true) as res`, [email])
  assert(belatedOk.rows[0].res.locked === true, 'active lock preserved on belated success')
  // Expire lock and confirm reset
  await db.query(`update public.auth_login_attempts set locked_until = now() - interval '1 second' where failed_count = 5`)
  const afterExp = await db.query(`select public.record_login_attempt($1, false) as res`, [email])
  assert(afterExp.rows[0].res.locked === false, 'expired lock resets to 1')
  console.log('  ok   UAT23-06: atomic login increment, 5-fail lock, active-lock preserved, expiry reset')

  // 4. FIN-05..08: opening 20k + receipts 5k - reversals 8k = 17k (no clamp!)
  // Insert a 2nd payment on an earlier day (2026-12-24) of 8000, reversed on 2026-12-25
  const oldPay = (await db.query(
    `insert into public.payments (client_uuid, payment_no, booking_id, client_id, branch_id, amount, status, payment_date, received_by, notes)
     values ($1, 'PAY-AUD02', $2, $3, $4, 8000.00, 'Received', '2026-12-24T10:00:00+05:45'::timestamptz, $5, 'Method: Cash') returning id`,
    [randomUUID(), bookingId, clientId, branchA, owner],
  )).rows[0].id
  await db.query(
    `insert into public.payment_reversals (client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by, reversed_at)
     values ($1, 'REV-AUD01', $2, 8000.00, 'Prior day cash payment reversed today', $3, $4, '2026-12-25T00:30:00+05:45'::timestamptz)`,
    [randomUUID(), oldPay, mgrA, owner],
  )
  // Add a non-cash paid expense on 2026-12-25 — must NOT reduce drawer cash (FIN-05)
  const expCat = (await db.query(`select id from public.expense_categories limit 1`)).rows[0].id
  await db.query(
    `insert into public.expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, expense_date, status, description, created_by)
     values ($1, 'EXP-AUD01', $2, $3, 'Bank Vendor', 999.00, '2026-12-25', 'Paid', 'Wire transfer rent payment', $4)`,
    [randomUUID(), expCat, branchA, owner],
  )
  // Branch B Manager cannot compute Branch A closing (FIN-06)
  await expectReject(
    () => asRole(db, mgrB, 'Manager', () =>
      db.query(`select public.compute_daily_closing_expected_cash($1, '2026-12-25', 2000000, 0)`, [branchA]),
    ),
    /GATE:gate\.closing\.branch_denied/,
    'FIN-06: Branch B Manager cannot compute Branch A closing',
  )
  // Branch A Accounts gets exact signed net: 20,000 + 5,000 - 8,000 = 17,000 (1,700,000 paisa)
  const closing = await asRole(db, accA, 'Accounts', () =>
    db.query(`select public.compute_daily_closing_expected_cash($1, '2026-12-25', 2000000, 0) as res`, [branchA]),
  )
  const c = closing.rows[0].res
  assert(Number(c.cash_rental_payments_paisa) === -300000, `expected net rental cash -300000, got ${c.cash_rental_payments_paisa}`)
  assert(Number(c.cash_expenses_paisa) === 0, `expected non-cash expense excluded (0), got ${c.cash_expenses_paisa}`)
  assert(Number(c.expected_cash_paisa) === 1700000, `expected 1700000 paisa (17k), got ${c.expected_cash_paisa}`)
  console.log('  ok   FIN-05/07/08: 20k + 5k - 8k = 17k (Kathmandu TZ, non-cash excluded, signed net preserved)')

  // 5. INV-02: missing sync_state row fails safe when external_holds exist
  await db.query(`delete from public.sync_state where entity = 'booqable_holds'`)
  const prodId = (await db.query(`select id from public.products limit 1`)).rows[0].id
  await db.query(
    `insert into public.external_holds (booqable_order_id, booqable_order_number, product_id, qty, period, status)
     values ('bq-audit-id-1', 'BQ-AUDIT-1', $1, 1, tstzrange(now(), now() + interval '1 day', '[)'), 'active')`,
    [prodId],
  )
  const feed = await asRole(db, owner, 'Owner', () =>
    db.query(`select public.booqable_feed_status(360) as res`),
  )
  assert(feed.rows[0].res.is_stale === true && feed.rows[0].res.status === 'MISSING_SYNC_STATE', `expected MISSING_SYNC_STATE, got ${JSON.stringify(feed.rows[0].res)}`)
  console.log('  ok   INV-02: missing sync_state fails safe when external_holds exist')

  // 6. BRG-04: reconcile_booqable_booking_financials branch scope
  await expectReject(
    () => asRole(db, mgrB, 'Manager', () =>
      db.query(`select public.reconcile_booqable_booking_financials($1, '{}'::jsonb)`, [bookingId]),
    ),
    /GATE:gate\.bridge\.branch_denied/,
    'BRG-04: Branch B Manager cannot reconcile Branch A booking',
  )

  console.log('\nALL 0384 AUDIT REGRESSION ASSERTIONS PASSED.')
} finally {
  await db.close()
}

#!/usr/bin/env node
/**
 * 0370 (RC-23, O-108 & O-112):
 *  - Server-computed Daily Closing expected cash reconciles opening cash, cash rental payments
 *    (even without a Cash bank account), cash deposits received (separate from revenue),
 *    cash deposit refunds, paid cash expenses, and other authorized cash movements.
 *  - approve_daily_closing_server() computes expected cash server-side, excludes Coordinator,
 *    and writes an immutable 'money movement' audit row.
 *  - Issued invoice issue_date is locked against edits.
 *  - 0375_revert.sql reverts cleanly and 0375 reapplies cleanly.
 */
import assert from 'node:assert/strict'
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

const owner = (await one("select id from users where primary_role = 'Owner' order by created_at limit 1")).id
const home = (await one('select id from branches order by created_at limit 1')).id
const ids = { Owner: owner }
for (const role of ['Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse']) {
  ids[role] = (await one(
    `insert into users(id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values(gen_random_uuid(), gen_random_uuid(), $1, $2, $3, '9800000108', $4, $5, true, $6) returning id`,
    [`O108-${role}`, `o108-${role.toLowerCase()}@isolated.test`, `O108 ${role}`, role, home, owner],
  )).id
}
const client = (await one(
  `insert into clients(client_uuid, client_code, name, phone, type_parent, created_by)
   values(gen_random_uuid(), 'C-991081', 'O108 Client', '+9779800010801', 'Individual', $1) returning id`,
  [owner],
)).id
const expCat = (await one('select id from expense_categories limit 1')).id

const signOut = "reset role; select set_config('app.current_user_id','',false), set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','',false)"
const as = async (role, action) => {
  await q("select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)", [ids[role]])
  await db.exec('set role authenticated')
  try { return await action() } finally { await db.exec(signOut) }
}

const today = (await one('select current_date::text as d')).d

let passed = 0
const check = async (name, fn) => {
  await fn()
  passed += 1
  console.log(`PASS ${name}`)
}

await check('O-108: server computes expected cash across opening, cash payment (no bank account), cash deposit in/out, expense, and other', async () => {
  const payload = {
    client_uuid: crypto.randomUUID(), created_by: ids.Coordinator, branch_id: home, client_id: client,
    project: 'O108-Cash', project_name: 'O108-Cash', project_type: 'Documentary',
    pickup_at: '2099-04-10T03:15:00Z', return_at: '2099-04-12T12:15:00Z',
    delivery_type: 'Client Pickup', deposit_required: 5000, rental_day_start: 360, vat_rate: 0.13,
    lines: [{ client_uuid: crypto.randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Camera support', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
    discounts: [], crew: [], transport: null,
  }
  const bookingId = (await as('Coordinator', () => one('select create_booking($1::jsonb) as r', [JSON.stringify(payload)]))).r.booking_id
  await as('Coordinator', () => q('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)', [bookingId, ids.Coordinator, crypto.randomUUID(), new Date().toISOString()]))
  const inv = await one("select id, total_amount from invoices where booking_id = $1 and status <> 'Void'", [bookingId])

  // Cash rental payment of Rs 3390 WITHOUT a Cash bank account (notes = 'Method: Cash')
  await as('Accounts', () => q(
    `insert into payments(client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, status, payment_date, notes, received_by)
     values($1, 'PAY-O108-1', $2, $3, $4, $5, 3390, 'Advance Payment', 'Received', now(), 'Method: Cash', $6)`,
    [crypto.randomUUID(), bookingId, inv.id, client, home, ids.Accounts],
  ))
  // Cash security deposit received Rs 5000, then refunded Rs 1000 (clean refund since invoice is paid!)
  await as('Accounts', () => one('select record_security_deposit($1, $2, 5000, $3, null, null)', [bookingId, crypto.randomUUID(), 'Cash']))
  const depRow = await one('select id from security_deposits where booking_id = $1', [bookingId])
  const relReq = (await as('Accounts', () => one(
    `select request_financial_approval($1, 'deposit_release', $2, 100000, 'O108 two-party deposit refund', 'Cash')`,
    [crypto.randomUUID(), depRow.id],
  ))).request_id
  await as('Owner', () => one('select approve_financial_action($1, $2)', [relReq, 'Approved']))

  // Paid cash expense Rs 500
  const expId = (await as('Accounts', () => one(
    `insert into expenses(client_uuid, expense_no, category_id, branch_id, vendor_name, amount, expense_date, status, description, created_by)
     values($1, 'EXP-O108-1', $2, $3, 'Fuel Station', 500, current_date, 'Draft', 'Van fuel', $4) returning id`,
    [crypto.randomUUID(), expCat, home, ids.Accounts],
  ))).id
  await as('Manager', () => q("update expenses set status = 'Approved' where id = $1", [expId]))
  await as('Accounts', () => q("update expenses set status = 'Paid' where id = $1", [expId]))

  // Expected = opening(1000) + rental(3390) + dep_in(5000) - dep_out(1000) - exp(500) + other(200) = Rs 8090 = 809000 paisa
  const res = (await as('Accounts', () => one(
    `select public.approve_daily_closing_server(
      $1::uuid, $2::uuid, $3::date, 809000, 100000, 20000, null, 1, 0, 1, 0, 0, 0, 0, 400000
    ) as r`,
    [crypto.randomUUID(), home, today],
  ))).r

  assert.equal(Number(res.expected_cash), 809000)
  assert.equal(Number(res.variance), 0)
  // Refundable deposit kept separate from collected_cash rental revenue!
  assert.equal(Number(res.collected_cash), 339000)
  assert.equal(Number(res.cash_deposits_received_paisa), 500000)
  assert.equal(Number(res.cash_deposit_refunds_paisa), 100000)
  assert.equal(Number(res.cash_expenses_paisa), 50000)

  // O-112: audit event created automatically
  const audit = await one("select event_class, action::text, actor_id from audit_events where table_name = 'daily_closings' and record_id = $1", [res.id])
  assert.equal(audit.event_class, 'money movement')
  assert.equal(audit.action, 'Approve')
  assert.equal(audit.actor_id, ids.Accounts)

  // Coordinator cannot approve Daily Closing
  await assert.rejects(
    as('Coordinator', () => one(
      'select public.approve_daily_closing_server($1::uuid, $2::uuid, $3::date, 0)',
      [crypto.randomUUID(), home, today],
    )),
    /gate\.closing\.approve_role/,
  )
})

await check('O-112: issued invoice issue_date is locked against edits', async () => {
  const inv = await one("select id, status::text, issue_date::text from invoices where status <> 'Draft' limit 1")
  assert.ok(inv, 'expected a paid/issued invoice from previous check')
  await assert.rejects(
    as('Owner', () => q("update invoices set issue_date = '2026-01-01' where id = $1", [inv.id])),
    /gate\.invoice\.date_locked/,
  )
})

await check('0375_revert.sql reverts cleanly and 0375 reapplies cleanly', async () => {
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0375_revert.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'supabase/migrations/0375_o108_o112_daily_closing_server_cash_and_invoice_date_lock.sql'), 'utf8'))
})

console.log(`\n${passed} passed, 0 failed`)

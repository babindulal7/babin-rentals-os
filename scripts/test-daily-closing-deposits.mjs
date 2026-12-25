#!/usr/bin/env node
/**
 * 0365 (R-1223.5, O-108): Daily Closing keeps cash deposits and refunds apart from rental revenue. Disposable PGlite, never hosted. EXCLUDE_MIGRATION=0365 proves the checks fail without it.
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
let passed = 0
const failures = []
const check = async (name, action) => {
  try {
    await action()
    console.log(`PASS ${name}`)
    passed++
  } catch (error) {
    failures.push(name)
    console.error(`FAIL ${name}: ${error.message}`)
  }
}
const skipped = process.env.EXCLUDE_MIGRATION
await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
for (const file of readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  if (skipped && file.startsWith(skipped)) continue
  await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
}

const owner = (await one("select id from users where primary_role = 'Owner' order by created_at limit 1")).id
const home = (await one('select id from branches order by created_at limit 1')).id
const ids = { Owner: owner }
for (const role of ['Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver']) {
  ids[role] = (await one(
    `insert into users(id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values(gen_random_uuid(), gen_random_uuid(), $1, $2, $3, '9800000089', $4, $5, true, $6) returning id`,
    [`DC-${role}`, `dc-${role.toLowerCase()}@isolated.test`, `Direct ${role}`, role, home, owner])).id
}
const newClient = async (code) => (await one(`insert into clients(client_uuid, client_code, name, phone, type_parent, created_by) values(gen_random_uuid(), $1, $1, '+97798000' || right($1, 5), 'Individual', $2) returning id`, [code, owner])).id
const client = await newClient('C-990101')
const other = await newClient('C-990102')
const signOut = "reset role; select set_config('app.current_user_id','',false), set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','',false)"
const as = async (role, action) => {
  const id = ids[role]
  await q("select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)", [id])
  await db.exec('set role authenticated')
  try {
    return await action()
  } finally {
    await db.exec(signOut)
  }
}

/** A rental made and confirmed through the app's own functions. */
let k = 0
const rental = async ({ lines, who = client, type = 'Documentary', confirm = true, deposit = 5000 } = {}) => {
  k += 1
  const payload = {
    client_uuid: crypto.randomUUID(), created_by: ids.Coordinator, branch_id: home, client_id: who, project: `P${k}`, project_name: `P${k}`, project_type: type,
    pickup_at: `2099-0${(k % 8) + 1}-05T03:15:00Z`, return_at: `2099-0${(k % 8) + 1}-07T12:15:00Z`, delivery_type: 'Client Pickup', deposit_required: deposit, rental_day_start: 360, vat_rate: 0.13,
    lines: lines ?? [{ client_uuid: crypto.randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Camera support', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
    discounts: [], crew: [], transport: null,
  }
  const made = (await as('Coordinator', () => one('select create_booking($1::jsonb) as r', [JSON.stringify(payload)]))).r
  if (confirm) await confirmAs('Coordinator', made.booking_id)
  return made.booking_id
}
const confirmAs = (role, id, at = null) => as(role, () => q('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)', [id, ids[role], crypto.randomUUID(), at ?? new Date().toISOString()]))
const invoiceOf = (id) => one('select * from invoices where booking_id = $1 order by created_at limit 1', [id])

const record = (role, id, amount, { key = crypto.randomUUID(), method = 'Cash', account = null, ref = null } = {}) =>
  as(role, async () => (await one('select record_security_deposit($1, $2, $3, $4, $5, $6) as r', [id, key, amount, method, account, ref])).r)
const depositOf = (id) => one(`select required_amount::float as required, received_amount::float as received, refunded_amount::float as refunded,
  applied_amount::float as applied, pending_amount::float as pending, id, deposit_no from security_deposits where booking_id = $1`, [id])

const sign = (role, day, extra = {}) => as(role, () => q(
  `insert into daily_closings(client_uuid, branch_id, business_date, counted_cash, expected_cash, variance, pickups_count, returns_count, new_count,
     collected_cash, collected_bank, collected_card, collected_other, receivables, deposits_held, approved_by, deposit_cash_in, deposit_cash_out, refund_cash_out)
   values(gen_random_uuid(), $1, $2, $3, $4, $3::bigint - $4::bigint, 0, 0, 0, $5, 0, 0, 0, 0, 0, $6, $7, $8, $9)`,
  [home, day, extra.counted ?? 0, extra.expected ?? 0, extra.cash ?? 0, ids[role], extra.in ?? 0, extra.out ?? 0, extra.refund ?? 0]))
const read = (role, day) => as(role, () => one('select expected_cash::float as expected, collected_cash::float as cash, deposit_cash_in::float as inn, deposit_cash_out::float as out, refund_cash_out::float as refund from daily_closings_v where business_date = $1', [day]))

await check('deposits are stored on their own lines and rental cash stays rental cash', async () => {
  await sign('Accounts', '2099-01-01', { counted: 600000, expected: 600000, cash: 200000, in: 500000, out: 100000 })
  assert.deepEqual(await read('Accounts', '2099-01-01'), { expected: 600000, cash: 200000, inn: 500000, out: 100000, refund: 0 })
})
await check('Warehouse sees that the day closed but no amount', async () => {
  assert.deepEqual(await read('Warehouse', '2099-01-01'), { expected: null, cash: null, inn: null, out: null, refund: null })
  await assert.rejects(as('Warehouse', () => q('select deposit_cash_in from daily_closings')), /permission denied/)
})
await check('a refund larger than the day takings can still be signed', async () => {
  await sign('Accounts', '2099-01-02', { counted: 0, expected: -300000, out: 300000 })
  assert.equal((await read('Owner', '2099-01-02')).expected, -300000)
})
await check('a negative count or line is still refused', async () => {
  await assert.rejects(sign('Accounts', '2099-01-03', { in: -1 }), /counts_sane/)
  await assert.rejects(sign('Accounts', '2099-01-03', { counted: -1 }), /counts_sane/)
})
await check('a signed closing can be voided but not edited', async () => {
  await assert.rejects(q("update daily_closings set deposit_cash_in = 1, voided_at = now(), voided_by = $1, void_reason = 'wrong' where business_date = '2099-01-01'", [owner]), /only be VOIDED/)
  await assert.rejects(q("update daily_closings set deposit_cash_in = 1 where business_date = '2099-01-01'"), /immutable/)
  await q("update daily_closings set voided_at = now(), voided_by = $1, void_reason = 'Counted twice' where business_date = '2099-01-01'", [owner])
})
await check('undo and reapply keep signed figures', async () => {
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0365_revert.sql'), 'utf8'))
  await assert.rejects(sign('Accounts', '2099-01-04', { expected: -5 }), /counts_sane/)
  // A closing signed below zero before the undo can still be voided after it.
  await q("update daily_closings set voided_at = now(), voided_by = $1, void_reason = 'Counted twice' where business_date = '2099-01-02'", [owner])
  await db.exec(readFileSync(join(root, 'supabase/migrations/0365_daily_closing_counts_deposits.sql'), 'utf8'))
  assert.equal((await read('Owner', '2099-01-02')).out, 300000)
})

console.log(`${passed} passed, ${failures.length} failed`)
await db.close()
if (failures.length) process.exit(1)

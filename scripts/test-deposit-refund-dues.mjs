#!/usr/bin/env node
/**
 * 0364 (R-1223.4, O-114): a deposit is not refunded while the rental owes money, unless the Owner writes why. Disposable PGlite, never hosted. EXCLUDE_MIGRATION=0364 proves the checks fail without it.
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
    [`RD-${role}`, `rd-${role.toLowerCase()}@isolated.test`, `Direct ${role}`, role, home, owner])).id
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

const move = async (role, id, type, amount, extra = {}) => {
  if (type === 'Released') {
    const req = await as('Accounts', async () => {
      const r = await one(
        `select request_financial_approval($1, 'deposit_release', $2, $3, $4) as res`,
        [crypto.randomUUID(), id, Math.round(amount * 100), extra.reason ?? 'Two-party deposit release test'],
      )
      return r.res.request_id
    })
    return as(role, () => q(
      `select approve_financial_action($1, 'Approved', null, $2)`,
      [req, Boolean(extra.reason && extra.reason.trim().length >= 10)],
    ))
  }
  return as(role, () => q(
    `insert into deposit_movements(client_uuid, movement_no, security_deposit_id, movement_type, amount, charge_type, applied_reason, handled_by)
     values(gen_random_uuid(), 'DM-' || gen_random_uuid(), $1, $2, $3, $4, $5, $6)`, [id, type, amount, extra.charge ?? null, extra.reason ?? null, ids[role]]))
}
const payAll = (id) => as('Accounts', async () => q(
  `insert into payments(client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, status, payment_date, received_by)
   select gen_random_uuid(), 'PAY-' || gen_random_uuid(), i.booking_id, i.id, i.client_id, i.branch_id, i.outstanding_amount, 'Advance Payment', 'Received', now(), $2
     from invoices i where i.booking_id = $1 and i.outstanding_amount > 0`, [id, ids.Accounts]))
const held = async () => { const id = await rental(); await record('Accounts', id, 5000); return { id, deposit: (await depositOf(id)).id } }
const OWED = /unresolved_dues|gate\.deposit\.refund_owed/

await check('a refund is refused while the rental owes money, and nothing moves', async () => {
  const { id, deposit } = await held()
  await assert.rejects(move('Owner', deposit, 'Released', 1000), OWED)
  assert.equal((await depositOf(id)).refunded, 0)
})
await check('a short reason is not an exception', async () => {
  const { deposit } = await held()
  await assert.rejects(move('Owner', deposit, 'Released', 1000, { reason: '  short   ' }), /unresolved_dues|reason_short/)
})
await check('the Owner can refund with a written reason, and the audit entry keeps the reason and what was owed', async () => {
  const { id, deposit } = await held()
  await move('Owner', deposit, 'Released', 5000, { reason: 'Client is travelling, bill follows by transfer' })
  assert.equal((await depositOf(id)).refunded, 5000)
  const a = await one("select reason, actor_id from audit_events where table_name = 'financial_approval_requests' and action = 'Approve' and reason = $1 order by created_at desc limit 1", ['Client is travelling, bill follows by transfer'])
  assert.deepEqual(a, { reason: 'Client is travelling, bill follows by transfer', actor_id: owner })
})
await check('nobody else can use the exception', async () => {
  const { deposit } = await held()
  for (const role of ['Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse']) {
    await assert.rejects(move(role, deposit, 'Released', 1000, { reason: 'A long enough written reason' }), /Owner-only|row-level security|permission denied|refund_owed|unresolved_dues|self_approval|role_denied/)
  }
})
await check('once the rental is paid the refund needs no reason', async () => {
  const { id, deposit } = await held()
  await payAll(id); await move('Owner', deposit, 'Released', 5000)
  assert.equal((await depositOf(id)).refunded, 5000)
})
await check('an unpaid additional bill blocks the refund again', async () => {
  const { id, deposit } = await held()
  await payAll(id)
  await as('Coordinator', () => q('select extend_booking($1::jsonb)', [JSON.stringify({ booking_id: id, days: 1, reason: 'Shoot extension requested by client', actor_id: ids.Coordinator, client_uuid: crypto.randomUUID() })]))
  await assert.rejects(move('Owner', deposit, 'Released', 5000), OWED)
})
await check('using the deposit for damage is still allowed while money is owed', async () => {
  const { id, deposit } = await held()
  await move('Accounts', deposit, 'Applied', 1000, { charge: 'Damage', reason: 'Lens mount bent on return' })
  assert.equal((await depositOf(id)).applied, 1000)
})
await check('undo and reapply', async () => {
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0364_revert.sql'), 'utf8'))
  const { deposit } = await held()
  await as('Owner', async () => {
    await q(`select set_config('app.financial_approval_verified', 'true', false)`)
    try {
      await q(
        `insert into deposit_movements(client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
         values(gen_random_uuid(), 'DM-UNDO-1', $1, 'Released', 1000, $2)`,
        [deposit, owner],
      )
    } finally {
      await q(`select set_config('app.financial_approval_verified', '', false)`)
    }
  })
  await db.exec(readFileSync(join(root, 'supabase/migrations/0364_deposit_refund_waits_for_dues.sql'), 'utf8'))
  await assert.rejects(move('Owner', deposit, 'Released', 1000), OWED)
})

console.log(`${passed} passed, ${failures.length} failed`)
await db.close()
if (failures.length) process.exit(1)

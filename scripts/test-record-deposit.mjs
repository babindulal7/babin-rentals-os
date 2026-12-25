#!/usr/bin/env node
/**
 * 0362 (R-1223.2, O-107): Record Deposit. Recording, part deposits, refunds, permissions, retries, audit rows, and proof
 * that a deposit never moves an invoice, a payment or what a client owes. Disposable PGlite, never hosted.
 * EXCLUDE_MIGRATION=0362 proves the checks fail without it. Two people at once: the PostgreSQL 17 race test.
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
    [`DW-${role}`, `dw-${role.toLowerCase()}@isolated.test`, `Direct ${role}`, role, home, owner])).id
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
// 0364 (R-1223.4): these rentals still owe their rent, so the Owner's refunds here carry the written reason.
const move = async (role, id, type, amount, extra = {}) => {
  if (type === 'Released') {
    const reqId = (await as('Accounts', () => one(
      `select request_financial_approval($1, 'deposit_release', $2, $3, $4) as res`,
      [crypto.randomUUID(), id, Math.round(amount * 100), extra.reason ?? 'Owner exception: returned before the bill is paid'],
    ))).res.request_id
    return as(role, () => q(`select approve_financial_action($1, 'Approved', null, true)`, [reqId]))
  }
  return as(role, () => q(
    `insert into deposit_movements(client_uuid, movement_no, security_deposit_id, movement_type, amount, charge_type, applied_reason, handled_by)
     values(gen_random_uuid(), 'DM-' || gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
    [id, type, amount, extra.charge ?? null, extra.reason ?? null, ids[role]]))
}
const audits = async (id) => (await q(
  `select action::text, event_class::text, actor_id, (new_values->>'amount')::float as amount from audit_events
    where table_name = 'deposit_movements' and new_values->>'booking_id' = $1::text order by created_at, action`, [id])).rows
const count = async (table, id) => (await one(`select count(*)::int as n from ${table} where booking_id = $1`, [id])).n

await check('each money role records a deposit; the person, method and number are stored', async () => {
  for (const role of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']) {
    const id = await rental()
    const r = await record(role, id, 5000, { ref: 'TXN-1' })
    const m = await one('select movement_type::text as t, amount::float as amount, notes, transaction_ref, handled_by, movement_no from deposit_movements where id = $1', [r.movement_id])
    assert.deepEqual([m.t, m.amount, m.notes, m.transaction_ref, m.handled_by], ['Received', 5000, 'Method: Cash', 'TXN-1', ids[role]])
    assert.match(m.movement_no, /^DEP-.*-M1$/)
    assert.deepEqual([Number(r.held), Number(r.required)], [5000, 5000])
  }
})
await check('the floor, a driver and a signed-out caller cannot record one, and the floor cannot read it', async () => {
  const id = await rental()
  for (const role of ['Warehouse', 'Technician', 'Driver']) await assert.rejects(record(role, id, 1000), /gate\.deposit\.record_role/)
  assert.equal(await count('security_deposits', id), 0)
  await record('Accounts', id, 1000)
  for (const table of ['security_deposits', 'deposit_movements', 'audit_events']) {
    assert.equal((await as('Warehouse', () => q(`select id from ${table}`))).rows.length, 0, table)
  }
  assert.equal((await one("select has_function_privilege('anon', 'record_security_deposit(uuid, uuid, numeric, text, uuid, text)', 'execute') as ok")).ok, false)
})
await check('a Coordinator records only for their own branch', async () => {
  const id = await rental()
  const away = (await one(`select id from branches where id <> $1 limit 1`, [home])).id
  await q('update users set branch_id = $1 where id = $2', [away, ids.Coordinator])
  try {
    await assert.rejects(record('Coordinator', id, 1000), /Booking not found/)
  } finally {
    await q('update users set branch_id = $1 where id = $2', [home, ids.Coordinator])
  }
})
await check('switching off recording payments also switches off recording deposits, but never for the Owner', async () => {
  const id = await rental()
  await q("insert into permission_switches(client_uuid, action_key, target_role, is_off, updated_by) values(gen_random_uuid(), 'payment.record', 'Accounts', true, $1)", [owner])
  try {
    await assert.rejects(record('Accounts', id, 1000), /switched off for you/)
    await record('Owner', id, 1000)
  } finally {
    await q("update permission_switches set is_off = false where action_key = 'payment.record'")
  }
})
await check('part deposits add up, and together cannot pass what is required', async () => {
  const id = await rental()
  await record('Coordinator', id, 2000)
  let d = await depositOf(id)
  assert.deepEqual([d.received, d.pending], [2000, 3000])
  await assert.rejects(record('Coordinator', id, 3000.01), /gate\.deposit\.over_required/)
  const last = await record('Accounts', id, 3000, { method: 'Fonepay' })
  assert.match(last.movement_no, /-M2$/)
  d = await depositOf(id)
  assert.deepEqual([d.received, d.pending], [5000, 0])
  await assert.rejects(record('Owner', id, 1), /gate\.deposit\.over_required/)
  assert.equal(await count('security_deposits', id), 1)
})
await check('a changed requirement is followed', async () => {
  const id = await rental()
  await record('Accounts', id, 5000)
  await q('update bookings set deposit_required = 8000 where id = $1', [id])
  await record('Accounts', id, 3000)
  const d = await depositOf(id)
  assert.deepEqual([d.required, d.received, d.pending], [8000, 8000, 0])
})
await check('a changed requirement reaches the deposit at once, so nothing stale is left for Handover or Close', async () => {
  const id = await rental()
  await record('Accounts', id, 2000)
  await as('Coordinator', () => q('update bookings set deposit_required = 2000 where id = $1', [id]))
  let d = await depositOf(id)
  assert.deepEqual([d.required, d.pending], [2000, 0])
  await as('Coordinator', () => q('update bookings set deposit_required = 8000 where id = $1', [id]))
  d = await depositOf(id)
  assert.deepEqual([d.required, d.received, d.pending], [8000, 2000, 6000])
})
await check('a Coordinator of another branch cannot take the rental over or use its deposit', async () => {
  const id = await rental()
  await record('Accounts', id, 2000)
  const dep = (await depositOf(id)).id
  const away = (await one(`select id from branches where id <> $1 limit 1`, [home])).id
  await q('update users set branch_id = $1 where id = $2', [away, ids.Coordinator])
  try {
    await assert.rejects(as('Coordinator', () => q('update bookings set branch_id = $1 where id = $2', [away, id])), /gate\.booking\.other_branch/)
    await assert.rejects(move('Coordinator', dep, 'Applied', 500, { charge: 'Damage', reason: 'Scratched the front element' }), /gate\.deposit\.other_branch/)
  } finally {
    await q('update users set branch_id = $1 where id = $2', [home, ids.Coordinator])
  }
  assert.equal((await depositOf(id)).applied, 0)
})
await check('a deposit row always carries the client and branch of its booking', async () => {
  const id = await rental()
  const away = (await one(`select id from branches where id <> $1 limit 1`, [home])).id
  await as('Accounts', () => q(`insert into security_deposits(client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, created_by)
    values(gen_random_uuid(), 'FAKE-1', $1, $2, $3, 5000, $4)`, [id, other, away, ids.Accounts]))
  assert.deepEqual(await one('select client_id, branch_id from security_deposits where booking_id = $1', [id]), { client_id: client, branch_id: home })
  await assert.rejects(as('Accounts', () => q('update security_deposits set client_id = $1 where booking_id = $2', [other, id])), /gate\.deposit\.owner_direct_write/)
  await assert.rejects(as('Accounts', () => q('update security_deposits set branch_id = $1 where booking_id = $2', [away, id])), /gate\.deposit\.owner_direct_write/)
})
await check('only a known payment method is stored, and a used movement number is passed over', async () => {
  const id = await rental()
  await assert.rejects(record('Accounts', id, 1000, { method: 'Bitcoin\nReference: fake' }), /gate\.deposit\.method/)
  await record('Accounts', id, 1000)
  const d = await depositOf(id)
  await as('Accounts', () => q(`insert into deposit_movements(client_uuid, movement_no, security_deposit_id, movement_type, amount, charge_type, applied_reason, handled_by)
    values(gen_random_uuid(), $1, $2, 'Applied', 100, 'Damage', 'Scratched the front element', $3)`, [`${d.deposit_no}-M3`, d.id, ids.Accounts]))
  assert.match((await record('Accounts', id, 1000)).movement_no, /-M4$/)
})
await check('a retry gets the first answer; a changed retry is refused and stores nothing', async () => {
  const id = await rental()
  const key = crypto.randomUUID()
  const first = await record('Accounts', id, 2000, { key })
  const again = await record('Accounts', id, 2000, { key })
  assert.equal(again.movement_id, first.movement_id)
  assert.deepEqual([first.already_recorded, again.already_recorded], [false, true])
  await assert.rejects(record('Accounts', id, 2500, { key }), /gate\.deposit\.changed_retry/)
  await assert.rejects(record('Accounts', id, 2000, { key, method: 'Cheque' }), /gate\.deposit\.changed_retry/)
  await assert.rejects(record('Accounts', await rental(), 2000, { key }), /gate\.deposit\.changed_retry/)
  assert.equal((await depositOf(id)).received, 2000)
})
await check('zero, negative, not-a-number and part-paisa amounts, no method and an unknown account are refused', async () => {
  const id = await rental()
  for (const bad of [0, -5, 'NaN', 10.005]) await assert.rejects(record('Owner', id, bad), /gate\.deposit\.amount/, String(bad))
  await assert.rejects(record('Owner', id, 100, { method: '  ' }), /gate\.deposit\.method/)
  await assert.rejects(record('Owner', id, 100, { account: crypto.randomUUID() }), /gate\.deposit\.account/)
  assert.equal(await count('security_deposits', id), 0)
})
await check('a quote, a cancelled rental and a rental that needs no deposit are refused', async () => {
  await assert.rejects(record('Owner', await rental({ confirm: false }), 100), /gate\.deposit\.record_stage/)
  await assert.rejects(record('Owner', await rental({ deposit: 0 }), 100), /gate\.deposit\.over_required/)
  const id = await rental()
  await as('Owner', () => q('select cancel_booking($1::uuid, $2::text)', [id, 'Client called off the shoot'])).catch(async () => {
    await q("update bookings set cancelled_at = now(), cancelled_by = $2, cancellation_reason = 'Client called off the shoot' where id = $1", [id, owner])
  })
  await assert.rejects(record('Owner', id, 100), /gate\.deposit\.record_stage/)
})
await check('a received deposit cannot be written around the action', async () => {
  const id = await rental()
  await record('Accounts', id, 1000)
  const dep = (await depositOf(id)).id
  for (const role of ['Owner', 'Accounts', 'Coordinator']) await assert.rejects(move(role, dep, 'Received', 1000), /gate\.deposit\.record_direct/)
})
await check('only the Owner refunds, never more than is held, and a recorded movement cannot be changed or removed', async () => {
  const id = await rental()
  const r = await record('Accounts', id, 5000)
  const dep = (await depositOf(id)).id
  for (const role of ['Admin', 'Manager', 'Accounts', 'Coordinator', 'Warehouse']) await assert.rejects(move(role, dep, 'Released', 100), undefined, role)
  await move('Owner', dep, 'Applied', 1500, { charge: 'Damage', reason: 'Cracked filter, agreed with client' })
  await assert.rejects(move('Owner', dep, 'Released', 3500.01), /exceeds_balance|over_release/)
  await move('Owner', dep, 'Released', 3500)
  const d = await depositOf(id)
  assert.deepEqual([d.received, d.applied, d.refunded, d.received - d.applied - d.refunded], [5000, 1500, 3500, 0])
  for (const sql of ['update deposit_movements set amount = 1 where id = $1', 'delete from deposit_movements where id = $1']) {
    await as('Owner', () => q(sql, [r.movement_id])).catch(() => {})
  }
  assert.equal(Number((await one('select amount from deposit_movements where id = $1', [r.movement_id])).amount), 5000)
})
await check('a refund before the return can be taken again; after the return it cannot', async () => {
  const id = await rental()
  await record('Accounts', id, 5000)
  await move('Owner', (await depositOf(id)).id, 'Released', 5000)
  await record('Accounts', id, 5000)
  await move('Owner', (await depositOf(id)).id, 'Released', 5000)
  await db.exec("set session_replication_role = 'replica'")
  await q("update bookings set stage = 'Returned' where id = $1", [id])
  await db.exec("set session_replication_role = 'origin'")
  await assert.rejects(record('Accounts', id, 5000), /gate\.deposit\.over_required/)
})
await check('every movement leaves one money entry in the audit trail, naming who did it', async () => {
  const id = await rental()
  await record('Coordinator', id, 5000)
  const dep = (await depositOf(id)).id
  await move('Owner', dep, 'Applied', 1000, { charge: 'Late', reason: 'Returned one day late' })
  await move('Owner', dep, 'Released', 4000)
  const rows = await audits(id)
  assert.deepEqual(rows.map((r) => [r.action, r.amount, r.actor_id]).sort(), [['Payment', 5000, ids.Coordinator], ['Refund', 4000, owner], ['Update', 1000, owner]].sort())
  assert.ok(rows.every((r) => r.event_class === 'money movement'))
})
await check('reconciliation: a deposit taken, applied and refunded changes no invoice, payment or client balance', async () => {
  const id = await rental()
  const state = async () => ({
    invoice: await one('select subtotal::float, vat_amount::float, total_amount::float, paid_amount::float, outstanding_amount::float, status::text from invoices where booking_id = $1', [id]),
    payments: await count('payments', id),
    owed: await as('Owner', () => one('select outstanding_amount::float as owed, total_paid_amount::float as paid from client_directory_v where id = $1', [client])),
  })
  const before = await state()
  assert.equal(before.invoice.outstanding_amount, 3390)
  await record('Accounts', id, 2000)
  await record('Accounts', id, 3000)
  assert.deepEqual(await state(), before)
  const dep = (await depositOf(id)).id
  await move('Owner', dep, 'Applied', 500, { charge: 'Missing', reason: 'Lens cap not returned' })
  await move('Owner', dep, 'Released', 4500)
  assert.deepEqual(await state(), before)
  const drift = (await q(
    `select d.deposit_no from security_deposits d left join deposit_movements m on m.security_deposit_id = d.id
      where exists (select 1 from deposit_movements r where r.security_deposit_id = d.id and r.notes like 'Method: %') group by d.id
      having d.received_amount <> coalesce(sum(m.amount) filter (where m.movement_type = 'Received'), 0)
          or d.refunded_amount <> coalesce(sum(m.amount) filter (where m.movement_type = 'Released'), 0)
          or d.applied_amount <> coalesce(sum(m.amount) filter (where m.movement_type = 'Applied'), 0)
          or d.pending_amount <> greatest(0, d.required_amount - d.received_amount)`)).rows
  assert.deepEqual(drift, [])
})
await check('the undo file runs, keeps what was recorded, and 0362 can be applied again after it', async () => {
  if (skipped) return
  const before = (await one('select count(*)::int as n from deposit_movements')).n
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0362_revert.sql'), 'utf8'))
  assert.equal((await one('select count(*)::int as n from deposit_movements')).n, before)
  await db.exec(readFileSync(join(root, 'supabase/migrations/0362_record_security_deposit.sql'), 'utf8'))
  const id = await rental()
  await record('Accounts', id, 1000)
  assert.equal((await depositOf(id)).received, 1000)
})

await db.close()
console.log(`\n${passed} passed, ${failures.length} failed${skipped ? ` (without ${skipped})` : ''}`)
process.exit(failures.length ? 1 : 0)

#!/usr/bin/env node
/**
 * 0363 (R-1223.3, O-110): what is added after a bill is issued goes on a separate additional bill. Disposable PGlite, never hosted.
 * EXCLUDE_MIGRATION=0363 proves the checks fail without it.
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
    [`AB-${role}`, `ab-${role.toLowerCase()}@isolated.test`, `Direct ${role}`, role, home, owner])).id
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
const rental = async ({ lines, who = client, type = 'Documentary', confirm = true, deposit = 5000, discounts = [] } = {}) => {
  k += 1
  const payload = {
    client_uuid: crypto.randomUUID(), created_by: ids.Coordinator, branch_id: home, client_id: who, project: `P${k}`, project_name: `P${k}`, project_type: type,
    pickup_at: `2099-0${(k % 8) + 1}-05T03:15:00Z`, return_at: `2099-0${(k % 8) + 1}-07T12:15:00Z`, delivery_type: 'Client Pickup', deposit_required: deposit, rental_day_start: 360, vat_rate: 0.13,
    lines: lines ?? [{ client_uuid: crypto.randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Camera support', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
    discounts, crew: [], transport: null,
  }
  const made = (await as('Coordinator', () => one('select create_booking($1::jsonb) as r', [JSON.stringify(payload)]))).r
  if (confirm) await confirmAs('Coordinator', made.booking_id)
  return made.booking_id
}
const confirmAs = (role, id, at = null) => as(role, () => q('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)', [id, ids[role], crypto.randomUUID(), at ?? new Date().toISOString()]))
const invoiceOf = (id) => one('select * from invoices where booking_id = $1 order by created_at limit 1', [id])


const bills = async (id) => (await q(`select id, invoice_no, status::text, subtotal::float, discount_amount::float as discount, vat_amount::float as vat, total_amount::float as total,
  outstanding_amount::float as due, additional_to, notes from invoices where booking_id = $1 order by created_at, id`, [id])).rows
const billLines = async (id) => (await q('select description, quantity, days, line_total::float as total from invoice_lines where invoice_id = $1 order by created_at, description', [id])).rows
const pay = (id, bill) => as('Accounts', async () => q(
  `insert into payments(client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, status, payment_date, received_by)
   select gen_random_uuid(), 'PAY-' || gen_random_uuid(), b.id, $2, b.client_id, b.branch_id, $3, 'Advance Payment', 'Received', now(), $4 from bookings b where b.id = $1`,
  [id, bill.id, bill.due, ids.Accounts]))
const extend = (id, days, key = crypto.randomUUID()) => as('Coordinator', () => q('select extend_booking($1::jsonb)', [JSON.stringify({ booking_id: id, days, reason: 'Shoot extension requested by client', actor_id: ids.Coordinator, client_uuid: key })]))
const tape = (await one(`insert into products(client_uuid, name, brand, status, asset_code, tracking_mode, total_quantity, daily_rate, unit_sale_price, category_id, created_by)
  select gen_random_uuid(), 'Gaffer tape', 'Generic', 'Active', 'EQ990101', 'Consumable', 100, 0, 500, (select category_id from products where category_id is not null limit 1), $1 returning id`, [owner])).id
const consumable = (id, qty, key = crypto.randomUUID()) => as('Warehouse', () => q('select * from add_consumable_line($1,$2,$3,$4,$5)', [id, tape, qty, key, 'taken on the shoot']))
const paid = async (options) => { const id = await rental({ deposit: 0, ...options }); await pay(id, (await bills(id))[0]); return id }

await check('an unpaid Draft still takes the change itself, with no second bill', async () => {
  const id = await rental({ deposit: 0 })
  await extend(id, 2)
  const all = await bills(id)
  assert.equal(all.length, 1)
  assert.equal(all[0].total, 5650)
})
await check('days added after full payment go on an additional bill and the paid bill is untouched', async () => {
  const id = await paid()
  const [before] = await bills(id)
  assert.equal(before.status, 'Paid')
  await extend(id, 2)
  const [first, extra, ...rest] = await bills(id)
  assert.deepEqual(first, before)
  assert.equal(rest.length, 0)
  assert.equal(extra.status, 'Draft')
  assert.equal(extra.additional_to, first.id)
  assert.deepEqual([extra.subtotal, extra.vat, extra.total, extra.due], [2000, 260, 2260, 2260])
  assert.deepEqual(await billLines(extra.id), [{ description: 'Camera support (2 extra days)', quantity: 1, days: 2, total: 2000 }])
})
await check('a consumable added by Warehouse after payment is billed once', async () => {
  const id = await paid(); const key = crypto.randomUUID()
  await consumable(id, 4, key); await consumable(id, 4, key)
  const [, extra, ...rest] = await bills(id)
  assert.equal(rest.length, 0)
  assert.deepEqual([extra.subtotal, extra.total], [2000, 2260])
})
await check('later additions join the same open additional bill, and a one-off item is not charged per extra day', async () => {
  const id = await paid()
  await consumable(id, 4); await extend(id, 1); await extend(id, 1)
  const all = await bills(id)
  assert.equal(all.length, 2)
  assert.equal(all[1].subtotal, 4000)
})
await check('a retried extension is billed once', async () => {
  const id = await paid(); const key = crypto.randomUUID()
  await extend(id, 1, key); await extend(id, 1, key)
  assert.equal((await bills(id))[1].subtotal, 1000)
})
await check('a sub-rental line added after payment is billed', async () => {
  const id = await paid()
  await as('Coordinator', () => q(`insert into booking_lines(client_uuid, booking_id, line_type, description, qty, days, rate, line_total, supplier_cost, subrental_return_by, created_by) values(gen_random_uuid(), $1, 'Sub-rental', 'Hired crane', 1, 2, 3000, 6000, 2000, '2099-12-30', $2)`, [id, ids.Coordinator]))
  assert.equal((await bills(id))[1].subtotal, 6000)
})
await check('once the additional bill is paid it is numbered, and the next addition starts another', async () => {
  const id = await paid()
  await extend(id, 1); await pay(id, (await bills(id))[1])
  const second = (await bills(id))[1]
  assert.equal(second.status, 'Paid'); assert.match(second.invoice_no, /^INV-/)
  await extend(id, 1)
  const all = await bills(id)
  assert.equal(all.length, 3)
  assert.equal(all[2].additional_to, all[0].id)
})
await check('the rental discount applies to the additional bill', async () => {
  const id = await rental({ deposit: 0 })
  await q(`insert into booking_discounts(client_uuid, booking_id, branch_id, discount_source, percent, reason, approver_id, applied_by, audit_event_id) select gen_random_uuid(), $1, $3, 'Manual', 10, 'Agreed with the client', $2, $2, (select id from audit_events limit 1)`, [id, owner, home])
  await q('select resync_draft_invoice($1)', [id]); await pay(id, (await bills(id))[0]); await extend(id, 2)
  const [first, extra] = await bills(id)
  assert.equal(first.total, 3051)
  assert.deepEqual([extra.discount, extra.total], [200, 2034])
})
await check('a member plan discounts the additional bill at the plan rate, on its own gear only', async () => {
  const stand = (await one(`insert into products(client_uuid, name, brand, status, asset_code, tracking_mode, total_quantity, daily_rate, category_id, created_by)
    select gen_random_uuid(), 'C-stand', 'Generic', 'Active', 'EQ990102', 'Quantity', 50, 3500, (select category_id from products where category_id is not null limit 1), $1 returning id`, [owner])).id
  const gear = { client_uuid: crypto.randomUUID(), line_type: 'Equipment', product_id: stand, description: 'C-stand', qty: 1, days: 9, rate: 3500, discount_amount: 0 }
  const service = { client_uuid: crypto.randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Assistant', qty: 1, days: 9, rate: 1500, discount_amount: 0 }
  const plan = { discount_source: 'Membership', percent: 10, reason: 'Gold Membership Discount', member_item_percent: 10 }
  const discounts = () => [{ ...plan, client_uuid: crypto.randomUUID(), audit_client_uuid: crypto.randomUUID() }]
  const only = await paid({ lines: [gear], discounts: discounts() }); await extend(only, 1)
  assert.deepEqual((({ subtotal, discount, total }) => [subtotal, discount, total])((await bills(only))[1]), [3500, 350, 3560]) // VAT is rounded to whole rupees on every bill
  const mixed = await paid({ lines: [{ ...gear, client_uuid: crypto.randomUUID() }, service], discounts: discounts() }); await extend(mixed, 1)
  assert.deepEqual((({ subtotal, discount }) => [subtotal, discount])((await bills(mixed))[1]), [5000, 350])
})
await check('the first bill is not voided while its additional bill is live, and the rental cannot close unbilled', async () => {
  const id = await paid(); await extend(id, 1)
  const [first, extra] = await bills(id)
  const voidBill = (bill) => as('Owner', () => q('select void_invoice($1::jsonb)', [JSON.stringify({ invoice_id: bill.id, reason: 'Billed to the wrong company' })]))
  await assert.rejects(voidBill(first), /gate\.invoice\.void_additional_first/)
  assert.deepEqual((await bills(id)).map((b) => b.status), ['Paid', 'Draft'])
  await voidBill(extra); await voidBill(first)
  assert.deepEqual((await bills(id)).map((b) => b.status), ['Void', 'Void'])
})
await check('nobody signed in lowers, voids and raises an item that is already billed', async () => {
  const id = await paid()
  await as('Manager', () => q('select manage_rental_lifecycle($1::jsonb)', [JSON.stringify({ booking_id: id, client_uuid: crypto.randomUUID(), action: 'revert', target_stage: 'Quote', reason: 'Confirmed by mistake, client deciding' })]))
  for (const change of ['days = 1', 'rate = 1', 'voided_at = now()']) {
    await assert.rejects(as('Coordinator', () => q(`update booking_lines set ${change} where booking_id = $1`, [id])), /gate\.invoice\.line_lowered/)
  }
  assert.equal((await bills(id)).length, 1)
})
await check('rebuilding the Draft never puts the whole rental on an additional bill', async () => {
  const id = await paid(); await extend(id, 1)
  const r = await one('select resync_draft_invoice($1) as r', [id])
  assert.equal(r.r.skipped, 'additional_bill')
  assert.equal((await bills(id))[1].subtotal, 1000)
})
await check('a signed-in person cannot mark a bill as additional', async () => {
  const id = await rental({ deposit: 0 }); const other = await rental({ deposit: 0 })
  await assert.rejects(as('Accounts', async () => q('update invoices set additional_to = $1 where booking_id = $2', [(await bills(id))[0].id, other])), /additional_direct|permission denied/)
})
await check('undo and reapply', async () => {
  for (const { id } of (await q("select id from invoices where additional_to is not null and status = 'Draft'")).rows) {
    await as('Owner', () => q('select void_invoice($1::jsonb)', [JSON.stringify({ invoice_id: id, reason: 'Clearing test drafts before the undo' })]))
  }
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0363_revert.sql'), 'utf8'))
  await db.exec(readFileSync(join(root, 'supabase/migrations/0363_additional_bill_after_issue.sql'), 'utf8'))
  const id = await paid(); await extend(id, 1)
  assert.equal((await bills(id)).length, 2)
})

console.log(`${passed} passed, ${failures.length} failed`)
await db.close()
if (failures.length) process.exit(1)

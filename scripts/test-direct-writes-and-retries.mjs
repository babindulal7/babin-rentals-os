#!/usr/bin/env node
/**
 * 0360 and 0361 (AUD-008, AUD-009): what a signed-in browser may not write directly, and what a retry or a second
 * attempt must do. Disposable PGlite, never hosted. EXCLUDE_MIGRATION=0360 or 0361 proves the checks fail without it.
 * Simultaneous payments need two real connections, so that part is in the PostgreSQL 17 race test, not here.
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
  // 0361 asks 0360's helper whether a write is direct.
  if (skipped === '0360' && file.startsWith('0361')) await db.exec('create function public.is_direct_browser_write() returns boolean language sql stable as $$ select false $$')
  await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
}

const owner = (await one("select id from users where primary_role = 'Owner' order by created_at limit 1")).id
const home = (await one('select id from branches order by created_at limit 1')).id
const ids = { Owner: owner }
for (const role of ['Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver']) {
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
const refused = (role, gate, sql, args = []) => as(role, () => assert.rejects(q(sql, args), (error) => {
  assert.match(error.message, new RegExp(gate.replaceAll('.', '\\.')))
  return true
}))

/** A rental made and confirmed through the app's own functions. */
let k = 0
const rental = async ({ lines, who = client, type = 'Documentary', confirm = true } = {}) => {
  k += 1
  const payload = {
    client_uuid: crypto.randomUUID(), created_by: ids.Coordinator, branch_id: home, client_id: who, project: `P${k}`, project_name: `P${k}`, project_type: type,
    pickup_at: `2099-0${(k % 8) + 1}-05T03:15:00Z`, return_at: `2099-0${(k % 8) + 1}-07T12:15:00Z`, delivery_type: 'Client Pickup', deposit_required: 0, rental_day_start: 360, vat_rate: 0.13,
    lines: lines ?? [{ client_uuid: crypto.randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Camera support', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
    discounts: [], crew: [], transport: null,
  }
  const made = (await as('Coordinator', () => one('select create_booking($1::jsonb) as r', [JSON.stringify(payload)]))).r
  if (confirm) await confirmAs('Coordinator', made.booking_id)
  return made.booking_id
}
const confirmAs = (role, id, at = null) => as(role, () => q('select confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)', [id, ids[role], crypto.randomUUID(), at ?? new Date().toISOString()]))
const invoiceOf = (id) => one('select * from invoices where booking_id = $1 order by created_at limit 1', [id])
const directory = () => as('Owner', () => one('select outstanding_amount::numeric as owed, total_paid_amount::numeric as paid from client_directory_v where id = $1', [other]))

// ---- 0360
await check('no role edits a reservation, a Booqable hold or a confirmed rental line directly, and the floor edits no quote line', async () => {
  const id = await rental()
  for (const role of ['Owner', 'Coordinator']) {
    await refused(role, 'gate.record.direct_write', `update booking_lines set description = 'x' where booking_id = $1`, [id])
  }
  assert.equal((await one('select description from booking_lines where booking_id = $1', [id])).description, 'Camera support')
  const quote = await rental({ confirm: false })
  await refused('Warehouse', 'gate.record.direct_write', "update booking_lines set description = 'x' where booking_id = $1", [quote])
  // New lines: a service cannot slip onto a confirmed rental past its bill, and the floor adds none to a quote.
  const service = `insert into booking_lines(client_uuid, booking_id, line_type, service_basis, description, qty, days, rate, discount_amount, created_by) values(gen_random_uuid(), $1, 'Service', 'Per day', 'Extra crew', 1, 1, 0, 0, $2)`
  await refused('Coordinator', 'gate.record.direct_write', service, [id, ids.Coordinator])
  await refused('Warehouse', 'gate.record.direct_write', service, [quote, ids.Warehouse])
  await as('Coordinator', () => q(service, [quote, ids.Coordinator]))
  for (const table of ['inventory_reservations', 'external_holds']) {
    assert.equal((await one(`select count(*)::int as n from pg_trigger where tgrelid = $1::regclass and tgname = 'a00_no_direct_write' and tgenabled = 'O'`, [`public.${table}`])).n, 1, table)
  }
})
await check('an open balance is not typed, and an invoice is voided only by its own action', async () => {
  const inv = await invoiceOf(await rental())
  for (const change of ['outstanding_amount = 0', "status = 'Void'", 'voided_at = now()']) {
    await refused('Manager', 'gate.invoice.ledger_field', `update invoices set ${change} where id = $1`, [inv.id])
  }
  for (const change of [`client_id = '${other}'`, 'booking_id = null', 'total_amount = 1', 'taxable_amount = 1', 'discount_amount = 5']) {
    await refused('Accounts', 'gate.invoice.ledger_field', `update invoices set ${change} where id = $1`, [inv.id])
  }
  assert.equal(Number((await one('select outstanding_amount from invoices where id = $1', [inv.id])).outstanding_amount), 3390)
})
await check('a stage change records the signed-in role, whatever was typed', async () => {
  const id = await rental()
  await as('Warehouse', () => q(
    `insert into booking_stage_transitions(client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, source)
     values(gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Owner', now(), 'app')`, [id, home, owner]))
  const row = await one("select actor_id, actor_role from booking_stage_transitions where booking_id = $1 and to_stage = 'Packed'", [id])
  assert.deepEqual([row.actor_id, row.actor_role], [ids.Warehouse, 'Warehouse'])
})
await check('a stage time in the future is not believed, whatever source the browser types', async () => {
  const id = await rental()
  await as('Coordinator', () => q(
    `insert into booking_stage_transitions(client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, source)
     values(gen_random_uuid(), $1, $2, 'Booked', 'Packed', $3, 'Coordinator', now() + interval '9 days', 'manage_rental_lifecycle')`, [id, home, ids.Coordinator]))
  assert.equal((await one('select count(*)::int as n from booking_stage_transitions where booking_id = $1 and occurred_at > clock_timestamp()', [id])).n, 0)
})
await check('a case takes its approval tier from every amount, before and after', async () => {
  const add = (extra, value) => [`insert into cases(client_uuid, case_no, type, title, counterparty_kind, counterparty_name, status, disposition, priority, owner_id, created_by ${extra ? `, ${extra}` : ''})
    values(gen_random_uuid(), 'CASE-2099-' || (1000 + floor(random() * 8999))::int, 'Damage', 'Scratched lens', 'Client', 'DW', 'Under Review', 'Charge Client', 'High', $1, $1 ${extra ? `, ${value}` : ''}) returning id`]
  await refused('Coordinator', 'gate.case.resolve_rank', add('charged_to_client_amount', 30000)[0], [ids.Coordinator])
  const id = (await as('Coordinator', () => one(add()[0], [ids.Coordinator]))).id
  await q('update cases set deposit_applied_amount = 90000 where id = $1', [id])
  await refused('Manager', 'gate.case.resolve_rank', 'update cases set deposit_applied_amount = 0 where id = $1', [id])
})
await check('a request the Owner approved is rejected only by the Owner', async () => {
  const id = (await one(`insert into purchase_requests(client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, approved_by, created_by)
    values(gen_random_uuid(), 'PR-DW-1', (select id from products limit 1), 1, 1000, 1000, 'Approved', $1, $1, $1) returning id`, [owner])).id
  await refused('Manager', 'gate.purchase.owner_threshold', "update purchase_requests set status = 'Rejected' where id = $1", [id])
  await as('Owner', () => q("update purchase_requests set status = 'Rejected' where id = $1", [id]))
})
await check('a client flag cannot be turned into another one', async () => {
  const flag = (await one(`insert into client_flags(client_uuid, client_id, flag_type, reason, created_by) values(gen_random_uuid(), $1, 'Blocked', 'Unpaid damage from May', $2) returning id`, [client, owner])).id
  await refused('Manager', 'gate.client.flag_identity', `update client_flags set flag_type = 'VIP' where id = $1`, [flag])
  await q('delete from client_flags where id = $1', [flag]).catch(() => {})
})
await check('Warehouse reads only its own rental drafts; the booking desk reads all', async () => {
  await as('Coordinator', () => q(`insert into rental_drafts(client_uuid, booking_client_uuid, branch_id, data, created_by, updated_by) values(gen_random_uuid(), gen_random_uuid(), $1, '{"rate":12345}', $2, $2)`, [home, ids.Coordinator]))
  assert.equal((await as('Warehouse', () => q('select id from rental_drafts'))).rows.length, 0)
  assert.equal((await as('Manager', () => q('select id from rental_drafts'))).rows.length, 1)
  // Its own draft is hidden again once someone who sees prices has edited it.
  const own = (await as('Warehouse', () => one(`insert into rental_drafts(client_uuid, booking_client_uuid, branch_id, data, created_by, updated_by) values(gen_random_uuid(), gen_random_uuid(), $1, '{}', $2, $2) returning id`, [home, ids.Warehouse]))).id
  await as('Coordinator', () => q(`update rental_drafts set data = '{"rate":12345}', updated_by = $2 where id = $1`, [own, ids.Coordinator]))
  await as('Warehouse', () => q('update rental_drafts set updated_by = $1', [ids.Warehouse]))
  assert.equal((await as('Warehouse', () => q('select data from rental_drafts'))).rows.length, 0)
})

// ---- 0361
await check('a retried Extend returns the first answer; a new one still adds its day', async () => {
  const id = await rental()
  const end = async () => new Date((await one('select return_at from bookings where id = $1', [id])).return_at).getTime()
  const start = await end()
  const key = crypto.randomUUID()
  const extend = (client_uuid) => as('Coordinator', () => one('select extend_booking($1::jsonb) as r', [JSON.stringify({ booking_id: id, days: 1, reason: 'Shoot runs a day longer', client_uuid })]))
  const first = (await extend(key)).r
  const again = (await extend(key)).r
  assert.equal(again.replayed, true)
  assert.equal(new Date(again.new_return_at).getTime(), new Date(first.new_return_at).getTime())
  assert.equal(await end() - start, 864e5)
  await extend(crypto.randomUUID())
  assert.equal(await end() - start, 2 * 864e5)
})
await check('a retried clash decision with a changed choice is refused, the same one is replayed', async () => {
  const [id, next] = [await rental(), await rental()]
  const key = crypto.randomUUID()
  const decide = (decision) => as('Manager', () => one('select record_extension_clash_decision($1::jsonb) as r', [JSON.stringify({ booking_id: id, conflicting_booking_id: next, days: 1, decision, reason: 'Agreed with the client', client_uuid: key })]))
  await decide('mark_at_risk')
  assert.equal((await decide('mark_at_risk')).r.replayed, true)
  await assert.rejects(decide('move_next_booking'), /gate\.extend\.changed_retry/)
})
await check('a rental put back to Quote can be confirmed again', async () => {
  const id = await rental()
  await as('Manager', () => q('select manage_rental_lifecycle($1::jsonb)', [JSON.stringify({ booking_id: id, client_uuid: crypto.randomUUID(), action: 'revert', target_stage: 'Quote', reason: 'Confirmed by mistake, client still deciding' })]))
  assert.equal((await one('select stage from bookings where id = $1', [id])).stage, 'Quote')
  await confirmAs('Coordinator', id)
  assert.equal((await one('select stage from bookings where id = $1', [id])).stage, 'Booked')
})
await check('a fast clock is not believed', async () => {
  const id = await rental({ confirm: false })
  await confirmAs('Coordinator', id, new Date(Date.now() + 9 * 864e5).toISOString())
  const late = await one('select count(*)::int as n from booking_stage_transitions where booking_id = $1 and occurred_at > clock_timestamp()', [id])
  assert.equal(late.n, 0)
})
await check('every project type the form offers is accepted', async () => {
  const listed = readFileSync(join(root, 'src/lib/projectTypes.ts'), 'utf8')
  const types = [...new Set([...(listed.match(/\[[\s\S]*?\]/)?.[0] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]))].filter((t) => t !== 'Other')
  assert.ok(types.length >= 14, `read ${types.length} types`)
  for (const type of types) await rental({ type, confirm: false })
})
await check('money owed leaves out voided bills and drafts of cancelled rentals; money paid leaves out reversals', async () => {
  const cancelled = await rental({ who: other })
  assert.equal(Number((await directory()).owed), 3390)
  await as('Coordinator', () => q('select cancel_booking($1::jsonb)', [JSON.stringify({ booking_id: cancelled, reason: 'Client called and no longer needs it' })]))
  assert.equal(Number((await directory()).owed), 0)
  const kept = await rental({ who: other })
  const inv = await invoiceOf(kept)
  const pay = (await as('Accounts', () => one(
    `insert into payments(client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, status, payment_date, received_by)
     values(gen_random_uuid(), 'PAY-DW-1', $1, $2, $3, $4, 1000, 'Advance Payment', 'Received', now(), $5) returning id`, [kept, inv.id, other, home, ids.Accounts]))).id
  assert.deepEqual([Number((await directory()).owed), Number((await directory()).paid)], [2390, 1000])
  await assert.rejects(as('Manager', () => q(
    `insert into payment_reversals(client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by, reversed_at)
     values(gen_random_uuid(), 'REV-DW-MGR', $1, 1000, 'Keyed on the wrong rental', $2, $2, now())`, [pay, ids.Manager])), /row-level security|self_approval|two_party_required/i)
  const revReq = (await as('Accounts', () => one(
    `select request_financial_approval($1, 'payment_reversal', $2, 100000, 'Keyed on the wrong rental') as res`, [crypto.randomUUID(), pay]))).res.request_id
  await as('Owner', () => q(`select approve_financial_action($1, 'Approved')`, [revReq]))
  assert.deepEqual([Number((await directory()).owed), Number((await directory()).paid)], [3390, 0])
})
await check('no more deposit leaves than is held', async () => {
  const id = await rental()
  const dep = (await one(`insert into security_deposits(client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, created_by) values(gen_random_uuid(), 'DEP-DW-1', $1, $2, $4, 5000, $3) returning id`, [id, client, owner, home])).id
  const move = async (_type, amount) => {
    const reqId = (await as('Accounts', () => one(
      `select request_financial_approval($1, 'deposit_release', $2, $3, 'Owner exception: rent still owed (0364)') as res`,
      [crypto.randomUUID(), dep, Math.round(amount * 100)]))).res.request_id
    return as('Owner', () => q(`select approve_financial_action($1, 'Approved', null, true)`, [reqId]))
  }
  // Set-up only: a signed-in person records one with Record Deposit (0362).
  await q(`insert into deposit_movements(client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by) values(gen_random_uuid(), 'DM-DW-IN', $1, 'Received', 5000, $2)`, [dep, owner])
  await move('Released', 3000)
  await assert.rejects(move('Released', 3000), /exceeds_balance|over_release/)
  await move('Released', 2000)
})
await check('a sub-rental added to a confirmed rental reaches its Draft bill', async () => {
  const id = await rental()
  const before = Number((await invoiceOf(id)).total_amount)
  await as('Manager', () => q(
    `insert into booking_lines(client_uuid, booking_id, line_type, description, qty, days, rate, discount_amount, supplier_cost, subrental_return_by, created_by)
     values(gen_random_uuid(), $1, 'Sub-rental', 'Master Prime 50mm', 1, 3, 4000, 0, 3000, '2099-09-30', $2)`, [id, ids.Manager]))
  assert.equal(Number((await invoiceOf(id)).total_amount) - before, 13560)
})
await check('document, repair and sub-rental numbers count up', async () => {
  for (const [key, prefix] of [['document', 'DOC-'], ['maintenance', 'MNT-'], ['sub_rental', 'SR-']]) {
    const next = () => as('Coordinator', () => one('select next_document_number($1) as n', [key]))
    const [a, b] = [(await next()).n, (await next()).n]
    assert.ok(a.startsWith(prefix), a)
    assert.equal(Number(b.slice(-4)) - Number(a.slice(-4)), 1)
  }
})
/** Manager approvals on: a Manager decides below Rs 25,000, the Owner from there. */
const withManagerApprovals = async (action) => {
  const had = (await q("select id, value from settings where key = 'managerApprovalsToOwner' and scope = 'org' and location_id is null")).rows[0]
  if (had) await q("update settings set value = 'false'::jsonb where id = $1", [had.id])
  else await q("insert into settings(client_uuid, key, value, scope, updated_by) values(gen_random_uuid(), 'managerApprovalsToOwner', 'false'::jsonb, 'org', $1)", [owner])
  try {
    assert.equal(await as('Manager', async () => (await one('select auth_can_approve_damage(24999) ok')).ok), true)
    assert.equal(await as('Manager', async () => (await one('select auth_can_approve_damage(25000) ok')).ok), false)
    return await action()
  } finally {
    await q("update settings set value = 'true'::jsonb where key = 'managerApprovalsToOwner' and scope = 'org' and location_id is null")
  }
}
await check('with Manager approvals on, a Manager settles a case below Rs 25,000 and never one from there', () => withManagerApprovals(async () => {
  const make = async (amount) => (await one(`insert into cases(client_uuid, case_no, type, title, counterparty_kind, counterparty_name, status, disposition, priority, owner_id, created_by, assessed_amount)
    values(gen_random_uuid(), 'CASE-2098-' || (1000 + floor(random() * 8999))::int, 'Damage', 'Scratched lens', 'Client', 'DW', 'Under Review', 'Charge Client', 'High', $1, $1, $2) returning id`, [owner, amount])).id
  const small = await make(24999); const big = await make(25000)
  await as('Manager', () => q("update cases set status = 'Resolved', settled_at = now() where id = $1", [small]))
  await refused('Manager', 'gate.case.resolve_rank', "update cases set status = 'Resolved', settled_at = now() where id = $1", [big])
  await refused('Manager', 'gate.case.resolve_rank', 'update cases set assessed_amount = 10 where id = $1', [big])
}))

// ---- 0367
await check('a damage charge of Rs 25,000 cannot be lowered first and decided after (0367)', () => withManagerApprovals(async () => {
  const unit = (await one('select id from product_units limit 1')).id
  const entry = (await one("insert into cleaning_queue_entries(client_uuid, unit_id, state, requires_clean, requires_reset, created_by) values(gen_random_uuid(), $1, 'Waiting', false, true, $2) returning id", [unit, owner])).id
  const make = async (cost) => (await one("insert into damage_findings(client_uuid, unit_id, cleaning_queue_entry_id, source, damage_type, severity, description, estimated_cost, created_by) values(gen_random_uuid(), $1, $2, 'Cleaning', 'Scratch', 'Minor', 'Cracked ring', $3, $4) returning id", [unit, entry, cost, owner])).id
  const big = await make(30000); const small = await make(20000)
  await refused('Manager', 'gate.damage.lower_rank', 'update damage_findings set estimated_cost = 100 where id = $1', [big])
  await as('Manager', () => q('update damage_findings set estimated_cost = 15000 where id = $1', [small]))
  await as('Owner', () => q('update damage_findings set estimated_cost = 100 where id = $1', [big]))
}))
await check('nobody writes a bill, its lines, or its discount and VAT by hand (0367)', async () => {
  const id = await rental()
  const bill = await invoiceOf(id)
  assert.equal(bill.status, 'Draft')
  const before = JSON.stringify([bill, (await q('select * from invoice_lines where invoice_id = $1 order by id', [bill.id])).rows])
  for (const role of ['Owner', 'Accounts', 'Manager']) {
    for (const [sql, args] of [
      ["insert into invoices(client_uuid, booking_id, client_id, branch_id, status, created_by) values(gen_random_uuid(), $1, $2, $3, 'Draft', $4)", [id, other, home, ids[role]]],
      ['update invoices set discount_percent = 50 where id = $1', [bill.id]],
      ['update invoices set vat_rate = 0 where id = $1', [bill.id]],
      ["update invoice_lines set rate = 1 where invoice_id = $1", [bill.id]],
      ['delete from invoice_lines where invoice_id = $1', [bill.id]],
    ]) await as(role, () => q(sql, args)).then(() => {}, () => {})
  }
  assert.equal(JSON.stringify([await invoiceOf(id), (await q('select * from invoice_lines where invoice_id = $1 order by id', [bill.id])).rows]), before)
  assert.equal((await q('select id from invoices where booking_id = $1', [id])).rows.length, 1)
  await refused('Accounts', 'gate.invoice.direct_write', "insert into invoices(client_uuid, booking_id, client_id, branch_id, status, created_by) values(gen_random_uuid(), $1, $2, $3, 'Draft', $4)", [id, other, home, ids.Accounts])
})
await check('a case cannot claim a held deposit (0367)', async () => {
  const id = (await one(`insert into cases(client_uuid, case_no, type, title, counterparty_kind, counterparty_name, status, priority, owner_id, created_by)
    values(gen_random_uuid(), 'CASE-2097-1234', 'Damage', 'Scratched lens', 'Client', 'DW', 'Under Review', 'High', $1, $1) returning id`, [owner])).id
  await refused('Owner', 'gate.case.held_amount', 'update cases set deposit_held_amount = 5000 where id = $1', [id])
})

await check('the undo files run, newest first', async () => {
  if (skipped) return
  for (const n of ['0367', '0361', '0360']) await db.exec(readFileSync(join(root, `supabase/rollbacks/${n}_revert.sql`), 'utf8'))
})

await db.close()
console.log(`\n${passed} passed, ${failures.length} failed${skipped ? ` (without ${skipped})` : ''}`)
process.exit(failures.length ? 1 : 0)

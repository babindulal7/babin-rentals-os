#!/usr/bin/env node
/**
 * 0366 (R-1223.6, O-111): a failed equipment check is cleared only by a named action with a reason. Disposable PGlite, never hosted. EXCLUDE_MIGRATION=0366 proves the checks fail without it.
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


const product = (await one("select id from products where tracking_mode::text ilike 'serial%' order by created_at limit 1")).id
let n = 0
const failedUnit = async (fail = 'Sensor has a dead line', problem = 'No Problems') => {
  const unit = (await one(`insert into product_units(client_uuid, product_id, asset_tag, warehouse_id, branch_id)
    select gen_random_uuid(), $1, $2, id, branch_id from warehouses order by created_at limit 1 returning id`, [product, `QC-${++n}`])).id
  const entry = (await one(`insert into cleaning_queue_entries(client_uuid, unit_id, state, requires_clean, requires_reset, reset_completed_at, qc_fail_reason, problem_state, created_by)
    values(gen_random_uuid(), $1, 'Waiting', false, true, now(), $2, $3, $4) returning id`, [unit, fail, problem, owner])).id
  return { unit, entry }
}
const key = async () => (await one('select gen_random_uuid() id')).id
const clear = async (role, unit, reason = 'Tested for an hour, sensor is fine', k) => {
  k ??= await key()
  return as(role, async () => (await one('select clear_failed_equipment_check($1, $2, $3) r', [unit, k, reason])).r)
}
const entryOf = (id) => one('select qc_fail_reason, problem_state::text from cleaning_queue_entries where id = $1', [id])
const audits = async (unit) => (await q("select * from audit_events where table_name = 'product_units' and record_id = $1 and new_values ->> 'cleared_check' = 'true'", [unit])).rows

await check('Owner, Admin and Manager clear it; the failure, the person and the reason stay in the audit log', async () => {
  for (const role of ['Owner', 'Admin', 'Manager']) {
    const { unit, entry } = await failedUnit()
    assert.equal((await clear(role, unit)).cleared, true)
    assert.deepEqual(await entryOf(entry), { qc_fail_reason: null, problem_state: 'No Problems' })
    const [row, ...more] = await audits(unit)
    assert.equal(more.length, 0)
    assert.equal(row.actor_id, ids[role])
    assert.equal(row.reason, 'Tested for an hour, sensor is fine')
    assert.equal(row.old_values.failed_checks[0].qc_fail_reason, 'Sensor has a dead line')
  }
})
await check('every other role is refused and nothing changes', async () => {
  const { unit, entry } = await failedUnit()
  for (const role of ['Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver']) await assert.rejects(clear(role, unit), /gate\.qc\.clear_role/)
  assert.equal((await entryOf(entry)).qc_fail_reason, 'Sensor has a dead line')
  assert.equal((await audits(unit)).length, 0)
})
await check('a short reason is refused', async () => {
  const { unit } = await failedUnit()
  await assert.rejects(clear('Owner', unit, '  fixed   '), /gate\.qc\.clear_reason/)
})
await check('the same request twice is one clearance; a second one finds nothing to clear', async () => {
  const { unit } = await failedUnit(); const k = await key()
  assert.equal((await clear('Manager', unit, undefined, k)).replay, false)
  assert.equal((await clear('Manager', unit, undefined, k)).replay, true)
  assert.equal((await audits(unit)).length, 1)
  await assert.rejects(clear('Manager', unit), /gate\.qc\.clear_none/)
})
await check('an unfinished repair is finished first', async () => {
  const { unit, entry } = await failedUnit()
  await q("insert into damage_findings(client_uuid, unit_id, cleaning_queue_entry_id, source, damage_type, severity, description, created_by) values(gen_random_uuid(), $1, $2, 'Cleaning', 'Scratch', 'Minor', 'Cracked ring', $3)", [unit, entry, owner])
  await assert.rejects(clear('Owner', unit), /gate\.qc\.clear_damage_open/)
  await q('update damage_findings set repaired_at = now() where unit_id = $1', [unit])
  assert.equal((await clear('Owner', unit)).cleared, true)
})
await check('nobody signed in blanks, moves or deletes a failed check directly; recording a failure still works', async () => {
  const { unit, entry } = await failedUnit()
  for (const role of ['Owner', 'Manager', 'Warehouse', 'Technician']) {
    for (const sql of ["update cleaning_queue_entries set qc_fail_reason = null where id = $1", "update cleaning_queue_entries set qc_fail_reason = '  ' where id = $1", 'delete from cleaning_queue_entries where id = $1']) {
      await as(role, () => q(sql, [entry])).catch((e) => assert.match(e.message, /gate\.qc\.clear_direct|permission denied/))
      assert.equal((await entryOf(entry))?.qc_fail_reason, 'Sensor has a dead line', `${role}: ${sql}`)
    }
  }
  // Blanks the app would read as no failure at all (tab, line break, no-break space).
  for (const blank of ['\n', '\t \r\n', '\u00a0\u3000']) {
    await assert.rejects(as('Technician', () => q('update cleaning_queue_entries set qc_fail_reason = $2 where id = $1', [entry, blank])), /gate\.qc\.clear_direct/)
  }
  await as('Warehouse', () => q("update cleaning_queue_entries set qc_fail_reason = 'Dead line and a loose mount' where id = $1", [entry]))
  assert.equal((await entryOf(entry)).qc_fail_reason, 'Dead line and a loose mount')
  await clear('Owner', unit)
  await as('Warehouse', () => q("update cleaning_queue_entries set qc_fail_reason = 'Failed again' where id = $1", [entry]))
  assert.equal((await entryOf(entry)).qc_fail_reason, 'Failed again')
})
await check('a unit can be reserved again after clearance, and not before', async () => {
  const { unit } = await failedUnit()
  const client = (await one("insert into clients(client_uuid, client_code, name, phone, type_parent, created_by) values(gen_random_uuid(), 'C-990109', 'QC', '+9779800099109', 'Individual', $1) returning id", [owner])).id
  const booking = (await one("insert into bookings(client_uuid, booking_no, client_id, branch_id, delivery_type, pickup_at, return_at, created_by, updated_by) values(gen_random_uuid(), '990109', $1, $2, (enum_range(null::delivery_type))[1], now() + interval '3 days', now() + interval '4 days', $3, $3) returning id", [client, home, owner])).id
  await q("select set_config('request.jwt.claim.role','service_role',false), set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false)", [owner])
  const line = (await one("insert into booking_lines(client_uuid, booking_id, line_type, product_id, description, qty, days, rate, created_by) values(gen_random_uuid(), $1, 'Equipment', $2, 'QC test', 1, 1, 1000, $3) returning id", [booking, product, owner])).id
  await db.exec(signOut)
  const hold = () => q("insert into inventory_reservations(client_uuid, booking_id, booking_line_id, asset_id, period, created_by) values(gen_random_uuid(), $1, $2, $3, tstzrange(now() + interval '3 days', now() + interval '4 days'), $4)", [booking, line, unit, owner])
  await assert.rejects(hold(), /unit\.reserve\.qc_defect/)
  await clear('Manager', unit)
  await hold()
})
await check('undo and reapply', async () => {
  await db.exec(readFileSync(join(root, 'supabase/rollbacks/0366_revert.sql'), 'utf8'))
  const { unit } = await failedUnit()
  await assert.rejects(clear('Owner', unit), /does not exist/)
  await db.exec(readFileSync(join(root, 'supabase/migrations/0366_clear_failed_equipment_check.sql'), 'utf8'))
  assert.equal((await clear('Owner', unit)).cleared, true)
})

console.log(`${passed} passed, ${failures.length} failed`)
await db.close()
if (failures.length) process.exit(1)

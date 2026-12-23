#!/usr/bin/env node
/**
 * 20261223150000 (AUD-002, R-1223.1): a booking is cancelled only by the recorded function, floor staff may cancel an
 * approved booking in their own branch, and the audit log names the signed-in person. Disposable PGlite, never hosted.
 * EXCLUDE_MIGRATION=20261223150000 proves the checks fail without it.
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

await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
for (const file of readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
  if (process.env.EXCLUDE_MIGRATION && file.startsWith(process.env.EXCLUDE_MIGRATION)) continue
  await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
}

const owner = (await one("select id from users where primary_role = 'Owner' order by created_at limit 1")).id
const branches = (await q('select id from branches order by created_at limit 2')).rows.map((r) => r.id)
if (branches.length < 2) {
  branches.push((await one(`insert into branches(client_uuid, code, name, created_by) values(gen_random_uuid(), 'BR-AUD-02', 'Second branch', $1) returning id`, [owner])).id)
}
const [home, away] = branches
const ids = { Owner: owner }
for (const role of ['Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver']) {
  ids[role] = (await one(
    `insert into users(id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values(gen_random_uuid(), gen_random_uuid(), $1, $2, $3, '9800000088', $4, $5, true, $6) returning id`,
    [`RC-${role}`, `rc-${role.toLowerCase()}@isolated.test`, `Recorded ${role}`, role, home, owner])).id
}
const client = (await one(`insert into clients(client_uuid, client_code, name, phone, type_parent, created_by) values(gen_random_uuid(), 'C-990001', 'Cancel Client', '+9779800000077', 'Individual', $1) returning id`, [owner])).id

const signOut = "reset role; select set_config('app.current_user_id','',false), set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','',false)"
const as = async (id, action) => {
  await q("select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)", [id])
  await db.exec('set role authenticated')
  try {
    return await action()
  } finally {
    await db.exec(signOut)
  }
}
let n = 0
const booking = async ({ stage = 'Booked', branch = home } = {}) => (await one(
  `insert into bookings(client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
   values(gen_random_uuid(), $1, $2, $3, '2099-12-20T04:00:00Z', '2099-12-26T04:00:00Z', 'Babin Delivery', $4, $5, $5) returning id`,
  [String(9900000 + ++n), client, branch, stage, ids.Manager])).id
const state = (id) => one('select cancelled_at, cancelled_by, cancellation_reason, updated_by, shoot_location from bookings where id = $1', [id])
// Two rows can share a millisecond, and ids are random: the append-only log's own row order breaks the tie.
const logged = async (id) => (await one("select actor_id from audit_events where table_name = 'bookings' and record_id = $1 order by created_at desc, ctid desc limit 1", [id]))?.actor_id
const reason = 'Client called and no longer needs it'
const cancel = (id) => one('select cancel_booking($1::jsonb) as r', [JSON.stringify({ booking_id: id, reason })])
const refusedBy = (code, words) => (error) => error.code === code && words.test(error.message)

for (const role of ['Warehouse', 'Coordinator', 'Manager', 'Owner']) {
  await check(`${role} cannot cancel by editing the row and naming someone else`, async () => {
    const id = await booking()
    await as(ids[role], () => assert.rejects(
      q('update bookings set cancelled_at = now(), cancelled_by = $2, cancellation_reason = $3 where id = $1', [id, owner, reason]),
      refusedBy('42501', /gate\.cancel\.recorded_only/)))
    assert.equal((await state(id)).cancelled_at, null)
  })
}
await check('nobody rewrites who cancelled, why, or takes a cancellation back', async () => {
  const id = await booking()
  await as(ids.Coordinator, () => cancel(id))
  const before = await state(id)
  for (const change of ['cancelled_by = $2', 'cancellation_reason = $2::text', "cancelled_at = null, cancelled_by = nullif($2::text, $2::text)::uuid"]) {
    await as(ids.Manager, () => assert.rejects(q(`update bookings set ${change} where id = $1`, [id, owner]), refusedBy('42501', /gate\.cancel\.recorded_only/)))
  }
  assert.deepEqual(await state(id), before)
})
for (const role of ['Warehouse', 'Technician']) {
  await check(`${role} cancels an approved booking of their branch, recorded under their own name`, async () => {
    const id = await booking()
    await as(ids[role], () => cancel(id))
    const row = await state(id)
    assert.ok(row.cancelled_at)
    assert.equal(row.cancelled_by, ids[role])
    assert.equal(row.updated_by, ids[role])
    const actors = (await q("select distinct actor_id from audit_events where record_id = $1 and new_values ->> 'cancelled_at' is not null", [id])).rows.map((r) => r.actor_id)
    assert.deepEqual(actors, [ids[role]], 'every log row of the cancellation names the person who did it')
  })
  for (const stage of ['Quote', 'Packed']) {
    await check(`${role} cannot cancel at ${stage}`, async () => {
      const id = await booking({ stage })
      await as(ids[role], () => assert.rejects(cancel(id), refusedBy('42501', /gate\.cancel\.stage_too_late/)))
      assert.equal((await state(id)).cancelled_at, null)
    })
  }
  await check(`${role} cannot cancel in another branch, and learns nothing about it`, async () => {
    const said = []
    for (const id of [await booking({ branch: away }), crypto.randomUUID()]) {
      await as(ids[role], () => cancel(id)).catch((error) => said.push(`${error.code} ${error.message}`))
    }
    assert.equal(said.length, 2)
    assert.equal(said[0], said[1])
  })
}
for (const role of ['Accounts', 'Driver']) {
  await check(`${role} still cannot cancel`, async () => {
    const id = await booking()
    await as(ids[role], () => assert.rejects(cancel(id), refusedBy('42501', /may not cancel/)))
  })
}
await check('the Owner can switch cancelling off for floor staff', async () => {
  await as(owner, () => q('select set_permission_switch($1::jsonb)', [JSON.stringify({ action_key: 'booking.cancel', target_role: 'Warehouse', is_off: true, client_uuid: crypto.randomUUID() })]))
  const id = await booking()
  await as(ids.Warehouse, () => assert.rejects(cancel(id), refusedBy('42501', /switched off/)))
  assert.equal((await state(id)).cancelled_at, null)
})
await check('the log names the person who edited, not the previous editor or a claimed one', async () => {
  const id = await booking()
  await as(ids.Coordinator, () => q("update bookings set shoot_location = 'Patan' where id = $1", [id]))
  assert.equal((await state(id)).shoot_location, 'Patan')
  assert.equal(await logged(id), ids.Coordinator)
  await as(ids.Coordinator, () => q("update bookings set shoot_location = 'Bhaktapur', updated_by = $2 where id = $1", [id, owner]))
  assert.equal(await logged(id), ids.Coordinator)
})
await check('work with no signed-in person keeps the name on the row', async () => {
  const id = await booking()
  await q("update bookings set shoot_location = 'Kirtipur', updated_by = $2 where id = $1", [id, ids.Accounts])
  assert.equal(await logged(id), ids.Accounts)
})
await check('a signed-in portal visitor with no staff record does not break the log', async () => {
  const id = await booking()
  await q("select set_config('app.current_user_id',$1,false)", [crypto.randomUUID()])
  try {
    await q("update bookings set shoot_location = 'Pokhara' where id = $1", [id])
  } finally {
    await db.exec(signOut)
  }
  assert.equal(await logged(id), ids.Manager)
})

console.log(`\n${passed} passed, ${failures.length} failed`)
await db.close()
process.exit(failures.length ? 1 : 0)

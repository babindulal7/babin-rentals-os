#!/usr/bin/env node
/**
 * R-1222.18 permission switches (0355) on disposable PGlite, never hosted Supabase.
 * A switch must refuse the action for the switched role or person, and never anyone else.
 * Hosted JWT/PostgREST verification is STILL REQUIRED before production.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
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
const denied = async (sql, args = []) => {
  await assert.rejects(q(sql, args), error => error.code === '42501', 'expected permission denial (42501)')
}
try {
  await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
  for (const file of readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
  }


  const owner = (await one("select id from public.users where primary_role = 'Owner' order by created_at limit 1")).id
  const branch = (await one('select id from public.branches order by created_at limit 1')).id
  const ids = { Owner: owner }
  for (const role of ['Admin', 'Manager', 'Coordinator', 'Client']) {
    ids[role] = (await one(
      `insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by)
       values(gen_random_uuid(),gen_random_uuid(),$1,$2,$3,'9800000099',$4,$5,true,$6) returning id`,
      [`PS-${role}`, `ps-${role.toLowerCase()}@isolated.test`, `Switch ${role}`, role, branch, owner])).id
  }
  const asActor = async (id, action) => {
    await db.exec('reset role')
    await q(
      "select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)",
      [id],
    )
    await db.exec('set role authenticated')
    try {
      return await action()
    } finally {
      try {
        await db.exec("reset role; select set_config('app.current_user_id','',false),set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','',false)")
      } catch {
        await db.exec('rollback')
        await db.exec("reset role; select set_config('app.current_user_id','',false),set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','',false)")
      }
    }
  }


  const uuid = async () => (await one('select gen_random_uuid() as id')).id
  const setSwitch = async (actor, payload) => {
    const body = { client_uuid: await uuid(), is_off: true, ...payload }
    return asActor(actor, () => q('select public.set_permission_switch($1::jsonb)', [JSON.stringify(body)]))
  }
  const off = (actor, action) => asActor(actor, async () =>
    (await one('select public.is_action_switched_off($1) as off', [action])).off)
  // The guard runs as a trigger, so drive the real table with the actor identity and table rights.
  let n = 0
  const addClient = async actor => {
    const code = (await one("select next_document_number('client') as code")).code
    await q("select set_config('app.current_user_id',$1,false)", [actor])
    try {
      return (await one(
        `insert into public.clients(client_uuid,client_code,name,phone,created_by)
         values(gen_random_uuid(),$1,'Switch test',$2,$3) returning id`, [code, `+97797000${String(++n).padStart(5, '0')}`, owner])).id
    } finally {
      await q("select set_config('app.current_user_id','',false)")
    }
  }
  const refused = action => assert.rejects(action, e => e.code === '42501', 'expected 42501')

  await check('only the Owner can change a switch', async () => {
    for (const role of ['Admin', 'Manager', 'Coordinator']) {
      await refused(setSwitch(ids[role], { action_key: 'client.write', target_role: 'Coordinator' }))
    }
  })
  await check('the Owner and client logins cannot be switched', async () => {
    await assert.rejects(setSwitch(owner, { action_key: 'client.write', target_role: 'Owner' }))
    await assert.rejects(setSwitch(owner, { action_key: 'client.write', target_user_id: owner }))
    await assert.rejects(setSwitch(owner, { action_key: 'client.write', target_role: 'Client' }))
  })
  await check('no switch: the action works', async () => { await addClient(ids.Coordinator) })
  const existing = await addClient(owner)
  await check('a role switch refuses that role only', async () => {
    await setSwitch(owner, { action_key: 'client.write', target_role: 'Coordinator' })
    await refused(addClient(ids.Coordinator))
    await addClient(ids.Manager)
    await addClient(owner)
    assert.equal(await off(ids.Coordinator, 'client.write'), true)
    assert.equal(await off(ids.Coordinator, 'payment.record'), false)
  })
  await check('edits are refused too, and unrelated columns are not', async () => {
    await q("select set_config('app.current_user_id',$1,false)", [ids.Coordinator])
    try {
      await refused(q("update public.clients set name='Renamed' where id=$1", [existing]))
      await q('update public.clients set reminders_paused=false where id=$1', [existing])
    } finally {
      await q("select set_config('app.current_user_id','',false)")
    }
  })
  await check('switching back on restores access', async () => {
    await setSwitch(owner, { action_key: 'client.write', target_role: 'Coordinator', is_off: false })
    await addClient(ids.Coordinator)
  })
  await check('a person switch refuses only that person', async () => {
    await setSwitch(owner, { action_key: 'client.write', target_user_id: ids.Manager })
    await refused(addClient(ids.Manager))
    await addClient(ids.Coordinator)
  })
  await check('a replay is a no-op and a reused uuid with another payload is refused', async () => {
    const same = { client_uuid: await uuid(), action_key: 'booking.create', target_role: 'Admin' }
    await setSwitch(owner, same)
    await setSwitch(owner, same)
    await assert.rejects(setSwitch(owner, { ...same, is_off: false }), e => e.code === '23505')
    assert.equal((await one('select count(*)::int as n from permission_switch_history where client_uuid=$1', [same.client_uuid])).n, 1)
  })
  await check('the booking guard refuses create and cancel', async () => {
    const insert = async actor => {
      const number = (await one("select next_document_number('booking') as no")).no
      await q("select set_config('app.current_user_id',$1,false)", [actor])
      try {
        return (await one(
          `insert into public.bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by)
           values(gen_random_uuid(),$1,$2,$3,'2099-12-20T04:00:00Z','2099-12-26T04:00:00Z','Babin Delivery','Booked',$4,$4) returning id`,
          [number, existing, branch, owner])).id
      } finally {
        await q("select set_config('app.current_user_id','',false)")
      }
    }
    await refused(insert(ids.Admin))
    const booking = await insert(ids.Coordinator)
    await setSwitch(owner, { action_key: 'booking.cancel', target_role: 'Coordinator' })
    await q("select set_config('app.current_user_id',$1,false)", [ids.Coordinator])
    try {
      await refused(q('update public.bookings set cancelled_at=now(), cancelled_by=$2, cancellation_reason=$3 where id=$1', [booking, ids.Coordinator, 'test']))
    } finally {
      await q("select set_config('app.current_user_id','',false)")
    }
  })
  await check('nobody but the Owner reads the history', async () => {
    const seen = await asActor(ids.Manager, async () => (await one('select count(*)::int as n from permission_switch_history')).n)
    assert.equal(seen, 0)
  })
  await check('staff cannot write the tables directly', async () => {
    await refused(asActor(ids.Manager, () => q('update public.permission_switches set is_off=false')))
  })
  await check('switched off equipment and client edits cover every field a person can change', async () => {
    const boss = ids.Manager
    const table = (await one("select confrelid::regclass::text t from pg_constraint where conrelid = 'public.products'::regclass and contype = 'f' and pg_get_constraintdef(oid) like 'FOREIGN KEY (category_id)%'")).t
    const cat = (await one(`select id from ${table} limit 1`))?.id
      ?? (await one(`insert into ${table}(client_uuid,name,created_by) values(gen_random_uuid(),'Switch cat',$1) returning id`, [owner])).id
    const product = (await one(`insert into public.products(client_uuid,asset_code,name,brand,category_id,daily_rate,tracking_mode,total_quantity,created_by)
      values(gen_random_uuid(),'EQ888888','Hole cam','Arri',$1,1000,'Quantity',5,$2) returning id`, [cat, owner])).id
    const client = await addClient(owner)
    await setSwitch(owner, { action_key: 'equipment.write', target_user_id: boss })
    await setSwitch(owner, { action_key: 'client.write', target_user_id: boss })
    await setSwitch(owner, { action_key: 'booking.discount', target_user_id: boss })
    const as = async (sql, args) => {
      await q("select set_config('app.current_user_id',$1,false)", [boss])
      try { return await q(sql, args) } finally { await q("select set_config('app.current_user_id','',false)") }
    }
    await refused(as('update public.products set unit_sale_price = 1 where id = $1', [product]))
    await refused(as("update public.products set description = 'x' where id = $1", [product]))
    await refused(as('update public.products set is_active = false where id = $1', [product]))
    await refused(as('update public.clients set approved_credit_limit = 999999 where id = $1', [client]))
    await refused(as("insert into public.client_contacts(client_uuid,client_id,full_name,created_by) values(gen_random_uuid(),$1,'x',$2)", [client, owner]))
    // Stock that moves by itself (handover, return) is not an edit.
    await as('update public.products set total_quantity = 4 where id = $1', [product])
    await as('update public.clients set updated_at = now() where id = $1', [client])
  })

  await check('a line discount or a lower rate is refused when discounts are switched off', async () => {
    const boss = ids.Manager // discounts already off from the test above
    const product = (await one("select id from public.products where asset_code = 'EQ888888'")).id
    const client = await addClient(owner)
    await q("select set_config('app.current_user_id',$1,false)", [owner])
    const booking = (await one('select create_booking($1::jsonb) r', [JSON.stringify({
      client_uuid: await uuid(), created_by: owner, branch_id: branch, client_id: client,
      pickup_at: '2099-05-10T04:00:00Z', return_at: '2099-05-12T04:00:00Z', delivery_type: 'Babin Delivery', deposit_required: 0,
      lines: [{ client_uuid: await uuid(), product_id: product, description: 'Cam', qty: 1, days: 2 }],
    })])).r.booking_id
    const as = async sql => {
      await q("select set_config('app.current_user_id',$1,false)", [boss])
      try { return await q(sql, [booking]) } finally { await q("select set_config('app.current_user_id','',false)") }
    }
    await refused(as('update public.booking_lines set rate = 0 where booking_id = $1'))
    await refused(as('update public.booking_lines set discount_amount = 100 where booking_id = $1'))
    await as('update public.booking_lines set days = 3 where booking_id = $1')
    await q("select set_config('app.current_user_id','',false)")
  })
} finally {
  await db.close()
}
console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)

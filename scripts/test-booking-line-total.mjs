#!/usr/bin/env node
/**
 * 0356: booking line amounts follow edits and extensions. Disposable PGlite, never hosted Supabase.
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
  for (const role of ['Coordinator', 'Warehouse']) {
    ids[role] = (await one(
      `insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by)
       values(gen_random_uuid(),gen_random_uuid(),$1,$2,$3,'9800000099',$4,$5,true,$6) returning id`,
      [`LT-${role}`, `lt-${role.toLowerCase()}@isolated.test`, `Line ${role}`, role, branch, owner])).id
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

  const product = (await one('select id from public.products limit 1'))?.id ?? (await one(
    `insert into public.products(client_uuid,asset_code,name,brand,category_id,daily_rate,tracking_mode,total_quantity,created_by)
     select gen_random_uuid(),'EQ999999','Cam','Arri',id,1000,'Quantity',5,$1 from public.categories limit 1 returning id`, [owner])).id
  await q('update public.products set daily_rate = 1000 where id = $1', [product])
  const client = (await one(
    `insert into public.clients(client_uuid,client_code,name,phone,created_by)
     values(gen_random_uuid(),next_document_number('client'),'Line test','+9779700000001',$1) returning id`, [owner])).id
  const booking = await asActor(ids.Coordinator, async () => (await one('select create_booking($1::jsonb) r', [JSON.stringify({
    client_uuid: await uuid(), created_by: ids.Coordinator, branch_id: branch, client_id: client,
    pickup_at: '2099-01-10T04:00:00Z', return_at: '2099-01-12T04:00:00Z', delivery_type: 'Babin Delivery',
    deposit_required: 0, lines: [{ client_uuid: await uuid(), product_id: product, description: 'Cam', qty: 1, days: 2 }],
  })])).r.booking_id)
  const line = () => one('select id, qty, days, rate::float8 rate, line_total::float8 total, price_breakdown from public.booking_lines where booking_id = $1 and voided_at is null', [booking])
  const { id } = await line()
  const set = sql => q(`update public.booking_lines set ${sql} where id = $1`, [id])

  await check('a new booking starts at 1 x 2 days x 1000', async () => assert.equal((await line()).total, 2000))
  await check('changing quantity and days reprices the line', async () => {
    await set('qty = 3, days = 10')
    assert.equal((await line()).total, 30000)
  })
  await check('changing the rate reprices the line, including to zero', async () => {
    await set('rate = 0')
    assert.equal((await line()).total, 0)
    await set('rate = 500')
    assert.equal((await line()).total, 15000)
  })
  await check('a stated amount is kept', async () => {
    await set('days = 4, line_total = 5000')
    assert.equal((await line()).total, 5000)
  })
  await check('a note change leaves the amount alone', async () => {
    await set("line_note = 'x'")
    assert.equal((await line()).total, 5000)
  })
  await check('a priced-structure line scales with quantity and reprices when days change', async () => {
    await set(`qty = 1, days = 4, line_total = 1800, price_breakdown = '{"structure":"s"}'`)
    await set('qty = 2')
    assert.deepEqual([(await line()).total, (await line()).price_breakdown], [3600, { structure: 's' }])
    await set('days = 5')
    assert.deepEqual([(await line()).total, (await line()).price_breakdown], [5000, null])
  })
  await check('the confirmed-booking edit and its draft invoice agree', async () => {
    await set('qty = 1, days = 2, rate = 1000')
    await asActor(ids.Coordinator, () => q(
      `insert into booking_stage_transitions(client_uuid,booking_id,branch_id,from_stage,to_stage,actor_id,actor_role,source)
       values(gen_random_uuid(),$1,$2,'Quote','Booked',$3,'Coordinator','test')`, [booking, branch, ids.Coordinator]))
    await asActor(ids.Coordinator, async () => {
      const read = (await one('select read_booking_for_change($1) r', [booking])).r
      const lines = read.lines.map(l => ({ ...l, qty: 3, days: 10 }))
      await q('select change_booking($1::uuid,$2,$3::uuid,$4::jsonb)',
        [booking, read.revision, await uuid(), JSON.stringify({ values: {}, lines, crew: read.crew || [] })])
    })
    assert.equal((await line()).total, 30000)
    const invoiced = await one(
      `select sum(il.line_total)::float8 total from public.invoice_lines il join public.invoices i on i.id = il.invoice_id
        where i.booking_id = $1 and i.status = 'Draft' and il.line_kind::text not ilike '%crew%' and il.line_kind::text not ilike '%transport%'`, [booking])
    assert.equal(invoiced.total, 30000)
  })
} finally {
  await db.close()
}
console.log(`\n${passed} passed, ${failures.length} failed`)
process.exit(failures.length ? 1 : 0)

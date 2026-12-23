#!/usr/bin/env node
/**
 * 0357: a confirmed booking takes more gear only through Edit booking, which checks stock. Disposable PGlite, never hosted Supabase.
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
  const table = (await one("select confrelid::regclass::text t from pg_constraint where conrelid='public.products'::regclass and contype='f' and pg_get_constraintdef(oid) like 'FOREIGN KEY (category_id)%'")).t
  const category = (await one(`select id from ${table} limit 1`))?.id ?? (await one(`insert into ${table}(client_uuid,name,created_by) values(gen_random_uuid(),'Cat',$1) returning id`, [owner])).id
  let n = 0
  const newProduct = async () => (await one(`insert into public.products(client_uuid,asset_code,name,brand,category_id,daily_rate,tracking_mode,total_quantity,created_by)
    values(gen_random_uuid(),$3,'Cam','Arri',$1,1000,'Quantity',1,$2) returning id`, [category, owner, `EQ7700${++n}0`])).id
  const client = (await one(`insert into public.clients(client_uuid,client_code,name,phone,created_by)
    values(gen_random_uuid(),next_document_number('client'),'Clash test','+9779700000002',$1) returning id`, [owner])).id
  const book = async (product, from, to, qty = 1) => asActor(owner, async () => (await one('select create_booking($1::jsonb) r', [JSON.stringify({
    client_uuid: await uuid(), created_by: owner, branch_id: branch, client_id: client,
    pickup_at: `2099-03-${from}T04:00:00Z`, return_at: `2099-03-${to}T04:00:00Z`, delivery_type: 'Babin Delivery',
    deposit_required: 0, lines: [{ client_uuid: await uuid(), product_id: product, description: 'Cam', qty, days: 2 }],
  })])).r.booking_id)
  const ptype = (await one("select format_type(atttypid,atttypmod) t from pg_attribute where attrelid='public.bookings'::regclass and attname='project_type'")).t
  const pval = (await one(`select enumlabel v from pg_enum where enumtypid = $1::regtype limit 1`, [ptype]).catch(() => null))?.v ?? 'Short Film'
  const confirm = async id => (await q('update public.bookings set project_type=$2 where id=$1', [id, pval]), asActor(owner, async () => q('select confirm_booking_atomic($1,$2,$3,now(),null)', [id, owner, await uuid()])))
  const stage = async id => (await one('select stage from public.bookings where id=$1', [id])).stage
  const held = async product => (await one('select coalesce(sum(qty),0)::int n from public.inventory_reservations where product_id=$1 and released_at is null', [product])).n

  const product1 = await newProduct(), spare = await newProduct()
  const a = await book(product1, '10', '12'); await confirm(a)
  const quote = await book(spare, '20', '22')
  const line = id => one('select qty, product_id from public.booking_lines where booking_id=$1 and voided_at is null', [id])
  const heldBy = async id => (await one('select coalesce(sum(qty),0)::int n from public.inventory_reservations where booking_id=$1 and released_at is null', [id])).n
  const refused = action => assert.rejects(action, error => /change equipment or quantity from Edit booking/.test(error.message))
  const insert = async (booking, type, product) => q(`insert into public.booking_lines(client_uuid,booking_id,line_type,product_id,description,qty,days,rate,line_total,created_by)
    values($1,$2,$3,$4,'Cam',1,2,1000,2000,$5)`, [await uuid(), booking, type, product, owner])

  for (const role of ['Owner', 'Coordinator']) {
    await check(`${role} cannot raise a confirmed quantity directly`, async () => {
      await refused(asActor(ids[role], () => q('update public.booking_lines set qty=3 where booking_id=$1', [a])))
      assert.equal((await line(a)).qty, 1)
    })
  }
  await check('the gear on a confirmed line cannot be swapped directly', async () => {
    await refused(asActor(ids.Owner, () => q('update public.booking_lines set product_id=$2 where booking_id=$1', [a, spare])))
  })
  await check('gear cannot be added to a confirmed booking directly', async () => {
    await refused(asActor(ids.Owner, () => insert(a, 'Equipment', spare)))
  })
  await check('an unconfirmed quote can still be changed', async () => {
    await asActor(ids.Owner, () => q('update public.booking_lines set qty=2 where booking_id=$1', [quote]))
    assert.equal((await line(quote)).qty, 2)
  })
  await check('Edit booking still changes a confirmed booking within stock, and refuses beyond it', async () => {
    await q('update public.products set total_quantity=2 where id=$1', [product1])
    const edit = qty => asActor(ids.Owner, async () => {
      const snap = (await one('select read_booking_for_change($1) r', [a])).r
      await q('select change_booking($1,$2,$3,$4::jsonb)', [a, snap.revision, await uuid(), JSON.stringify({ values: {}, lines: snap.lines.map(l => ({ ...l, qty })), crew: snap.crew ?? [], transport: snap.transport ?? {}, discount_percent: null })])
    })
    await edit(2)
    assert.equal(await heldBy(a), 2)
    await assert.rejects(edit(3), /Reservation rejected/)
  })
  await check('a sub-rental line can still be added', async () => {
    await asActor(ids.Owner, async () => q(`insert into public.booking_lines(client_uuid,booking_id,line_type,description,qty,days,rate,line_total,supplier_cost,subrental_return_by,created_by)
      values($1,$2,'Sub-rental','Hired in',1,2,1000,2000,500,'2099-03-13',$3)`, [await uuid(), a, owner]))
  })
} catch (error) {
  failures.push('setup'); console.error(`SETUP ${error.message}`)
}
console.log(`${passed} passed, ${failures.length} failed`)
await db.close()
process.exit(failures.length ? 1 : 0)

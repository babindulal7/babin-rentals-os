#!/usr/bin/env node
/**
 * 0275 regression: a signed-in caller with no staff row is refused by the
 * role guards that used to evaluate to NULL. Isolated PGlite; does NOT prove
 * hosted JWT/PostgREST.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
await db.exec('alter table storage.buckets add column public boolean default true')
for (const f of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
}

const owner = (await db.query("select id from users where primary_role = 'Owner' and is_active limit 1")).rows[0]?.id
const client = (await db.query('select id from clients order by id limit 1')).rows[0]?.id
assert.ok(owner && client, 'seed has an active Owner and a client')
const stranger = (await db.query('select gen_random_uuid() id')).rows[0].id
const anyId = (await db.query('select gen_random_uuid() id')).rows[0].id

async function as(sub) {
  await db.exec('reset role')
  await db.query(
    "select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)",
    [sub],
  )
  await db.exec('set role authenticated')
}

const cases = [
  ['revoke_calendar_feed_token', 'select public.revoke_calendar_feed_token($1::uuid)', [owner]],
  ['create_calendar_feed_token', 'select public.create_calendar_feed_token()', []],
  ['set_client_map_pin', 'select public.set_client_map_pin($1::uuid, 27.7, 85.3)', [client]],
  ['create_rider_link', "select public.create_rider_link($1::uuid, $2::uuid, 'Rider Name', '9800000000')", [anyId, anyId]],
  ['revoke_rider_link', 'select public.revoke_rider_link($1::uuid)', [anyId]],
  ['set_delivery_route_position', 'select public.set_delivery_route_position($1::uuid, 1)', [anyId]],
  ['delivery_create_job', "select public.delivery_create_job($1::uuid, 'Outbound', now() + interval '1 day', $2::uuid)", [anyId, anyId]],
  ['delivery_assign_driver', 'select public.delivery_assign_driver($1::uuid, null, $2::uuid)', [anyId, anyId]],
]

let pass = 0
await as(stranger)
for (const [name, sql, args] of cases) {
  await assert.rejects(db.query(sql, args), e => e?.code === '42501', `${name}: non-staff caller must get 42501`)
  console.log(`PASS ${name}: non-staff caller refused (42501)`)
  pass++
}

// Positive control: the Owner still passes the guard (the call reaches its own logic).
await as(owner)
const r = await db.query('select public.revoke_calendar_feed_token($1::uuid) as res', [owner])
assert.ok(r.rows.length === 1, 'Owner passes the revoke_calendar_feed_token guard')
console.log('PASS Owner still passes revoke_calendar_feed_token guard')
pass++

await db.exec('reset role')
console.log(`test:null-role-guards ${pass}/${cases.length + 1} PASS`)

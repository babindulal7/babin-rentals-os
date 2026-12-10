#!/usr/bin/env node
/**
 * 0274 regression: sync_external_holds guard. Isolated PGlite; does NOT prove
 * hosted JWT/PostgREST. Runs the full migration chain, then probes:
 *   - anon (no auth.uid())                 -> refused (privilege or guard)
 *   - authenticated with no users row      -> refused by the guard (was a NULL bypass)
 *   - authenticated, no uid, not service   -> refused by the guard (was a NULL bypass)
 *   - service_role claim, no uid           -> allowed (trusted bridge)
 *   - Coordinator                          -> allowed (unchanged behaviour)
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
await db.exec('alter table storage.buckets add column public boolean default true')
for (const file of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync('supabase/migrations/' + file, 'utf8'))
}

const coordinator = (await db.query(
  "select id from users where primary_role = 'Coordinator' and is_active limit 1",
)).rows[0]?.id
const product = (await db.query('select id from products order by id limit 1')).rows[0]?.id
assert.ok(coordinator && product, 'seed contains an active Coordinator and a product')
const stranger = (await db.query('select gen_random_uuid() id')).rows[0].id

let n = 0
const payload = () => JSON.stringify([{
  booqable_order_id: `BQ-SEC-${++n}`,
  booqable_order_number: `SEC${n}`,
  product_id: product,
  qty: 1,
  start_date: '2101-01-10T04:00:00Z',
  end_date: '2101-01-12T04:00:00Z',
  status: 'active',
}])

async function session({ role, sub = '', claimRole = '' }) {
  await db.exec(`reset role; select set_config('app.current_user_id','',false),
    set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','',false)`)
  await db.query(
    "select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role',$2,false)",
    [sub, claimRole],
  )
  await db.exec(`set role ${role}`)
}
const call = () => db.query('select public.sync_external_holds($1::jsonb) as res', [payload()])
async function refused(label, re) {
  await assert.rejects(call(), e => re.test(String(e?.message)), label)
  console.log('PASS ' + label)
}

await session({ role: 'anon', claimRole: 'anon' })
await refused('anon cannot execute sync_external_holds', /permission denied/i)

await session({ role: 'authenticated', sub: stranger, claimRole: 'authenticated' })
await refused('signed-in caller with no staff row is refused', /Unauthorized to sync external holds/)

await session({ role: 'authenticated', claimRole: 'authenticated' })
await refused('caller with no identity and no service claim is refused', /Unauthorized to sync external holds/)

await session({ role: 'authenticated', claimRole: 'service_role' })
assert.equal((await call()).rows[0].res, 1, 'service_role bridge can sync')
console.log('PASS service_role claim with no uid can sync')

await session({ role: 'authenticated', sub: coordinator, claimRole: 'authenticated' })
assert.equal((await call()).rows[0].res, 1, 'Coordinator can sync')
console.log('PASS Coordinator can still sync')

await db.exec('reset role')
console.log('test:external-holds-auth 5/5 PASS')

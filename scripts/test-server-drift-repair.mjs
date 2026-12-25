#!/usr/bin/env node
/**
 * 0358: a server carrying the old leftovers of live or staging ends up the same as the build the gates test.
 * Both servers' real differences are fixtures. Disposable PGlite, never hosted Supabase.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = path => readFileSync(join(root, path), 'utf8')
const extensions = { pgcrypto, btree_gist }
const REPAIR = '0358_server_drift_reconciliation.sql'
const files = readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql')).sort()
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

/** Everything that decides what a session may do or what a call does. Comments and spacing do not count. */
const STRUCTURE = `
  select 'function ' || p.oid::regprocedure::text || ' ' || pg_get_function_arguments(p.oid) as item,
         md5(lower(regexp_replace(regexp_replace(pg_get_functiondef(p.oid), '--[^\\n]*', '', 'g'), '\\s+', '', 'g'))) as is
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select 'execute ' || p.oid::regprocedure::text,
         concat_ws(',', case when has_function_privilege('anon', p.oid, 'execute') then 'anon' end,
                        case when has_function_privilege('authenticated', p.oid, 'execute') then 'authenticated' end)
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select 'policy ' || tablename || ' ' || policyname, concat_ws('|', permissive, roles::text, cmd, qual, with_check)
    from pg_policies where schemaname = 'public'
  union all select 'trigger ' || t.tgrelid::regclass::text || ' ' || t.tgname, pg_get_triggerdef(t.oid) || t.tgenabled::text
    from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
  union all select 'view ' || c.relname, pg_get_viewdef(c.oid) || coalesce(c.reloptions::text, '')
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
  union all select 'grant ' || c.relname || ' ' || r.role, (select string_agg(priv, ',') from unnest(array['select', 'insert', 'update', 'delete', 'truncate']) priv
           where has_table_privilege(r.role, c.oid, priv))
    from pg_class c, (values ('anon'), ('authenticated')) r(role) where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
  union all select 'constraint ' || conrelid::regclass::text || ' ' || conname, pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
  union all select 'column ' || c.relname || '.' || a.attname, format_type(a.atttypid, a.atttypmod) || a.attnotnull
    from pg_attribute a join pg_class c on c.oid = a.attrelid where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped`
const structure = async db => new Map((await db.query(STRUCTURE)).rows.map(r => [r.item, r.is]))
const differences = (tested, server) => [
  ...[...tested].filter(([k, v]) => server.get(k) !== v).map(([k]) => (server.has(k) ? `differs: ${k}` : `missing: ${k}`)),
  ...[...server.keys()].filter(k => !tested.has(k)).map(k => `extra: ${k}`),
].sort()

const asRole = async (db, id, sql, args = []) => {
  await db.query("select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)", [id])
  await db.exec('set role authenticated')
  try {
    return (await db.query(sql, args)).rows
  } finally {
    await db.exec("reset role; select set_config('app.current_user_id','',false),set_config('request.jwt.claim.sub','',false),set_config('request.jwt.claim.role','',false)")
  }
}
const refund = `select public.record_online_payment_refund(p_intent_id => gen_random_uuid(), p_refund_type => 'wallet_refund', p_refund_ref => 'R-1', p_reason => 'Client paid twice by mistake')`
const signIn = `select public.record_sign_in_event(p_device_hash => 'device-1', p_user_agent => 'test', p_ip_address => null, p_kind => 'sign-in', p_metadata => '{}'::jsonb) as r`

const base = await PGlite.create({ extensions })
await base.exec(read('supabase/pglite-prelude.sql'))
for (const file of files.slice(0, files.indexOf(REPAIR))) await base.exec(read(`supabase/migrations/${file}`))
const image = await base.dumpDataDir('none')
await base.close()

/** A server: the build before 0358, plus that server's leftovers, then 0358 and everything after it. */
const server = async fixture => {
  const db = await PGlite.create({ extensions, loadDataDir: image })
  if (fixture) await db.exec(read(`scripts/fixtures/${fixture}`))
  return db
}
const upgrade = async db => {
  for (const file of files.slice(files.indexOf(REPAIR))) await db.exec(read(`supabase/migrations/${file}`))
}

const clean = await server()
const before = await structure(clean)
await upgrade(clean)
const tested = await structure(clean)
const owner = (await clean.query("select id from public.users where primary_role = 'Owner' order by created_at limit 1")).rows[0].id

const repairOnly = await server()
await repairOnly.exec(read(`supabase/migrations/${REPAIR}`))
await check('on a database built from this folder only the unused trigger function goes', async () => {
  assert.deepEqual(differences(before, await structure(repairOnly)), [
    'missing: execute write_reservations_on_stage_transition()',
    'missing: function write_reservations_on_stage_transition() ',
  ])
})
await repairOnly.exec(read(`supabase/migrations/${REPAIR}`))
await check('running it twice changes nothing more', async () => {
  assert.equal(differences(before, await structure(repairOnly)).length, 2)
})

const live = await server('live-drift-20261223.sql')
await check('live before: an online refund cannot be recorded by anyone', async () => {
  await assert.rejects(asRole(live, owner, refund), /not unique/)
})
await check('live before: a booking update still runs the old second gate', async () => {
  const { prosrc } = (await live.query("select prosrc from pg_proc where proname = 'validate_booking_gates'")).rows[0]
  assert.match(prosrc, /unsettled security deposit/i)
})
await upgrade(live)
await check('live after: the refund reaches the tested function', async () => {
  await assert.rejects(asRole(live, owner, refund), error => !/not unique/.test(error.message) && /intent/i.test(error.message))
})
await check('live after: nothing differs from the tested build', async () => {
  assert.deepEqual(differences(tested, await structure(live)), [])
})
await check('live after: both booking line money rules are in force for existing rows', async () => {
  assert.equal((await live.query("select count(*)::int n from pg_constraint where conname in ('booking_lines_discount_within_line', 'booking_lines_money_non_negative') and convalidated")).rows[0].n, 2)
})

const staging = await server('staging-drift-20261223.sql')
await check('staging before: the app cannot record a sign-in', async () => {
  await assert.rejects(asRole(staging, owner, signIn), /does not exist/)
})
await upgrade(staging)
await check('staging after: a sign-in is recorded', async () => {
  await asRole(staging, owner, signIn)
  assert.ok((await staging.query('select count(*)::int n from public.sign_in_events where user_id = $1', [owner])).rows[0].n >= 1)
})
await check('staging after: only the kept columns and the closed table differ from the tested build', async () => {
  const left = differences(tested, await structure(staging)).filter(x => !/^extra: column (payment_intents|products|online_booking_away_mode)\./.test(x))
  assert.deepEqual(left.filter(x => !/online_booking_away_mode/.test(x)), [])
  for (const role of ['anon', 'authenticated']) {
    assert.equal((await structure(staging)).get(`grant online_booking_away_mode ${role}`), null, `${role} can still reach the unused table`)
  }
  assert.equal((await staging.query('select count(*)::int n from public.online_booking_away_mode')).rows[0].n, 1, 'its row is kept')
})

for (const db of [clean, repairOnly, live, staging]) await db.close()
console.log(`${passed} passed, ${failures.length} failed`)
if (failures.length) process.exit(1)

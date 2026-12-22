#!/usr/bin/env node
// Booqable adoption spec G1 (0158/0297): settings live in the database. Proves Owner/Admin write through
// set_setting(), money keys hidden from Warehouse (Law 6), per-location override limited to
// operationalDayStart, history append-only, nothing deleted, retries idempotent.
// EXCLUDE_MIGRATION=0158 proves the checks fail without the migration.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIG = join(HERE, '..', 'supabase', 'migrations')
const skip = process.env.EXCLUDE_MIGRATION
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(HERE, '..', 'supabase', 'pglite-prelude.sql'), 'utf8'))
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) {
  if (skip && skip.split(',').some((x) => f.startsWith(x))) continue
  await db.exec(readFileSync(join(MIG, f), 'utf8'))
}
let failed = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failed++ }
const branchId = (await db.query(`select id from branches order by created_at limit 1`)).rows[0].id
const ids = {
  Owner: '00000000-0000-0000-0000-000000000201',
  Admin: '00000000-0000-0000-0000-000000000204',
  Manager: '00000000-0000-0000-0000-000000000202',
  Warehouse: '00000000-0000-0000-0000-000000000203',
}
for (const [role, id] of Object.entries(ids)) {
  await db.query(`insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
    values ($1, gen_random_uuid(), $2, $3, $4, '+977-9800000000', $5, $6, true, $1) on conflict (id) do update set primary_role = $5`,
    [id, `EMP-S-${role}`, `${role.toLowerCase()}-s@babinrentals.com`, role, role, branchId])
}
const as = async (role) => { await db.exec(`reset role; select set_config('app.current_user_id', '${ids[role]}', false); set role authenticated;`) }
const uuid = () => crypto.randomUUID()
const fails = async (fn, frag) => { try { await fn() } catch (e) { return frag ? e.message.includes(frag) : true } return false }
const set = (k, v, scope = 'org', loc = null, cu = uuid()) => db.query(`select * from set_setting($1, $2, $3::jsonb, $4, $5)`, [cu, k, JSON.stringify(v), scope, loc])

await as('Owner')
await set('operationalDayStart', '06:00')
await set('vatRatePercent', 13)
await set('lateNightDeliveryRupees', 750) // test value in a disposable database; 0249 registers it as a money key
const cu = uuid()
await set('operationalDayStart', '05:30', 'org', null, cu)
await set('operationalDayStart', '05:30', 'org', null, cu)
check((await db.query(`select count(*)::int n from settings_history where key = 'operationalDayStart'`)).rows[0].n === 2, 'history: first set + one change; a retried client_uuid adds no row')
const h = (await db.query(`select old_value, new_value, changed_by from settings_history where key='operationalDayStart' order by changed_at, id desc`)).rows
check(h.some((r) => r.old_value === '06:00' && r.new_value === '05:30' && r.changed_by === ids.Owner), 'history keeps old value, new value and actor')
check(await fails(() => set('vatRatePercent', 14, 'org', null, cu), 'idempotency_conflict'), 'a reused client_uuid on a different change is refused')
await set('operationalDayStart', '07:00', 'location', branchId)
check((await db.query(`select count(*)::int n from settings where key='operationalDayStart'`)).rows[0].n === 2, 'a location override is its own row beside the org value')
check(await fails(() => set('vatRatePercent', 15, 'location', branchId), 'not_overridable'), 'only operationalDayStart may be overridden per location')
check(await fails(() => set('x', { a: 1 }), 'gate.settings.value'), 'object values are refused')
// CFG-01 F-1 (0293): only registry keys, only within the registry bounds.
check(await fails(() => set('notASetting', 'x'), 'gate.settings.unknown_key'), 'a key outside the registry is refused')
check(await fails(() => set('vatRatePercent', 500), 'gate.settings.value'), 'VAT above 100% is refused by the server, not only the browser')
check(await fails(() => set('staffDiscountPercent', -1), 'gate.settings.value'), 'a negative discount is refused')
check(await fails(() => set('weekStarts', 'Friday'), 'gate.settings.value'), 'a select value outside its options is refused')
check(await fails(() => set('managerApprovalsToOwner', 'true'), 'gate.settings.value'), 'approval routing must be a JSON boolean (0266 compares with true::jsonb)')
await set('managerApprovalsToOwner', false)
check((await db.query(`select auth_manager_approvals_to_owner() as routed`)).rows[0].routed === false, 'a boolean false turns owner routing off, as 0266 reads it')
await set('managerApprovalsToOwner', true)
check((await db.query(`select auth_manager_approvals_to_owner() as routed`)).rows[0].routed === true, 'a boolean true turns owner routing back on')
await set('packingPhotosRequired', '2')
check((await db.query(`select value from settings where key = 'packingPhotosRequired'`)).rows[0].value === '2', 'number keys accept numeric text from the edit form')
// CFG-03 (0297): revisions stop a silent overwrite; a reason is kept in history.
const rev = async (k) => Number((await db.query(`select revision from settings where key = $1 and scope = 'org'`, [k])).rows[0].revision)
const setRev = (k, v, expected, reason = null) =>
  db.query(`select * from set_setting($1, $2, $3::jsonb, 'org', null, $4, $5)`, [uuid(), k, JSON.stringify(v), expected, reason])
await set('weekStarts', 'Sunday')
const r0 = await rev('weekStarts')
const saved = (await setRev('weekStarts', 'Monday', r0, 'Crew calendar starts on Monday')).rows[0]
check(Number(saved.setting_revision) === r0 + 1 && await rev('weekStarts') === r0 + 1, 'a change moves the revision on by one and returns it')
check((await db.query(`select reason from settings_history where key = 'weekStarts' and revision = $1`, [r0 + 1])).rows[0]?.reason === 'Crew calendar starts on Monday', 'the reason is written into settings history, with the revision')
check(await fails(() => setRev('weekStarts', 'Sunday', r0), 'gate.settings.stale'), 'a save that expects an old revision is refused, not an overwrite')
check((await db.query(`select value from settings where key = 'weekStarts' and scope = 'org'`)).rows[0].value === 'Monday', 'the refused save left the newer value in place')
check(await fails(() => setRev('dateFormat', 'YYYY-MM-DD', 3), 'gate.settings.stale'), 'expecting a revision for a setting with no row yet is refused')
await setRev('dateFormat', 'YYYY-MM-DD', 0)
check(await rev('dateFormat') === 1, 'a first save that expects 0 creates the row at revision 1')
await set('weekStarts', 'Sunday')
check(await rev('weekStarts') === r0 + 2, 'a save that sends no revision still works (older screens and scripts)')
check(await fails(() => setRev('weekStarts', 'Monday', null, 'x'.repeat(501)), 'gate.settings.reason'), 'a reason over 500 characters is refused')
check(await fails(() => db.query(`delete from settings`), 'permission denied'), 'authenticated has no DELETE on settings')
check(await fails(() => db.query(`update settings set value = '"x"'::jsonb`), 'permission denied'), 'no direct UPDATE for authenticated — set_setting is the only write path')

await as('Admin')
await set('weekStarts', 'Monday')
check((await db.query(`select value from settings where key = 'weekStarts' and scope = 'org'`)).rows[0]?.value === 'Monday', 'Admin can save a shared setting through set_setting()')
check((await db.query(`select updated_by from settings where key = 'weekStarts' and scope = 'org'`)).rows[0]?.updated_by === ids.Admin, 'the Admin setting write records the authenticated actor')
await set('rentalIntelligenceEnabled', 'On')
check((await db.query(`select value from settings where key = 'rentalIntelligenceEnabled' and scope = 'org'`)).rows[0]?.value === 'On', 'Admin can enable the Rental Intelligence pilot through the server setting contract (R-1219.5)')

await as('Manager')
check(await fails(() => set('operationalDayStart', '04:00'), 'gate.settings.role'), 'Manager write refused')
check((await db.query(`select count(*)::int n from settings where key='vatRatePercent'`)).rows[0].n === 1, 'Manager can read money settings')
check((await db.query(`select count(*)::int n from settings where key='lateNightDeliveryRupees'`)).rows[0].n === 1, 'Manager can read the late-night delivery charge (money setting, 0249)')

await as('Warehouse')
check(await fails(() => set('operationalDayStart', '04:00'), 'gate.settings.role'), 'Warehouse write refused')
const wh = (await db.query(`select key from settings`)).rows.map((r) => r.key)
check(wh.includes('operationalDayStart') && !wh.includes('vatRatePercent'), 'Warehouse reads operational settings but never a money setting (Law 6)')
check(!wh.includes('lateNightDeliveryRupees'), 'Warehouse never reads the late-night delivery charge (money setting, Law 6, 0249)')
check((await db.query(`select count(*)::int n from settings_history`)).rows[0].n === 0, 'Warehouse reads no history')

await db.exec('reset role')
check(await fails(() => db.query(`update settings_history set new_value = '"x"'::jsonb`), 'Law 3'), 'settings_history cannot be updated, even by the owner role')
check(await fails(() => db.query(`delete from settings`), 'Law 3'), 'nothing is deleted from settings, even by the owner role')
check(await fails(() => db.query(`delete from settings_history`), 'Law 3'), 'settings_history cannot be deleted')

console.log(failed ? `\n❌ ${failed} settings check(s) FAILED` : '\n🎉 SETTINGS TABLE VERIFIED')
process.exit(failed ? 1 : 0)

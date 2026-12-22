#!/usr/bin/env node
// Staff profiles (centralized administration, RULING 2026-12-20). Proves, on a
// database built from every migration in PGlite:
//   (1) the Owner saves a profile; the save is audited and idempotent on client_uuid;
//   (2) every other role is refused by the database, not only by the screen;
//   (3) the reporting line cannot be self-referential, inactive, a Client, or a loop;
//   (4) weekly holidays and the working schedule are validated on the server;
//   (5) the branch must be active, and the read scope follows the branch;
//   (6) the API roles cannot write staff profiles or users directly, so the only
//       write paths are the SECURITY DEFINER RPCs (set_staff_role, set_staff_active,
//       set_staff_profile).
// Runs fully in local PGlite. It is not a Supabase run: no JWT, no PostgREST.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIG = join(HERE, '..', 'supabase', 'migrations')
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(HERE, '..', 'supabase', 'pglite-prelude.sql'), 'utf8'))
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync(join(MIG, f), 'utf8'))
}

let failed = 0
const check = (ok, msg) => { console.log(`${ok ? '[ok] ' : '[FAIL]'} ${msg}`); if (!ok) failed++ }
const uuid = () => crypto.randomUUID()
const q = (sql, p = []) => db.query(sql, p)
const one = async (sql, p = []) => (await q(sql, p)).rows[0]
const count = async (sql, p = []) => Number((await one(sql, p)).n)

// Run as a signed-in staff member, the way the API does: the authenticated role plus
// the session user. resetRole() is the anonymous, no-session state.
const ids = {
  OWNER: '00000000-0000-4000-8000-000000000601',
  ADMIN: '00000000-0000-4000-8000-000000000602',
  MGR_A: '00000000-0000-4000-8000-000000000603',
  MGR_B: '00000000-0000-4000-8000-000000000604',
  WH: '00000000-0000-4000-8000-000000000605',
  COORD: '00000000-0000-4000-8000-000000000606',
  INACTIVE: '00000000-0000-4000-8000-000000000607',
}
const as = (who) => db.exec(`reset role; select set_config('app.current_user_id', '${ids[who]}', false); set role authenticated;`)
const resetRole = () => db.exec(`reset role; select set_config('app.current_user_id', '', false);`)
const throws = async (fn, frag) => {
  try { await fn() } catch (e) { return frag ? e.message.includes(frag) : true }
  return false
}

const branchA = (await one('select id from branches order by created_at limit 1')).id
const branchB = uuid()
const branchC = uuid()
await q(
  `insert into branches (id, client_uuid, branch_code, name, address, phone, email, pan_vat_no, is_headquarters, is_active)
   values ($1, gen_random_uuid(), 'BR-SPROF-B', 'Profile Branch B', 'B', '+977', 'b@babinrentals.test', 'TEST-PAN-B', false, true),
          ($2, gen_random_uuid(), 'BR-SPROF-C', 'Closed Branch C', 'C', '+977', 'c@babinrentals.test', 'TEST-PAN-C', false, false)`,
  [branchB, branchC],
)

const seed = [
  ['OWNER', 'Owner', branchA, 'EMP-601', true],
  ['ADMIN', 'Admin', branchA, 'EMP-602', true],
  ['MGR_A', 'Manager', branchA, 'EMP-603', true],
  ['MGR_B', 'Manager', branchB, 'EMP-604', true],
  ['WH', 'Warehouse', branchA, 'EMP-605', true],
  ['COORD', 'Coordinator', branchA, 'EMP-606', true],
  ['INACTIVE', 'Warehouse', branchA, 'EMP-607', false],
]
for (const [who, role, branch, code, active] of seed) {
  await q(
    `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, deactivated_at)
     values ($1, gen_random_uuid(), $2, $3, $4, '+9779800000001', $5, $6, $7, $8)`,
    [ids[who], code, `${who.toLowerCase()}@profile.test`, `Profile ${who}`, role, branch, active, active ? null : new Date().toISOString()],
  )
}

const audits = (who) => count(`select count(*) as n from audit_events where table_name = 'staff_profiles' and record_id = $1`, [ids[who]])
const weekdays = (over = {}) => ({
  sun: { start: '09:00', end: '18:00' }, mon: { start: '09:00', end: '18:00' },
  tue: { start: '09:00', end: '18:00' }, wed: { start: '09:00', end: '18:00' },
  thu: { start: '09:00', end: '18:00' }, fri: { start: '09:00', end: '18:00' },
  sat: null, ...over,
})
const save = (args) => one(
  `select set_staff_profile($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb) as r`,
  args,
)
const baseArgs = (overrides = {}) => ({
  p_user_id: ids.MGR_A, p_client_uuid: uuid(), p_full_name: 'Asha Manager', p_mobile: '+9779800000603',
  p_employee_code: 'EMP-603', p_department: 'Operations', p_branch_id: branchA, p_job_title: 'Floor Manager',
  p_reporting_manager_id: ids.OWNER, p_weekly_holidays: [6], p_working_schedule: weekdays(),
  ...overrides,
})
const callArgs = (a) => [a.p_user_id, a.p_client_uuid, a.p_full_name, a.p_mobile, a.p_employee_code, a.p_department,
  a.p_branch_id, a.p_job_title, a.p_reporting_manager_id, a.p_weekly_holidays, JSON.stringify(a.p_working_schedule)]

// ---- 1. The Owner saves a profile -----------------------------------------------
await as('OWNER')
const first = baseArgs()
const r1 = (await save(callArgs(first))).r
check(r1.replayed === false, '1. Owner saves a profile; the result is not a replay')
await resetRole()
const profileRow = await one('select job_title, reporting_manager_id, weekly_holidays from staff_profiles where user_id = $1', [ids.MGR_A])
check(profileRow.job_title === 'Floor Manager' && profileRow.reporting_manager_id === ids.OWNER, '1. the profile row holds the job title and reporting manager')
check(JSON.stringify(profileRow.weekly_holidays) === '[6]', '1. weekly holidays stored as [6] (Saturday)')
const mgrRow = await one('select full_name, primary_role, department from users where id = $1', [ids.MGR_A])
check(mgrRow.full_name === 'Asha Manager' && mgrRow.primary_role === 'Manager' && mgrRow.department === 'Operations', '1. identity fields saved; primary_role untouched')
check((await audits('MGR_A')) === 1, '1. exactly one audit row was written for the save')

// ---- 2. Replay is idempotent (Law 8) ---------------------------------------------
await as('OWNER')
const replay = (await save(callArgs({ ...first, p_full_name: 'Changed On Replay' }))).r
await resetRole()
check(replay.replayed === true, '2. the same client_uuid again returns the stored state (replayed)')
check((await one('select full_name from users where id = $1', [ids.MGR_A])).full_name === 'Asha Manager', '2. a replay writes nothing: the name is unchanged')
check((await audits('MGR_A')) === 1, '2. a replay writes no audit row')
await as('OWNER')
await save(callArgs(baseArgs({ p_job_title: 'Senior Floor Manager' })))
await resetRole()
check((await audits('MGR_A')) === 2, '2. a new client_uuid writes a second audit row')

// ---- 3. Only the Owner writes; every other role is refused ------------------------
for (const who of ['ADMIN', 'MGR_A', 'WH', 'COORD']) {
  await as(who)
  const refused = await throws(() => save(callArgs(baseArgs())), 'Only the Owner')
  await resetRole()
  check(refused, `3. ${who} is refused by the database (Owner only)`)
}
check(await throws(() => save(callArgs(baseArgs()))), '3. an anonymous, no-session call is refused')

// ---- 4. Reporting line -------------------------------------------------------------
await as('OWNER')
check(await throws(() => save(callArgs(baseArgs({ p_reporting_manager_id: ids.MGR_A }))), 'report to themselves'), '4. a person cannot report to themselves')
check(await throws(() => save(callArgs(baseArgs({ p_reporting_manager_id: ids.INACTIVE }))), 'deactivated'), '4. an inactive person cannot be a reporting manager')
check(await throws(() => save(callArgs(baseArgs({ p_reporting_manager_id: uuid() }))), 'not a staff row'), '4. an unknown reporting manager is refused')
// MGR_B reports to MGR_A (MGR_A reports to the Owner); then MGR_A reporting to MGR_B closes a loop.
await save(callArgs(baseArgs({ p_user_id: ids.MGR_B, p_employee_code: 'EMP-604', p_full_name: 'Profile MGR_B', p_mobile: '+9779800000604', p_branch_id: branchB, p_job_title: 'Branch B Manager', p_reporting_manager_id: ids.MGR_A, p_weekly_holidays: [], p_working_schedule: weekdays({ sat: null }) })))
check(await throws(() => save(callArgs(baseArgs({ p_reporting_manager_id: ids.MGR_B }))), 'form a loop'), '4. a reporting loop is refused')
check(await throws(() => save(callArgs(baseArgs({ p_client_uuid: null }))), 'client_uuid is required'), '4. a save without a client_uuid is refused')
await resetRole()

// ---- 5. Holidays and schedule validated on the server -------------------------------
await as('OWNER')
check(await throws(() => save(callArgs(baseArgs({ p_weekly_holidays: [7] }))), 'Sunday'), '5. a holiday of 7 is refused (0 = Sunday to 6 = Saturday)')
check(await throws(() => save(callArgs(baseArgs({ p_weekly_holidays: [0, 1, 2, 3, 4, 5, 6] }))), 'At most six'), '5. seven weekly holidays are refused')
await save(callArgs(baseArgs({ p_weekly_holidays: [2, 2, 1, null], p_working_schedule: weekdays({ mon: null, tue: null }) })))
const dedup = await one('select weekly_holidays from staff_profiles where user_id = $1', [ids.MGR_A])
check(JSON.stringify(dedup.weekly_holidays) === '[1,2]', '5. duplicate and null holidays are dropped and sorted: [1,2]')
check(await throws(() => save(callArgs(baseArgs({ p_working_schedule: weekdays({ funday: { start: '09:00', end: '10:00' } }) }))), 'Unknown day'), '5. an unknown day is refused')
check(await throws(() => save(callArgs(baseArgs({ p_working_schedule: weekdays({ mon: { start: '9:00', end: '18:00' } }) }))), '24-hour'), '5. a time that is not 24-hour HH:MM is refused')
check(await throws(() => save(callArgs(baseArgs({ p_working_schedule: weekdays({ mon: { start: '18:00', end: '09:00' } }) }))), 'end after'), '5. a day that ends before it starts is refused')
check(await throws(() => save(callArgs(baseArgs({ p_weekly_holidays: [6], p_working_schedule: weekdays({ sat: { start: '09:00', end: '12:00' } }) }))), 'weekly holiday'), '5. a weekly holiday cannot also carry hours')
check(await throws(() => save(callArgs(baseArgs({ p_working_schedule: [] }))), 'must be an object'), '5. a schedule that is not an object is refused')
check(await throws(() => save(callArgs(baseArgs({ p_working_schedule: weekdays({ mon: 'nine' }) }))), 'need a start and an end'), '5. a day value that is not an object is refused')
await resetRole()

// ---- 6. Identity checks -------------------------------------------------------------
await as('OWNER')
check(await throws(() => save(callArgs(baseArgs({ p_employee_code: 'EMP-605' }))), 'already used'), '6. an employee code used by another row is refused')
check(await throws(() => save(callArgs(baseArgs({ p_branch_id: uuid() }))), 'not an active branch'), '6. an unknown branch is refused')
check(await throws(() => save(callArgs(baseArgs({ p_branch_id: branchC }))), 'not an active branch'), '6. a closed branch is refused')
check(await throws(() => save(callArgs(baseArgs({ p_full_name: '   ' }))), 'Full name is required'), '6. a blank full name is refused')
check(await throws(() => save(callArgs(baseArgs({ p_mobile: '12' }))), 'mobile number is required'), '6. a too-short mobile number is refused')
await resetRole()

// ---- 7. Branch moves the read scope: Warehouse moves to branch B ---------------------
await as('OWNER')
await save(callArgs({ p_user_id: ids.WH, p_client_uuid: uuid(), p_full_name: 'Profile WH', p_mobile: '+9779800000605', p_employee_code: 'EMP-605', p_department: null, p_branch_id: branchB, p_job_title: null, p_reporting_manager_id: null, p_weekly_holidays: [0], p_working_schedule: weekdays({ sun: null }) }))
await resetRole()
check((await one('select branch_id from users where id = $1', [ids.WH])).branch_id === branchB, '7. the Owner moved the Warehouse row to branch B')

// ---- 8. Direct API writes are refused ------------------------------------------------
await as('OWNER')
check(await throws(() => q(`insert into staff_profiles (user_id) values ($1)`, [ids.COORD])), '8. a direct INSERT into staff_profiles is refused, even for the Owner')
check(await throws(() => q(`delete from staff_profiles where user_id = $1`, [ids.MGR_A])), '8. a direct DELETE from staff_profiles is refused (Law 3)')
check(await throws(() => q(`update staff_profiles set job_title = 'Direct' where user_id = $1`, [ids.MGR_A])), '8. a direct UPDATE of staff_profiles is refused')
check(await throws(() => q(`update users set primary_role = 'Admin' where id = $1`, [ids.WH])), '8. a direct UPDATE of users is refused, even for the Owner')
check(await throws(() => q(`insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id) values (gen_random_uuid(), gen_random_uuid(), 'EMP-999', 'x@profile.test', 'X', '+97798', 'Warehouse', $1)`, [branchA])), '8. a direct INSERT into users is refused')
await resetRole()
await as('ADMIN')
check(await throws(() => q(`update users set is_active = false where id = $1`, [ids.OWNER])), '8. an Admin cannot deactivate the Owner by a direct UPDATE (possible before this migration)')
await resetRole()
check((await one('select is_active from users where id = $1', [ids.OWNER])).is_active === true, '8. the Owner is still active after the refused Admin update')

// ---- 9. The existing Owner-only RPCs still work -----------------------------------------
await as('OWNER')
await q(`select set_staff_active($1, false)`, [ids.INACTIVE])
await q(`select set_staff_active($1, true)`, [ids.INACTIVE])
await q(`select set_staff_role($1, 'Technician')`, [ids.COORD])
await resetRole()
check((await one('select is_active from users where id = $1', [ids.INACTIVE])).is_active === true, '9. set_staff_active still works for the Owner')
check((await one('select primary_role from users where id = $1', [ids.COORD])).primary_role === 'Technician', '9. set_staff_role still works for the Owner')
await as('ADMIN')
check(await throws(() => q(`select set_staff_role($1, 'Manager')`, [ids.COORD]), 'Only the Owner'), '9. an Admin cannot assign a role through the RPC either')
await resetRole()

// ---- 10. Read scope ------------------------------------------------------------------
await as('MGR_A')
const mgrAOwnBranch = await count(`select count(*) as n from staff_profile_v where user_id = $1`, [ids.MGR_A])
const mgrASeesB = await count(`select count(*) as n from staff_profile_v where user_id = $1`, [ids.MGR_B])
const mgrASeesWh = await count(`select count(*) as n from staff_profile_v where user_id = $1`, [ids.WH])
await resetRole()
check(mgrAOwnBranch === 1, '10. a Manager reads its own profile')
check(mgrASeesB === 0, '10. a Manager cannot read a profile in another branch')
check(mgrASeesWh === 0, '10. a Manager loses sight of a Warehouse row that moved to branch B')

await as('WH')
const whOwn = await count(`select count(*) as n from staff_profile_v where user_id = $1`, [ids.WH])
const whOther = await count(`select count(*) as n from staff_profile_v where user_id <> $1`, [ids.WH])
await resetRole()
check(whOwn === 1 && whOther === 0, '10. a Warehouse row reads its own profile and no other')

await as('OWNER')
const ownerAll = await count(`select count(*) as n from staff_profile_v`)
const usersTotal = await count(`select count(*) as n from users`)
await resetRole()
check(ownerAll === usersTotal && usersTotal >= seed.length, `10. the Owner reads every staff row in the view (saw ${ownerAll} of ${usersTotal})`)

await db.exec(`reset role; select set_config('app.current_user_id', '', false); set role authenticated;`)
const anonRows = await count(`select count(*) as n from staff_profiles`)
const anonView = await count(`select count(*) as n from staff_profile_v`)
await resetRole()
check(anonRows === 0 && anonView === 0, '10. a signed-out caller reads no profile and no profile view row')

console.log(failed === 0 ? '\nstaff profiles: all checks passed' : `\nstaff profiles: ${failed} check(s) FAILED`)
process.exit(failed === 0 ? 0 : 1)

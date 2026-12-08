#!/usr/bin/env node
// RULING 2026-12-04 (R-12-04-C follow-up, B-1): an Admin may not write the Owner's settings through set_setting().
// Proves on PGlite with every migration applied (migration 0273):
//   - the Owner can write the protected keys;
//   - an Admin is refused each protected key, and the stored value does not change;
//   - an Admin can still write the rental day start (B26), and the Owner's settings are otherwise unchanged;
//   - a Manager and a Warehouse user are refused everything (unchanged).
// O-34 (answered 8 Dec 2026): an Admin may write only the operations-rule settings; money is the Owner's.
// EXCLUDE_MIGRATION=0273 proves the checks fail without the migration.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIG = join(HERE, '..', 'supabase', 'migrations')
const skip = process.env.EXCLUDE_MIGRATION

const PROTECTED = [
  'twoStepAuthRequired',
  'managerApprovalsToOwner',
  'managerApprovalRouting',
  'hiddenFromAdmin',
  'hiddenFromManager',
  'hiddenFromCoordinator',
  'hiddenFromAccounts',
]

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(HERE, '..', 'supabase', 'pglite-prelude.sql'), 'utf8'))
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) {
  if (skip && skip.split(',').some((x) => f.startsWith(x))) continue
  await db.exec(readFileSync(join(MIG, f), 'utf8'))
}

let failed = 0
const check = (ok, msg) => {
  console.log(`${ok ? '✓' : '✗'} ${msg}`)
  if (!ok) failed++
}
const throwsWith = async (fn, frag) => {
  try {
    await fn()
  } catch (e) {
    return frag ? e.message.includes(frag) : true
  }
  return false
}

const branchId = (await db.query(`select id from branches order by created_at limit 1`)).rows[0].id
const ROLES = ['Owner', 'Admin', 'Manager', 'Warehouse']
const ids = Object.fromEntries(ROLES.map((r, i) => [r, `00000000-0000-0000-0000-0000000004${String(i).padStart(2, '0')}`]))
for (const role of ROLES) {
  await db.query(
    `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values ($1, gen_random_uuid(), $2, $3, $4, '+977-9800000000', $5, $6, true, $1)
     on conflict (id) do update set primary_role = $5`,
    [ids[role], `EMP-O-${role}`, `${role.toLowerCase()}-o@babinrentals.com`, role, role, branchId],
  )
}

const as = async (role) => {
  await db.exec(`reset role; select set_config('app.current_user_id', '${ids[role]}', false); set role authenticated;`)
}
const setSetting = (key, value) =>
  db.query(`select * from set_setting($1, $2, $3::jsonb, 'org', null)`, [randomUUID(), key, JSON.stringify(value)])
const storedValue = async (key) => {
  await db.exec('reset role')
  const r = await db.query(`select value from settings where key = $1 and scope = 'org' and location_id is null`, [key])
  return r.rows[0]?.value
}

// The baseline: the Owner writes every protected key.
await as('Owner')
for (const key of PROTECTED) {
  const value = key === 'twoStepAuthRequired' ? false : `owner-${key}`
  const r = await setSetting(key, value)
  check(r.rows.length === 1, `the Owner can write ${key}`)
}
await db.exec('reset role')

// Admin: refused every protected key, and the stored value is what the Owner wrote.
await as('Admin')
for (const key of PROTECTED) {
  const refused = await throwsWith(() => setSetting(key, 'admin-value'), 'gate.settings.role')
  check(refused, `an Admin is refused ${key}`)
}
await db.exec('reset role')
check((await storedValue('twoStepAuthRequired')) === false, 'an Admin cannot switch off two-step sign-in (the stored value is unchanged)')
check((await storedValue('managerApprovalsToOwner')) === 'owner-managerApprovalsToOwner', 'an Admin cannot change approval routing (managerApprovalsToOwner is unchanged)')
check((await storedValue('hiddenFromAccounts')) === 'owner-hiddenFromAccounts', 'an Admin cannot change which settings Accounts sees (unchanged)')

// Admin keeps what B26 gives: the rental day start.
await as('Admin')
const dayStart = await setSetting('operationalDayStart', '06:30')
await db.exec('reset role')
check(dayStart.rows.length === 1 && (await storedValue('operationalDayStart')) === '06:30', 'an Admin can still change the rental day start (B26)')

// O-34: an Admin cannot change a money setting, and can change an operations-rule setting.
await as('Admin')
check(await throwsWith(() => setSetting('vatRatePercent', 13), 'gate.settings.role'), 'an Admin is refused a money setting (O-34)')
const rules = await setSetting('resetNeededNextHours', 12)
await db.exec('reset role')
check(rules.rows.length === 1 && (await storedValue('resetNeededNextHours')) === 12, 'an Admin can change an operations-rule setting (O-34)')

// Manager and Warehouse: refused everything, as before.
for (const role of ['Manager', 'Warehouse']) {
  await as(role)
  check(await throwsWith(() => setSetting('operationalDayStart', '07:00'), 'gate.settings.role'),
    `${role} cannot change the rental day start (unchanged)`)
  await db.exec('reset role')
}

// The Owner's values are unchanged by the refusals above.
check((await storedValue('twoStepAuthRequired')) === false, 'two-step sign-in is still required as the Owner set it')

console.log(failed ? `\n❌ ${failed} owner-only check(s) FAILED` : '\n🎉 OWNER-ONLY SETTING KEYS VERIFIED')
process.exit(failed ? 1 : 0)

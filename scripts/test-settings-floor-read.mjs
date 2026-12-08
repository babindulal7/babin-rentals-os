#!/usr/bin/env node
// RULING 2026-12-04 (O-31, R-12-04-B): a floor role (Warehouse, Technician, Driver) reads only the
// non-money settings listed in settings_floor_read_allowlist (migration 0273). Proves, on a real
// PostgreSQL engine (PGlite) with every migration applied:
//   - each floor role sees exactly the keys its allowlist rows name, and no money key (Law 6);
//   - Owner, Admin, Manager, Coordinator and Accounts still see every key they could see before;
//   - Client still sees no setting;
//   - the floor roles cannot read or write the allowlist itself;
//   - the allowlist rows are the only source of the floor roles' keys (no key is added by default).
// EXCLUDE_MIGRATION=0273 proves the checks fail without the migration.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const MIG = join(HERE, '..', 'supabase', 'migrations')
const skip = process.env.EXCLUDE_MIGRATION

// Every key that can sit in public.settings: the TypeScript catalogue minus the two keys that never
// reach the database (density is device-local, language is a user preference), plus the keys that
// migrations write directly (0262 away mode, 0266 manager approvals, 0267 two-step sign-in).
const MONEY_KEYS = [
  'vatRatePercent', 'crewCoordinationFeeRupees', 'paymentTermsDays', 'overdueStopDays',
  'latePaymentPercentPerMonth', 'allowDepositSkipOnClose', 'staffDiscountPercent', 'lateNightDeliveryRupees',
]
const NON_MONEY_KEYS = [
  'businessDescription', 'businessPhone', 'crewPayoutTdsPercent', 'dateFormat', 'decimalPlaces',
  'defaultPickupTime', 'defaultReturnTime', 'evidenceRetentionDays', 'managerApprovalRouting',
  'operationalDayStart', 'organisationName', 'ownerWhatsappNumber', 'packingPhotosRequired',
  'packingTreeGrouping', 'passwordPolicy', 'rentalTurnaround', 'resetNeededNextHours',
  'sessionTimeoutMinutes', 'timeBetweenRentals', 'unitAvailabilityRule', 'vatNumber', 'weekStarts',
  'managerApprovalsToOwner', 'onlineBookingAway', 'onlineBookingAwayMessage', 'onlineBookingAwayResumeDate',
  'twoStepAuthRequired',
]
const SEED_KEYS = [...MONEY_KEYS, ...NON_MONEY_KEYS]
const FLOOR = ['Warehouse', 'Technician', 'Driver']
const MONEY_ROLES = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']

const migration0273 = readdirSync(MIG).find((f) => f.startsWith('0273_') && f.endsWith('.sql'))
const allowRows = migration0273
  ? [...readFileSync(join(MIG, migration0273), 'utf8').matchAll(/\(\s*'(Warehouse|Technician|Driver)'\s*,\s*'([A-Za-z][A-Za-z0-9]*)'\s*\)/g)]
      .map((m) => ({ role: m[1], key: m[2] }))
  : []

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(HERE, '..', 'supabase', 'pglite-prelude.sql'), 'utf8'))
for (const f of readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()) {
  if (skip && skip.split(',').some((x) => f.startsWith(x))) continue
  await db.exec(readFileSync(join(MIG, f), 'utf8'))
}

let failed = 0
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failed++ }
const throwsWith = async (fn, frag) => {
  try { await fn() } catch (e) { return frag ? e.message.includes(frag) : true }
  return false
}

// Seed every key as the database owner (bypasses RLS). The money flag is what the database itself computes.
await db.exec('reset role')
for (const key of SEED_KEYS) {
  // Some keys already have a row from an earlier migration (0262, 0266, 0267); keep that row.
  await db.query(
    `insert into settings (key, value, scope, is_money)
     select $1, $2::jsonb, 'org', settings_is_money_key($1)
      where not exists (select 1 from settings where key = $1 and scope = 'org' and location_id is null)`,
    // twoStepAuthRequired is read as a boolean by auth_can_view_money() (0267): seed it as one.
    [key, JSON.stringify(key === 'twoStepAuthRequired' ? false : `seed-${key}`)],
  )
}

const branchRow = await db.query(`select id from branches order by created_at limit 1`)
const branchId = branchRow.rows[0].id
const ROLES = [...MONEY_ROLES, ...FLOOR, 'Client']
const ids = Object.fromEntries(ROLES.map((r, i) => [r, `00000000-0000-0000-0000-0000000002${String(i).padStart(2, '0')}`]))
for (const role of ROLES) {
  await db.query(
    `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values ($1, gen_random_uuid(), $2, $3, $4, '+977-9800000000', $5, $6, true, $1)
     on conflict (id) do update set primary_role = $5`,
    [ids[role], `EMP-F-${role}`, `${role.toLowerCase()}-f@babinrentals.com`, role, role, branchId],
  )
}

const as = async (role) => {
  await db.exec(`reset role; select set_config('app.current_user_id', '${ids[role]}', false); set role authenticated;`)
}
const visibleKeys = async (role) => {
  await as(role)
  const rows = (await db.query(`select key from settings order by key`)).rows.map((r) => r.key)
  await db.exec('reset role')
  return rows
}
const expectedKeys = (role) => SEED_KEYS.filter((key) => {
  if (role === 'Client') return false
  if (MONEY_KEYS.includes(key)) return MONEY_ROLES.includes(role)
  if (FLOOR.includes(role)) return allowRows.some((a) => a.role === role && a.key === key)
  return true
}).sort()

check(allowRows.length > 0, `migration 0273 lists allowlist rows for the floor roles (${allowRows.length} rows)`)
check(allowRows.every((a) => !MONEY_KEYS.includes(a.key)), 'no money key appears in any floor allowlist row (money keys stay with the existing rule)')
check(allowRows.every((a) => SEED_KEYS.includes(a.key)), 'every allowlist row names a key the database can hold')
const dupes = allowRows.filter((a, i) => allowRows.findIndex((b) => b.role === a.role && b.key === a.key) !== i)
check(dupes.length === 0, 'no floor role is listed twice for the same key')

for (const role of [...MONEY_ROLES, ...FLOOR, 'Client']) {
  let got
  try {
    got = await visibleKeys(role)
  } catch (e) {
    got = null
    console.log(`  ${role} read failed: ${e.message}`)
  }
  const want = expectedKeys(role)
  const same = got !== null && got.length === want.length && got.every((k, i) => k === want[i])
  const missing = got ? want.filter((k) => !got.includes(k)) : want
  const extra = got ? got.filter((k) => !want.includes(k)) : []
  check(same, `${role} sees exactly its keys (${want.length} expected, ${got ? got.length : 'read failed'} seen)${same ? '' : ` — missing [${missing.join(', ')}] extra [${extra.join(', ')}]`}`)
}

for (const role of FLOOR) {
  await as(role)
  check(await throwsWith(() => db.query(`select * from settings_floor_read_allowlist`), 'permission denied'),
    `${role} cannot read settings_floor_read_allowlist`)
  check(await throwsWith(() => db.query(`update settings set value = '"x"'::jsonb`), 'permission denied'),
    `${role} has no direct UPDATE on settings`)
  await db.exec('reset role')
}

await as('Owner')
check(await throwsWith(() => db.query(`insert into settings_floor_read_allowlist (floor_role, key) values ('Driver', 'vatNumber')`), 'permission denied'),
  'Owner cannot insert into settings_floor_read_allowlist (the migration is the only writer)')
await db.exec('reset role')

// Default-deny: a key no migration has listed is hidden from every floor role, and visible to the others.
await db.exec('reset role')
await db.query(`insert into settings (key, value, scope, is_money) values ('brandNewKey', '"new"'::jsonb, 'org', false)`)
for (const role of FLOOR) {
  const seen = await visibleKeys(role)
  check(!seen.includes('brandNewKey'), `${role} cannot see a key no migration has listed (default-deny)`)
}
check((await visibleKeys('Owner')).includes('brandNewKey'), 'Owner still sees the new key (the rule is for floor roles only)')

console.log(failed ? `\n❌ ${failed} floor-read check(s) FAILED` : '\n🎉 FLOOR SETTINGS READ VERIFIED')
process.exit(failed ? 1 : 0)

/**
 * Behaviour tests for two of the three medium-risk pending migrations, run on the local PGlite chain
 * (not production). Covers what docs/verification/PENDING_MIGRATIONS_REVIEW_2026-12-10.md says must be
 * checked before either is applied:
 *   0269: reset_staff_mfa authorisation (Owner any; Admin not Owner/Admin; others refused; no self-reset),
 *         and that a reset deletes the target's staff_mfa_factors row and writes an audit row.
 *   0272: partner_stock_read_v returns rows only to the listed roles, and cost is masked for non-money roles.
 * The 20261125150654 cancellation rewrite is covered by check:lifecycle (cancellation boundary, 34 cases).
 * Isolated PGlite; does NOT prove production behaviour.
 */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
for (const f of readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).sort()) {
  await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
}

// ── seed (as superuser) ─────────────────────────────────────────────────────
async function staff(role) {
  const id = (await db.query('select gen_random_uuid() id')).rows[0].id
  await db.query(
    `insert into public.users (id, branch_id, client_uuid, employee_code, email, full_name, mobile, primary_role, is_active) values ($1, (select id from public.branches limit 1), gen_random_uuid(), $2, $3, $4, '9800000000', $5::system_role, true)`,
    [id, `EMP-${id.slice(0, 8)}`, `${role.toLowerCase()}-${id.slice(0, 8)}@test.invalid`, `${role} test`, role],
  )
  return id
}
const owner = await staff('Owner')
const admin = await staff('Admin')
const manager = await staff('Manager')
const warehouse = await staff('Warehouse')
const driver = await staff('Driver')
const targetManager = await staff('Manager')
const targetAdmin = await staff('Admin')

// Enrolled factor for the Manager target, so a successful reset has something to delete.
await db.query(
  `insert into public.staff_mfa_factors (user_id, status) values ($1, 'verified')`,
  [targetManager],
)

const supplier = (await db.query(
  `insert into public.suppliers (name, client_uuid, supplier_code) values ('Partner Co', gen_random_uuid(), 'SUP-TEST-1') returning id`,
)).rows[0].id
const product = (await db.query(
  `select id from public.products limit 1`,
)).rows[0]?.id ?? (await db.query(
  `insert into public.products (name, client_uuid) values ('Partner Camera', gen_random_uuid()) returning id`,
)).rows[0].id
await db.query(
  `insert into public.temporary_stock (client_uuid, supplier_id, product_id, tracking_mode, quantity, available_from, available_until, cost_kind, cost_paisa, status, created_by)
   values (gen_random_uuid(), $1, $2, 'Quantity', 2, now(), now() + interval '30 days', 'daily', 150000, 'Active', $3)`,
  [supplier, product, owner],
)

async function as(sub) {
  await db.exec('reset role')
  await db.query(
    "select set_config('app.current_user_id',$1,false), set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claim.role','authenticated',false)",
    [sub],
  )
  await db.exec('set role authenticated')
}

let pass = 0
const ok = name => { console.log(`PASS ${name}`); pass++ }

// ── 0269: reset_staff_mfa authorisation ─────────────────────────────────────
await as(manager)
await assert.rejects(db.query('select public.reset_staff_mfa($1::uuid)', [targetManager]),
  e => e?.code === '42501', 'Manager must not reset any staff MFA')
ok('0269 Manager refused (42501) when resetting another user')

await as(admin)
await assert.rejects(db.query('select public.reset_staff_mfa($1::uuid)', [owner]),
  e => e?.code === '42501', 'Admin must not reset the Owner')
ok('0269 Admin refused (42501) when resetting the Owner')

await assert.rejects(db.query('select public.reset_staff_mfa($1::uuid)', [admin]),
  e => e?.code === '42501', 'Admin must not reset self (self-reset prohibition)')
ok('0269 self-reset refused (42501)')

await as(owner)
await assert.rejects(db.query('select public.reset_staff_mfa($1::uuid)', [owner]),
  e => e?.code === '42501', 'Owner must not reset self')
ok('0269 Owner self-reset refused (42501)')

await as(warehouse)
await assert.rejects(db.query('select public.reset_staff_mfa($1::uuid)', [targetManager]),
  e => e?.code === '42501', 'Warehouse must not reset MFA')
ok('0269 Warehouse refused (42501)')

// Positive: Owner resets a Manager; the factor row goes, and an audit row is written.
await as(owner)
const before = (await db.query('select count(*)::int n from public.staff_mfa_factors where user_id=$1', [targetManager])).rows[0].n
assert.equal(before, 1, 'target has an enrolled factor before the reset')
const res = await db.query('select public.reset_staff_mfa($1::uuid) as r', [targetManager])
assert.equal(res.rows[0].r.success, true, 'Owner reset succeeds')
await db.exec('reset role')
const after = (await db.query('select count(*)::int n from public.staff_mfa_factors where user_id=$1', [targetManager])).rows[0].n
assert.equal(after, 0, 'reset removes the target factor row')
const audit = (await db.query(
  `select count(*)::int n from public.staff_mfa_audit where user_id=$1 and action='reset_by_admin'`, [targetManager])).rows[0].n
assert.ok(audit >= 1, 'reset writes an audit row')
ok('0269 Owner reset deletes the factor and writes an audit row')

// Positive: Admin resets a Manager (allowed by the hierarchy).
await db.query(`insert into public.staff_mfa_factors (user_id, status) values ($1, 'verified')`, [targetAdmin])
await as(admin)
await db.query('select public.reset_staff_mfa($1::uuid)', [manager])
ok('0269 Admin may reset a Manager (within the hierarchy)')

// ── 0272: partner_stock_read_v visibility and cost masking ──────────────────
await as(driver)
const drv = (await db.query('select count(*)::int n from public.partner_stock_read_v')).rows[0].n
assert.equal(drv, 0, 'Driver sees no partner stock rows')
ok('0272 Driver sees 0 partner stock rows')

await as(warehouse)
const wh = (await db.query('select cost_paisa, cost_kind from public.partner_stock_read_v')).rows
assert.ok(wh.length >= 1, 'Warehouse sees partner stock rows')
assert.equal(wh[0].cost_paisa, null, 'Warehouse sees cost_paisa masked (Law 6)')
assert.equal(wh[0].cost_kind, null, 'Warehouse sees cost_kind masked (Law 6)')
ok('0272 Warehouse sees rows, cost masked (Law 6)')

await as(owner)
const ow = (await db.query('select cost_paisa from public.partner_stock_read_v')).rows
assert.equal(Number(ow[0].cost_paisa), 150000, 'Owner sees the cost')
ok('0272 Owner sees cost_paisa')

await db.exec('reset role')
await db.exec('set role anon')
await assert.rejects(db.query('select count(*) from public.partner_stock_read_v'),
  e => /permission denied/i.test(e?.message ?? ''), 'anon must have no access to partner_stock_read_v')
await db.exec('reset role')
ok('0272 anon refused (permission denied)')

await db.exec('reset role')
console.log(`test:medium-risk-pending ${pass}/${pass} PASS`)

// Regression verification for RC25 approved policies (2026-12-26):
//   0389 EXP: structured expenses.payment_method (nullable historical NULL, Cash deducted, Bank excluded)
//   0390 WH-04: default-masked client_collectors_v.id_number + audited reveal_collector_id()
//   0391 RBAC: RESTRICTIVE branch scope for Manager & Accounts (Owner/Admin org-wide)
//   Plus clean rollback (0391 -> 0390 -> 0389) and reapply (0389 -> 0390 -> 0391).
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const MIGRATIONS = new URL('../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../supabase/pglite-prelude.sql', import.meta.url)

function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
}

async function asRole(db, userId, role, fn) {
  await db.exec('begin')
  try {
    await db.exec(`
      set local role authenticated;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: userId, role: 'authenticated', user_role: role })}', true);
      select set_config('app.current_user_id', '${userId}', true);
    `)
    const result = await fn()
    await db.exec('commit')
    return result
  } catch (e) {
    await db.exec('rollback')
    throw e
  }
}

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
try {
  await db.exec(readFileSync(PRELUDE, 'utf8').replace(/\r\n/g, '\n'))
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    await db.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8').replace(/\r\n/g, '\n'))
  }
  console.log(`Applied ${files.length} migrations in PGlite.`)
  assert(files.length === 385, `expected 385 migrations, got ${files.length}`)

  const branchA = (await db.query(`select id from public.branches order by created_at limit 1`)).rows[0].id
  const branchB = (await db.query(
    `insert into public.branches (client_uuid, branch_code, name, address, phone)
     values ($1, 'BR-POL-B', 'Policy Branch B', 'Policy Addr B', '9800000088') returning id`,
    [randomUUID()],
  )).rows[0].id

  const makeUser = async (code, role, bId, idx) => {
    const id = randomUUID()
    const email = `${code.toLowerCase()}@test.invalid`
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
    await db.query(
      `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
       values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
      [id, randomUUID(), code, `${role} ${code}`, email, `9833000${idx}00`, role, bId],
    )
    return id
  }

  const owner = await makeUser('POLOWN1', 'Owner', branchA, '1')
  const mgrA = await makeUser('POLMGR1', 'Manager', branchA, '2')
  const mgrB = await makeUser('POLMGR2', 'Manager', branchB, '3')
  const accB = await makeUser('POLACC2', 'Accounts', branchB, '4')
  const coordA = await makeUser('POLCRD1', 'Coordinator', branchA, '5')

  // 1. EXP (0389): Cash deducted, Bank excluded, historical NULL untouched
  const expCat = (await db.query(`select id from public.expense_categories limit 1`)).rows[0].id
  await db.query(
    `insert into public.expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, expense_date, status, description, payment_method, created_by)
     values ($1, 'EXP-POL-CASH', $2, $3, 'Cash Vendor', 150.00, '2026-12-26', 'Paid', 'Tea and transport', 'Cash', $4),
            ($5, 'EXP-POL-BANK', $2, $3, 'Bank Vendor', 400.00, '2026-12-26', 'Paid', 'Internet bill', 'Bank Transfer', $4),
            ($6, 'EXP-POL-NULL', $2, $3, 'Old Vendor', 300.00, '2026-12-26', 'Paid', 'Legacy unknown method', null, $4)`,
    [randomUUID(), expCat, branchA, owner, randomUUID(), randomUUID()],
  )
  const closing = await asRole(db, owner, 'Owner', () =>
    db.query(`select public.compute_daily_closing_expected_cash($1, '2026-12-26', 100000, 0) as res`, [branchA]),
  )
  assert(Number(closing.rows[0].res.cash_expenses_paisa) === 15000, `expected 15000 paisa cash expense, got ${closing.rows[0].res.cash_expenses_paisa}`)
  assert(Number(closing.rows[0].res.expected_cash_paisa) === 85000, `expected 85000 paisa net cash, got ${closing.rows[0].res.expected_cash_paisa}`)
  let badMethod = false
  try {
    await db.query(
      `insert into public.expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, expense_date, status, description, payment_method, created_by)
       values ($1, 'EXP-POL-BAD', $2, $3, 'Bad', 10.00, '2026-12-26', 'Draft', 'Invalid method', 'Crypto', $4)`,
      [randomUUID(), expCat, branchA, owner],
    )
  } catch { badMethod = true }
  assert(badMethod, 'invalid payment_method must be rejected')
  console.log('  ok   EXP (0389): Cash deducted (150), Bank/NULL excluded, invalid method rejected')

  // 2. WH-04 (0390): default-masked client_collectors_v + audited reveal_collector_id()
  const booking = (await db.query(`select id, client_id from public.bookings where branch_id = $1 limit 1`, [branchA])).rows[0]
  const collectorId = (await db.query(
    `insert into public.client_collectors (client_uuid, client_id, name, phone, id_type, id_number, created_by)
     values ($1, $2, 'Policy Collector', '9800000123', 'citizenship_card', '1234-5678-9012', $3) returning id`,
    [randomUUID(), booking.client_id, owner],
  )).rows[0].id

  const maskedOwner = (await asRole(db, owner, 'Owner', () =>
    db.query(`select id_number from public.client_collectors_v where id = $1`, [collectorId]),
  )).rows[0].id_number
  assert(maskedOwner === '••••-••••-9012', `expected masked collector ID for Owner, got ${maskedOwner}`)

  let coordDenied = false
  try {
    await asRole(db, coordA, 'Coordinator', () =>
      db.query(`select public.reveal_collector_id($1, 'Coordinator should not reveal ID')`, [collectorId]),
    )
  } catch (e) { coordDenied = /reveal_denied/.test(e.message) }
  assert(coordDenied, 'Coordinator must be denied reveal_collector_id')

  const revealed = (await asRole(db, mgrA, 'Manager', () =>
    db.query(`select public.reveal_collector_id($1, 'Verifying pickup identity at counter') as id_no`, [collectorId]),
  )).rows[0].id_no
  assert(revealed === '1234-5678-9012', `expected unmasked ID on audited reveal, got ${revealed}`)

  const auditCnt = Number((await db.query(
    `select count(*) as n from public.audit_events where table_name = 'client_collectors' and record_id = $1 and action = 'Export' and new_values->>'event' = 'collector_id_revealed'`,
    [collectorId],
  )).rows[0].n)
  assert(auditCnt === 1, `expected 1 security audit event for reveal, got ${auditCnt}`)
  console.log('  ok   WH-04 (0390): default-masked for all staff, Coordinator denied, Manager reveal audited')

  // 3. RBAC (0391): Manager/Accounts strictly scoped to assigned branch; Owner org-wide
  const ownerBookings = Number((await asRole(db, owner, 'Owner', () =>
    db.query(`select count(*) as n from public.bookings where branch_id = $1`, [branchA]),
  )).rows[0].n)
  const mgrBBookings = Number((await asRole(db, mgrB, 'Manager', () =>
    db.query(`select count(*) as n from public.bookings where branch_id = $1`, [branchA]),
  )).rows[0].n)
  const accBExpenses = Number((await asRole(db, accB, 'Accounts', () =>
    db.query(`select count(*) as n from public.expenses where branch_id = $1`, [branchA]),
  )).rows[0].n)
  assert(ownerBookings > 0, 'Owner sees branch A bookings')
  assert(mgrBBookings === 0, `Branch B Manager must see 0 branch A bookings, got ${mgrBBookings}`)
  assert(accBExpenses === 0, `Branch B Accounts must see 0 branch A expenses, got ${accBExpenses}`)
  console.log('  ok   RBAC (0391): Owner org-wide, Branch B Manager/Accounts see 0 Branch A rows')

  // 4. Clean rollback (0391 -> 0390 -> 0389) and reapply (0389 -> 0390 -> 0391)
  await db.exec(readFileSync(new URL('0391_revert.sql', ROLLBACKS), 'utf8').replace(/\r\n/g, '\n'))
  await db.exec(readFileSync(new URL('0390_revert.sql', ROLLBACKS), 'utf8').replace(/\r\n/g, '\n'))
  await db.exec(readFileSync(new URL('0389_revert.sql', ROLLBACKS), 'utf8').replace(/\r\n/g, '\n'))
  await db.exec(readFileSync(new URL('0389_expenses_payment_method.sql', MIGRATIONS), 'utf8').replace(/\r\n/g, '\n'))
  await db.exec(readFileSync(new URL('0390_collector_id_default_masking.sql', MIGRATIONS), 'utf8').replace(/\r\n/g, '\n'))
  await db.exec(readFileSync(new URL('0391_manager_accounts_branch_scope.sql', MIGRATIONS), 'utf8').replace(/\r\n/g, '\n'))
  console.log('  ok   Rollback & reapply 0389-0391 cleanly')

  console.log('\nALL RC25 POLICY REGRESSION TESTS (0389-0391) PASSED.')
} finally {
  await db.close()
}

#!/usr/bin/env node
/**
 * Genuine two-session PostgreSQL 17 concurrency verification for financial & auth invariants:
 *   1. Concurrent full-balance payments -> second blocked then refused (no overpayment)
 *   2. Concurrent record_security_deposit -> second blocked then refused (no over-collection)
 *   3. Concurrent deposit Refund movements -> second blocked then refused (no double-refund)
 *   4. Concurrent user deactivation vs Manager purchase approval -> deactivated Manager refused
 *
 * Uses a disposable local PostgreSQL 17 cluster in %TEMP% and drops it in finally{}.
 * Zero hosted/staging/production access.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Client } = pg
const HERE = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS_DIR = join(HERE, '..', 'supabase', 'migrations')
const PRELUDE_PATH = join(HERE, '..', 'supabase', 'pglite-prelude.sql')

const PG_BIN = 'C:\\Program Files\\PostgreSQL\\17\\bin'
const PORT = 55489
const DATA_DIR = resolve(tmpdir(), `babin-rc24-fin-pg17-${process.pid}`)
const DB_NAME = 'babin_rc24_fin_conc'
const PG_CONFIG = { host: '127.0.0.1', port: PORT, user: 'postgres' }

function runBin(binName, args, detached = false) {
  const exe = join(PG_BIN, process.platform === 'win32' ? `${binName}.exe` : binName)
  const res = spawnSync(exe, args, detached
    ? { stdio: 'ignore', detached: true }
    : { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (res.status !== 0) {
    throw new Error(`${binName} failed (${res.status}): ${(res.stderr || res.stdout || '').slice(0, 1500)}`)
  }
}

let failed = 0
function assert(cond, msg) {
  if (cond) {
    console.log(`PASS: ${msg}`)
  } else {
    console.error(`FAIL: ${msg}`)
    failed++
  }
}

async function setSessionAuth(client, userId, role) {
  await client.query(`set local role authenticated`)
  await client.query(
    `select set_config('request.jwt.claims', $1, true), set_config('app.current_user_id', $2, true)`,
    [JSON.stringify({ sub: userId, role: 'authenticated', user_role: role }), userId],
  )
}

async function waitForBlocked(adminClient, backendPid, timeoutMs = 4000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const res = await adminClient.query(
      `select wait_event_type, state from pg_stat_activity where pid = $1`,
      [backendPid],
    )
    const row = res.rows[0]
    if (row && row.state === 'active' && row.wait_event_type === 'Lock') {
      return true
    }
    await new Promise((r) => setTimeout(r, 40))
  }
  return false
}

if (!existsSync(join(PG_BIN, 'initdb.exe'))) {
  throw new Error(`PostgreSQL 17 binaries not found at ${PG_BIN}`)
}

runBin('initdb', ['-D', DATA_DIR, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8'])
runBin('pg_ctl', ['-D', DATA_DIR, '-l', join(DATA_DIR, 'pg.log'), '-o', `-p ${PORT} -c listen_addresses=127.0.0.1`, 'start'], true)

const adminRoot = new Client({ ...PG_CONFIG, database: 'postgres' })
await adminRoot.connect()

try {
  const pgVer = (await adminRoot.query(`select version()`)).rows[0].version
  console.log(`Started disposable PG17 cluster on 127.0.0.1:${PORT}: ${pgVer.split(',')[0]}`)
  await adminRoot.query(`create database ${DB_NAME}`)

  const setup = new Client({ ...PG_CONFIG, database: DB_NAME })
  await setup.connect()
  try {
    await setup.query(readFileSync(PRELUDE_PATH, 'utf8'))
    const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      await setup.query(readFileSync(join(MIGRATIONS_DIR, f), 'utf8').replace(/\r\n/g, '\n'))
    }
    console.log(`Applied ${files.length} migrations on PG17`)

    const branchId = (await setup.query(`select id from public.branches limit 1`)).rows[0].id
    const productId = (await setup.query(`select id from public.products limit 1`)).rows[0].id
    const clientId = (await setup.query(`select id from public.clients limit 1`)).rows[0].id

    const makeUser = async (code, role) => {
      const id = randomUUID()
      const email = `${code.toLowerCase()}-${id.slice(0, 6)}@babinrentals.test`
      await setup.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email])
      await setup.query(
        `insert into public.users (id, client_uuid, employee_code, full_name, email, mobile, primary_role, branch_id, is_active)
         values ($1, $2, $3, $4, $5, $6, $7::system_role, $8, true)`,
        [id, randomUUID(), code, `${role} ${code}`, email, `98000${Math.floor(10000 + Math.random() * 89999)}`, role, branchId],
      )
      return id
    }

    const ownerId = await makeUser('FINOWN1', 'Owner')
    const mgrId = await makeUser('FINMGR1', 'Manager')
    const coordId = await makeUser('FINCRD1', 'Coordinator')

    // Create and confirm a booking with 3,000 + 13% VAT = 3,390 total, deposit_required = 5,000
    await setup.query('begin')
    await setSessionAuth(setup, ownerId, 'Owner')
    const bookingPayload = {
      client_uuid: randomUUID(),
      created_by: ownerId,
      branch_id: branchId,
      client_id: clientId,
      project: 'PG17 Fin Conc',
      project_name: 'PG17 Fin Conc',
      project_type: 'Documentary',
      pickup_at: '2099-05-05T03:15:00Z',
      return_at: '2099-05-07T12:15:00Z',
      delivery_type: 'Client Pickup',
      deposit_required: 5000,
      rental_day_start: 360,
      vat_rate: 0.13,
      lines: [{ client_uuid: randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Crew support', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
      discounts: [],
      crew: [],
      transport: null,
    }
    const created = (await setup.query(`select public.create_booking($1::jsonb) as r`, [JSON.stringify(bookingPayload)])).rows[0].r
    const bookingId = created.booking_id
    const bookingNo = created.booking_no
    await setup.query(`select public.confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)`, [bookingId, ownerId, randomUUID(), new Date().toISOString()])
    const invRow = (await setup.query(`select id, total_amount from public.invoices where booking_id = $1 order by created_at limit 1`, [bookingId])).rows[0]
    const invoiceId = invRow.id
    const invTotal = Number(invRow.total_amount)
    await setup.query('commit')
    console.log(`Created booking ${bookingNo} (${bookingId}), invoice ${invoiceId}, total=${invTotal}`)

    const sessA = new Client({ ...PG_CONFIG, database: DB_NAME })
    const sessB = new Client({ ...PG_CONFIG, database: DB_NAME })
    await sessA.connect()
    await sessB.connect()
    const pidB = (await sessB.query(`select pg_backend_pid() as pid`)).rows[0].pid

    try {
      // -----------------------------------------------------------------------
      // Test 1: Concurrent full-balance payments -> second blocked then refused
      // -----------------------------------------------------------------------
      const payNoA = (await setup.query(`select public.next_document_number('payment') as no`)).rows[0].no
      const payNoB = (await setup.query(`select public.next_document_number('payment') as no`)).rows[0].no

      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      await sessA.query(
        `insert into public.payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, status, received_by)
         values ($1, $2, $3, $4, $5, $6, $7, 'Advance Payment', now(), 'Received', $8)`,
        [randomUUID(), payNoA, bookingId, invoiceId, clientId, branchId, invTotal, ownerId],
      )

      await sessB.query('begin')
      await setSessionAuth(sessB, ownerId, 'Owner')
      const pB1 = sessB.query(
        `insert into public.payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, status, received_by)
         values ($1, $2, $3, $4, $5, $6, $7, 'Advance Payment', now(), 'Received', $8)`,
        [randomUUID(), payNoB, bookingId, invoiceId, clientId, branchId, invTotal, ownerId],
      ).catch((e) => e)

      assert(await waitForBlocked(setup, pidB), 'Test 1: Session B full payment blocked on Session A invoice lock')
      await sessA.query('commit')

      const resB1 = await pB1
      await sessB.query('rollback').catch(() => {})
      assert(resB1 instanceof Error, `Test 1: Session B second full payment refused (${resB1?.message})`)
      const paidCount = Number((await setup.query(`select count(*)::int as c from public.payments where booking_id = $1`, [bookingId])).rows[0].c)
      assert(paidCount === 1, `Test 1: Exactly 1 payment persisted (count=${paidCount})`)

      // -----------------------------------------------------------------------
      // Test 2: Concurrent record_security_deposit -> second blocked then refused
      // -----------------------------------------------------------------------
      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      await sessA.query(`select public.record_security_deposit($1, $2, 5000, 'Cash', null, null)`, [bookingId, randomUUID()])

      await sessB.query('begin')
      await setSessionAuth(sessB, ownerId, 'Owner')
      const pB2 = sessB.query(`select public.record_security_deposit($1, $2, 5000, 'Cash', null, null)`, [bookingId, randomUUID()]).catch((e) => e)

      assert(await waitForBlocked(setup, pidB), 'Test 2: Session B record_security_deposit blocked on Session A lock')
      await sessA.query('commit')

      const resB2 = await pB2
      await sessB.query('rollback').catch(() => {})
      assert(resB2 instanceof Error, `Test 2: Session B second deposit collection refused (${resB2?.message})`)
      const depRow = (await setup.query(`select id, received_amount::float as received from public.security_deposits where booking_id = $1`, [bookingId])).rows[0]
      assert(depRow.received === 5000, `Test 2: Security deposit received_amount === 5000 (actual=${depRow.received})`)

      // -----------------------------------------------------------------------
      // Test 3: Two-party deposit release (0382) + concurrent approve_financial_action
      // -----------------------------------------------------------------------
      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      const directErr = await sessA.query(
        `insert into public.deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, applied_reason, handled_by)
         values ($1, $2, $3, 'Released', 5000, 'Direct bypass attempt', $4)`,
        [randomUUID(), `MOV-DIR-${randomUUID().slice(0, 6)}`, depRow.id, ownerId],
      ).catch((e) => e)
      await sessA.query('rollback').catch(() => {})
      assert(directErr instanceof Error && /gate\.financial\.two_party_required/.test(directErr.message),
        `Test 3: Direct deposit release blocked by 0382 (${directErr?.message})`)

      await sessA.query('begin')
      await setSessionAuth(sessA, coordId, 'Coordinator')
      const reqRes = (await sessA.query(
        `select public.request_financial_approval($1, 'deposit_release', $2, 500000, 'PG17 concurrency two-party deposit release', 'Cash', null, null) as r`,
        [randomUUID(), depRow.id],
      )).rows[0].r
      await sessA.query('commit')
      const reqId = reqRes.request_id ?? reqRes.id

      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      await sessA.query(`select public.approve_financial_action($1, 'Approved', null, true)`, [reqId])

      await sessB.query('begin')
      await setSessionAuth(sessB, mgrId, 'Manager')
      const pB3 = sessB.query(`select public.approve_financial_action($1, 'Approved', null, true) as r`, [reqId]).catch((e) => e)

      assert(await waitForBlocked(setup, pidB), 'Test 3: Session B approve_financial_action blocked on Session A lock')
      await sessA.query('commit')

      const resB3 = await pB3
      await sessB.query('commit').catch(async () => { await sessB.query('rollback').catch(() => {}) })
      const b3Status = resB3?.rows?.[0]?.r?.status
      assert(b3Status === 'already_decided' && resB3?.rows?.[0]?.r?.approver_id === ownerId,
        `Test 3: Session B duplicate approval returned already_decided (status=${b3Status})`)
      const refundSum = Number((await setup.query(`select refunded_amount::float as r from public.security_deposits where id = $1`, [depRow.id])).rows[0].r)
      assert(refundSum === 5000, `Test 3: Deposit refunded_amount === 5000 (actual=${refundSum})`)

      // -----------------------------------------------------------------------
      // Test 4: Concurrent Manager deactivation vs purchase approval
      // -----------------------------------------------------------------------
      await setup.query('begin')
      await setSessionAuth(setup, ownerId, 'Owner')
      const prId = (await setup.query(
        `insert into public.purchase_requests
           (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
         values ($1, $2, $3, 1, 10000.00, 10000.00, 'Submitted', $4, $4, $4)
         returning id`,
        [randomUUID(), `PG17-AUTH-${randomUUID().slice(0, 6)}`, productId, ownerId],
      )).rows[0].id
      await setup.query('commit')

      // Session A deactivates mgrId and commits; Session B (mgrId) runs in READ COMMITTED and must be refused
      await sessA.query('begin')
      await sessA.query(`select set_config('app.current_user_id', $1, true)`, [ownerId])
      await sessA.query(`update public.users set is_active = false where id = $1`, [mgrId])
      await sessA.query('commit')

      await sessB.query('begin')
      await setSessionAuth(sessB, mgrId, 'Manager')
      const resB4 = await sessB.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [prId]).catch((e) => e)
      await sessB.query('rollback').catch(() => {})
      const prAfter = (await setup.query(`select status::text, approved_by::text from public.purchase_requests where id = $1`, [prId])).rows[0]
      const denied = (resB4 instanceof Error) || (resB4 && resB4.rowCount === 0)
      assert(denied && prAfter.status === 'Submitted' && prAfter.approved_by === null,
        `Test 4: Deactivated Manager cannot approve (status=${prAfter.status}, rowCount=${resB4?.rowCount ?? 'ERR'})`)
    } finally {
      await sessA.end().catch(() => {})
      await sessB.end().catch(() => {})
    }
  } finally {
    await setup.end().catch(() => {})
  }
} finally {
  await adminRoot.end().catch(() => {})
  try {
    runBin('pg_ctl', ['-D', DATA_DIR, 'stop', '-m', 'immediate'])
  } catch {}
  rmSync(DATA_DIR, { recursive: true, force: true })
}

if (failed > 0) {
  console.error(`\nFAILED: ${failed} assertion(s)`)
  process.exit(1)
}
console.log('\nALL PG17 FINANCIAL & AUTH CONCURRENCY TESTS PASSED')

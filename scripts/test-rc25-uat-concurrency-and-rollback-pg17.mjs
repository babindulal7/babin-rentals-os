#!/usr/bin/env node
/**
 * Genuine two-session PostgreSQL 17 concurrency & full rollback rehearsal for RC25 (0380..0388):
 *   1. Concurrent login lockout (0383): 4 failed attempts, then 2 concurrent service_role
 *      record_login_attempt(email, false) calls -> Session B blocks on Session A FOR UPDATE,
 *      Session A locks account (5th fail), Session B sees locked=true without double-counting.
 *   2. Concurrent delegated two-party financial approvals (0382):
 *      - Self-approval refused even for Owner (requester_id <> auth_user_id())
 *      - Two concurrent approvers on same payment_reversal request -> Session B blocks on
 *        Session A, Session A commits 1 reversal, Session B refused.
 *   3. Full PG17 migration & rollback rehearsal:
 *      - Reverts 0388..0380 in reverse order, then re-applies 0380..0388 cleanly.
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
const ROLLBACKS_DIR = join(HERE, '..', 'supabase', 'rollbacks')
const PRELUDE_PATH = join(HERE, '..', 'supabase', 'pglite-prelude.sql')

const PG_BIN = 'C:\\Program Files\\PostgreSQL\\17\\bin'
const PORT = 55490
const DATA_DIR = resolve(tmpdir(), `babin-rc25-uat-pg17-${process.pid}`)
const DB_NAME = 'babin_rc25_uat_conc'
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
  if (cond) console.log(`PASS: ${msg}`)
  else {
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
    if (row && row.state === 'active' && row.wait_event_type === 'Lock') return true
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

    const ownerId = await makeUser('RC25OWN', 'Owner')
    const mgr1Id = await makeUser('RC25MGR1', 'Manager')
    const mgr2Id = await makeUser('RC25MGR2', 'Manager')

    const sessA = new Client({ ...PG_CONFIG, database: DB_NAME })
    const sessB = new Client({ ...PG_CONFIG, database: DB_NAME })
    await sessA.connect()
    await sessB.connect()
    const pidB = (await sessB.query(`select pg_backend_pid() as pid`)).rows[0].pid

    try {
      // -----------------------------------------------------------------------
      // Test 1: Concurrent Login Lockout (0383)
      // -----------------------------------------------------------------------
      const targetEmail = `lockout-${randomUUID().slice(0, 8)}@babinrentals.test`
      for (let i = 1; i <= 4; i++) {
        await setup.query('begin')
        await setup.query('set local role service_role')
        const r = (await setup.query(`select public.record_login_attempt($1, false) as r`, [targetEmail])).rows[0].r
        await setup.query('commit')
        assert(r.locked === false, `Test 1 (pre-seed ${i}/4): not locked yet`)
      }

      await sessA.query('begin')
      await sessA.query('set local role service_role')
      const resA1 = (await sessA.query(`select public.record_login_attempt($1, false) as r`, [targetEmail])).rows[0].r
      assert(resA1.locked === true && resA1.retry_after_seconds > 0, 'Test 1: 5th attempt locks account in Session A')

      await sessB.query('begin')
      await sessB.query('set local role service_role')
      const pB1 = sessB.query(`select public.record_login_attempt($1, false) as r`, [targetEmail])

      assert(await waitForBlocked(setup, pidB), 'Test 1: Session B record_login_attempt blocked on Session A FOR UPDATE lock')
      await sessA.query('commit')

      const resB1 = (await pB1).rows[0].r
      await sessB.query('commit')
      assert(resB1.locked === true && resB1.retry_after_seconds > 0, 'Test 1: Session B sees locked=true after Session A commits')

      // -----------------------------------------------------------------------
      // Test 2: Concurrent Delegated Two-Party Financial Approval (0382)
      // -----------------------------------------------------------------------
      await setup.query('begin')
      await setSessionAuth(setup, ownerId, 'Owner')
      const created = (await setup.query(`select public.create_booking($1::jsonb) as r`, [JSON.stringify({
        client_uuid: randomUUID(),
        created_by: ownerId,
        branch_id: branchId,
        client_id: clientId,
        project: 'RC25 0382 Conc',
        project_name: 'RC25 0382 Conc',
        project_type: 'Documentary',
        pickup_at: '2099-06-05T03:15:00Z',
        return_at: '2099-06-07T12:15:00Z',
        delivery_type: 'Client Pickup',
        deposit_required: 0,
        rental_day_start: 360,
        vat_rate: 0.13,
        lines: [{ client_uuid: randomUUID(), line_type: 'Service', service_basis: 'Per day', description: 'Crew', qty: 1, days: 3, rate: 1000, discount_amount: 0 }],
        discounts: [],
        crew: [],
        transport: null,
      })])).rows[0].r
      const bookingId = created.booking_id
      await setup.query(`select public.confirm_booking_atomic($1::uuid, $2::uuid, $3::uuid, $4::timestamptz, null)`, [bookingId, ownerId, randomUUID(), new Date().toISOString()])
      const invId = (await setup.query(`select id from public.invoices where booking_id = $1 limit 1`, [bookingId])).rows[0].id
      const payNo = (await setup.query(`select public.next_document_number('payment') as no`)).rows[0].no
      const payId = (await setup.query(
        `insert into public.payments (client_uuid, payment_no, booking_id, invoice_id, client_id, branch_id, amount, payment_type, payment_date, status, received_by)
         values ($1, $2, $3, $4, $5, $6, 2000, 'Advance Payment', now(), 'Received', $7) returning id`,
        [randomUUID(), payNo, bookingId, invId, clientId, branchId, ownerId],
      )).rows[0].id
      await setup.query('commit')

      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      const req = (await sessA.query(
        `select public.request_financial_approval($1, 'payment_reversal', $2, 100000, 'RC25 concurrency test reversal', 'Cash', null, null) as r`,
        [randomUUID(), payId],
      )).rows[0].r
      await sessA.query('commit')
      const reqId = req.request_id ?? req.id

      // Self-approval refused even for Owner
      await sessA.query('begin')
      await setSessionAuth(sessA, ownerId, 'Owner')
      const selfErr = await sessA.query(`select public.approve_financial_action($1, 'Approved', null, false)`, [reqId]).catch((e) => e)
      await sessA.query('rollback').catch(() => {})
      assert(selfErr instanceof Error, `Test 2: Owner self-approval refused (${selfErr?.message})`)

      // Concurrent two-party approvals by Manager 1 and Manager 2 (NPR 1,000 <= Manager limit NPR 25,000)
      await sessA.query('begin')
      await setSessionAuth(sessA, mgr1Id, 'Manager')
      await sessA.query(`select public.approve_financial_action($1, 'Approved', null, false)`, [reqId])

      await sessB.query('begin')
      await setSessionAuth(sessB, mgr2Id, 'Manager')
      const pB2 = sessB.query(`select public.approve_financial_action($1, 'Approved', null, false) as r`, [reqId]).catch((e) => e)

      assert(await waitForBlocked(setup, pidB), 'Test 2: Session B approve_financial_action blocked on Session A lock')
      await sessA.query('commit')

      const resB2 = await pB2
      await sessB.query('commit').catch(async () => { await sessB.query('rollback').catch(() => {}) })
      const b2Status = resB2?.rows?.[0]?.r?.status
      assert(b2Status === 'already_decided' && resB2?.rows?.[0]?.r?.approver_id === mgr1Id,
        `Test 2: Session B duplicate approval returned already_decided (status=${b2Status})`)
      const revCount = Number((await setup.query(`select count(*)::int as c from public.payment_reversals where original_payment_id = $1`, [payId])).rows[0].c)
      assert(revCount === 1, `Test 2: Exactly 1 payment_reversals row persisted (count=${revCount})`)

      // -----------------------------------------------------------------------
      // Test 3: Full PG17 Migration & Rollback Rehearsal (0388..0380 -> 0380..0388)
      // -----------------------------------------------------------------------
      const nums = ['0388', '0387', '0386', '0385', '0384', '0383', '0382', '0381', '0380']
      for (const n of nums) {
        await setup.query(readFileSync(join(ROLLBACKS_DIR, `${n}_revert.sql`), 'utf8').replace(/\r\n/g, '\n'))
      }
      console.log('PASS: Test 3: Reverted 0388..0380 cleanly on PG17')

      const forwardFiles = files.filter((f) => /^038[0-8]_/.test(f)).sort()
      for (const f of forwardFiles) {
        await setup.query(readFileSync(join(MIGRATIONS_DIR, f), 'utf8').replace(/\r\n/g, '\n'))
      }
      console.log(`PASS: Test 3: Re-applied ${forwardFiles.length} migrations (0380..0388) cleanly on PG17`)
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
console.log('\nALL RC25 PG17 CONCURRENCY & ROLLBACK REHEARSAL TESTS PASSED')

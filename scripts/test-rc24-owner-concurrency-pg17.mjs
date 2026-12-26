#!/usr/bin/env node
/**
 * Genuine two-session PostgreSQL 17 concurrency verification for RC24 (0380):
 *   1. Owner activation (committed) vs sole-Owner purchase self-approval -> blocked then REFUSED
 *   2. Owner activation (rolled back) vs sole-Owner purchase self-approval -> blocked then ALLOWED
 *   3. Owner promotion (committed) vs sole-Owner purchase self-approval -> blocked then REFUSED
 *   4. Sole-Owner purchase self-approval first vs Owner activation -> serialized, no deadlock, both COMMIT
 *   5. Concurrent Owner deactivations (2 active Owners) -> serialized, second REFUSED by last-owner guard
 *
 * Uses a disposable local PostgreSQL 17 database and drops it in finally{}.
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
const PORT = 55488
const DATA_DIR = resolve(tmpdir(), `babin-rc24-pg17-${process.pid}`)
const DB_NAME = 'babin_rc24_conc'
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
      `select wait_event_type, wait_event, state from pg_stat_activity where pid = $1`,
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

    const owner1 = await makeUser('PGOWN1', 'Owner')
    const owner2 = await makeUser('PGOWN2', 'Owner')
    const admin1 = await makeUser('PGADM1', 'Admin')

    // Leave owner1 as the sole active Owner.
    await setup.query(`update public.users set is_active = false where primary_role = 'Owner' and id <> $1`, [owner1])

    const makePr = async (suffix) => {
      await setup.query('begin')
      await setSessionAuth(setup, owner1, 'Owner')
      const res = await setup.query(
        `insert into public.purchase_requests
           (client_uuid, pr_no, product_id, quantity, estimated_unit_cost, total_estimated_cost, status, requested_by, created_by, updated_by)
         values ($1, $2, $3, 1, 50000.00, 50000.00, 'Submitted', $4, $4, $4)
         returning id`,
        [randomUUID(), `PG17-${suffix}-${randomUUID().slice(0, 6)}`, productId, owner1],
      )
      await setup.query('commit')
      return res.rows[0].id
    }

    const pr1 = await makePr('1')
    const pr2 = await makePr('2')
    const pr3 = await makePr('3')
    const pr4 = await makePr('4')

    const sessA = new Client({ ...PG_CONFIG, database: DB_NAME })
    const sessB = new Client({ ...PG_CONFIG, database: DB_NAME })
    await sessA.connect()
    await sessB.connect()
    const pidA = (await sessA.query(`select pg_backend_pid() as pid`)).rows[0].pid
    const pidB = (await sessB.query(`select pg_backend_pid() as pid`)).rows[0].pid

    try {
      // -----------------------------------------------------------------------
      // Test 1: Owner activation (committed) vs sole-Owner purchase self-approval
      // -----------------------------------------------------------------------
      await sessB.query('begin')
      await sessB.query(`select set_config('app.current_user_id', $1, true)`, [owner1])
      await sessB.query(`update public.users set is_active = true where id = $1`, [owner2])

      await sessA.query('begin')
      await setSessionAuth(sessA, owner1, 'Owner')
      const pA1 = sessA.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [pr1]).catch((e) => e)

      assert(await waitForBlocked(setup, pidA), 'Test 1: Session A blocked on Session B Owner activation lock')
      await sessB.query('commit')

      const resA1 = await pA1
      await sessA.query('rollback').catch(() => {})
      assert(resA1 instanceof Error && /gate\.purchase\.self_approval/.test(resA1.message),
        `Test 1: Session A refused after Owner activation commit (${resA1?.message})`)
      const row1 = (await setup.query(`select status::text, approved_by::text from public.purchase_requests where id = $1`, [pr1])).rows[0]
      assert(row1.status === 'Submitted' && row1.approved_by === null, 'Test 1: pr1 remains Submitted with approved_by=null')

      // -----------------------------------------------------------------------
      // Test 2: Owner activation (rolled back) vs sole-Owner purchase self-approval
      // -----------------------------------------------------------------------
      await setup.query(`update public.users set is_active = false where id = $1`, [owner2])

      await sessB.query('begin')
      await sessB.query(`select set_config('app.current_user_id', $1, true)`, [owner1])
      await sessB.query(`update public.users set is_active = true where id = $1`, [owner2])

      await sessA.query('begin')
      await setSessionAuth(sessA, owner1, 'Owner')
      const pA2 = sessA.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [pr2])

      assert(await waitForBlocked(setup, pidA), 'Test 2: Session A blocked on Session B Owner activation lock')
      await sessB.query('rollback')

      await pA2
      await sessA.query('commit')
      const row2 = (await setup.query(`select status::text, approved_by::text from public.purchase_requests where id = $1`, [pr2])).rows[0]
      assert(row2.status === 'Approved' && row2.approved_by === owner1,
        'Test 2: pr2 Approved by owner1 after Session B rolled back activation')

      // -----------------------------------------------------------------------
      // Test 3: Owner promotion (committed) vs sole-Owner purchase self-approval
      // -----------------------------------------------------------------------
      await sessB.query('begin')
      await sessB.query(`select set_config('app.current_user_id', $1, true)`, [owner1])
      await sessB.query(`update public.users set primary_role = 'Owner'::system_role where id = $1`, [admin1])

      await sessA.query('begin')
      await setSessionAuth(sessA, owner1, 'Owner')
      const pA3 = sessA.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [pr3]).catch((e) => e)

      assert(await waitForBlocked(setup, pidA), 'Test 3: Session A blocked on Session B Owner promotion lock')
      await sessB.query('commit')

      const resA3 = await pA3
      await sessA.query('rollback').catch(() => {})
      assert(resA3 instanceof Error && /gate\.purchase\.self_approval/.test(resA3.message),
        `Test 3: Session A refused after Owner promotion commit (${resA3?.message})`)
      const row3 = (await setup.query(`select status::text, approved_by::text from public.purchase_requests where id = $1`, [pr3])).rows[0]
      assert(row3.status === 'Submitted' && row3.approved_by === null, 'Test 3: pr3 remains Submitted with approved_by=null')

      // -----------------------------------------------------------------------
      // Test 4: Purchase self-approval first vs Owner activation (no deadlock)
      // -----------------------------------------------------------------------
      await setup.query(`update public.users set primary_role = 'Admin'::system_role where id = $1`, [admin1])

      await sessA.query('begin')
      await setSessionAuth(sessA, owner1, 'Owner')
      await sessA.query(`update public.purchase_requests set status = 'Approved' where id = $1`, [pr4])

      await sessB.query('begin')
      await sessB.query(`select set_config('app.current_user_id', $1, true)`, [owner1])
      const pB4 = sessB.query(`update public.users set is_active = true where id = $1`, [owner2])

      assert(await waitForBlocked(setup, pidB), 'Test 4: Session B Owner activation blocked on Session A purchase self-approval lock')
      await sessA.query('commit')
      await pB4
      await sessB.query('commit')

      const row4 = (await setup.query(`select status::text, approved_by::text from public.purchase_requests where id = $1`, [pr4])).rows[0]
      const own2Row = (await setup.query(`select is_active, deactivated_at from public.users where id = $1`, [owner2])).rows[0]
      assert(row4.status === 'Approved' && row4.approved_by === owner1 && own2Row.is_active === true && own2Row.deactivated_at === null,
        'Test 4: pr4 Approved by owner1 and owner2 activated cleanly without deadlock')

      // -----------------------------------------------------------------------
      // Test 5: Concurrent Owner deactivations (2 active Owners -> last-owner guard)
      // -----------------------------------------------------------------------
      await sessA.query('begin')
      await sessA.query(`select set_config('app.current_user_id', $1, true)`, [owner1])
      await sessA.query(`update public.users set is_active = false where id = $1`, [owner2])

      await sessB.query('begin')
      await sessB.query(`select set_config('app.current_user_id', $1, true)`, [owner2])
      const pB5 = sessB.query(`update public.users set is_active = false where id = $1`, [owner1]).catch((e) => e)

      assert(await waitForBlocked(setup, pidB), 'Test 5: Session B Owner deactivation blocked on Session A Owner deactivation lock')
      await sessA.query('commit')

      const resB5 = await pB5
      await sessB.query('rollback').catch(() => {})
      assert(resB5 instanceof Error && /gate\.users\.last_owner/.test(resB5.message),
        `Test 5: Second concurrent Owner deactivation refused by last-owner guard (${resB5?.message})`)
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
console.log('\nALL PG17 TWO-SESSION CONCURRENCY TESTS PASSED')

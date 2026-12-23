#!/usr/bin/env node
// RC-19 security negatives. Builds the migration chain under PGlite, seeds two client identities,
// a staff account whose email matches a client's portal email, and one collector, one ID document,
// one profile per client. Then checks what each role may read and write on the client identity tables.
//
// A denied write passes only when the database refuses it (privilege or policy error) or affects zero
// rows, AND the target table is byte-identical before and after. An allowed write must succeed.
// Writes run inside begin/rollback, so the seeded state is never changed by a test.
//
// RC19_SKIP=0331,0330 builds the chain without those migrations, to reproduce the defects first.
// Exit status 1 on any failed case, 2 if the migration chain does not build.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const OUT = process.env.RC19_OUT || join(ROOT, 'rc19-negatives-result.json')
const SKIP = (process.env.RC19_SKIP || '').split(',').map((s) => s.trim()).filter(Boolean)

const U = {
  Owner: '00000000-0000-4000-8000-00000000e001',
  Admin: '00000000-0000-4000-8000-00000000e002',
  Manager: '00000000-0000-4000-8000-00000000e003',
  Coordinator: '00000000-0000-4000-8000-00000000e004',
  Warehouse: '00000000-0000-4000-8000-00000000e005',
  Accounts: '00000000-0000-4000-8000-00000000e006',
  Technician: '00000000-0000-4000-8000-00000000e007',
  Driver: '00000000-0000-4000-8000-00000000e008',
  Client: '00000000-0000-4000-8000-00000000e009',
  ClientB: '00000000-0000-4000-8000-00000000e00a', // portal identity of client B; no users row
  EmailMatchStaff: '00000000-0000-4000-8000-00000000e00b', // staff row whose email equals client A's portal email
  NewPortal: '00000000-0000-4000-8000-00000000e00c', // a portal identity with no profile yet
}
const STAFF = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Accounts', 'Technician', 'Driver']
const STAFF_CAN_WRITE_COLLECTORS = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician']
const STAFF_CAN_WRITE_DOCS = ['Owner', 'Admin', 'Manager', 'Coordinator']
const CLIENT_A = '00000000-0000-4000-8000-00000000f301'
const CLIENT_B = '00000000-0000-4000-8000-00000000f302'
const PORTAL_A_EMAIL = 'portal-client-a@babinrentals.test'
const PORTAL_B_EMAIL = 'portal-client-b@babinrentals.test'
const BRANCH_B = '00000000-0000-4000-8000-00000000f303'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))

const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
const chainFailures = []
const skipped = []
for (const f of files) {
  if (SKIP.some((s) => f.startsWith(s + '_'))) { skipped.push(f); continue }
  try {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  } catch (e) {
    chainFailures.push({ file: f, error: String(e.message).split('\n')[0] })
    await db.exec('rollback').catch(() => {})
  }
}
if (chainFailures.length) {
  console.log('MIGRATION CHAIN FAILED (exit 2)')
  for (const x of chainFailures) console.log('  ' + x.file + ': ' + x.error)
  process.exit(2)
}
console.log(`chain built: ${files.length - skipped.length} applied, ${skipped.length} skipped${skipped.length ? ' (' + skipped.join(', ') + ')' : ''}`)

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]
const errText = (e) => String(e && e.message ? e.message : e).split('\n')[0]

// ---- seed, as the database owner (bypasses RLS on purpose) ----
await db.exec('reset role')
const owner = U.Owner
const BRANCH = (await one('select id from branches order by created_at limit 1')).id

const staffRows = [...STAFF.map((r) => [r, U[r], r]), ['Client', U.Client, 'Client'], ['EmailMatchStaff', U.EmailMatchStaff, 'Warehouse']]
for (const [i, [label, id, primary]] of staffRows.entries()) {
  const email = label === 'EmailMatchStaff' ? PORTAL_A_EMAIL : `rc19-${label.toLowerCase()}@babinrentals.test`
  await db.query(
    `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true, $1)
     on conflict (id) do nothing`,
    [id, 'RC19-' + String(i + 1).padStart(3, '0'), email, 'RC19 ' + label, '98190000' + String(i + 1).padStart(2, '0'), primary, BRANCH],
  )
}

// second branch, after the users it names as creator
await db.query(
  `insert into branches (id, client_uuid, branch_code, name, address, phone, created_by)
   values ($1, gen_random_uuid(), 'BR-RC19B', 'RC19 Branch B', 'RC19 address', '+9779800000990', $2)
   on conflict (id) do nothing`,
  [BRANCH_B, owner],
)

for (const [id, name, phone] of [[CLIENT_A, 'RC19 Client A', '+9779800000101'], [CLIENT_B, 'RC19 Client B', '+9779800000102']]) {
  await db.query(
    `insert into clients (id, client_uuid, client_code, name, phone, created_by)
     values ($1, gen_random_uuid(), next_document_number('client'), $2, $3, $4)
     on conflict (id) do nothing`,
    [id, name, phone, owner],
  )
}
for (const [uid, email] of [[U.Client, 'rc19-client-login@babinrentals.test'], [U.ClientB, PORTAL_B_EMAIL], [U.NewPortal, 'rc19-new-portal@babinrentals.test']]) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now()) on conflict (id) do nothing`, [uid, email])
}
for (const [client, uid, email] of [[CLIENT_A, U.Client, PORTAL_A_EMAIL], [CLIENT_B, U.ClientB, PORTAL_B_EMAIL]]) {
  await db.query(
    `insert into portal_users (client_uuid, client_id, auth_user_id, email, status, self_registered_at)
     values (gen_random_uuid(), $1, $2, $3, 'Active', now()) on conflict do nothing`,
    [client, uid, email],
  )
}
for (const [uid, name, phone, docNo] of [[U.Client, 'RC19 Client A', '+9779800000201', 'NP-RC19-A-1111'], [U.ClientB, 'RC19 Client B', '+9779800000202', 'NP-RC19-B-2222']]) {
  await db.query(
    `insert into online_profiles (auth_uid, name, phone, id_doc_type, id_doc_number)
     values ($1, $2, $3, 'citizenship', $4) on conflict (auth_uid) do nothing`,
    [uid, name, phone, docNo],
  )
}
const COLL_A = (await one(
  `insert into client_collectors (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by)
   values (gen_random_uuid(), $1, 'RC19 Collector A', '+9779811000001', '1st AC', 'driving_licence', 'DL-RC19-A-1', $2)
   returning id`,
  [CLIENT_A, owner],
)).id
const DOC_A = (await one(
  `insert into client_id_documents (client_uuid, client_id, id_type, id_number, created_by, verified_by)
   values (gen_random_uuid(), $1, 'citizenship_card', 'NP-RC19-DOC-A-4321', $2, $2)
   returning id`,
  [CLIENT_A, owner],
)).id

// bookings in both branches, one open file, one file that will be locked with a reference on it
const bookingSql = `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
  values (gen_random_uuid(), next_document_number('booking'), $1, $2, '2099-12-01T04:00:00Z', '2099-12-03T04:00:00Z', 'Client Pickup', 'Quote', $3, $3)
  returning id`
const BOOK_OWN = (await one(bookingSql, [CLIENT_A, BRANCH, owner])).id
const BOOK_OTHER = (await one(bookingSql, [CLIENT_A, BRANCH_B, owner])).id
const evidenceFileSql = `insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
  values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, $1, 'Image', 'jpeg', 100, 'Damage', $2) returning id`
const FILE_OPEN = (await one(evidenceFileSql, ['rc19-open.jpg', owner])).id
const FILE_LOCKED = (await one(evidenceFileSql, ['rc19-locked.jpg', owner])).id
const REF_LOCKED = (await one(
  `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
   values (gen_random_uuid(), $1, 'Damage', $2, null, $3) returning id`,
  [FILE_LOCKED, BOOK_OWN, owner],
)).id
// Stage 11 Closed sets locked_at on the file (0003). Set here as the owner, before any test runs.
await db.query('update evidence_files set locked_at = now() where id = $1', [FILE_LOCKED])

// ---- role switch, same shape as scripts/e2e-lifecycle.mjs ----
const RESET = `reset role; select set_config('app.current_user_id', '', false);
  select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`
async function asRole(role, fn) {
  const uid = U[role]
  await db.exec(`set role authenticated;
    select set_config('app.current_user_id', '${uid}', false);
    select set_config('request.jwt.claim.sub', '${uid}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);`)
  try {
    return await fn()
  } finally {
    await db.exec('rollback').catch(() => {})
    await db.exec(RESET)
  }
}
async function asAnon(fn) {
  await db.exec(`set role anon;
    select set_config('app.current_user_id', '', false);
    select set_config('request.jwt.claim.sub', '', false);
    select set_config('request.jwt.claim.role', 'anon', false);`)
  try {
    return await fn()
  } finally {
    await db.exec('rollback').catch(() => {})
    await db.exec(RESET)
  }
}
const runner = (role) => (role === 'anon' ? (fn) => asAnon(fn) : (fn) => asRole(role, fn))

async function checksum(table) {
  await db.exec('reset role')
  const r = await one(`select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) as h, count(*)::int as n from ${table} t`)
  return r.h + ':' + r.n
}

const results = []
const push = (name, ok, detail) => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(70)} ${detail}`)
}

// read: the rows returned must satisfy expectFn
async function readCase(name, role, sql, params, expectFn) {
  await runner(role)(async () => {
    try {
      const r = await db.query(sql, params)
      push(name, expectFn(r.rows), `rows=${r.rows.length} values=${JSON.stringify(r.rows.slice(0, 2).map((x) => Object.values(x)[0]))}`)
    } catch (e) {
      push(name, false, 'ERROR ' + errText(e))
    }
  })
}

// read that must be refused by the database (column or table privilege)
async function readDenyCase(name, role, sql, params) {
  await runner(role)(async () => {
    try {
      const r = await db.query(sql, params)
      push(name, false, `expected refusal, got rows=${r.rows.length}`)
    } catch (e) {
      push(name, true, 'refused: ' + errText(e))
    }
  })
}

// write: 'allow' must succeed with at least one row affected; 'deny' must be refused or affect zero rows,
// and the target table must be unchanged afterwards.
async function writeCase(name, role, expect, sql, params, table) {
  const before = table ? await checksum(table) : null
  await runner(role)(async () => {
    await db.exec('begin')
    let outcome = { error: null, affected: 0 }
    try {
      const r = await db.query(sql, params)
      outcome = { error: null, affected: r.affectedRows ?? 0 }
    } catch (e) {
      outcome = { error: errText(e), affected: 0 }
    } finally {
      await db.exec('rollback').catch(() => {})
    }
    if (expect === 'allow') {
      push(name, !outcome.error && outcome.affected >= 1, outcome.error ? 'ERROR ' + outcome.error : `affected=${outcome.affected}`)
    } else {
      push(name, outcome.error !== null || outcome.affected === 0, outcome.error ? 'REFUSED ' + outcome.error : `affected=${outcome.affected} (expected 0)`)
    }
  })
  if (table) {
    const after = await checksum(table)
    if (after !== before) push(name + ' [no mutation]', false, `table changed ${before} -> ${after}`)
  }
}

// RPC that must succeed for the caller and return the row it owns
async function rpcCase(name, role, sql, params, expectFn) {
  await runner(role)(async () => {
    await db.exec('begin')
    try {
      const r = await db.query(sql, params)
      push(name, expectFn(r.rows), `rows=${r.rows.length} ${JSON.stringify(r.rows.slice(0, 1).map((x) => Object.values(x)[0]))}`)
    } catch (e) {
      push(name, false, 'ERROR ' + errText(e))
    } finally {
      await db.exec('rollback').catch(() => {})
    }
  })
}

const OP = 'public.online_profiles'
const CC = 'public.client_collectors'
const CID = 'public.client_id_documents'

// ---- RC-19.3 / RC-19.2: online_profiles, base table and masking view ----
console.log('\n== online_profiles (base table and view)')
await readCase('R-OP-1 Client A reads only its own profile row', 'Client', `select auth_uid from ${OP}`, [], (rows) => rows.length === 1)
await readCase('R-OP-2 Client B reads no profile of client A', 'ClientB', `select auth_uid from ${OP} where auth_uid = $1`, [U.Client], (rows) => rows.length === 0)
for (const r of ['Owner', 'Admin', 'Manager']) {
  await readCase(`R-OP-3 ${r} reads the base table (both profiles)`, r, `select count(*)::int as n from ${OP}`, [], (rows) => rows[0].n >= 2)
}
await readCase('R-OP-4 Coordinator reads no base-table profile (view only)', 'Coordinator', `select count(*)::int as n from ${OP}`, [], (rows) => rows[0].n === 0)
for (const r of ['Accounts', 'Warehouse', 'Technician', 'Driver']) {
  await readCase(`R-OP-5 ${r} reads no base-table profile`, r, `select count(*)::int as n from ${OP}`, [], (rows) => rows[0].n === 0)
}
await readCase('R-OP-6 anon reads no base-table profile', 'anon', `select count(*)::int as n from ${OP}`, [], (rows) => rows[0].n === 0)
await readCase('R-OPV-1 Client A reads its own profile through the view', 'Client', 'select auth_uid from public.online_profiles_v', [], (rows) => rows.length === 1)
await readCase('R-OPV-2 Coordinator reads client A id_doc_number masked in the view', 'Coordinator', 'select id_doc_number from public.online_profiles_v where auth_uid = $1', [U.Client], (rows) => rows.length === 1 && String(rows[0].id_doc_number).startsWith('\u2022\u2022\u2022\u2022'))
await readCase('R-OPV-3 Owner reads client A id_doc_number in full through the view', 'Owner', 'select id_doc_number from public.online_profiles_v where auth_uid = $1', [U.Client], (rows) => rows.length === 1 && rows[0].id_doc_number === 'NP-RC19-A-1111')
await writeCase('D-OP-1 Client A cannot update its own profile row', 'Client', 'deny', `update ${OP} set name = 'Hacked' where auth_uid = $1`, [U.Client], OP)
await writeCase('D-OP-2 Client A cannot delete its own profile row', 'Client', 'deny', `delete from ${OP} where auth_uid = $1`, [U.Client], OP)
await writeCase('D-OP-3 Client A cannot insert a profile for a new identity', 'Client', 'deny', `insert into ${OP} (auth_uid, name, phone) values ($1, 'New', '+9779800000299')`, [U.NewPortal], OP)
for (const r of STAFF) {
  await writeCase(`D-OP-4 ${r} cannot update a client profile directly`, r, 'deny', `update ${OP} set name = 'Staff edit' where auth_uid = $1`, [U.Client], OP)
}
await writeCase('D-OP-5 anon cannot update a client profile', 'anon', 'deny', `update ${OP} set name = 'Anon' where auth_uid = $1`, [U.Client], OP)
await rpcCase('A-OP-1 Client A saves its own profile through online_profile_save', 'Client', 'select * from public.online_profile_save(p_name => $1, p_phone => $2)', ['RC19 Client A renamed', '+9779800000201'], (rows) => rows.length === 1)

// ---- RC-19.2: client_collectors ----
console.log('\n== client_collectors')
await readCase('R-CC-1 Client A reads its own collector rows', 'Client', `select count(*)::int as n from ${CC} where client_id = $1`, [CLIENT_A], (rows) => rows[0].n === 1)
await readCase('R-CC-2 Client B reads no collector of client A', 'ClientB', `select count(*)::int as n from ${CC} where client_id = $1`, [CLIENT_A], (rows) => rows[0].n === 0)
for (const r of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician']) {
  await readCase(`R-CC-3 ${r} reads collector rows of client A`, r, `select count(*)::int as n from ${CC} where client_id = $1`, [CLIENT_A], (rows) => rows[0].n === 1)
}
await readCase('R-CC-4 Driver reads no collector without an open booking', 'Driver', `select count(*)::int as n from ${CC} where client_id = $1`, [CLIENT_A], (rows) => rows[0].n === 0)
await readDenyCase('R-CC-5 nobody reads collector id_number from the base table (column grant)', 'Owner', `select id_number from ${CC}`, [])
for (const r of STAFF_CAN_WRITE_COLLECTORS) {
  await writeCase(`A-CC-1 ${r} inserts a collector with an id number`, r, 'allow', `insert into ${CC} (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by) values (gen_random_uuid(), $1, 'RC19 New', '+9779811000077', '2nd AC', 'driving_licence', 'DL-RC19-NEW', $2)`, [CLIENT_A, U[r]], CC)
}
for (const r of ['Accounts', 'Driver', 'Client']) {
  await writeCase(`D-CC-1 ${r} cannot insert a collector`, r, 'deny', `insert into ${CC} (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by) values (gen_random_uuid(), $1, 'RC19 Blocked', '+9779811000078', '2nd AC', 'driving_licence', 'DL-RC19-BLK', $2)`, [CLIENT_A, owner], CC)
}
await writeCase('D-CC-2 Client B cannot insert a collector for client A', 'ClientB', 'deny', `insert into ${CC} (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by) values (gen_random_uuid(), $1, 'RC19 Blocked B', '+9779811000079', '2nd AC', 'driving_licence', 'DL-RC19-BLKB', $2)`, [CLIENT_A, owner], CC)
for (const r of STAFF_CAN_WRITE_COLLECTORS) {
  await writeCase(`A-CC-2 ${r} updates a collector of client A`, r, 'allow', `update ${CC} set name = 'RC19 Collector A edited' where id = $1`, [COLL_A], CC)
}
for (const r of ['Accounts', 'Driver', 'Client']) {
  await writeCase(`D-CC-3 ${r} cannot update the collector of client A`, r, 'deny', `update ${CC} set name = 'Blocked' where id = $1`, [COLL_A], CC)
}
for (const r of ['Owner', 'Client']) {
  await writeCase(`D-CC-4 ${r} cannot delete a collector (privilege)`, r, 'deny', `delete from ${CC} where id = $1`, [COLL_A], CC)
}

// ---- RC-19.2 / RC-19.3: client_id_documents and the masking views ----
console.log('\n== client_id_documents')
await readDenyCase('R-CID-1 nobody reads id_number from the base table (column grant)', 'Owner', `select id_number from ${CID}`, [])
await readCase('R-CIDV-1 Owner reads the full ID number in the view', 'Owner', 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 1 && rows[0].id_number === 'NP-RC19-DOC-A-4321')
await readCase('R-CIDV-2 Coordinator reads the last four digits only', 'Coordinator', 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 1 && String(rows[0].id_number).endsWith('4321') && String(rows[0].id_number).startsWith('\u2022'))
await readCase('R-CIDV-3 Accounts reads the last four digits only', 'Accounts', 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 1 && String(rows[0].id_number).startsWith('\u2022'))
for (const r of ['Warehouse', 'Technician', 'Driver']) {
  await readCase(`R-CIDV-4 ${r} reads no ID document row`, r, 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 0)
}
await readCase('R-CIDV-5 Client A reads its own ID number in full', 'Client', 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 1 && rows[0].id_number === 'NP-RC19-DOC-A-4321')
await readCase('R-CIDV-6 Client B reads no ID document of client A', 'ClientB', 'select id_number from public.client_id_documents_v where client_id = $1', [CLIENT_A], (rows) => rows.length === 0)
await readDenyCase('R-CIDV-7 anon reads no ID document view', 'anon', 'select id_number from public.client_id_documents_v', [])
for (const r of STAFF_CAN_WRITE_DOCS) {
  await writeCase(`A-CID-1 ${r} records an ID document`, r, 'allow', `insert into ${CID} (client_uuid, client_id, id_type, id_number, created_by, verified_by) values (gen_random_uuid(), $1, 'passport', 'P-RC19-NEW', $2, $2)`, [CLIENT_A, U[r]], CID)
  await writeCase(`A-CID-2 ${r} updates an ID document`, r, 'allow', `update ${CID} set notes = 'RC19 check' where id = $1`, [DOC_A], CID)
}
for (const r of ['Warehouse', 'Accounts', 'Technician', 'Driver', 'Client']) {
  await writeCase(`D-CID-1 ${r} cannot record an ID document`, r, 'deny', `insert into ${CID} (client_uuid, client_id, id_type, id_number, created_by, verified_by) values (gen_random_uuid(), $1, 'passport', 'P-RC19-BLK', $2, $2)`, [CLIENT_A, U[r]], CID)
  await writeCase(`D-CID-2 ${r} cannot update an ID document`, r, 'deny', `update ${CID} set notes = 'blocked' where id = $1`, [DOC_A], CID)
}
for (const r of ['Owner', 'Client']) {
  await writeCase(`D-CID-3 ${r} cannot delete an ID document (privilege)`, r, 'deny', `delete from ${CID} where id = $1`, [DOC_A], CID)
}

// ---- RC-16 / R-1221.9: a staff account must not acquire client permissions through email matching ----
console.log('\n== email matching (auth_client_id)')
await readCase('R-EM-1 a staff account whose email matches client A resolves to no client', 'EmailMatchStaff', 'select public.auth_client_id() as c', [], (rows) => rows[0].c === null)
await readCase('R-EM-2 Client A still resolves to its own client', 'Client', 'select public.auth_client_id() as c', [], (rows) => rows[0].c === CLIENT_A)

// ---- RC-19.4: evidence isolation and immutability ----
console.log('\n== evidence (RC-19.4)')
const linkSql = `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
  values (gen_random_uuid(), $1, 'Damage', $2, null, $3)`
const REFS = 'public.evidence_references'
const EFILES = 'public.evidence_files'
for (const r of ['Owner', 'Admin', 'Manager']) {
  await writeCase(`A-EV-1 ${r} links evidence to a booking in another branch`, r, 'allow', linkSql, [FILE_OPEN, BOOK_OTHER, U[r]], REFS)
}
for (const r of ['Warehouse', 'Technician']) {
  await writeCase(`A-EV-2 ${r} links evidence to a booking in its own branch`, r, 'allow', linkSql, [FILE_OPEN, BOOK_OWN, U[r]], REFS)
  await writeCase(`D-EV-1 ${r} cannot link evidence to a booking in another branch`, r, 'deny', linkSql, [FILE_OPEN, BOOK_OTHER, U[r]], REFS)
}
for (const r of ['Coordinator', 'Accounts', 'Driver', 'Client']) {
  await writeCase(`D-EV-2 ${r} cannot link evidence`, r, 'deny', linkSql, [FILE_OPEN, BOOK_OWN, U[r]], REFS)
}
await writeCase('D-EV-3 anon cannot link evidence', 'anon', 'deny', linkSql, [FILE_OPEN, BOOK_OWN, owner], REFS)
await writeCase('D-EV-4 Owner cannot link a new reference to a locked file', 'Owner', 'deny', linkSql, [FILE_LOCKED, BOOK_OWN, owner], REFS)
await writeCase('D-EV-5 Owner cannot reassign the locked reference to an open file', 'Owner', 'deny', 'update public.evidence_references set evidence_file_id = $1 where id = $2', [FILE_OPEN, REF_LOCKED], REFS)
await writeCase('D-EV-6 Owner cannot soft-remove the reference of a locked file', 'Owner', 'deny', "update public.evidence_references set removed_at = now(), removal_reason = 'rc19' where id = $1", [REF_LOCKED], REFS)
await writeCase('D-EV-7 Owner cannot hard-delete the reference of a locked file', 'Owner', 'deny', 'delete from public.evidence_references where id = $1', [REF_LOCKED], REFS)
await writeCase('D-EV-8 Owner cannot change a locked file', 'Owner', 'deny', "update public.evidence_files set original_filename = 'rc19-edited.jpg' where id = $1", [FILE_LOCKED], EFILES)
await writeCase('D-EV-9 Owner cannot soft-remove a locked file', 'Owner', 'deny', "update public.evidence_files set removed_at = now(), removal_reason = 'rc19' where id = $1", [FILE_LOCKED], EFILES)
await writeCase('A-EV-3 Owner may change an open file', 'Owner', 'allow', "update public.evidence_files set original_filename = 'rc19-open-edited.jpg' where id = $1", [FILE_OPEN], EFILES)

// ---- RC-19.5: financial authority (R-1220.5: deposit release is Owner-only until an approved figure is set) ----
console.log('\n== financial authority (RC-19.5)')
const DEP_A = (await one(
  `insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount)
   values (gen_random_uuid(), 'DEP-RC19-1', $1, $2, $3, 1000) returning id`,
  [BOOK_OWN, CLIENT_A, BRANCH],
)).id
await db.query(`insert into deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
  values (gen_random_uuid(), 'DM-RC19-HELD', $1, 'Received', 1000, $2)`, [DEP_A, owner])
const CATEGORY = (await one('select id from expense_categories order by created_at limit 1')).id
const EXP_A = (await one(
  `insert into expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, description, status, created_by)
   values (gen_random_uuid(), 'EXP-RC19-1', $1, $2, 'RC19 vendor', 100, 'RC19 expense by accounts', 'Pending Approval', $3) returning id`,
  [CATEGORY, BRANCH, U.Accounts],
)).id
const EXP_O = (await one(
  `insert into expenses (client_uuid, expense_no, category_id, branch_id, vendor_name, amount, description, status, created_by)
   values (gen_random_uuid(), 'EXP-RC19-2', $1, $2, 'RC19 vendor 2', 50, 'RC19 expense by owner', 'Pending Approval', $3) returning id`,
  [CATEGORY, BRANCH, U.Owner],
)).id
const DEPMOV = 'public.deposit_movements'
const EXPS = 'public.expenses'
const releaseSql = `insert into public.deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
  values (gen_random_uuid(), $1, $2, 'Released', 10, $3)`
for (const r of ['Admin', 'Manager', 'Accounts', 'Coordinator', 'Warehouse']) {
  await writeCase(`D-DEP-1 ${r} cannot release a deposit`, r, 'deny', releaseSql, [`DM-RC19-${r}`, DEP_A, U[r]], DEPMOV)
}
await writeCase('A-DEP-1 Owner may release a deposit', 'Owner', 'allow', releaseSql, ['DM-RC19-OWNER', DEP_A, U.Owner], DEPMOV)
// RULING 2026-12-23 (R-1223.2): a received deposit goes through record_security_deposit; the direct insert is refused.
// Accounts recording one through the action is proven in scripts/test-record-deposit.mjs.
await writeCase('D-DEP-2 Accounts cannot write a received deposit around the action', 'Accounts', 'deny',
  `insert into public.deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, handled_by)
   values (gen_random_uuid(), 'DM-RC19-RCV', $1, 'Received', 10, $2)`, [DEP_A, U.Accounts], DEPMOV)
await writeCase('D-EXP-1 Accounts cannot approve an expense it created', 'Accounts', 'deny',
  "update public.expenses set status = 'Approved' where id = $1", [EXP_A], EXPS)
await writeCase('D-EXP-2 Owner cannot approve an expense it created', 'Owner', 'deny',
  "update public.expenses set status = 'Approved' where id = $1", [EXP_O], EXPS)
await writeCase('D-EXP-3 Warehouse cannot approve an expense', 'Warehouse', 'deny',
  "update public.expenses set status = 'Approved' where id = $1", [EXP_A], EXPS)
await writeCase('A-EXP-1 Owner approves an expense created by Accounts', 'Owner', 'allow',
  "update public.expenses set status = 'Approved' where id = $1", [EXP_A], EXPS)

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} cases passed`)
writeFileSync(OUT, JSON.stringify({
  files: files.length,
  skipped,
  passed: results.length - failed.length,
  total: results.length,
  failed: failed.map((f) => ({ name: f.name, detail: f.detail })),
  results,
}, null, 2))
console.log('wrote ' + OUT)
await db.close()
process.exitCode = failed.length ? 1 : 0

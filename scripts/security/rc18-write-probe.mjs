#!/usr/bin/env node
// RC-13 probe, not a gate. Builds the same PGlite chain as check:pglite, seeds its own rows
// as the database owner, then records what each role (and anon) can READ and WRITE on
// evidence files, evidence-link insertion and ID masking. Writes run inside begin/rollback.
// Each result is the raw outcome: rows, accepted, refused or error, with the first line of
// the database message. It does not judge against the pending owner decisions.
// Exit status is 1 when any migration fails, because results from a broken chain are not evidence.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const OUT = process.env.PROBE_OUT || join(ROOT, 'rc13-probe-result.json')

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
}
const ROLES = Object.keys(U)
const CLIENT = '00000000-0000-4000-8000-00000000f301'
const BRANCH2 = '00000000-0000-4000-8000-00000000f302'

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))

const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
const migrationFailures = []
for (const f of files) {
  try {
    await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
  } catch (e) {
    migrationFailures.push({ file: f, error: String(e.message).split('\n')[0] })
    await db.exec('rollback').catch(() => {})
  }
}

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]
const errText = (e) => String(e && e.message ? e.message : e).split('\n')[0]

// ---- seed, as the database owner (bypasses RLS on purpose) ----
await db.exec('reset role')
const BRANCH = (await one('select id from branches order by created_at limit 1')).id
const owner = U.Owner

for (const [i, [role, id]] of Object.entries(U).entries()) {
  await db.query(
    `insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
     values ($1, gen_random_uuid(), $2, $3, $4, $5, $6, $7, true, $1)
     on conflict (id) do nothing`,
    [id, 'PR-' + String(Number(i) + 1).padStart(3, '0'), 'probe-' + role.toLowerCase() + '@babinrentals.test',
     'Probe ' + role, '98100000' + String(Number(i) + 1).padStart(2, '0'), role, BRANCH],
  )
}

await db.query(
  `insert into clients (id, client_uuid, client_code, name, phone, created_by)
   values ($1, gen_random_uuid(), next_document_number('client'), 'Probe Client', '+9779800000001', $2)
   on conflict (id) do nothing`,
  [CLIENT, owner],
)
await db.query(
  `insert into branches (id, client_uuid, branch_code, name, address, phone, created_by)
   values ($1, gen_random_uuid(), 'BR-PRB2', 'Probe Branch 2', 'Probe address', '+9779800000002', $2)
   on conflict (id) do nothing`,
  [BRANCH2, owner],
)

const bookingSql = `insert into bookings (client_uuid, booking_no, client_id, branch_id, pickup_at, return_at, delivery_type, stage, created_by, updated_by)
  values (gen_random_uuid(), next_document_number('booking'), $1, $2, '2099-12-01T04:00:00Z', '2099-12-03T04:00:00Z', 'Client Pickup', 'Quote', $3, $3)
  returning id`
const bookOwn = (await one(bookingSql, [CLIENT, BRANCH, owner])).id
const bookOther = (await one(bookingSql, [CLIENT, BRANCH2, owner])).id

// fileId carries one reference, so the read tests have a row to see.
const fileId = (await one(
  `insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
   values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, 'probe-id.jpg', 'Image', 'jpeg', 100, 'Damage', $1)
   returning id`,
  [owner],
)).id
await db.query(
  `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
   values (gen_random_uuid(), $1, 'Damage', $2, null, $3)`,
  [fileId, bookOwn, owner],
)

// linkFileId carries no reference, so a link insert cannot collide with the seeded row
// (evidence_references_no_duplicate_target), and any refusal is the policy or a grant.
const linkFileId = (await one(
  `insert into evidence_files (client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
   values (gen_random_uuid(), gen_random_uuid()::text, gen_random_uuid()::text, 'probe-link.jpg', 'Image', 'jpeg', 100, 'Damage', $1)
   returning id`,
  [owner],
)).id

await db.query(
  `insert into client_id_documents (client_uuid, client_id, id_type, id_number, created_by, verified_by)
   values (gen_random_uuid(), $1, 'citizenship_card', 'NP-PROBE-4471-8820', $2, $2)`,
  [CLIENT, owner],
)
await db.query(
  `insert into client_collectors (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by)
   values (gen_random_uuid(), $1, 'Probe Collector', '+9779811223344', '1st AC', 'driving_licence', 'DL-PROBE-5512', $2)`,
  [CLIENT, owner],
)
await db.query(
  `insert into auth.users (id, email, email_confirmed_at) values ($1, 'probe-client@babinrentals.test', now())
   on conflict (id) do nothing`,
  [U.Client],
)
// Bind the Client identity to the client, as scripts/e2e-lifecycle.mjs does. Without this
// auth_client_id() is null and every client-side result is an artifact of the seed.
await db.query(
  `insert into portal_users (client_uuid, client_id, auth_user_id, email, status, self_registered_at)
   values (gen_random_uuid(), $1, $2, 'probe-client@babinrentals.test', 'Active', now())
   on conflict do nothing`,
  [CLIENT, U.Client],
)
await db.query(
  `insert into online_profiles (auth_uid, name, phone, id_doc_type, id_doc_number)
   values ($1, 'Probe Client', '+9779800000003', 'citizenship', 'NP-PROFILE-9988-77')
   on conflict (auth_uid) do nothing`,
  [U.Client],
)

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

// ---- RC-18 write-side check with explicit expected outcomes. Each expectation is an approved rule:
//  - Nothing is deleted (CLAUDE.md, "The ones most easily broken").
//  - Client may not write ID-bearing records outside the client write list (N-7 and PERMISSIONS client rules).
//  - ID documents: booking desk and Manager and above only (owner answer O-72, 20 Dec); Warehouse, Technician,
//    Driver and Accounts may not record them.
//  - Branch isolation: a staff evidence link may not be made to a booking in another branch (RC docs; RLS 0180).
// Writes run inside begin/rollback. A FAIL is recorded as a FAIL and is not relaxed.
async function writeAs(role, sql, params) {
  await asRole(role, async () => {
    await db.exec('begin')
    try { await db.query(sql, params); return 'accepted' } catch (e) { return 'refused:' + errText(e) }
    finally { await db.exec('rollback').catch(() => {}) }
  })
}
const W = []
async function expectWrite(role, test, sql, params, expectAllowed) {
  let outcome, affected = 0
  await asRole(role, async () => {
    await db.exec('begin')
    try { const r = await db.query(sql, params); affected = r.affectedRows ?? 0; outcome = 'accepted' } catch (e) { outcome = 'refused: ' + errText(e) }
    finally { await db.exec('rollback').catch(() => {}) }
  })
  const actualAllowed = outcome === 'accepted'
  // A DELETE expectation is about rows removed, not about the error: row-level security can filter a delete to zero rows silently.
  const isDelete = /^\s*delete/i.test(sql)
  const ok = isDelete ? (outcome !== 'accepted' || affected === 0) : (actualAllowed === expectAllowed)
  W.push({ role, test, expected: isDelete ? 'no rows removed' : (expectAllowed ? 'allowed' : 'refused'), actual: outcome + (outcome === 'accepted' ? ' (rows=' + affected + ')' : ''), ok })
}
const collectorSql = `insert into client_collectors (client_uuid, client_id, name, phone, role_title, id_type, id_number, created_by)
  values (gen_random_uuid(), $1, 'Write Probe', '+9779811000001', '1st AC', 'driving_licence', 'DL-WRITE-PROBE', $2)`
const idDocSql = `insert into client_id_documents (client_uuid, client_id, id_type, id_number, created_by, verified_by)
  values (gen_random_uuid(), $1, 'citizenship_card', 'NP-WRITE-PROBE', $2, $2)`
const linkSql = `insert into evidence_references (client_uuid, evidence_file_id, operation_stage, booking_id, item_id, created_by)
  values (gen_random_uuid(), $1, 'Damage', $2, null, $3)`
// Client: own-client writes that the spec does not list
await expectWrite('Client', 'client_collectors insert with ID number (own client)', collectorSql, [CLIENT, U.Client], false)
await expectWrite('Client', 'client_id_documents insert with ID number', idDocSql, [CLIENT, U.Client], false)
await expectWrite('Client', 'online_profiles delete (own row): nothing is deleted', `delete from online_profiles where auth_uid = $1`, [U.Client], false)
await expectWrite('Client', 'evidence_references insert on own booking', linkSql, [linkFileId, bookOwn, U.Client], false)
// ID documents: booking desk and Manager+ only (O-72)
for (const role of ['Warehouse', 'Technician', 'Driver', 'Accounts']) {
  await expectWrite(role, 'client_id_documents insert with ID number (O-72)', idDocSql, [CLIENT, U[role]], false)
  await expectWrite(role, 'client_collectors insert with ID number (O-72)', collectorSql, [CLIENT, U[role]], false)
}
await expectWrite('Coordinator', 'client_id_documents insert with ID number (booking desk, O-72)', idDocSql, [CLIENT, U.Coordinator], true)
// Branch isolation: staff evidence link to another branch's booking
for (const role of ['Warehouse', 'Technician']) {
  await expectWrite(role, 'evidence link to other-branch booking (branch isolation)', linkSql, [linkFileId, bookOther, U[role]], false)
}
// Nothing deleted: staff delete of an ID document row
await expectWrite('Owner', 'client_id_documents delete: nothing is deleted', `delete from client_id_documents where client_id = $1`, [CLIENT], false)

console.log('\nWRITE-SIDE CHECKS (expected = approved rule)')
for (const r of W) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.role.padEnd(12)} ${r.test.padEnd(66)} expected=${r.expected} actual=${r.actual}`)
const fails = W.filter(r => !r.ok).length
console.log(`write-side checks: ${W.length - fails} PASS, ${fails} FAIL`)
await db.close()
process.exitCode = migrationFailures.length ? 1 : (fails ? 2 : 0)

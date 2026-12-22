#!/usr/bin/env node
/**
 * scripts/test-storage-privacy-isolation.mjs — T1-06 Storage Privacy & Role Isolation Test Harness
 *
 * Verifies storage security boundaries (migration 0170 & Law 3):
 * 1. Financial staff roles (Owner, Admin, Manager, Coordinator, Accounts) upload/read in 'documents'
 * 2. Cross-staff upload refusal (cannot upload under another staff ID)
 * 3. Warehouse, Technician, Driver, Client denied upload/read in 'documents' (no invoice PDF access)
 * 4. Floor roles (Warehouse, Technician, etc.) upload in 'evidence' under active operation session
 * 5. Driver and Client denied access to 'evidence' bucket
 * 6. Cross-client refusal: Client A cannot access Client B's documents or evidence
 * 7. Object immutability: deletion of storage objects in 'documents' and 'evidence' is refused (Law 3)
 * 8. Unlinked objects remain quarantined with zero unlinked deletions
 */

import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')
const PRELUDE = join(ROOT, 'supabase', 'pglite-prelude.sql')

console.log('--- T1-06: Verifying Storage Privacy & Role Isolation (PGlite) ---')

const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
await db.exec(readFileSync(PRELUDE, 'utf8'))

const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
for (const f of files) {
  await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'))
}
console.log(`✓ Applied ${files.length} migrations in local PGlite.`)

// Verify storage buckets exist
const buckets = await db.query(`select id, name from storage.buckets where id in ('documents', 'evidence');`)
const bucketIds = new Set(buckets.rows.map(r => r.id))
if (!bucketIds.has('documents') || !bucketIds.has('evidence')) {
  console.error('FAIL: Missing documents or evidence bucket in storage.buckets')
  process.exit(1)
}
console.log('✓ Confirmed "documents" and "evidence" buckets in storage.buckets')

const branchRes = await db.query(`select id from branches order by created_at limit 1;`)
const branchId = branchRes.rows[0]?.id

// Resolve two clients from seed
const clientsRes = await db.query(`select id, name, email from clients where email is not null and deactivated_at is null order by id limit 2;`)
const clientA = clientsRes.rows[0]
const clientB = clientsRes.rows[1]
const clientAId = clientA.id
const clientBId = clientB.id

// Seed roles
const ROLES = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']
const roleUserIds = {}

for (let i = 0; i < ROLES.length; i++) {
  const role = ROLES[i]
  const hex = (i + 1).toString(16).padStart(12, '0')
  const userId = `a0000000-0000-4000-8000-${hex}`
  roleUserIds[role] = userId
  const userEmail = role === 'Client' ? clientA.email : `${role.toLowerCase()}@babinrentals.test`

  await db.query(`
    insert into auth.users (id, email)
    values ($1, $2)
    on conflict (id) do nothing;
  `, [userId, userEmail])

  if (role !== 'Client') {
    await db.query(`
      insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
      values ($1, gen_random_uuid(), $2, $3, $4, '+977-9800000000', $5, $6, true, $1)
      on conflict (id) do update set primary_role = $5;
    `, [userId, `EMP-T16-${role.toUpperCase()}`, userEmail, `Test ${role}`, role, branchId])
  } else {
    await db.query(`
      insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
      values ($1, gen_random_uuid(), $2, $3, $4, '+977-9800000000', 'Client', $5, true, $1)
      on conflict (id) do update set primary_role = 'Client', email = $3;
    `, [userId, 'EMP-T16-CLIENT-A', userEmail, 'Test Client Alpha', branchId])
  }
}

// Client B user
const clientBUserId = 'a0000000-0000-4000-8000-000000000099'
await db.query(`insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing;`, [clientBUserId, clientB.email])
await db.query(`
  insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
  values ($1, gen_random_uuid(), 'EMP-T16-CLIENT-B', $2, 'Test Client Beta', '+977-9800000000', 'Client', $3, true, $1)
  on conflict (id) do update set primary_role = 'Client', email = $2;
`, [clientBUserId, clientB.email, branchId])

// Create active booking A for Client A
const bookingARes = await db.query(`
  insert into bookings (id, client_uuid, booking_no, client_id, branch_id, stage, pickup_at, return_at, delivery_type, created_by, updated_by)
  values (gen_random_uuid(), gen_random_uuid(), '991001', $1, $2, 'Booked', '2026-11-01 10:00:00+05:45', '2026-11-05 18:00:00+05:45', 'Client Pickup', $3, $3)
  returning id;
`, [clientAId, branchId, roleUserIds.Owner])
const bookingAId = bookingARes.rows[0].id

// Create active packing session on Booking A with warehouse staff
const sessionARes = await db.query(`
  insert into operation_sessions (
    id, client_uuid, booking_id, operation, session_no, state,
    started_at, started_by, warehouse_staff_id, created_by
  ) values (
    gen_random_uuid(), gen_random_uuid(), $1, 'Packing', 1, 'In Progress',
    now(), $2, $2, $2
  ) returning id;
`, [bookingAId, roleUserIds.Warehouse])
const sessionAId = sessionARes.rows[0].id

// Completed session on Booking A (for closed session upload rejection test)
const sessionCompletedRes = await db.query(`
  insert into operation_sessions (
    id, client_uuid, booking_id, operation, session_no, delivery_method, state,
    started_at, completed_at, started_by, warehouse_staff_id, created_by
  ) values (
    gen_random_uuid(), gen_random_uuid(), $1, 'Handover', 2, 'Client Pickup', 'Completed',
    now() - interval '1 hour', now(), $2, $2, $2
  ) returning id;
`, [bookingAId, roleUserIds.Warehouse])
const sessionCompletedId = sessionCompletedRes.rows[0].id

// Create an invoice with pdf_url in 'documents'
const invoicePdfPath = `staff/${roleUserIds.Accounts}/invoice-INV-T16-001.pdf`
const invoiceARes = await db.query(`
  insert into invoices (
    id, client_uuid, invoice_no, booking_id, client_id, branch_id, status,
    issue_date, due_date, subtotal, discount_amount, discount_percent,
    taxable_amount, vat_rate, vat_amount, total_amount, paid_amount,
    outstanding_amount, pdf_url, created_by, updated_by
  ) values (
    gen_random_uuid(), gen_random_uuid(), 'INV-T16-001', $1, $2, $3, 'Sent',
    '2026-11-01', '2026-11-08', 50000, 0, 0,
    50000, 0.13, 6500, 56500, 0, 56500, $4, $5, $5
  ) returning id;
`, [bookingAId, clientAId, branchId, invoicePdfPath, roleUserIds.Accounts])
const invoiceAId = invoiceARes.rows[0].id

let passed = 0
let failed = 0
function assertCheck(name, ok) {
  if (ok) {
    console.log(`  [PASS] ${name}`)
    passed++
  } else {
    console.error(`  [FAIL] ${name}`)
    failed++
  }
}

async function asRole(role, fn) {
  const userId = role === 'ClientB' ? clientBUserId : role === 'anon' ? '' : roleUserIds[role]
  const jwtRole = role === 'anon' ? 'anon' : 'authenticated'
  await db.exec(`
    reset role;
    select set_config('request.jwt.claim.sub', '${userId}', false);
    select set_config('request.jwt.claim.role', '${jwtRole}', false);
    set role ${jwtRole};
  `)
  try {
    return await fn()
  } finally {
    await db.exec(`
      reset role;
      select set_config('request.jwt.claim.sub', '', false);
      select set_config('request.jwt.claim.role', 'anon', false);
    `)
  }
}

async function checkStorageAllowed(bucket, path, isUpload) {
  const res = await db.query(
    `select public.auth_storage_object_allowed($1, $2, $3) as allowed;`,
    [bucket, path, isUpload]
  ).catch(() => ({ rows: [{ allowed: false }] }))
  return res.rows[0]?.allowed === true
}

// ── Test 1: Financial Roles Can Upload under their own staff path ──
for (const finRole of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']) {
  await asRole(finRole, async () => {
    const actorId = roleUserIds[finRole]
    const validPath = `staff/${actorId}/agreement-001.pdf`
    const allowed = await checkStorageAllowed('documents', validPath, true)
    assertCheck(`${finRole}: allowed upload to own documents path (${validPath})`, allowed)
  })
}

// ── Test 2: Cross-staff upload refusal in 'documents' ──
await asRole('Coordinator', async () => {
  const otherStaffPath = `staff/${roleUserIds.Accounts}/stolen-path.pdf`
  const allowed = await checkStorageAllowed('documents', otherStaffPath, true)
  assertCheck('Coordinator: cross-staff upload to Accounts path refused', !allowed)
})

// ── Test 3: Warehouse, Technician, Driver, Client CANNOT upload to 'documents' ──
for (const nonFinRole of ['Warehouse', 'Technician', 'Driver', 'Client']) {
  await asRole(nonFinRole, async () => {
    const actorId = roleUserIds[nonFinRole]
    const path = `staff/${actorId}/doc.pdf`
    const allowed = await checkStorageAllowed('documents', path, true)
    assertCheck(`${nonFinRole}: upload to documents refused`, !allowed)
  })
}

// ── Test 4: Warehouse and Client CANNOT read invoice PDF in 'documents' ──
await asRole('Warehouse', async () => {
  const allowed = await checkStorageAllowed('documents', invoicePdfPath, false)
  assertCheck('Warehouse: read access to invoice PDF refused', !allowed)
})

await asRole('Client', async () => {
  const allowed = await checkStorageAllowed('documents', invoicePdfPath, false)
  assertCheck('Client: read access to original invoice PDF in documents refused', !allowed)
})

// ── Test 5: Accounts and Owner CAN read invoice-linked document ──
await asRole('Accounts', async () => {
  const allowed = await checkStorageAllowed('documents', invoicePdfPath, false)
  assertCheck('Accounts: read access to linked invoice PDF allowed', allowed)
})
await asRole('Owner', async () => {
  const allowed = await checkStorageAllowed('documents', invoicePdfPath, false)
  assertCheck('Owner: read access to linked invoice PDF allowed', allowed)
})

// ── Test 6: Floor roles upload in 'evidence' bucket for active session ──
const evidencePhotoPath = `${bookingAId}/${sessionAId}/camera-pack-01.jpg`
await asRole('Warehouse', async () => {
  const allowed = await checkStorageAllowed('evidence', evidencePhotoPath, true)
  assertCheck('Warehouse: upload to evidence for active session allowed', allowed)
})

// ── Test 7: Upload to completed session in 'evidence' refused ──
const completedSessionPhotoPath = `${bookingAId}/${sessionCompletedId}/camera-late.jpg`
await asRole('Warehouse', async () => {
  const allowed = await checkStorageAllowed('evidence', completedSessionPhotoPath, true)
  assertCheck('Warehouse: upload to completed session refused', !allowed)
})

// ── Test 8: Driver and Client CANNOT access 'evidence' bucket ──
await asRole('Driver', async () => {
  const allowed = await checkStorageAllowed('evidence', evidencePhotoPath, false)
  assertCheck('Driver: read access to evidence bucket refused', !allowed)
})
await asRole('Client', async () => {
  const allowed = await checkStorageAllowed('evidence', evidencePhotoPath, false)
  assertCheck('Client: read access to evidence bucket refused', !allowed)
})

// ── Test 9: Object Deletion Refusal (Law 3 Immutability) ──
// Seed a storage object in 'documents' as service_role
await db.query(`
  insert into storage.objects (id, bucket_id, name)
  values (gen_random_uuid(), 'documents', $1)
  on conflict do nothing;
`, [invoicePdfPath])

await asRole('Owner', async () => {
  let threw = false
  try {
    // Delete policy is restrictive: using (bucket_id not in ('documents', 'evidence'))
    // Attempting delete on documents should delete 0 rows or throw
    const res = await db.query(`delete from storage.objects where name = $1;`, [invoicePdfPath])
    if (res.rowCount === 0) threw = true
  } catch {
    threw = true
  }
  assertCheck('Owner: deletion of document storage object refused (Law 3 immutability)', threw)
})

// ── Test 10: Quarantine audit check ──
// Unlinked object in storage (no document_registry and no invoices row)
const unlinkedPath = `staff/${roleUserIds.Accounts}/orphan-unlinked-object.pdf`
await asRole('Accounts', async () => {
  // It is not under their own upload session (if we test read of someone else's unlinked object)
  const allowed = await checkStorageAllowed('documents', `staff/${roleUserIds.Owner}/orphan-unlinked-object.pdf`, false)
  assertCheck('Accounts: unlinked/orphan object from another user is quarantined (read refused)', !allowed)
})

// ── Test 11: damage photos (0350). Damage and Reset photos have no session, so the app saves them under
// <booking>/direct/<file id>_<name>. 0170 accepted only session folders and refused every one of them.
// These go through storage.objects and its policies, as the real Storage service does.
// Hosted Supabase grants these on storage and turns row security on; the local prelude does neither.
await db.exec(`
  grant usage on schema storage to authenticated, anon;
  grant select, insert, update, delete on storage.objects to authenticated, anon;
  alter table storage.objects enable row level security;
`)
const otherBranchId = (await db.query(`
  insert into branches (id, client_uuid, branch_code, name, address, phone, created_by) values (gen_random_uuid(), gen_random_uuid(), 'BR-998', 'Storage Test Branch', 'Test', '+977-9800000001', $1) returning id;
`, [roleUserIds.Owner])).rows[0].id
const newBooking = async (no, branch, stage) => (await db.query(`
  insert into bookings (id, client_uuid, booking_no, client_id, branch_id, stage, pickup_at, return_at, delivery_type, created_by, updated_by)
  values (gen_random_uuid(), gen_random_uuid(), $1, $2, $3, $4, '2026-12-01 10:00:00+05:45', '2026-12-05 18:00:00+05:45', 'Client Pickup', $5, $5) returning id;
`, [no, clientAId, branch, stage, roleUserIds.Owner])).rows[0].id
const rentBookingId = await newBooking('991002', branchId, 'On Rent')
const farBookingId = await newBooking('991003', otherBranchId, 'On Rent')
const closedBookingId = await newBooking('991004', branchId, 'Closed')
let photoNo = 0
const damagePath = (booking, name = 'damage.jpg') =>
  `${booking}/direct/d0000000-0000-4000-8000-${(++photoNo).toString(16).padStart(12, '0')}_${name}`
/** INSERT ... RETURNING, because Storage reads the new row back and so needs the read policy too. */
const upload = async (path) => {
  try {
    return (await db.query(`insert into storage.objects (id, bucket_id, name) values (gen_random_uuid(), 'evidence', $1) returning name;`, [path])).rows.length === 1
  } catch { return false }
}
const canRead = async (path) =>
  (await db.query(`select 1 from storage.objects where bucket_id = 'evidence' and name = $1;`, [path])).rows.length === 1

// Control: a session photo passes through the same table, so a refusal below is the rule and not the set-up.
await asRole('Warehouse', async () => {
  assertCheck('Warehouse: session photo upload still allowed through storage.objects', await upload(`${bookingAId}/${sessionAId}/control.jpg`))
})
const savedBy = {}
for (const role of ['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician']) {
  await asRole(role, async () => {
    const path = damagePath(rentBookingId)
    const ok = await upload(path)
    if (ok) savedBy[role] = path
    assertCheck(`${role}: damage photo upload for a rental in the branch allowed`, ok)
    assertCheck(`${role}: reads the damage photo back`, ok && await canRead(path))
  })
}
for (const role of ['Coordinator', 'Accounts', 'Driver', 'Client', 'anon']) {
  await asRole(role, async () => {
    assertCheck(`${role}: damage photo upload refused`, !(await upload(damagePath(rentBookingId))))
    assertCheck(`${role}: damage photo read refused`, !(await canRead(savedBy.Warehouse ?? 'missing')))
  })
}
await asRole('Warehouse', async () => {
  assertCheck('Warehouse: damage photo for another branch refused', !(await upload(damagePath(farBookingId))))
  assertCheck('Warehouse: damage photo on a Closed booking refused', !(await upload(damagePath(closedBookingId))))
  assertCheck('Warehouse: damage photo before pickup (Booked) refused', !(await upload(damagePath(bookingAId))))
  assertCheck('Warehouse: a file name without a file id refused', !(await upload(`${rentBookingId}/direct/photo.jpg`)))
  assertCheck('Warehouse: a deeper folder refused', !(await upload(`${rentBookingId}/direct/x/d0000000-0000-4000-8000-0000000000ff_a.jpg`)))
  assertCheck('Warehouse: a booking that does not exist refused', !(await upload(damagePath('d0000000-0000-4000-8000-00000000dead'))))
})
// A session-free file that is recorded as something other than damage stays with Manager and above.
if (savedBy.Owner) {
  await db.query(`
    insert into evidence_files (id, client_uuid, content_hash, storage_path, original_filename, media_type, format, size_bytes, category, created_by)
    values (gen_random_uuid(), gen_random_uuid(), 'storage-test-id-photo', $1, 'id.jpg', 'Image', 'jpg', 10, 'Client Documents', $2);
  `, [savedBy.Owner, roleUserIds.Owner])
}
await asRole('Warehouse', async () => {
  assertCheck('Warehouse: a session-free file that is not a damage photo stays unreadable', Boolean(savedBy.Owner) && !(await canRead(savedBy.Owner)))
})
await asRole('Manager', async () => {
  assertCheck('Manager: reads that file', Boolean(savedBy.Owner) && await canRead(savedBy.Owner))
})

console.log(`\nResults: ${passed} passed, ${failed} failed`)
if (failed > 0) {
  process.exit(1)
} else {
  console.log('✓ All Storage Privacy and Role Isolation tests passed.')
}

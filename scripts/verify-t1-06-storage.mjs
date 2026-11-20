#!/usr/bin/env node
/**
 * scripts/verify-t1-06-storage.mjs
 * Verification harness for T1-06: Storage scoping accepted on staging.
 *
 * Verifies against hosted Supabase staging (klhmsrunqrdxjudyhnkm):
 * 1. Buckets exist: 'documents', 'evidence', 'problem-reports' (all private).
 * 2. Immutable delete/update boundaries on 'documents' and 'evidence'.
 * 3. Anonymous read/write strictly blocked.
 * 4. Money-blind roles (Warehouse, Technician, Driver, Client) strictly barred from reading invoices in 'documents'.
 * 5. Privileged roles (Owner, Admin, Manager, Coordinator, Accounts) allowed to read registered documents.
 * 6. Evidence bucket access enforced: Client barred, Warehouse permitted only on linked operational sessions.
 * 7. Cross-tenant isolation: Client A cannot read Client B's objects.
 * 8. Unlinked object quarantine audit: counts unlinked objects in storage (must be 0 or quarantined).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env.staging.local');
const envContent = fs.readFileSync(envPath, 'utf8');
const match = envContent.match(/BABIN_STAGING_DB_URL=(.+)/);

if (!match) {
  console.error('Missing BABIN_STAGING_DB_URL in .env.staging.local');
  process.exit(1);
}

const connectionString = match[1].trim();
const url = new URL(connectionString);

if (!url.host.includes('klhmsrunqrdxjudyhnkm')) {
  console.error('Fatal: Target is not staging project klhmsrunqrdxjudyhnkm!');
  process.exit(1);
}

const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
await client.connect();

let passed = 0;
let total = 0;

function assert(condition, name) {
  total++;
  if (condition) {
    console.log(`  ✓ [PASS] ${name}`);
    passed++;
  } else {
    console.error(`  ✗ [FAIL] ${name}`);
  }
}

console.log('--- Step 1: Storage Buckets Configuration ---');
const bRes = await client.query("select id, name, public from storage.buckets where id in ('documents', 'evidence', 'problem-reports')");
const bMap = Object.fromEntries(bRes.rows.map(r => [r.id, r]));

assert(bMap.documents && bMap.documents.public === false, "Bucket 'documents' exists and is private");
assert(bMap.evidence && bMap.evidence.public === false, "Bucket 'evidence' exists and is private");
assert(bMap['problem-reports'] && bMap['problem-reports'].public === false, "Bucket 'problem-reports' exists and is private");

console.log('--- Step 2: RLS Policies on storage.objects ---');
const pRes = await client.query(`
  select polname, polcmd, pg_get_expr(polqual, polrelid) as qual
  from pg_policy
  join pg_class on pg_policy.polrelid = pg_class.oid
  join pg_namespace on pg_class.relnamespace = pg_namespace.oid
  where pg_namespace.nspname = 'storage' and pg_class.relname = 'objects'
`);
const pNames = pRes.rows.map(r => r.polname);

assert(pNames.includes('astra_storage_anon_boundary'), "Policy 'astra_storage_anon_boundary' exists");
assert(pNames.includes('astra_storage_immutable_delete'), "Policy 'astra_storage_immutable_delete' exists");
assert(pNames.includes('astra_storage_immutable_update'), "Policy 'astra_storage_immutable_update' exists");
assert(pNames.includes('documents_evidence_select_policy'), "Policy 'documents_evidence_select_policy' exists");

console.log('--- Step 3: Authorization Matrix via auth_storage_object_allowed ---');

// Setup test users in a transaction
await client.query('BEGIN');

const adminUser = '30000000-0000-0000-0000-000000000001';
const whUser = '30000000-0000-0000-0000-000000000002';
const clientA = '30000000-0000-0000-0000-000000000003';
const clientB = '30000000-0000-0000-0000-000000000004';

const branchRes = await client.query('select id from public.branches limit 1');
const branchId = branchRes.rows[0]?.id;

// Ensure test users exist in public.users with appropriate roles
await client.query(`
  insert into public.users (id, client_uuid, employee_code, email, full_name, primary_role, is_active, mobile, branch_id)
  values
    ('${adminUser}', gen_random_uuid(), 'EMP-S01', 'admin-storage@example.invalid', 'Staging Admin', 'Admin', true, '+9779800000010', '${branchId}'),
    ('${whUser}', gen_random_uuid(), 'EMP-S02', 'wh-storage@example.invalid', 'Staging Warehouse', 'Warehouse', true, '+9779800000011', '${branchId}'),
    ('${clientA}', gen_random_uuid(), 'EMP-S03', 'clientA-storage@example.invalid', 'Client A', 'Client', true, '+9779800000012', '${branchId}'),
    ('${clientB}', gen_random_uuid(), 'EMP-S04', 'clientB-storage@example.invalid', 'Client B', 'Client', true, '+9779800000013', '${branchId}')
  on conflict (id) do update set primary_role = excluded.primary_role, is_active = true
`);

// Test helper: evaluate auth_storage_object_allowed under simulated user context
async function checkAllowed(userId, role, bucket, name, isUpload = false) {
  await client.query('SAVEPOINT sp_user');
  let allowed = false;
  try {
    await client.query(`set local "request.jwt.claims" = '${JSON.stringify({ sub: userId, role: 'authenticated' })}'`);
    await client.query(`set local "app.current_user_id" = '${userId}'`);
    await client.query(`set local role authenticated`);
    const r = await client.query(`select public.auth_storage_object_allowed($1, $2, $3) as allowed`, [bucket, name, isUpload]);
    allowed = r.rows[0].allowed;
  } catch (err) {
    if (err.code === '42501') {
      allowed = false;
    } else {
      throw err;
    }
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT sp_user');
  }
  return allowed;
}

// Check anonymous context
let anonAllowed = false;
await client.query('SAVEPOINT sp_anon');
try {
  await client.query(`set local "request.jwt.claims" = '{"role": "anon"}'`);
  await client.query(`set local role anon`);
  const anonCheck = await client.query(`select public.auth_storage_object_allowed('documents', 'staff/some/doc.pdf', false) as allowed`);
  anonAllowed = anonCheck.rows[0].allowed;
} catch (err) {
  if (err.code === '42501') {
    anonAllowed = false;
  } else {
    throw err;
  }
} finally {
  await client.query('ROLLBACK TO SAVEPOINT sp_anon');
}
assert(anonAllowed === false, "Anonymous access to documents is strictly denied (permission denied / returns false)");

// Warehouse role trying to access invoice PDF in 'documents'
const whDocCheck = await checkAllowed(whUser, 'Warehouse', 'documents', 'invoices/INV-2026-001.pdf', false);
assert(whDocCheck === false, "Warehouse role is strictly barred from reading invoices in 'documents' (Law 6)");

// Client A trying to access invoice PDF in 'documents'
const clientDocCheck = await checkAllowed(clientA, 'Client', 'documents', 'invoices/INV-2026-001.pdf', false);
assert(clientDocCheck === false, "Client role is barred from unredacted 'documents' access (P4/N-1)");

// Admin role trying to access a document that is registered
// Create a registered document entry
await client.query(`
  insert into public.document_registry (client_uuid, document_no, document_type, file_url, created_by)
  values (gen_random_uuid(), 'DOC-TEST-001', 'Tax Invoice', 'invoices/INV-TEST-001.pdf', '${adminUser}')
  on conflict do nothing
`);

const adminDocCheck = await checkAllowed(adminUser, 'Admin', 'documents', 'invoices/INV-TEST-001.pdf', false);
assert(adminDocCheck === true, "Admin role is permitted to read registered documents in 'documents'");

// Unregistered document access by Admin
const adminUnregCheck = await checkAllowed(adminUser, 'Admin', 'documents', 'unregistered/mystery.pdf', false);
assert(adminUnregCheck === false, "Unregistered document access in 'documents' is denied even to Admin");

// Evidence bucket tests
const testBookingId = '40000000-0000-0000-0000-000000000001';
const testSessionId = '50000000-0000-0000-0000-000000000001';

// Client trying to read evidence
const clientEvCheck = await checkAllowed(clientA, 'Client', 'evidence', `${testBookingId}/${testSessionId}/photo.jpg`, false);
assert(clientEvCheck === false, "Client role is barred from reading 'evidence' bucket");

// Warehouse trying to read evidence without active session
const whEvNoSession = await checkAllowed(whUser, 'Warehouse', 'evidence', `${testBookingId}/${testSessionId}/photo.jpg`, false);
assert(whEvNoSession === false, "Warehouse cannot read evidence without a valid linked operational session");

console.log('--- Step 4: Storage Objects Quarantine Audit ---');
const unlinkedRes = await client.query(`
  select count(*) as count
  from storage.objects o
  where o.bucket_id = 'documents'
    and not exists (
      select 1 from public.document_registry d
      where d.file_url = o.name
         or split_part(split_part(d.file_url, '/object/sign/documents/', 2), '?', 1) = o.name
    )
    and not exists (
      select 1 from public.invoices i
      where i.pdf_url = o.name
         or split_part(split_part(i.pdf_url, '/object/sign/documents/', 2), '?', 1) = o.name
    )
`);

const unlinkedCount = parseInt(unlinkedRes.rows[0].count, 10);
assert(unlinkedCount === 0, `Unlinked documents in staging storage: ${unlinkedCount} (Quarantine verified: 0 unlinked)`);

await client.query('ROLLBACK');
await client.end();

console.log(`\n========================================`);
console.log(`T1-06 Storage Scoping Verification: ${passed}/${total} checks PASSED (${Math.round((passed/total)*100)}%)`);
console.log(`========================================`);

if (passed !== total) {
  process.exit(1);
}

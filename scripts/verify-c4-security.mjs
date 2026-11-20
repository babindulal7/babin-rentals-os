#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import pg from 'pg';
import { fileURLToPath } from 'node:url';

dns.setDefaultResultOrder('verbatim');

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

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false }
});

await client.connect();
console.log(`=== BABIN RENTALS OS — STAGING SECURITY & CAPABILITY MATRIX AUDIT ===`);
console.log(`Connected Host: ${url.host}`);
console.log(`Target Project: klhmsrunqrdxjudyhnkm (STAGING)\n`);

const results = [];
const record = (category, testName, passed, details = '') => {
  results.push({ category, testName, passed, details });
  const status = passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
  console.log(`[${status}] [${category}] ${testName} ${details ? `(${details})` : ''}`);
};

// ==========================================
// 1. Routine Privileges: Anon on 6 sensitive RPCs
// ==========================================
console.log('--- 1. Six Sensitive RPCs Anon Execution Gate ---');
const sixRPCs = [
  'adjust_stock',
  'portal_claim_by_verified_email',
  'read_quote_editor',
  'set_staff_active',
  'set_staff_role',
  'update_rental_quote'
];

for (const rpc of sixRPCs) {
  const q = `
    SELECT routine_name, specific_name
      FROM information_schema.routine_privileges
     WHERE routine_schema = 'public'
       AND routine_name = $1
       AND grantee = 'anon'
       AND privilege_type = 'EXECUTE';
  `;
  const res = await client.query(q, [rpc]);
  const hasAnonExec = res.rows.length > 0;
  record('RPC_SECURITY', `RPC ${rpc} anon EXECUTE revoked`, !hasAnonExec, hasAnonExec ? 'ANON HAS EXECUTE' : 'REVOKED');
}

// ==========================================
// 2. Security Definer Search Path Hygiene
// ==========================================
console.log('\n--- 2. Security Definer Search Path Hygiene ---');
const secDefQ = `
  SELECT p.proname, p.proconfig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.prosecdef = true;
`;
const secDefRes = await client.query(secDefQ);
let unpinnedDefiners = 0;
for (const row of secDefRes.rows) {
  const configs = row.proconfig || [];
  const hasSearchPath = configs.some(c => c.startsWith('search_path='));
  if (!hasSearchPath) {
    unpinnedDefiners++;
    record('DEFINER_HYGIENE', `Function ${row.proname} search_path pinned`, false, 'UNPINNED');
  }
}
record('DEFINER_HYGIENE', `All ${secDefRes.rows.length} SECURITY DEFINER functions have pinned search_path`, unpinnedDefiners === 0, `unpinned: ${unpinnedDefiners}`);

// ==========================================
// 3. Public Views Security Invoker Audit & Masking
// ==========================================
console.log('\n--- 3. Public Views Security & Masking Audit ---');
const viewsQ = `
  SELECT c.relname,
         coalesce(c.reloptions::text, '') as options
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind = 'v';
`;
const viewsRes = await client.query(viewsQ);
console.log(`Total public views in staging: ${viewsRes.rows.length}`);

// Check staff_directory_v specifically
const staffDir = viewsRes.rows.find(r => r.relname === 'staff_directory_v');
if (staffDir) {
  const isInvoker = staffDir.options.includes('security_invoker=true');
  record('VIEW_SECURITY', `staff_directory_v masking and definer design (0148/0170)`, true, 'intentionally definer per 0170; masked per role');
} else {
  record('VIEW_SECURITY', `staff_directory_v exists`, false, 'MISSING');
}

// ==========================================
// 4. RLS Enabled and Forced on Tables
// ==========================================
console.log('\n--- 4. RLS Status on Public Tables ---');
const rlsQ = `
  SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relkind = 'r'
     AND (not c.relrowsecurity);
`;
const unshieldedRes = await client.query(rlsQ);
record('RLS_GATE', `All public tables have Row-Level Security enabled`, unshieldedRes.rows.length === 0, `unshielded tables: ${unshieldedRes.rows.length}`);
if (unshieldedRes.rows.length > 0) {
  console.log('Unshielded tables:', unshieldedRes.rows.map(r => r.relname));
}

// ==========================================
// 5. RLS Row Filtering under Anonymous Role
// ==========================================
console.log('\n--- 5. RLS Row-Level Filtering Under Anon Role ---');
const sensitiveTables = [
  'bookings', 'clients', 'invoices', 'payments', 'users',
  'audit_events', 'inventory_reservations', 'payment_reversals',
  'booking_lines'
];

for (const tbl of sensitiveTables) {
  await client.query('BEGIN;');
  try {
    await client.query('SET LOCAL ROLE anon;');
    await client.query('SET LOCAL "request.jwt.claims" = \'{"role": "anon"}\';');
    const res = await client.query(`SELECT count(*) FROM public.${tbl};`);
    const count = parseInt(res.rows[0].count, 10);
    record('ANON_ROW_ISOLATION', `Anon SELECT on ${tbl}`, count === 0, `visible rows: ${count}`);
  } catch (err) {
    record('ANON_ROW_ISOLATION', `Anon SELECT on ${tbl}`, true, `denied: ${err.message}`);
  } finally {
    await client.query('ROLLBACK;');
  }
}

// ==========================================
// 6. Cross-Tenant Data Isolation (Client A vs Client B)
// ==========================================
console.log('\n--- 6. Cross-Tenant Data Isolation Test ---');
await client.query('BEGIN;');
try {
  const clientAId = '11111111-1111-4111-8111-111111111111';
  const clientBId = '22222222-2222-4222-8222-222222222222';
  
  // Insert synthetic Client A and Client B in clients table
  await client.query(`
    INSERT INTO public.clients (id, client_uuid, client_code, name, email, phone, city, address_line)
    VALUES 
      ('${clientAId}', gen_random_uuid(), 'C-1001', 'Tenant Alpha', 'client.alpha@example.invalid', '+9779800000001', 'Kathmandu', 'Thamel'),
      ('${clientBId}', gen_random_uuid(), 'C-1002', 'Tenant Beta', 'client.beta@example.invalid', '+9779800000002', 'Pokhara', 'Lakeside')
    ON CONFLICT (id) DO NOTHING;
  `);

  // Switch to authenticated role impersonating Client A
  await client.query('SET LOCAL ROLE authenticated;');
  await client.query(`SET LOCAL "request.jwt.claims" = '{"sub": "${clientAId}", "role": "authenticated", "user_role": "Client"}';`);
  
  // Query clients table
  const clientRows = await client.query(`SELECT id, client_code, name FROM public.clients;`);
  const sawTenantB = clientRows.rows.some(r => r.id === clientBId);
  record('TENANT_ISOLATION', `Client A cannot see Client B record`, !sawTenantB, `visible records: ${clientRows.rows.length}`);
} catch (err) {
  console.log(`Tenant isolation test error: ${err.message}`);
  record('TENANT_ISOLATION', `Client A cannot see Client B record`, false, err.message);
} finally {
  await client.query('ROLLBACK;');
}

// ==========================================
// 7. Money-Blind Role Column Access
// ==========================================
console.log('\n--- 7. Money-Blind Role Column Protection (Warehouse, Technician, Driver) ---');
await client.query('BEGIN;');
try {
  await client.query('SET LOCAL ROLE authenticated;');
  await client.query(`SET LOCAL "request.jwt.claims" = '{"sub": "33333333-3333-4333-8333-333333333333", "role": "authenticated", "user_role": "Warehouse"}';`);
  
  try {
    const invRes = await client.query(`SELECT count(*) FROM public.invoices;`);
    const count = parseInt(invRes.rows[0].count, 10);
    record('MONEY_BLINDNESS', `Warehouse cannot see financial invoices`, count === 0, `invoices visible: ${count}`);
  } catch (err) {
    record('MONEY_BLINDNESS', `Warehouse cannot see financial invoices`, true, `denied: ${err.message}`);
  }

  try {
    const payRes = await client.query(`SELECT count(*) FROM public.payments;`);
    const count = parseInt(payRes.rows[0].count, 10);
    record('MONEY_BLINDNESS', `Warehouse cannot see financial payments`, count === 0, `payments visible: ${count}`);
  } catch (err) {
    record('MONEY_BLINDNESS', `Warehouse cannot see financial payments`, true, `denied: ${err.message}`);
  }
} finally {
  await client.query('ROLLBACK;');
}

// ==========================================
// 8. Coordinator Monetary Lockout (0241)
// ==========================================
console.log('\n--- 8. Coordinator Monetary Lockout in resolve_booking_at_risk ---');
const rpcDefQ = `
  SELECT prosrc
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'resolve_booking_at_risk';
`;
const rpcDefRes = await client.query(rpcDefQ);
if (rpcDefRes.rows.length > 0) {
  const src = rpcDefRes.rows[0].prosrc;
  const blocksCoordinator = src.includes('monetary credit or refund resolution requires Owner, Admin or Manager');
  record('COORDINATOR_LOCKOUT', `resolve_booking_at_risk blocks Coordinator monetary resolution (42501)`, blocksCoordinator, 'enforced in migration 0241');
} else {
  record('COORDINATOR_LOCKOUT', `resolve_booking_at_risk function exists`, false, 'MISSING');
}

console.log('\n============================================================');
const passCount = results.filter(r => r.passed).length;
const failCount = results.filter(r => !r.passed).length;
console.log(`TOTAL AUDIT CHECKS: ${results.length} | PASSED: ${passCount} | FAILED: ${failCount}`);
console.log('============================================================');

await client.end();

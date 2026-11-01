import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function test() {
  const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
  
  // Apply prelude
  const prelude = fs.readFileSync(path.join(__dirname, 'supabase', 'pglite-prelude.sql'), 'utf8');
  await db.exec(prelude);
  
  // Apply migrations
  const migDir = path.join(__dirname, 'supabase', 'migrations');
  const files = fs.readdirSync(migDir).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
    try {
      await db.exec(sql);
    } catch (e) {
      console.error(`MIGRATION FAILED: ${file}`, e.message.split('\n')[0]);
      throw e;
    }
  }
  
  console.log('Migrations applied successfully');
  
  // Get existing branch id
  const branchResult = await db.query(`select id from branches where branch_code = 'BR-KTM-01' limit 1`);
  const branchId = branchResult.rows[0]?.id || '00000000-0000-4000-8000-00000000b001';
  console.log('Using branch id:', branchId);
  
  // Insert users with correct branch_id
  
  // Insert users with correct branch_id
  await db.exec(`
    insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
    values 
    ('00000000-0000-4000-8000-00000000e001', gen_random_uuid(), 'LC-001', 'owner@test', 'Lifecycle Owner', '9800000001', 'Owner', '${branchId}', true, '00000000-0000-4000-8000-00000000e001'),
    ('00000000-0000-4000-8000-00000000e003', gen_random_uuid(), 'LC-003', 'manager@test', 'Lifecycle Manager', '9800000003', 'Manager', '${branchId}', true, '00000000-0000-4000-8000-00000000e003'),
    ('00000000-0000-4000-8000-00000000e005', gen_random_uuid(), 'LC-005', 'warehouse@test', 'Lifecycle Warehouse', '9800000005', 'Warehouse', '${branchId}', true, '00000000-0000-4000-8000-00000000e005'),
    ('00000000-0000-4000-8000-00000000e008', gen_random_uuid(), 'LC-008', 'driver@test', 'Lifecycle Driver', '9800000008', 'Driver', '${branchId}', true, '00000000-0000-4000-8000-00000000e008'),
    ('00000000-0000-4000-8000-00000000e009', gen_random_uuid(), 'LC-009', 'client@test', 'Lifecycle Client', '9800000009', 'Client', '${branchId}', true, '00000000-0000-4000-8000-00000000e009')
    on conflict (id) do nothing
  `);
  
  await db.exec(`
    insert into bookings (id, client_uuid, booking_no, branch_id, client_id, pickup_at, return_at, created_by, stage, delivery_type)
    values 
    ('00000000-0000-4000-8000-00000000b001', gen_random_uuid(), 'BK-001', '${branchId}', gen_random_uuid(), now() + interval '1 day', now() + interval '3 days', gen_random_uuid(), 'Booked', 'Client Pickup')
    on conflict (id) do nothing
  `);
  
  // Insert delivery job
  await db.exec(`
    insert into delivery_jobs (
      id, client_uuid, booking_id, branch_id, leg, scheduled_at, status,
      delivered_at, received_by, assigned_driver_id, created_by, updated_by
    ) values 
    ('00000000-0000-4000-8000-00000000b994', gen_random_uuid(), '00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b001', 'Outbound', now() - interval '2 hours', 'Delivered', now() - interval '1 hour', 'Test Receiver', null, gen_random_uuid(), gen_random_uuid())
    on conflict (id) do nothing
  `);
  
  console.log('Test data inserted');
  
  // Test as Client
  console.log('\n--- Test: Client (should fail with role error) ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e009', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e009', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b994',
        gen_random_uuid(),
        'https://storage/path.jpg',
        'https://storage/sig.png'
      ) as job_id
    `);
    console.error('Client test UNEXPECTEDLY PASSED:', result.rows);
  } catch (e) {
    console.log('Client test correctly FAILED:', e.message);
  }
  
  await db.close();
}

test().catch(e => console.error('Test error:', e));
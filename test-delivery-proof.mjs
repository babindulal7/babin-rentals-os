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
  
  // Check function definition
  const func = await db.query(`
    SELECT prosrc, prosecdef FROM pg_proc 
    WHERE proname = 'delivery_attach_proof'
  `);
  console.log('Function definition:', JSON.stringify(func.rows, null, 2));
  
  // Insert test data
  await db.exec(`
    insert into users (id, client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, created_by)
    values 
    ('00000000-0000-4000-8000-00000000e001', gen_random_uuid(), 'LC-001', 'owner@test', 'Lifecycle Owner', '9800000001', 'Owner', '00000000-0000-4000-8000-00000000b001', true, '00000000-0000-4000-8000-00000000e001'),
    ('00000000-0000-4000-8000-00000000e003', gen_random_uuid(), 'LC-003', 'manager@test', 'Lifecycle Manager', '9800000003', 'Manager', '00000000-0000-4000-8000-00000000b001', true, '00000000-0000-4000-8000-00000000e003'),
    ('00000000-0000-4000-8000-00000000e005', gen_random_uuid(), 'LC-005', 'warehouse@test', 'Lifecycle Warehouse', '9800000005', 'Warehouse', '00000000-0000-4000-8000-00000000b001', true, '00000000-0000-4000-8000-00000000e005'),
    ('00000000-0000-4000-8000-00000000e008', gen_random_uuid(), 'LC-008', 'driver@test', 'Lifecycle Driver', '9800000008', 'Driver', '00000000-0000-4000-8000-00000000b001', true, '00000000-0000-4000-8000-00000000e008')
    on conflict (id) do nothing
  `);
  
  await db.exec(`
    insert into branches (id, warehouse_id, code, name, address, created_by)
    values ('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b001', 'BR-KTM-01', 'Kathmandu', 'Kathmandu', '00000000-0000-4000-8000-00000000e001')
    on conflict (id) do nothing
  `);
  
  await db.exec(`
    insert into bookings (id, client_uuid, code, branch_id, client_id, pickup_at, return_at, created_by, stage)
    values 
    ('00000000-0000-4000-8000-00000000b001', gen_random_uuid(), 'BK-001', '00000000-0000-4000-8000-00000000b001', gen_random_uuid(), now() + interval '1 day', now() + interval '3 days', gen_random_uuid(), 'Booked'),
    ('00000000-0000-4000-8000-00000000b002', gen_random_uuid(), 'BK-002', '00000000-0000-4000-8000-00000000b001', gen_random_uuid(), now() + interval '2 days', now() + interval '4 days', gen_random_uuid(), 'Booked'),
    ('00000000-0000-4000-8000-00000000b003', gen_random_uuid(), 'BK-003', '00000000-0000-4000-8000-00000000b001', gen_random_uuid(), now() + interval '3 days', now() + interval '5 days', gen_random_uuid(), 'Booked')
    on conflict (id) do nothing
  `);
  
  // Insert delivery jobs
  await db.exec(`
    insert into delivery_jobs (
      id, client_uuid, booking_id, branch_id, leg, scheduled_at, status,
      delivered_at, received_by, assigned_driver_id, created_by, updated_by
    ) values 
    ('00000000-0000-4000-8000-00000000b994', gen_random_uuid(), '00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b001', 'Outbound', now() - interval '2 hours', 'Delivered', now() - interval '1 hour', 'Test Receiver', null, gen_random_uuid(), gen_random_uuid()),
    ('00000000-0000-4000-8000-00000000b995', gen_random_uuid(), '00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000b001', 'Return', now() - interval '3 hours', 'Delivered', now() - interval '1 hour', 'Warehouse Receiver', null, gen_random_uuid(), gen_random_uuid()),
    ('00000000-0000-4000-8000-00000000b996', gen_random_uuid(), '00000000-0000-4000-8000-00000000b002', '00000000-0000-4000-8000-00000000b001', 'Outbound', now() - interval '1 hour', 'Delivered', now() - interval '30 minutes', 'Driver Receiver', '00000000-0000-4000-8000-00000000e008', gen_random_uuid(), gen_random_uuid()),
    ('00000000-0000-4000-8000-00000000b997', gen_random_uuid(), '00000000-0000-4000-8000-00000000b003', '00000000-0000-4000-8000-00000000b001', 'Outbound', now() + interval '2 hours', 'In Transit', now() - interval '1 hour', gen_random_uuid(), gen_random_uuid())
    on conflict (id) do nothing
  `);
  
  console.log('Test data inserted');
  
  // Test 1: Check function definition
  const funcDef = await db.query(`
    SELECT prosrc, prosecdef FROM pg_proc 
    WHERE proname = 'delivery_attach_proof'
  `);
  console.log('Function definition:', JSON.stringify(funcDef.rows, null, 2));
  
  // Test 2: Call as Manager (should work)
  console.log('\n--- Test: Manager attach proof ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b994',
        gen_random_uuid(),
        'https://storage/photo.jpg',
        'https://storage/signature.png'
      ) as job_id
    `);
    console.log('Manager test PASSED:', result.rows);
  } catch (e) {
    console.error('Manager test FAILED:', e.message);
  }
  
  // Test 2b: Idempotent replay
  console.log('\n--- Test: Idempotent replay ---');
  try {
    const requestKey = '00000000-0000-4000-8000-00000000a999';
    const result1 = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b994',
        '${requestKey}',
        'https://storage/photo2.jpg',
        'https://storage/signature2.png'
      ) as job_id
    `);
    console.log('First call:', result1.rows);
    
    const result2 = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b994',
        '${requestKey}',
        'https://storage/photo2.jpg',
        'https://storage/signature2.png'
      ) as job_id
    `);
    console.log('Replay call:', result2.rows);
  } catch (e) {
    console.error('Idempotent test FAILED:', e.message);
  }
  
  // Test 3: Warehouse
  console.log('\n--- Test: Warehouse ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e005', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e005', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b995',
        gen_random_uuid(),
        'https://storage/wh_photo.jpg',
        null
      ) as job_id
    `);
    console.log('Warehouse test PASSED:', result.rows);
  } catch (e) {
    console.error('Warehouse test FAILED:', e.message);
  }
  
  // Test 4: Driver
  console.log('\n--- Test: Driver ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e008', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e008', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b996',
        gen_random_uuid(),
        null,
        'https://storage/driver_sig.png'
      ) as job_id
    `);
    console.log('Driver test PASSED:', result.rows);
  } catch (e) {
    console.error('Driver test FAILED:', e.message);
  }
  
  // Test 5: Client (should fail)
  console.log('\n--- Test: Client (should fail) ---');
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
  
  // Test 6: Non-Delivered job (should fail)
  console.log('\n--- Test: Non-Delivered job (should fail) ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b997',
        gen_random_uuid(),
        'https://storage/path.jpg',
        null
      ) as job_id
    `);
    console.error('Non-Delivered test UNEXPECTEDLY PASSED:', result.rows);
  } catch (e) {
    console.log('Non-Delivered test correctly FAILED:', e.message);
  }
  
  // Test 7: Empty proof (should fail)
  console.log('\n--- Test: Empty proof (should fail) ---');
  try {
    await db.exec(`set role authenticated; select set_config('app.current_user_id', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000e003', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    const result = await db.query(`
      select delivery_attach_proof(
        '00000000-0000-4000-8000-00000000b994',
        gen_random_uuid(),
        null,
        null
      ) as job_id
    `);
    console.error('Empty proof test UNEXPECTEDLY PASSED:', result.rows);
  } catch (e) {
    console.log('Empty proof test correctly FAILED:', e.message);
  }
  
  // Check delivery_jobs after tests
  const jobs = await db.query(`select id, status, proof_photo_path, proof_signature_path, proof_attached_at, proof_attached_by from delivery_jobs where id in ('00000000-0000-4000-8000-00000000b994','00000000-0000-4000-8000-00000000b995','00000000-0000-4000-8000-00000000b996')`);
  console.log('\n--- Final job state ---');
  console.log(JSON.stringify(jobs.rows, null, 2));
  
  // Check delivery_job_events
  const events = await db.query(`select * from delivery_job_events where event_kind = 'Proof' order by created_at`);
  console.log('\n--- Proof events ---');
  console.log(JSON.stringify(events.rows, null, 2));
  
  await db.close();
  console.log('\nAll tests completed!');
}

test().catch(e => console.error('Test error:', e));
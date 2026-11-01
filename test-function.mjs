import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import fs from 'fs';
import path from 'path';

async function test() {
  const db = new PGlite({ extensions: { pgcrypto, btree_gist } });
  
  // Apply migrations
  const migDir = 'supabase/migrations';
  const files = fs.readdirSync(migDir).filter(f => f.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
    await db.exec(sql);
  }
  
  // Check function definition
  const func = await db.query(`
    SELECT prosrc, prosecdef FROM pg_proc 
    WHERE proname = 'delivery_attach_proof'
  `);
  console.log('Function:', JSON.stringify(func.rows, null, 2));
  
  // Test the function
  await db.exec(`
    insert into delivery_jobs (
      id, client_uuid, booking_id, branch_id, leg, scheduled_at, status,
      delivered_at, received_by, created_by, updated_by
    ) values (
      '00000000-0000-4000-8000-00000000b994', gen_random_uuid(), 
      '00000000-0000-4000-8000-00000000b001', 
      '00000000-0000-4000-8000-00000000b002', 
      'Outbound', now() - interval '2 hours', 'Delivered',
      now() - interval '1 hour', 'Test Receiver', gen_random_uuid(), gen_random_uuid()
    )
  `);
  
  const result = await db.query(`
    select delivery_attach_proof(
      '00000000-0000-4000-8000-00000000b994',
      gen_random_uuid(),
      'https://storage/photo.jpg',
      'https://storage/signature.png'
    ) as job_id
  `);
  console.log('Result:', result.rows);
}

test().catch(e => console.error(e));
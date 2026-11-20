#!/usr/bin/env node
/**
 * Controlled, safe migration runner for hosted staging (klhmsrunqrdxjudyhnkm).
 *
 * Enforces Owner-approved staging plan:
 * 1. Hard target check: klhmsrunqrdxjudyhnkm ONLY. Refuses sxguwvgoserhdolewibb.
 * 2. Substitutes synthetic 0012 fixture (no real PII/bank details).
 * 3. Quarantines 0047 (large reference corpus) and 0082 (dated booking corpus).
 * 4. Ensures 0013 commits before 0014 executes.
 * 5. Orders 0188 files deterministically: smart_reservation_holds -> staff_renting_gear.
 * 6. Records all applied migrations in supabase_migrations.schema_migrations.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env.staging.local');

if (!fs.existsSync(envPath)) {
  console.error('Error: .env.staging.local not found');
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, 'utf8');
const match = envContent.match(/BABIN_STAGING_DB_URL=(.+)/);
if (!match) {
  console.error('Error: BABIN_STAGING_DB_URL not found in .env.staging.local');
  process.exit(1);
}

const connectionString = match[1].trim();
const url = new URL(connectionString);

// Guardrails
const stagingRef = 'klhmsrunqrdxjudyhnkm';
const productionRef = 'sxguwvgoserhdolewibb';

if (!url.host.includes(stagingRef) || envContent.includes(productionRef)) {
  console.error(`FATAL SAFETY VIOLATION: Target ${url.host} is not staging ${stagingRef} or contains production ref!`);
  process.exit(1);
}

console.log(`[Safety Guard] Target verified: ${url.host} (Staging: ${stagingRef})`);
console.log(`[Safety Guard] Production (${productionRef}): EXCLUDED`);

const client = new pg.Client({
  connectionString,
  ssl: { rejectUnauthorized: false }
});

await client.connect();
console.log('[Connected] Connected to PostgreSQL on Supabase staging.');

// Verify target again from inside database
const dbCheck = await client.query('SELECT current_database(), current_user;');
console.log(`[Session] Database: ${dbCheck.rows[0].current_database}, User: ${dbCheck.rows[0].current_user}`);

// Create schema_migrations table if not exists
await client.query(`
  CREATE SCHEMA IF NOT EXISTS supabase_migrations;
  CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
    version text PRIMARY KEY,
    name text,
    applied_at timestamptz DEFAULT now(),
    sha256 text,
    treatment text
  );
`);

// Get already applied versions
const existingRes = await client.query('SELECT version FROM supabase_migrations.schema_migrations;');
const appliedSet = new Set(existingRes.rows.map(r => r.version));
console.log(`[Ledger] Previously recorded migrations in staging: ${appliedSet.size}`);

const migrationsDir = path.join(root, 'supabase', 'migrations');
const rawFiles = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

// Build custom ordered list respecting 0188
const orderedFiles = [];
for (const file of rawFiles) {
  if (file.startsWith('0188_')) {
    continue; // handle separately
  }
  orderedFiles.push(file);
}

// Insert 0188 in explicit dependency order:
// 1. 0188_smart_reservation_holds.sql
// 2. 0188_staff_renting_gear.sql
const idx0187 = orderedFiles.findIndex(f => f.startsWith('0187_'));
if (idx0187 !== -1) {
  orderedFiles.splice(idx0187 + 1, 0, '0188_smart_reservation_holds.sql', '0188_staff_renting_gear.sql');
} else {
  console.error('Could not find 0187 anchor for 0188 ordering');
  process.exit(1);
}

console.log(`[Plan] Total migration sequence: ${orderedFiles.length} files`);

const synthetic0012Path = path.join(root, '.localdb', 'staging-fixtures', '0012_seed_data.synthetic.sql');
const synthetic0047Path = path.join(root, '.localdb', 'staging-fixtures', '0047_seed_reference_corpus.synthetic.sql');
if (!fs.existsSync(synthetic0012Path)) {
  console.error('Synthetic 0012 fixture missing at:', synthetic0012Path);
  process.exit(1);
}
if (!fs.existsSync(synthetic0047Path)) {
  console.error('Synthetic 0047 fixture missing at:', synthetic0047Path);
  process.exit(1);
}

let appliedCount = 0;
let skippedCount = 0;
let quarantinedCount = 0;

for (let i = 0; i < orderedFiles.length; i++) {
  const file = orderedFiles[i];
  const version = file.split('_')[0];
  const filePath = path.join(migrationsDir, file);

  if (appliedSet.has(version) && !file.startsWith('0188_')) {
    skippedCount++;
    continue;
  }
  // For 0188, version column can store full filename or version-suffix to keep uniqueness
  const ledgerKey = file.startsWith('0188_') ? file.replace('.sql', '') : version;
  if (appliedSet.has(ledgerKey)) {
    skippedCount++;
    continue;
  }

  // Quarantined seeds
  if (file === '0082_seed_operational_stage_corpus.sql') {
    console.log(`[Quarantine] Skipping ${file} (approved staging quarantine)`);
    await client.query(`
      INSERT INTO supabase_migrations.schema_migrations (version, name, sha256, treatment)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (version) DO NOTHING;
    `, [ledgerKey, file, 'QUARANTINED', 'QUARANTINED_CORPUS']);
    quarantinedCount++;
    continue;
  }

  let sqlToRun = '';
  let sha256 = '';
  let treatment = 'APPLIED_SOURCE';

  if (file === '0012_seed_data.sql') {
    console.log(`[Synthetic Replace] Substituting synthetic 0012 fixture for ${file}...`);
    sqlToRun = fs.readFileSync(synthetic0012Path, 'utf8');
    sha256 = crypto.createHash('sha256').update(sqlToRun).digest('hex');
    treatment = 'SYNTHETIC_FIXTURE_REPLACE';
  } else if (file === '0047_seed_reference_corpus.sql') {
    console.log(`[Synthetic Replace] Substituting minimal safe synthetic fixture for ${file}...`);
    sqlToRun = fs.readFileSync(synthetic0047Path, 'utf8');
    sha256 = crypto.createHash('sha256').update(sqlToRun).digest('hex');
    treatment = 'SYNTHETIC_FIXTURE_REPLACE';
  } else {
    sqlToRun = fs.readFileSync(filePath, 'utf8');
    sha256 = crypto.createHash('sha256').update(sqlToRun).digest('hex');
  }

  const startMs = Date.now();
  process.stdout.write(`[${i + 1}/${orderedFiles.length}] Applying ${file}... `);

  try {
    await client.query(sqlToRun);
    await client.query(`
      INSERT INTO supabase_migrations.schema_migrations (version, name, sha256, treatment)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (version) DO UPDATE SET applied_at = now(), sha256 = EXCLUDED.sha256, treatment = EXCLUDED.treatment;
    `, [ledgerKey, file, sha256, treatment]);

    const durMs = Date.now() - startMs;
    console.log(`OK (${durMs}ms)`);
    appliedCount++;
  } catch (err) {
    console.log(`FAILED!`);
    console.error(`\n============================================================`);
    console.error(`MIGRATION FAILED ON FILE: ${file}`);
    console.error(`Error message: ${err.message}`);
    console.error(`Detail: ${err.detail || 'None'}`);
    console.error(`Where: ${err.where || 'None'}`);
    console.error(`Code: ${err.code}`);
    console.error(`============================================================\n`);
    await client.end();
    process.exit(1);
  }
}

console.log(`\n============================================================`);
console.log(`STAGING MIGRATION SUMMARY:`);
console.log(`Applied: ${appliedCount}`);
console.log(`Quarantined: ${quarantinedCount}`);
console.log(`Skipped (already applied): ${skippedCount}`);
console.log(`Total: ${orderedFiles.length}`);

// Final catalog checks
const finalTables = await client.query("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';");
const finalViews = await client.query("SELECT count(*) FROM information_schema.views WHERE table_schema = 'public';");
const finalRoutines = await client.query("SELECT count(*) FROM information_schema.routines WHERE routine_schema = 'public';");

console.log(`\nCatalog State on Staging:`);
console.log(`- Public Tables: ${finalTables.rows[0].count}`);
console.log(`- Public Views: ${finalViews.rows[0].count}`);
console.log(`- Public Functions/Routines: ${finalRoutines.rows[0].count}`);
console.log(`============================================================\n`);

await client.end();

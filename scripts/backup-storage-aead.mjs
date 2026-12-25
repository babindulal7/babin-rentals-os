#!/usr/bin/env node
/**
 * AEAD-encrypted backup of Supabase Storage objects (AGENT-04 Phase 3).
 * Requires SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in environment at runtime.
 * Never stores credentials or plaintext objects in Git.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const dryRun = process.argv.includes('--dry-run');
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const keyFile = process.env.BABIN_BACKUP_KEY_FILE || 'C:\\Users\\use\\BabinBackupKeys\\recovery.key';
const buckets = ['catalogue', 'documents', 'evidence', 'problem-reports', 'request-ids'];

if (dryRun) {
  console.log(JSON.stringify({ status: 'dry-run', buckets, encryption: 'AES-256-GCM + scrypt' }));
  process.exit(0);
}

if (!supabaseUrl || !serviceKey) {
  console.error('ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment.');
  process.exit(1);
}

const ts = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join('D:\\BabinDatabaseBackups\\storage-aead', ts);
fs.mkdirSync(outDir, { recursive: true });
const cryptoScript = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'backup-crypto.mjs');

async function listObjects(bucket, prefix = '') {
  const res = await fetch(`${supabaseUrl}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
  });
  if (!res.ok) throw new Error(`List failed for ${bucket}/${prefix}: ${res.status}`);
  const items = await res.json();
  const files = [];
  for (const item of items) {
    const full = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) {
      files.push(...(await listObjects(bucket, full)));
    } else {
      files.push({ bucket, name: full, size: item.metadata?.size ?? 0 });
    }
  }
  return files;
}

const manifest = [];
for (const bucket of buckets) {
  const objs = await listObjects(bucket);
  for (const obj of objs) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/${bucket}/${obj.name}`, {
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
    });
    if (!res.ok) throw new Error(`Download failed for ${bucket}/${obj.name}: ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const plainPath = path.join(outDir, bucket, obj.name);
    fs.mkdirSync(path.dirname(plainPath), { recursive: true });
    fs.writeFileSync(plainPath, buf);

    const encPath = `${plainPath}.enc`;
    execFileSync('node', [cryptoScript, 'encrypt', plainPath, encPath, keyFile], { stdio: 'pipe' });
    fs.unlinkSync(plainPath); // Keep encrypted only

    const encHash = crypto.createHash('sha256').update(fs.readFileSync(encPath)).digest('hex').toUpperCase();
    manifest.push({ bucket, name: obj.name, encryptedFile: path.relative(outDir, encPath), sha256: encHash });
  }
}

fs.writeFileSync(path.join(outDir, 'storage-manifest.json'), JSON.stringify({ timestamp: ts, count: manifest.length, objects: manifest }, null, 2));
console.log(JSON.stringify({ status: 'ok', timestamp: ts, encryptedObjects: manifest.length, outDir }));

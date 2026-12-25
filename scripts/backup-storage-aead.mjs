#!/usr/bin/env node
/**
 * Canonical AEAD-encrypted backup of Supabase Storage objects (AGENT-04 / AGENT-06).
 * Uses scripts/backup-crypto.mjs (BABIN-AEAD-V1: AES-256-GCM + scrypt DEK wrapping).
 * Requires SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, and
 * BABIN_BACKUP_RECOVERY_KEY (or key file) in environment at runtime.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { encryptFileAEAD, restrictPathPermissions, sha256File, wrapDekWithRecoveryKey } from './backup-crypto.mjs';

const dryRun = process.argv.includes('--dry-run');
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const keyFile = process.env.BABIN_BACKUP_KEY_FILE || 'C:\\Users\\use\\BabinBackupKeys\\recovery.key';
const buckets = ['catalogue', 'documents', 'evidence', 'problem-reports', 'request-ids'];

if (dryRun) {
  console.log(JSON.stringify({ status: 'dry-run', format: 'BABIN-AEAD-V1', buckets }));
  process.exit(0);
}

if (!supabaseUrl || !serviceKey) {
  console.error('ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment.');
  process.exit(1);
}
const recoveryKey = (process.env.BABIN_BACKUP_RECOVERY_KEY || (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8') : '')).trim();
if (recoveryKey.length < 16) {
  console.error('ERROR: BABIN_BACKUP_RECOVERY_KEY or recovery key file (>=16 chars) is required.');
  process.exit(1);
}

const ts = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join('D:\\BabinDatabaseBackups\\storage-aead', ts);
fs.mkdirSync(outDir, { recursive: true });

async function listObjects(bucket, prefix = '') {
  const res = await fetch(`${supabaseUrl}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
  });
  if (!res.ok) throw new Error(`List failed for ${bucket}/${prefix}: ${res.status}`);
  const items = await res.json();
  const files = [];
  for (const item of items) {
    const full = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) files.push(...(await listObjects(bucket, full)));
    else files.push({ bucket, name: full, size: item.metadata?.size ?? 0 });
  }
  return files;
}

const dek = crypto.randomBytes(32);
const keyEnvelope = wrapDekWithRecoveryKey(dek, recoveryKey, { scope: 'storage-aead', timestamp: ts });
fs.writeFileSync(path.join(outDir, 'storage_key.aead.json'), JSON.stringify(keyEnvelope, null, 2));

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
    restrictPathPermissions(plainPath);

    const encPath = `${plainPath}.enc`;
    const encMeta = encryptFileAEAD({ inputPath: plainPath, outputPath: encPath, dek, aadLabel: `${bucket}/${obj.name}` });
    fs.unlinkSync(plainPath);
    manifest.push({
      bucket,
      name: obj.name,
      encryptedFile: path.relative(outDir, encPath),
      plaintextSha256: encMeta.inputSha256,
      encryptedSha256: sha256File(encPath),
    });
  }
}

fs.writeFileSync(path.join(outDir, 'storage-manifest.json'), JSON.stringify({ timestamp: ts, format: 'BABIN-AEAD-V1', count: manifest.length, objects: manifest }, null, 2));
console.log(JSON.stringify({ status: 'ok', timestamp: ts, encryptedObjects: manifest.length, outDir }));

#!/usr/bin/env node
/**
 * Canonical AEAD-encrypted backup & restoration of Supabase Storage objects (AGENT-04 / AGENT-06).
 * Uses scripts/backup-crypto.mjs (BABIN-AEAD-V1: AES-256-GCM + scrypt DEK wrapping).
 * Requires SUPABASE_URL (or VITE_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY, and
 * BABIN_BACKUP_RECOVERY_KEY (or key file) in environment at runtime.
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  decryptFileAEAD,
  encryptFileAEAD,
  restrictPathPermissions,
  sha256File,
  unwrapDekWithRecoveryKey,
  wrapDekWithRecoveryKey,
} from './backup-crypto.mjs';

export const DEFAULT_BUCKETS = ['catalogue', 'documents', 'evidence', 'problem-reports', 'request-ids'];

function ensureWithin(baseDir, targetPath, label) {
  const base = path.resolve(baseDir);
  const resolved = path.resolve(targetPath);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) {
    throw new Error(`Path traversal rejected for ${label}: ${targetPath}`);
  }
  return resolved;
}

/**
 * Restores an AEAD-encrypted Storage backup set using the original authenticated
 * metadata (`aadLabel = "${bucket}/${name}"`), verifying both encrypted and plaintext
 * SHA-256 digests before optionally uploading to Supabase Storage or an upload callback.
 */
export async function restoreStorageBackup({
  backupDir,
  outDir,
  recoveryKey,
  uploadObject = null,
  supabaseUrl = null,
  serviceKey = null,
}) {
  const resolvedBackup = path.resolve(backupDir);
  const resolvedOut = path.resolve(outDir);
  const manifestPath = path.join(resolvedBackup, 'storage-manifest.json');
  const keyPath = path.join(resolvedBackup, 'storage_key.aead.json');

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing storage-manifest.json in ${resolvedBackup}`);
  }
  if (!fs.existsSync(keyPath)) {
    throw new Error(`Missing storage_key.aead.json in ${resolvedBackup}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.format !== 'BABIN-AEAD-V1' || !Array.isArray(manifest.objects)) {
    throw new Error(`Unsupported or corrupt storage manifest format: ${manifest.format}`);
  }

  const keyEnvelope = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  const dek = unwrapDekWithRecoveryKey(keyEnvelope, recoveryKey);

  const restored = [];
  try {
    fs.mkdirSync(resolvedOut, { recursive: true });
    for (const entry of manifest.objects) {
      if (!entry.bucket || !entry.name || !entry.encryptedFile || !entry.plaintextSha256 || !entry.encryptedSha256) {
        throw new Error(`Incomplete manifest entry for storage object: ${JSON.stringify(entry)}`);
      }
      const encPath = ensureWithin(resolvedBackup, path.join(resolvedBackup, entry.encryptedFile), 'encryptedFile');
      const outPath = ensureWithin(resolvedOut, path.join(resolvedOut, entry.bucket, entry.name), 'outputObject');

      if (!fs.existsSync(encPath)) {
        throw new Error(`Missing encrypted storage artifact: ${encPath}`);
      }
      const actualEncSha = sha256File(encPath);
      if (actualEncSha !== String(entry.encryptedSha256).toUpperCase()) {
        throw new Error(`Encrypted SHA-256 mismatch for ${entry.bucket}/${entry.name}: expected ${entry.encryptedSha256}, got ${actualEncSha}`);
      }

      const aadLabel = `${entry.bucket}/${entry.name}`;
      const decRes = decryptFileAEAD({
        inputPath: encPath,
        outputPath: outPath,
        dek,
        aadLabel,
      });

      if (decRes.sha256 !== String(entry.plaintextSha256).toUpperCase()) {
        throw new Error(`Plaintext SHA-256 mismatch for ${entry.bucket}/${entry.name}: expected ${entry.plaintextSha256}, got ${decRes.sha256}`);
      }

      if (typeof uploadObject === 'function') {
        await uploadObject({
          bucket: entry.bucket,
          name: entry.name,
          filePath: outPath,
          sha256: decRes.sha256,
          bytes: decRes.bytes,
        });
      } else if (supabaseUrl && serviceKey) {
        const body = fs.readFileSync(outPath);
        const res = await fetch(`${supabaseUrl}/storage/v1/object/${entry.bucket}/${entry.name}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
            'x-upsert': 'true',
            'Content-Type': 'application/octet-stream',
          },
          body,
        });
        if (!res.ok) {
          throw new Error(`Storage upload failed for ${entry.bucket}/${entry.name}: ${res.status}`);
        }
      }

      restored.push({
        bucket: entry.bucket,
        name: entry.name,
        aadLabel,
        restoredPath: outPath,
        plaintextSha256: decRes.sha256,
        bytes: decRes.bytes,
      });
    }

    return {
      status: 'ok',
      format: manifest.format,
      restoredCount: restored.length,
      objects: restored,
    };
  } finally {
    dek.fill(0);
  }
}

async function listObjects(supabaseUrl, serviceKey, bucket, prefix = '') {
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
    if (item.id === null) files.push(...(await listObjects(supabaseUrl, serviceKey, bucket, full)));
    else files.push({ bucket, name: full, size: item.metadata?.size ?? 0 });
  }
  return files;
}

async function runCli() {
  const dryRun = process.argv.includes('--dry-run');
  const restoreIdx = process.argv.indexOf('--restore');
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const keyFile = process.env.BABIN_BACKUP_KEY_FILE || 'C:\\Users\\use\\BabinBackupKeys\\recovery.key';

  if (dryRun) {
    console.log(JSON.stringify({ status: 'dry-run', format: 'BABIN-AEAD-V1', buckets: DEFAULT_BUCKETS }));
    return;
  }

  const recoveryKey = (process.env.BABIN_BACKUP_RECOVERY_KEY || (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8') : '')).trim();
  if (recoveryKey.length < 16) {
    console.error('ERROR: BABIN_BACKUP_RECOVERY_KEY or recovery key file (>=16 chars) is required.');
    process.exit(1);
  }

  if (restoreIdx !== -1) {
    const backupDir = process.argv[restoreIdx + 1];
    const outDir = process.argv[restoreIdx + 2];
    if (!backupDir || !outDir) {
      console.error('Usage: backup-storage-aead.mjs --restore <backupDir> <outDir>');
      process.exit(1);
    }
    const result = await restoreStorageBackup({
      backupDir,
      outDir,
      recoveryKey,
      supabaseUrl: process.argv.includes('--upload') ? supabaseUrl : null,
      serviceKey: process.argv.includes('--upload') ? serviceKey : null,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (!supabaseUrl || !serviceKey) {
    console.error('ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in environment.');
    process.exit(1);
  }

  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join('D:\\BabinDatabaseBackups\\storage-aead', ts);
  const stagingRoot = process.env.BABIN_BACKUP_STAGING_DIR || (
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'BabinBackupStaging', 'storage-aead', ts)
      : fs.mkdtempSync(path.join(os.tmpdir(), 'babin-storage-staging-'))
  );
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(stagingRoot, { recursive: true });
  restrictPathPermissions(stagingRoot, { isDirectory: true });

  const dek = crypto.randomBytes(32);
  try {
    const keyEnvelope = wrapDekWithRecoveryKey(dek, recoveryKey, { scope: 'storage-aead', timestamp: ts });
    fs.writeFileSync(path.join(outDir, 'storage_key.aead.json'), JSON.stringify(keyEnvelope, null, 2));

    const manifest = [];
    for (const bucket of DEFAULT_BUCKETS) {
      const objs = await listObjects(supabaseUrl, serviceKey, bucket);
      for (const obj of objs) {
        const res = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/${bucket}/${obj.name}`, {
          headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
        });
        if (!res.ok) throw new Error(`Download failed for ${bucket}/${obj.name}: ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        const plainPath = path.join(stagingRoot, bucket, obj.name);
        fs.mkdirSync(path.dirname(plainPath), { recursive: true });
        fs.writeFileSync(plainPath, buf);
        restrictPathPermissions(plainPath);

        const encPath = path.join(outDir, bucket, `${obj.name}.enc`);
        fs.mkdirSync(path.dirname(encPath), { recursive: true });
        const encMeta = encryptFileAEAD({ inputPath: plainPath, outputPath: encPath, dek, aadLabel: `${bucket}/${obj.name}` });
        fs.unlinkSync(plainPath);
        manifest.push({
          bucket,
          name: obj.name,
          encryptedFile: path.relative(outDir, encPath),
          plaintextSha256: encMeta.plaintextSha256,
          encryptedSha256: sha256File(encPath),
        });
      }
    }

    fs.writeFileSync(path.join(outDir, 'storage-manifest.json'), JSON.stringify({ timestamp: ts, format: 'BABIN-AEAD-V1', count: manifest.length, objects: manifest }, null, 2));
    console.log(JSON.stringify({ status: 'ok', timestamp: ts, encryptedObjects: manifest.length, outDir }));
  } finally {
    dek.fill(0);
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  runCli().catch((err) => {
    console.error(`backup-storage-aead error: ${err.message}`);
    process.exit(1);
  });
}

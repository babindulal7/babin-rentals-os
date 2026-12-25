#!/usr/bin/env node
/**
 * Portable Authenticated Encryption (AES-256-GCM + scrypt) for Babin Rentals OS backups.
 * Cross-platform (Windows & macOS) using Node.js built-in `crypto` only.
 *
 * Format: [10B Magic "BABINAEAD1"][32B Salt][12B IV][16B AuthTag][Ciphertext...]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAGIC = Buffer.from('BABINAEAD1', 'ascii');
const SALT_LEN = 32;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = MAGIC.length + SALT_LEN + IV_LEN + TAG_LEN;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toUpperCase();
}

function readSecret(keyArg) {
  if (process.env.BABIN_BACKUP_KEY && process.env.BABIN_BACKUP_KEY.trim().length >= 16) {
    return process.env.BABIN_BACKUP_KEY.trim();
  }
  if (!keyArg || !fs.existsSync(keyArg)) {
    throw new Error(`Recovery key file not found: ${keyArg ?? '(none)'}`);
  }
  const secret = fs.readFileSync(keyArg, 'utf8').trim();
  if (secret.length < 16) {
    throw new Error('Recovery key must be at least 16 characters');
  }
  return secret;
}

function cmdKeygen(outPath) {
  if (!outPath) throw new Error('Usage: keygen <outPath>');
  if (fs.existsSync(outPath)) {
    console.log(JSON.stringify({ status: 'exists', keyPath: outPath }));
    return;
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const key = crypto.randomBytes(32).toString('base64url');
  fs.writeFileSync(outPath, key + '\n', { mode: 0o600, encoding: 'utf8' });
  console.log(JSON.stringify({ status: 'created', keyPath: outPath }));
}

function cmdEncrypt(inPath, outPath, keyArg) {
  if (!inPath || !outPath) throw new Error('Usage: encrypt <inPath> <outPath> [keyFile]');
  const secret = readSecret(keyArg);
  const plaintext = fs.readFileSync(inPath);
  const salt = crypto.randomBytes(SALT_LEN);
  const iv = crypto.randomBytes(IV_LEN);
  const derivedKey = crypto.scryptSync(secret, salt, 32, SCRYPT_OPTS);

  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const outBuf = Buffer.concat([MAGIC, salt, iv, tag, ciphertext]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, outBuf);

  console.log(
    JSON.stringify({
      status: 'encrypted',
      algorithm: 'AES-256-GCM + scrypt',
      inputBytes: plaintext.length,
      outputBytes: outBuf.length,
      inputSha256: sha256File(inPath),
      outputSha256: sha256File(outPath),
    })
  );
}

function cmdDecrypt(inPath, outPath, keyArg) {
  if (!inPath || !outPath) throw new Error('Usage: decrypt <inPath> <outPath> [keyFile]');
  const secret = readSecret(keyArg);
  const buf = fs.readFileSync(inPath);
  if (buf.length < HEADER_LEN) {
    throw new Error('Encrypted file is truncated or invalid');
  }
  const magic = buf.subarray(0, MAGIC.length);
  if (!magic.equals(MAGIC)) {
    throw new Error('Invalid magic header (expected BABINAEAD1)');
  }
  let offset = MAGIC.length;
  const salt = buf.subarray(offset, offset + SALT_LEN); offset += SALT_LEN;
  const iv = buf.subarray(offset, offset + IV_LEN); offset += IV_LEN;
  const tag = buf.subarray(offset, offset + TAG_LEN); offset += TAG_LEN;
  const ciphertext = buf.subarray(offset);

  const derivedKey = crypto.scryptSync(secret, salt, 32, SCRYPT_OPTS);
  const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, plaintext);

  console.log(
    JSON.stringify({
      status: 'decrypted',
      algorithm: 'AES-256-GCM + scrypt',
      inputBytes: buf.length,
      outputBytes: plaintext.length,
      outputSha256: sha256File(outPath),
    })
  );
}

const [, , cmd, ...args] = process.argv;
try {
  if (cmd === 'keygen') cmdKeygen(args[0]);
  else if (cmd === 'encrypt') cmdEncrypt(args[0], args[1], args[2]);
  else if (cmd === 'decrypt') cmdDecrypt(args[0], args[1], args[2]);
  else {
    console.error('Usage: backup-crypto.mjs <keygen|encrypt|decrypt> ...');
    process.exit(1);
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}

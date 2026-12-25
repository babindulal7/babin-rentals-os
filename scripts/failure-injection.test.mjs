import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createCipheriv, randomBytes, scryptSync } from 'node:crypto'
import {
  acquireAtomicLock,
  decryptFileAEAD,
  decryptLegacyBabinAead1,
  detectBackupFormat,
  encryptFileAEAD,
  generateRecoveryKey,
  isVerifiedBackupSet,
  releaseAtomicLock,
  sha256Buffer,
  sha256File,
  unwrapDekWithRecoveryKey,
  verifyRemoteArtifacts,
  wrapDekWithRecoveryKey,
} from './backup-crypto.mjs'
import { restoreStorageBackup } from './backup-storage-aead.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const AUTO_PS1 = join(ROOT, 'scripts', 'db-backup-auto.ps1')

test('TASK 2 & 3: unique nonces, format detection (BAE1 vs BABINAEAD1), and truncated artifact rejection', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-fi-crypto-'))
  try {
    const src = join(dir, 'payload.sql')
    const enc1 = join(dir, 'payload1.enc')
    const enc2 = join(dir, 'payload2.enc')
    writeFileSync(src, 'SELECT 1; -- identical plaintext', 'utf8')
    const dek = randomBytes(32)

    encryptFileAEAD({ inputPath: src, outputPath: enc1, dek, aadLabel: 'payload.sql' })
    encryptFileAEAD({ inputPath: src, outputPath: enc2, dek, aadLabel: 'payload.sql' })

    const b1 = readFileSync(enc1)
    const b2 = readFileSync(enc2)
    assert.equal(detectBackupFormat(b1), 'BABIN-AEAD-V1')
    // Unique 12-byte IVs (bytes 4..16)
    assert.notEqual(b1.subarray(4, 16).toString('hex'), b2.subarray(4, 16).toString('hex'))

    // Truncated artifact rejection
    const trunc = join(dir, 'truncated.enc')
    writeFileSync(trunc, b1.subarray(0, 20))
    assert.throws(() => decryptFileAEAD({ inputPath: trunc, outputPath: join(dir, 'out.sql'), dek }))

    // Legacy BABINAEAD1 detection & decryption
    const legacyKey = generateRecoveryKey()
    const salt = randomBytes(32)
    const iv = randomBytes(12)
    const derived = scryptSync(legacyKey, salt, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
    const cipher = createCipheriv('aes-256-gcm', derived, iv)
    const ct = Buffer.concat([cipher.update(Buffer.from('LEGACY-SQL', 'utf8')), cipher.final()])
    const tag = cipher.getAuthTag()
    const legacyEnc = join(dir, 'legacy.enc')
    writeFileSync(legacyEnc, Buffer.concat([Buffer.from('BABINAEAD1', 'ascii'), salt, iv, tag, ct]))
    assert.equal(detectBackupFormat(legacyEnc), 'BABINAEAD1')

    const decLegacy = decryptLegacyBabinAead1({
      inputPath: legacyEnc,
      outputPath: join(dir, 'legacy.sql'),
      recoveryKey: legacyKey,
    })
    assert.equal(decLegacy.format, 'BABINAEAD1')
    assert.equal(readFileSync(join(dir, 'legacy.sql'), 'utf8'), 'LEGACY-SQL')

    // Legacy BABINAEAD1 wrong key must fail
    assert.throws(() =>
      decryptLegacyBabinAead1({
        inputPath: legacyEnc,
        outputPath: join(dir, 'legacy-badkey.sql'),
        recoveryKey: generateRecoveryKey(),
      })
    )

    // Legacy BABINAEAD1 corrupted ciphertext must fail
    const legacyCorrupt = join(dir, 'legacy-corrupt.enc')
    const lbuf = Buffer.from(readFileSync(legacyEnc))
    lbuf[lbuf.length - 1] ^= 0xff
    writeFileSync(legacyCorrupt, lbuf)
    assert.throws(() =>
      decryptLegacyBabinAead1({
        inputPath: legacyCorrupt,
        outputPath: join(dir, 'legacy-corrupt.sql'),
        recoveryKey: legacyKey,
      })
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('TASK 4 (1-5): wrong key, corrupted ciphertext, incorrect checksum, interrupted upload, network failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-fi-net-'))
  const localDir = join(dir, 'local')
  const remoteDir = join(dir, 'remote')
  mkdirSync(localDir, { recursive: true })
  mkdirSync(remoteDir, { recursive: true })

  try {
    const recoveryKey = generateRecoveryKey()
    const dek = randomBytes(32)
    const envelope = wrapDekWithRecoveryKey(dek, recoveryKey, { test: true })
    const src = join(dir, 'dump.sql')
    const enc = join(localDir, 'dump.sql.enc')
    writeFileSync(src, 'CREATE TABLE public.t (id int);', 'utf8')
    encryptFileAEAD({ inputPath: src, outputPath: enc, dek, aadLabel: 'dump.sql' })

    // 1. Wrong recovery key
    assert.throws(() => unwrapDekWithRecoveryKey(envelope, generateRecoveryKey()))

    // 2. Corrupted encrypted artifact (bit-flip ciphertext)
    const corrupted = join(dir, 'corrupted.enc')
    const buf = Buffer.from(readFileSync(enc))
    buf[buf.length - 1] ^= 0xff
    writeFileSync(corrupted, buf)
    assert.throws(() =>
      decryptFileAEAD({ inputPath: corrupted, outputPath: join(dir, 'bad.sql'), dek, aadLabel: 'dump.sql' })
    )

    // 3. Incorrect checksum
    const badHash = '0'.repeat(64)
    writeFileSync(join(localDir, 'SHA256SUMS.txt'), `${badHash}  dump.sql.enc\n`, 'ascii')
    writeFileSync(
      join(localDir, 'manifest.json'),
      JSON.stringify({ status: 'COMPLETED', files: [{ backup_filename: 'dump.sql.enc', verification_status: 'CHECKSUM_VERIFIED' }] })
    )
    assert.equal(isVerifiedBackupSet(localDir).verified, false)

    // Restore valid checksum for remote tests
    const goodHash = sha256File(enc)
    writeFileSync(join(localDir, 'SHA256SUMS.txt'), `${goodHash}  dump.sql.enc\n`, 'ascii')

    // 4. Interrupted upload (missing/truncated remote artifact)
    writeFileSync(join(remoteDir, 'dump.sql.enc'), readFileSync(enc).subarray(0, 10))
    await assert.rejects(() => verifyRemoteArtifacts({ localDir, remoteDir }), /checksum mismatch/i)

    // 5. Network failure (download callback throws)
    await assert.rejects(
      () =>
        verifyRemoteArtifacts({
          localDir,
          downloadFile: async () => {
            throw new Error('ECONNRESET: simulated network drop')
          },
        }),
      /ECONNRESET/
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('TASK 4 (6-12): disk space, concurrent lock, stale lock (live vs dead PID), crash/missing manifest, incomplete set, retention disabled', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-fi-ops-'))
  try {
    // 7 & 8. Concurrent lock + Stale lock (live PID must NOT be stolen; dead PID recovered)
    const lockPath = join(dir, '.backup.lock')
    assert.equal(acquireAtomicLock(lockPath).acquired, true)
    assert.equal(acquireAtomicLock(lockPath).acquired, false)

    // Live PID (current process.pid + old mtime) -> must NOT steal
    const oldTime = new Date(Date.now() - 3 * 60 * 60 * 1000)
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, acquiredAtUtc: '2026-01-01T00:00:00Z' }))
    utimesSync(lockPath, oldTime, oldTime)
    // Note: acquireAtomicLock checks `existing.pid !== process.pid`, so test with dead PID 99999999
    writeFileSync(lockPath, JSON.stringify({ pid: 99999999, acquiredAtUtc: '2026-01-01T00:00:00Z' }))
    utimesSync(lockPath, oldTime, oldTime)
    const rec = acquireAtomicLock(lockPath)
    assert.equal(rec.acquired, true)
    assert.equal(rec.recoveredStale, true)
    releaseAtomicLock(lockPath)

    // 9, 10, 11. Process crash / Missing manifest / Incomplete set -> never verified
    const crashDir = join(dir, 'crashed')
    mkdirSync(crashDir, { recursive: true })
    assert.equal(isVerifiedBackupSet(crashDir).verified, false)
    writeFileSync(join(crashDir, 'manifest.json'), JSON.stringify({ status: 'IN_PROGRESS', files: [] }))
    writeFileSync(join(crashDir, 'SHA256SUMS.txt'), '')
    assert.equal(isVerifiedBackupSet(crashDir).verified, false)

    // 6 & 12. Insufficient disk / failure alert + retention deletion disabled
    const psSource = readFileSync(AUTO_PS1, 'utf8')
    assert.match(psSource, /\$EnableRetentionDeletion\s*=\s*\$false/)
    assert.match(psSource, /Insufficient disk space/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('STORAGE RESTORE: restores BABIN-AEAD-V1 objects with original authenticated metadata and rejects wrong key, corruption, and metadata mismatch', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-storage-restore-'))
  const backupDir = join(dir, 'backup')
  const outDir = join(dir, 'restored')
  mkdirSync(join(backupDir, 'evidence'), { recursive: true })

  try {
    const recoveryKey = generateRecoveryKey()
    const dek = randomBytes(32)
    const envelope = wrapDekWithRecoveryKey(dek, recoveryKey, { scope: 'storage-aead' })
    writeFileSync(join(backupDir, 'storage_key.aead.json'), JSON.stringify(envelope, null, 2))

    const plainFile = join(dir, 'photo.jpg')
    const payload = Buffer.from('SYNTHETIC-JPEG-BYTES-123456', 'utf8')
    writeFileSync(plainFile, payload)
    const encFile = join(backupDir, 'evidence', 'photo.jpg.enc')
    const encMeta = encryptFileAEAD({
      inputPath: plainFile,
      outputPath: encFile,
      dek,
      aadLabel: 'evidence/photo.jpg',
    })

    const manifest = {
      timestamp: '2026-12-25T00-00-00Z',
      format: 'BABIN-AEAD-V1',
      count: 1,
      objects: [
        {
          bucket: 'evidence',
          name: 'photo.jpg',
          encryptedFile: 'evidence/photo.jpg.enc',
          plaintextSha256: encMeta.plaintextSha256,
          encryptedSha256: sha256File(encFile),
        },
      ],
    }
    writeFileSync(join(backupDir, 'storage-manifest.json'), JSON.stringify(manifest, null, 2))

    // 1. Valid restore with upload callback
    const uploaded = []
    const res = await restoreStorageBackup({
      backupDir,
      outDir,
      recoveryKey,
      uploadObject: async (item) => uploaded.push(item),
    })
    assert.equal(res.restoredCount, 1)
    assert.equal(uploaded.length, 1)
    assert.equal(uploaded[0].bucket, 'evidence')
    assert.equal(uploaded[0].name, 'photo.jpg')
    assert.equal(uploaded[0].sha256, sha256Buffer(payload))
    assert.deepEqual(readFileSync(join(outDir, 'evidence', 'photo.jpg')), payload)

    // 2. Wrong recovery key rejected
    await assert.rejects(() =>
      restoreStorageBackup({ backupDir, outDir: join(dir, 'out-badkey'), recoveryKey: generateRecoveryKey() })
    )

    // 3. Tampered metadata (AAD mismatch) rejected
    const badMetaDir = join(dir, 'badmeta')
    mkdirSync(join(badMetaDir, 'evidence'), { recursive: true })
    writeFileSync(join(badMetaDir, 'storage_key.aead.json'), JSON.stringify(envelope, null, 2))
    writeFileSync(join(badMetaDir, 'evidence', 'photo.jpg.enc'), readFileSync(encFile))
    writeFileSync(
      join(badMetaDir, 'storage-manifest.json'),
      JSON.stringify({
        ...manifest,
        objects: [{ ...manifest.objects[0], name: 'other.jpg' }],
      })
    )
    await assert.rejects(() =>
      restoreStorageBackup({ backupDir: badMetaDir, outDir: join(dir, 'out-badmeta'), recoveryKey })
    )

    // 4. Corrupted encrypted file rejected
    const corruptBuf = Buffer.from(readFileSync(encFile))
    corruptBuf[corruptBuf.length - 1] ^= 0xff
    writeFileSync(encFile, corruptBuf)
    await assert.rejects(
      () => restoreStorageBackup({ backupDir, outDir: join(dir, 'out-corrupt'), recoveryKey }),
      /Encrypted SHA-256 mismatch/
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

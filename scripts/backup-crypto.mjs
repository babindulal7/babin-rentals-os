#!/usr/bin/env node
/**
 * scripts/backup-crypto.mjs
 *
 * Portable, OS-independent backup cryptography, permission hardening,
 * remote artifact verification, and verified-set retention checks.
 *
 * - AES-256-GCM (AEAD) with per-backup random 256-bit DEK
 * - scrypt-derived KEK from an independent recovery key (no Windows DPAPI)
 * - Cross-platform file permission restriction (POSIX 0o600 / Windows NTFS ACLs)
 * - Remote upload verification via download-back + SHA-256 comparison
 * - Retention eligibility check restricted to completed, verified backup sets
 */

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  closeSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, keyLen: 32 }
const AEAD_MAGIC = 'BABIN-AEAD-V1'

export function sha256Buffer(buffer) {
  return createHash('sha256').update(buffer).digest('hex').toUpperCase()
}

export function sha256File(filePath) {
  return sha256Buffer(readFileSync(resolve(filePath)))
}

export function generateRecoveryKey() {
  return randomBytes(32).toString('base64url')
}

export function restrictPathPermissions(targetPath, { isDirectory = false } = {}) {
  const resolved = resolve(targetPath)
  if (!existsSync(resolved)) {
    throw new Error(`Cannot restrict permissions on missing path: ${resolved}`)
  }

  if (process.platform !== 'win32') {
    chmodSync(resolved, isDirectory ? 0o700 : 0o600)
    return { platform: process.platform, path: resolved, mode: isDirectory ? '0700' : '0600' }
  }

  // On Windows, verify filesystem is NTFS before applying ACLs (exFAT/FAT32 have no ACLs)
  const rootMatch = resolved.match(/^([A-Za-z]):\\/)
  if (rootMatch) {
    const drive = rootMatch[1].toUpperCase()
    const fsType = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `([System.IO.DriveInfo]::new('${drive}')).DriveFormat`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 10000 }
    ).trim()
    if (fsType && fsType.toUpperCase() !== 'NTFS') {
      throw new Error(`Filesystem on ${drive}: is ${fsType}, not NTFS; cannot enforce restricted ACLs on ${resolved}`)
    }
  }

  const currentUser = `${process.env.USERDOMAIN ? `${process.env.USERDOMAIN}\\` : ''}${process.env.USERNAME || ''}`
  if (!process.env.USERNAME) {
    throw new Error('USERNAME environment variable is not set; cannot apply owner-only ACLs.')
  }

  const grantArg = isDirectory ? `${currentUser}:(OI)(CI)F` : `${currentUser}:F`
  const systemArg = isDirectory ? 'NT AUTHORITY\\SYSTEM:(OI)(CI)F' : 'NT AUTHORITY\\SYSTEM:F'
  execFileSync('icacls.exe', [resolved, '/inheritance:r', '/grant:r', grantArg, '/grant:r', systemArg], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    timeout: 10000,
  })

  return { platform: 'win32', path: resolved, owner: currentUser }
}

export function wrapDekWithRecoveryKey(dek, recoveryKey, metadata = {}) {
  if (!recoveryKey || String(recoveryKey).length < 16) {
    throw new Error('Recovery key must be at least 16 characters.')
  }
  const salt = randomBytes(16)
  const kek = scryptSync(String(recoveryKey), salt, SCRYPT_PARAMS.keyLen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
  })
  const iv = randomBytes(12)
  const aad = Buffer.from(JSON.stringify({ format: AEAD_MAGIC, ...metadata }), 'utf8')
  const cipher = createCipheriv('aes-256-gcm', kek, iv)
  cipher.setAAD(aad)
  const encryptedDek = Buffer.concat([cipher.update(dek), cipher.final()])
  const authTag = cipher.getAuthTag()
  kek.fill(0)

  return {
    format: AEAD_MAGIC,
    kdf: 'scrypt',
    scrypt: SCRYPT_PARAMS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    aad: aad.toString('base64'),
    wrappedDek: encryptedDek.toString('base64'),
  }
}

export function unwrapDekWithRecoveryKey(envelope, recoveryKey) {
  if (!envelope || envelope.format !== AEAD_MAGIC) {
    throw new Error('Unsupported or invalid AEAD key envelope.')
  }
  if (!recoveryKey) {
    throw new Error('Recovery key is required to unwrap backup DEK.')
  }
  const salt = Buffer.from(envelope.salt, 'base64')
  const iv = Buffer.from(envelope.iv, 'base64')
  const authTag = Buffer.from(envelope.authTag, 'base64')
  const aad = Buffer.from(envelope.aad, 'base64')
  const wrappedDek = Buffer.from(envelope.wrappedDek, 'base64')

  const params = envelope.scrypt || SCRYPT_PARAMS
  const kek = scryptSync(String(recoveryKey), salt, params.keyLen || 32, {
    N: params.N || 16384,
    r: params.r || 8,
    p: params.p || 1,
  })
  try {
    const decipher = createDecipheriv('aes-256-gcm', kek, iv)
    decipher.setAAD(aad)
    decipher.setAuthTag(authTag)
    return Buffer.concat([decipher.update(wrappedDek), decipher.final()])
  } finally {
    kek.fill(0)
  }
}

/**
 * Encrypts a file with AES-256-GCM using a random DEK (or provided DEK).
 * File layout: [4-byte magic 'BAE1'][12-byte IV][16-byte GCM authTag][ciphertext]
 */
export function encryptFileAEAD({ inputPath, outputPath, dek, aadLabel = '' }) {
  const src = resolve(inputPath)
  const dst = resolve(outputPath)
  const key = dek || randomBytes(32)
  const iv = randomBytes(12)
  const aad = Buffer.from(aadLabel || basename(src), 'utf8')
  const plaintext = readFileSync(src)

  const cipher = createCipheriv('aes-256-gcm', key, iv)
  cipher.setAAD(aad)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const authTag = cipher.getAuthTag()

  const magic = Buffer.from('BAE1', 'ascii')
  const outBuf = Buffer.concat([magic, iv, authTag, ciphertext])
  mkdirSync(dirname(dst), { recursive: true })
  writeFileSync(dst, outBuf)

  return {
    plaintextPath: src,
    encryptedPath: dst,
    plaintextSha256: sha256Buffer(plaintext),
    encryptedSha256: sha256Buffer(outBuf),
    plaintextBytes: plaintext.length,
    encryptedBytes: outBuf.length,
    aadLabel: aad.toString('utf8'),
  }
}

export function detectBackupFormat(filePathOrBuffer) {
  const raw = Buffer.isBuffer(filePathOrBuffer) ? filePathOrBuffer : readFileSync(resolve(filePathOrBuffer))
  if (raw.length >= 10 && raw.subarray(0, 10).toString('ascii') === 'BABINAEAD1') {
    return 'BABINAEAD1'
  }
  if (raw.length >= 4 && raw.subarray(0, 4).toString('ascii') === 'BAE1') {
    return 'BABIN-AEAD-V1'
  }
  return 'UNKNOWN'
}

export function decryptLegacyBabinAead1({ inputPath, outputPath, recoveryKey }) {
  const src = resolve(inputPath)
  const dst = resolve(outputPath)
  const raw = readFileSync(src)
  const MAGIC_LEN = 10
  const SALT_LEN = 32
  const IV_LEN = 12
  const TAG_LEN = 16
  const HEADER_LEN = MAGIC_LEN + SALT_LEN + IV_LEN + TAG_LEN
  if (raw.length < HEADER_LEN || raw.subarray(0, MAGIC_LEN).toString('ascii') !== 'BABINAEAD1') {
    throw new Error(`Invalid or truncated BABINAEAD1 backup file: ${src}`)
  }
  if (!recoveryKey || String(recoveryKey).trim().length < 16) {
    throw new Error('Recovery key (>=16 chars) is required to decrypt BABINAEAD1 backup.')
  }
  let offset = MAGIC_LEN
  const salt = raw.subarray(offset, offset + SALT_LEN); offset += SALT_LEN
  const iv = raw.subarray(offset, offset + IV_LEN); offset += IV_LEN
  const authTag = raw.subarray(offset, offset + TAG_LEN); offset += TAG_LEN
  const ciphertext = raw.subarray(offset)

  const derivedKey = scryptSync(String(recoveryKey).trim(), salt, 32, {
    N: 16384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  })
  try {
    const decipher = createDecipheriv('aes-256-gcm', derivedKey, iv)
    decipher.setAuthTag(authTag)
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
    mkdirSync(dirname(dst), { recursive: true })
    writeFileSync(dst, plaintext)
    return {
      format: 'BABINAEAD1',
      decryptedPath: dst,
      bytes: plaintext.length,
      sha256: sha256Buffer(plaintext),
    }
  } finally {
    derivedKey.fill(0)
  }
}

export function decryptFileAEAD({ inputPath, outputPath, dek, aadLabel = '' }) {
  const src = resolve(inputPath)
  const dst = resolve(outputPath)
  const raw = readFileSync(src)
  if (raw.length < 32 || raw.subarray(0, 4).toString('ascii') !== 'BAE1') {
    throw new Error(`Invalid AEAD backup file header: ${src}`)
  }
  const iv = raw.subarray(4, 16)
  const authTag = raw.subarray(16, 32)
  const ciphertext = raw.subarray(32)
  const aad = Buffer.from(aadLabel || basename(src).replace(/\.enc$/i, ''), 'utf8')

  const decipher = createDecipheriv('aes-256-gcm', dek, iv)
  decipher.setAAD(aad)
  decipher.setAuthTag(authTag)
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])

  mkdirSync(dirname(dst), { recursive: true })
  writeFileSync(dst, plaintext)
  return {
    decryptedPath: dst,
    bytes: plaintext.length,
    sha256: sha256Buffer(plaintext),
  }
}

/**
 * Verifies uploaded artifacts by downloading each from remote storage into a
 * temporary directory and comparing its SHA-256 checksum against local SHA256SUMS.txt.
 */
export async function verifyRemoteArtifacts({
  localDir,
  remoteDir,
  checksumFileName = 'SHA256SUMS.txt',
  downloadFile,
}) {
  const resolvedLocal = resolve(localDir)
  const sumPath = join(resolvedLocal, checksumFileName)
  if (!existsSync(sumPath)) {
    throw new Error(`Missing checksum file for remote verification: ${sumPath}`)
  }

  const lines = readFileSync(sumPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  const expected = new Map()
  for (const line of lines) {
    const match = line.match(/^([A-Fa-f0-9]{64})\s+(.+)$/)
    if (!match) continue
    expected.set(match[2].trim(), match[1].toUpperCase())
  }

  if (expected.size === 0) {
    throw new Error(`No valid SHA-256 entries found in ${sumPath}`)
  }

  const tempDir = mkdtempSync(join(tmpdir(), 'babin-remote-verify-'))
  const verified = []
  try {
    for (const [fileName, expectedHash] of expected.entries()) {
      // Only verify encrypted/manifest artifacts that were uploaded
      if (!fileName.endsWith('.enc') && !fileName.endsWith('.json') && fileName !== 'SHA256SUMS.txt') {
        continue
      }
      const localTarget = join(tempDir, fileName)
      if (typeof downloadFile === 'function') {
        await downloadFile(fileName, localTarget)
      } else if (remoteDir) {
        const remotePath = join(resolve(remoteDir), fileName)
        if (!existsSync(remotePath)) {
          throw new Error(`Remote artifact missing: ${remotePath}`)
        }
        copyFileSync(remotePath, localTarget)
      } else {
        throw new Error('Either remoteDir or downloadFile callback is required.')
      }

      const actualHash = sha256File(localTarget)
      if (actualHash !== expectedHash) {
        throw new Error(
          `Remote checksum mismatch for ${fileName}: expected ${expectedHash}, got ${actualHash}`
        )
      }
      verified.push({ fileName, sha256: actualHash, status: 'MATCH' })
    }
    if (verified.length === 0) {
      throw new Error('No uploaded artifacts were verified.')
    }
    return { verifiedCount: verified.length, artifacts: verified }
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

/**
 * Returns true ONLY if a backup set directory is completed, has a valid manifest,
 * and every encrypted artifact matches its SHA256SUMS.txt entry.
 */
export function isVerifiedBackupSet(dirPath) {
  const resolved = resolve(dirPath)
  const manifestPath = join(resolved, 'manifest.json')
  const sumPath = join(resolved, 'SHA256SUMS.txt')
  if (!existsSync(manifestPath) || !existsSync(sumPath)) {
    return { verified: false, reason: 'Missing manifest.json or SHA256SUMS.txt' }
  }

  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    return { verified: false, reason: 'Corrupt manifest.json' }
  }

  if (manifest.status !== 'COMPLETED' || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    return { verified: false, reason: 'Backup set is not marked COMPLETED' }
  }

  const sums = new Map()
  for (const line of readFileSync(sumPath, 'utf8').split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Fa-f0-9]{64})\s+(.+)$/)
    if (match) sums.set(match[2].trim(), match[1].toUpperCase())
  }

  for (const fileEntry of manifest.files) {
    if (fileEntry.verification_status !== 'CHECKSUM_VERIFIED') {
      return { verified: false, reason: `File ${fileEntry.backup_filename} not CHECKSUM_VERIFIED` }
    }
    const artifactPath = join(resolved, fileEntry.backup_filename)
    if (!existsSync(artifactPath)) {
      return { verified: false, reason: `Missing artifact ${fileEntry.backup_filename}` }
    }
    const expected = sums.get(fileEntry.backup_filename)
    if (!expected || sha256File(artifactPath) !== expected) {
      return { verified: false, reason: `Checksum mismatch for ${fileEntry.backup_filename}` }
    }
  }

  return { verified: true, reason: 'OK' }
}

/**
 * Acquires an exclusive atomic lock file (O_CREAT | O_EXCL).
 */
export function acquireAtomicLock(lockFilePath, metadata = {}, staleAfterMs = 2 * 60 * 60 * 1000) {
  const resolved = resolve(lockFilePath)
  mkdirSync(dirname(resolved), { recursive: true })
  const payload = JSON.stringify({ pid: process.pid, acquiredAtUtc: new Date().toISOString(), ...metadata })

  try {
    const fd = openSync(resolved, 'wx', 0o600)
    try {
      writeFileSync(fd, payload, 'utf8')
    } finally {
      closeSync(fd)
    }
    return { acquired: true, lockFile: resolved }
  } catch (err) {
    if (err.code !== 'EEXIST') throw err

    // Check if stale AND owning PID is dead
    try {
      const st = statSync(resolved)
      const ageMs = Date.now() - st.mtimeMs
      if (ageMs >= staleAfterMs) {
        let ownerAlive = false
        try {
          const existing = JSON.parse(readFileSync(resolved, 'utf8'))
          if (existing?.pid && existing.pid !== process.pid) {
            try {
              process.kill(existing.pid, 0)
              ownerAlive = true
            } catch {
              ownerAlive = false
            }
          }
        } catch {
          ownerAlive = false
        }
        if (!ownerAlive) {
          unlinkSync(resolved)
          const fd2 = openSync(resolved, 'wx', 0o600)
          try {
            writeFileSync(fd2, payload, 'utf8')
          } finally {
            closeSync(fd2)
          }
          return { acquired: true, recoveredStale: true, lockFile: resolved }
        }
      }
    } catch {
      // Another process won the race
    }
    return { acquired: false, lockFile: resolved }
  }
}

export function releaseAtomicLock(lockFilePath) {
  const resolved = resolve(lockFilePath)
  try {
    unlinkSync(resolved)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
}

// CLI entrypoint
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, ...args] = process.argv.slice(2)
  const recoveryKey = process.env.BABIN_BACKUP_RECOVERY_KEY || ''

  try {
    if (cmd === 'encrypt-set') {
      // Usage: encrypt-set <stagingDir> <destDir> <timestamp> <file1> [file2...]
      const [stagingDir, destDir, ts, ...files] = args
      if (!stagingDir || !destDir || !ts || files.length === 0) {
        throw new Error('Usage: encrypt-set <stagingDir> <destDir> <ts> <file1> [file2...]')
      }
      if (!recoveryKey) throw new Error('BABIN_BACKUP_RECOVERY_KEY is required.')
      const dek = randomBytes(32)
      const wrapped = wrapDekWithRecoveryKey(dek, recoveryKey, { timestamp: ts })
      mkdirSync(destDir, { recursive: true })
      const keyFile = join(destDir, `backup_key_${ts}.aead.json`)
      writeFileSync(keyFile, JSON.stringify(wrapped, null, 2), 'utf8')

      const results = []
      const sumLines = []
      for (const f of files) {
        const src = resolve(stagingDir, f)
        const encName = `${basename(src)}.enc`
        const dst = join(destDir, encName)
        const res = encryptFileAEAD({ inputPath: src, outputPath: dst, dek, aadLabel: basename(src) })
        results.push(res)
        sumLines.push(`${res.plaintextSha256}  ${basename(src)}`)
        sumLines.push(`${res.encryptedSha256}  ${encName}`)
      }
      dek.fill(0)
      writeFileSync(join(destDir, 'SHA256SUMS.txt'), sumLines.join('\n') + '\n', 'ascii')
      console.log(JSON.stringify({ keyFile, results }, null, 2))
    } else if (cmd === 'decrypt') {
      // Usage: decrypt <encFile> <keyFile> <outFile>
      const [encFile, keyFile, outFile] = args
      if (!encFile || !keyFile || !outFile) {
        throw new Error('Usage: decrypt <encFile> <keyFile> <outFile>')
      }
      const fmt = detectBackupFormat(encFile)
      if (fmt === 'BABINAEAD1') {
        const keySecret = recoveryKey || process.env.BABIN_BACKUP_KEY || readFileSync(resolve(keyFile), 'utf8').trim()
        const res = decryptLegacyBabinAead1({ inputPath: encFile, outputPath: outFile, recoveryKey: keySecret })
        console.log(JSON.stringify(res, null, 2))
      } else if (fmt === 'BABIN-AEAD-V1') {
        const envelope = JSON.parse(readFileSync(resolve(keyFile), 'utf8'))
        const dek = unwrapDekWithRecoveryKey(envelope, recoveryKey || process.env.BABIN_BACKUP_KEY || '')
        try {
          const res = decryptFileAEAD({ inputPath: encFile, outputPath: outFile, dek })
          console.log(JSON.stringify({ format: fmt, ...res }, null, 2))
        } finally {
          dek.fill(0)
        }
      } else {
        throw new Error(`Unrecognized backup encryption format for ${encFile}`)
      }
    } else if (cmd === 'detect') {
      const [encFile] = args
      console.log(JSON.stringify({ file: encFile, format: detectBackupFormat(encFile) }))
    } else if (cmd === 'verify-remote') {
      const [localDir, remoteDir] = args
      const res = await verifyRemoteArtifacts({ localDir, remoteDir })
      console.log(JSON.stringify(res, null, 2))
    } else if (cmd === 'verify-set') {
      const [dirPath] = args
      const res = isVerifiedBackupSet(dirPath)
      console.log(JSON.stringify(res))
      if (!res.verified) process.exitCode = 1
    } else if (cmd === 'restrict-acl') {
      const [targetPath, mode] = args
      const res = restrictPathPermissions(targetPath, { isDirectory: mode === 'dir' })
      console.log(JSON.stringify(res))
    } else {
      console.error('Unknown command. Supported: encrypt-set | decrypt | verify-remote | verify-set | restrict-acl')
      process.exitCode = 2
    }
  } catch (err) {
    console.error(`backup-crypto error: ${err.message}`)
    process.exitCode = 1
  }
}

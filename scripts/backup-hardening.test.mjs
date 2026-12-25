import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  acquireAtomicLock,
  decryptFileAEAD,
  encryptFileAEAD,
  generateRecoveryKey,
  isVerifiedBackupSet,
  releaseAtomicLock,
  restrictPathPermissions,
  sha256File,
  unwrapDekWithRecoveryKey,
  verifyRemoteArtifacts,
  wrapDekWithRecoveryKey,
} from './backup-crypto.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const AUTO_PS1 = join(ROOT, 'scripts', 'db-backup-auto.ps1')

test('A6-18: portable AES-256-GCM + scrypt encrypt/decrypt works without DPAPI and rejects wrong key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-aead-'))
  try {
    const recoveryKey = generateRecoveryKey()
    const src = join(dir, 'sample.dump')
    const enc = join(dir, 'sample.dump.enc')
    const dec = join(dir, 'sample.restored.dump')
    writeFileSync(src, 'POSTGRES-SYNTHETIC-DUMP-PAYLOAD-1234567890', 'utf8')

    const dek = Buffer.alloc(32, 0xab)
    const envelope = wrapDekWithRecoveryKey(dek, recoveryKey, { timestamp: '2026-12-25T00-00-00Z' })
    const encRes = encryptFileAEAD({ inputPath: src, outputPath: enc, dek, aadLabel: 'sample.dump' })

    // Verify no DPAPI markers
    assert.equal(envelope.format, 'BABIN-AEAD-V1')
    assert.equal(envelope.kdf, 'scrypt')

    // Wrong key must fail authentication
    assert.throws(() => unwrapDekWithRecoveryKey(envelope, 'wrong-recovery-key-000000'))

    // Correct key unwraps and decrypts identically
    const unwrapped = unwrapDekWithRecoveryKey(envelope, recoveryKey)
    const decRes = decryptFileAEAD({ inputPath: enc, outputPath: dec, dek: unwrapped, aadLabel: 'sample.dump' })
    assert.equal(decRes.sha256, encRes.plaintextSha256)
    assert.equal(readFileSync(dec, 'utf8'), readFileSync(src, 'utf8'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('A6-19: restrictPathPermissions enforces owner-only permissions on local plaintext files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-acl-'))
  try {
    const file = join(dir, 'plain.sql')
    writeFileSync(file, '-- sensitive sql\n', 'utf8')
    restrictPathPermissions(dir, { isDirectory: true })
    restrictPathPermissions(file, { isDirectory: false })

    if (process.platform === 'win32') {
      const aclOut = execFileSync('icacls.exe', [file], { encoding: 'utf8' })
      assert.doesNotMatch(aclOut, /Everyone:|BUILTIN\\Users:/i)
      assert.match(aclOut, /NT AUTHORITY\\SYSTEM:/i)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('A6-20: acquireAtomicLock prevents concurrent acquisition and recovers dead stale locks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-lock-'))
  const lockPath = join(dir, '.backup.lock')
  try {
    const first = acquireAtomicLock(lockPath, { tier: 'daily' })
    assert.equal(first.acquired, true)

    const second = acquireAtomicLock(lockPath, { tier: 'daily' })
    assert.equal(second.acquired, false)

    // Simulate dead PID + stale mtime (> 2h)
    writeFileSync(lockPath, JSON.stringify({ pid: 99999999, acquiredAtUtc: '2026-01-01T00:00:00Z' }))
    const oldDate = new Date(Date.now() - 3 * 60 * 60 * 1000)
    utimesSync(lockPath, oldDate, oldDate)

    const recovered = acquireAtomicLock(lockPath, { tier: 'daily' })
    assert.equal(recovered.acquired, true)
    assert.equal(recovered.recoveredStale, true)

    releaseAtomicLock(lockPath)
    assert.equal(existsSync(lockPath), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('A6-21 & A6-23: verified-set retention check and remote download checksum verification', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'babin-verify-'))
  const localDir = join(dir, 'local')
  const remoteDir = join(dir, 'remote')
  mkdirSync(localDir, { recursive: true })
  mkdirSync(remoteDir, { recursive: true })

  try {
    const encFile = join(localDir, 'dump.enc')
    writeFileSync(encFile, 'encrypted-payload', 'utf8')
    const encHash = sha256File(encFile)

    writeFileSync(join(localDir, 'SHA256SUMS.txt'), `${encHash}  dump.enc\n`, 'ascii')
    writeFileSync(
      join(localDir, 'manifest.json'),
      JSON.stringify({
        status: 'COMPLETED',
        files: [{ backup_filename: 'dump.enc', verification_status: 'CHECKSUM_VERIFIED' }],
      }),
      'utf8'
    )

    assert.equal(isVerifiedBackupSet(localDir).verified, true)

    // Incomplete set must be rejected
    const incompleteDir = join(dir, 'incomplete')
    mkdirSync(incompleteDir, { recursive: true })
    writeFileSync(join(incompleteDir, 'manifest.json'), JSON.stringify({ status: 'IN_PROGRESS', files: [] }))
    writeFileSync(join(incompleteDir, 'SHA256SUMS.txt'), `${encHash}  dump.enc\n`)
    assert.equal(isVerifiedBackupSet(incompleteDir).verified, false)

    // Remote verification passes on exact copy
    writeFileSync(join(remoteDir, 'dump.enc'), 'encrypted-payload', 'utf8')
    const remoteRes = await verifyRemoteArtifacts({ localDir, remoteDir })
    assert.equal(remoteRes.verifiedCount, 1)

    // Remote verification fails on tampered remote artifact
    writeFileSync(join(remoteDir, 'dump.enc'), 'tampered-payload', 'utf8')
    await assert.rejects(() => verifyRemoteArtifacts({ localDir, remoteDir }), /checksum mismatch/i)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('A6-21, A6-22, A6-24, A6-25: db-backup-auto.ps1 hardens CLI args, owner/grants, retention, and failure alerts', () => {
  const psSource = readFileSync(AUTO_PS1, 'utf8')

  // A6-22: No DB URL in pg_dump/pg_dumpall CLI args
  assert.doesNotMatch(psSource, /pg_dump\.exe"\s+"\$dbUrl"/)
  assert.doesNotMatch(psSource, /--dbname="\$dbUrl"/)
  assert.match(psSource, /pg_dump\.exe"\)\s+--no-password/)
  assert.match(psSource, /Clear-PgEnv/)

  // A6-24: Must NOT strip owner or privileges
  assert.doesNotMatch(psSource, /--no-owner/)
  assert.doesNotMatch(psSource, /--no-privileges/)

  // A6-21: Retention deletion disabled by default
  assert.match(psSource, /\$EnableRetentionDeletion\s*=\s*\$false/)

  if (process.platform === 'win32') {
    const tempRoot = mkdtempSync(join(tmpdir(), 'babin-ps-test-'))
    const primary = join(tempRoot, 'primary')
    const secondary = join(tempRoot, 'secondary')
    const staging = join(tempRoot, 'staging')
    const logs = join(tempRoot, 'logs')

    try {
      // DryRun passes
      const dry = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          AUTO_PS1,
          '-Tier',
          'regular',
          '-PrimaryRoot',
          primary,
          '-SecondaryRoot',
          secondary,
          '-StagingRoot',
          staging,
          '-LogDir',
          logs,
          '-DryRun',
        ],
        { encoding: 'utf8' }
      )
      assert.equal(dry.status, 0, `DryRun failed: ${dry.stderr}\n${dry.stdout}`)

      // SimulateFailure writes structured alert JSON
      const fail = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          AUTO_PS1,
          '-Tier',
          'regular',
          '-PrimaryRoot',
          primary,
          '-SecondaryRoot',
          secondary,
          '-StagingRoot',
          staging,
          '-LogDir',
          logs,
          '-SimulateFailure',
        ],
        { encoding: 'utf8' }
      )
      assert.notEqual(fail.status, 0)
      const alertDir = join(logs, 'alerts')
      const alerts = readdirSync(alertDir).filter((f) => f.startsWith('failure_regular_') && f.endsWith('.json'))
      assert.equal(alerts.length, 1)
      const alertJson = JSON.parse(readFileSync(join(alertDir, alerts[0]), 'utf8'))
      assert.equal(alertJson.status, 'FAILED')
      assert.match(alertJson.error, /Simulated backup failure/)
    } finally {
      rmSync(tempRoot, { recursive: true, force: true })
    }
  }
})

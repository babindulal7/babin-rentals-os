import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import http from 'node:http'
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
const FRESHNESS_PS1 = join(ROOT, 'scripts', 'check-backup-freshness.ps1')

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
          '-NonInteractive',
          '-InputFormat',
          'None',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'scripts/db-backup-auto.ps1',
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
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }
      )
      assert.equal(dry.status, 0, `DryRun failed: ${dry.stderr}\n${dry.stdout}`)

      // SimulateFailure writes structured alert JSON
      const fail = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-InputFormat',
          'None',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'scripts/db-backup-auto.ps1',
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
        { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }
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

test('check-backup-freshness.ps1 separates local vs off-machine freshness and rejects failed remote uploads', () => {
  if (process.platform !== 'win32') return
  const tempRoot = mkdtempSync(join(tmpdir(), 'babin-freshness-test-'))
  const backupRoot = join(tempRoot, 'production-aead')
  const logDir = join(tempRoot, 'logs')
  const runId = '2026-12-25T10-00-00Z'
  const runDir = join(backupRoot, 'regular', runId)
  mkdirSync(runDir, { recursive: true })
  mkdirSync(join(logDir, 'alerts'), { recursive: true })

  try {
    const encFile = join(runDir, 'dump.enc')
    writeFileSync(encFile, 'encrypted-payload', 'utf8')
    const encHash = sha256File(encFile)
    writeFileSync(join(runDir, 'SHA256SUMS.txt'), `${encHash}  dump.enc\n`, 'ascii')

    // Case 1: Local valid, remote_upload_verified = false -> overall ALERT (exit 1)
    writeFileSync(
      join(runDir, 'manifest.json'),
      JSON.stringify({
        status: 'COMPLETED',
        secondary_mirror_verified: true,
        remote_upload_verified: false,
        remote_upload_status: 'FAILED',
        upload_verified: false,
      }),
      'utf8'
    )
    const res1 = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        FRESHNESS_PS1,
        '-Tier',
        'regular',
        '-MaxAgeHours',
        '24',
        '-BackupRoot',
        backupRoot,
        '-LogDir',
        logDir,
      ],
      { encoding: 'utf8' }
    )
    assert.notEqual(res1.status, 0)
    const json1 = JSON.parse(res1.stdout)
    assert.equal(json1.localFreshness.status, 'HEALTHY')
    assert.equal(json1.offMachineFreshness.status, 'ALERT')
    assert.equal(json1.status, 'ALERT')

    // Case 2: Both local and remote_upload_verified = true -> overall HEALTHY (exit 0)
    writeFileSync(
      join(runDir, 'manifest.json'),
      JSON.stringify({
        status: 'COMPLETED',
        secondary_mirror_verified: true,
        remote_upload_verified: true,
        remote_upload_status: 'VERIFIED',
        upload_verified: true,
      }),
      'utf8'
    )
    const res2 = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        FRESHNESS_PS1,
        '-Tier',
        'regular',
        '-MaxAgeHours',
        '24',
        '-BackupRoot',
        backupRoot,
        '-LogDir',
        logDir,
      ],
      { encoding: 'utf8' }
    )
    assert.equal(res2.status, 0)
    const json2 = JSON.parse(res2.stdout)
    assert.equal(json2.localFreshness.status, 'HEALTHY')
    assert.equal(json2.offMachineFreshness.status, 'HEALTHY')
    assert.equal(json2.status, 'HEALTHY')

    // Case 3: Failure alert file present for run -> offMachine ALERT (exit 1)
    writeFileSync(join(logDir, 'alerts', `failure_regular_${runId}.json`), JSON.stringify({ status: 'FAILED' }))
    const res3 = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        FRESHNESS_PS1,
        '-Tier',
        'regular',
        '-MaxAgeHours',
        '24',
        '-BackupRoot',
        backupRoot,
        '-LogDir',
        logDir,
      ],
      { encoding: 'utf8' }
    )
    assert.notEqual(res3.status, 0)
    const json3 = JSON.parse(res3.stdout)
    assert.equal(json3.offMachineFreshness.failureAlertPresent, true)
    assert.equal(json3.status, 'ALERT')
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('db-backup-auto.ps1 delivers structured JSON payload to BABIN_BACKUP_ALERT_WEBHOOK on failure', async () => {
  if (process.platform !== 'win32') return
  const tempRoot = mkdtempSync(join(tmpdir(), 'babin-webhook-test-'))
  const received = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      received.push(JSON.parse(body))
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
      res.end('{"ok":true}')
    })
  })

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  const { port } = server.address()

  try {
    const fail = await new Promise((resolveChild, rejectChild) => {
      const child = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'scripts/db-backup-auto.ps1',
          '-Tier',
          'regular',
          '-PrimaryRoot',
          join(tempRoot, 'primary'),
          '-SecondaryRoot',
          join(tempRoot, 'secondary'),
          '-StagingRoot',
          join(tempRoot, 'staging'),
          '-LogDir',
          join(tempRoot, 'logs'),
          '-SimulateFailure',
        ],
        {
          cwd: ROOT,
          stdio: ['ignore', 'pipe', 'pipe'],
          signal: AbortSignal.timeout(15000),
          env: {
            ...process.env,
            BABIN_BACKUP_ALERT_WEBHOOK: `http://127.0.0.1:${port}/alert`,
          },
        }
      )
      child.stdout?.on('data', () => {})
      child.stderr?.on('data', () => {})
      child.once('error', rejectChild)
      child.once('close', (code) => resolveChild({ status: code }))
    })
    assert.notEqual(fail.status, 0)
    assert.equal(received.length, 1)
    assert.equal(received[0].status, 'FAILED')
    assert.equal(received[0].tier, 'regular')
    assert.match(received[0].error, /Simulated backup failure/)
  } finally {
    server.close()
    server.closeAllConnections?.()
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

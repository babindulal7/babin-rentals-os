import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  inspectDockerStorage,
  listVhdx,
  probeResult,
  resolveLink,
  walkVhdx,
} from './storage-inspect.mjs'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'babin-storage-'))
}

function touch(path) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, 'vhdx')
}

/**
 * Build the real Docker Desktop layout:
 *   wsl/main/ext4.vhdx        VM operating-system disk (on C:)
 *   wsl/disk  -> dataDir      junction to another drive
 *   dataDir/docker_data.vhdx  data disk
 */
function buildLayout(root, { dataTargetMissing = false } = {}) {
  const wsl = join(root, 'wsl')
  touch(join(wsl, 'main', 'ext4.vhdx'))
  const otherDrive = join(root, 'D-DockerDesktop', 'disk')
  if (!dataTargetMissing) touch(join(otherDrive, 'docker_data.vhdx'))
  symlinkSync(otherDrive, join(wsl, 'disk'), 'junction')
  return { wsl, otherDrive }
}

test('a relocated data disk is found through the junction', () => {
  const root = tempDir()
  try {
    const { wsl, otherDrive } = buildLayout(root)
    const facts = inspectDockerStorage(wsl)
    assert.equal(facts.data_dir_missing, false)
    assert.equal(facts.data_dir.is_link, true)
    assert.equal(facts.data_dir.target_exists, true)
    assert.equal(facts.data_dir.target_error, null)
    assert.equal(facts.data_dir_error, null)
    assert.deepEqual(facts.data_vhdx.map((p) => p.toLowerCase()), [
      join(otherDrive, 'docker_data.vhdx').toLowerCase(),
    ])
    assert.deepEqual(facts.vm_vhdx.map((p) => p.toLowerCase()), [join(wsl, 'main', 'ext4.vhdx').toLowerCase()])
    // The VM disk is a known disk, never an unknown one.
    assert.deepEqual(facts.unknown_vhdx, [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a dangling data-disk junction is reported as missing, not thrown', () => {
  const root = tempDir()
  try {
    const { wsl } = buildLayout(root, { dataTargetMissing: true })
    const facts = inspectDockerStorage(wsl)
    assert.equal(facts.data_dir.is_link, true)
    assert.equal(facts.data_dir.target_exists, false)
    // A missing target is named as missing, not merged into a generic failure.
    assert.equal(facts.data_dir.target_error, 'ENOENT')
    assert.equal(facts.data_dir_error, 'ENOENT')
    assert.equal(facts.data_dir_missing, true)
    assert.deepEqual(facts.data_vhdx, [])
    // Reading the dangling junction must not fail.
    assert.equal(existsSync(join(wsl, 'disk', 'docker_data.vhdx')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the recursive walk does not follow a junction and misses no real file', () => {
  const root = tempDir()
  try {
    const { wsl } = buildLayout(root)
    const walked = walkVhdx(wsl).map((p) => p.toLowerCase())
    // Only the VM disk is reachable without following the junction.
    assert.deepEqual(walked, [join(wsl, 'main', 'ext4.vhdx').toLowerCase()])
    // The resolved data directory still lists its own data disk.
    assert.equal(listVhdx(join(root, 'D-DockerDesktop', 'disk')).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('an unclassifiable VHDX is reported separately', () => {
  const root = tempDir()
  try {
    const { wsl } = buildLayout(root)
    touch(join(wsl, 'elsewhere', 'ext4.vhdx'))
    const facts = inspectDockerStorage(wsl)
    assert.deepEqual(facts.unknown_vhdx.map((p) => p.toLowerCase()), [
      join(wsl, 'elsewhere', 'ext4.vhdx').toLowerCase(),
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('the legacy data directory is still recognised as data', () => {
  const root = tempDir()
  try {
    const wsl = join(root, 'wsl')
    touch(join(wsl, 'data', 'ext4.vhdx'))
    const facts = inspectDockerStorage(wsl)
    assert.deepEqual(facts.legacy_data_vhdx.map((p) => p.toLowerCase()), [
      join(wsl, 'data', 'ext4.vhdx').toLowerCase(),
    ])
    assert.equal(facts.data_vhdx.length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('resolveLink reports a plain directory as a directory', () => {
  const root = tempDir()
  try {
    const plain = join(root, 'plain')
    mkdirSync(plain)
    const result = resolveLink(plain)
    assert.equal(result.exists, true)
    assert.equal(result.isLink, false)
    assert.equal(resolveLink(join(root, 'nope')).exists, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('a native command failure becomes a result instead of an exception', () => {
  assert.deepEqual(probeResult({ exitCode: 0, stdout: ' linux \n', stderr: '' }), {
    ok: true,
    exitCode: 0,
    message: '',
    output: 'linux',
  })
  const failed = probeResult({
    exitCode: 1,
    stdout: '',
    stderr: 'Error response from daemon: Docker Desktop is unable to start',
  })
  assert.equal(failed.ok, false)
  assert.equal(failed.exitCode, 1)
  assert.match(failed.message, /exit 1: Error response from daemon/)
  const noCode = probeResult({ stdout: 'x' })
  assert.equal(noCode.ok, false)
  assert.match(noCode.message, /did not report an exit code/)
})

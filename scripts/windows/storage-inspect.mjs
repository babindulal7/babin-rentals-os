#!/usr/bin/env node
/**
 * Read-only Docker Desktop storage facts for the Windows disposable lane.
 *
 * Two different disks live under `%LOCALAPPDATA%\Docker\wsl`:
 *
 *   main\ext4.vhdx   the docker-desktop VM operating-system disk. It normally
 *                    stays on C: and the "Disk image location" setting does not
 *                    move it. It holds no images, containers or volumes.
 *   disk\*.vhdx      the data disk (`docker_data.vhdx`) that holds images,
 *                    containers, volumes and the build cache. This is the file
 *                    the setting moves, and it is the only one the gate cares
 *                    about.
 *
 * `disk` is often a junction to another drive. `Get-ChildItem -Recurse` does
 * not follow it, so the preflight asks this module instead: it resolves the
 * junction itself and walks the real directory. Nothing here writes, starts or
 * stops anything.
 *
 *   node scripts/windows/storage-inspect.mjs --json
 *   node scripts/windows/storage-inspect.mjs --wsl "D:\\Docker\\wsl" --json
 */
import { existsSync, lstatSync, readdirSync, readlinkSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'

/** Where Docker Desktop keeps the data disk by default, relative to the wsl dir. */
export const DATA_DIR_NAMES = ['disk']

/** Older Docker Desktop layouts used `data\ext4.vhdx` for the data disk. */
export const LEGACY_DATA_DIR_NAMES = ['data']

/** The docker-desktop VM operating-system disk. Never the data disk. */
export const VM_DIR_NAMES = ['main', 'distro']

/** File names that only ever mean "data disk", wherever they are found. */
export const DATA_DISK_NAMES = ['docker_data.vhdx']

const VHDX = /\.vhdx$/i

function normalise(path) {
  return String(path ?? '').trim().toLowerCase().replace(/\//g, '\\')
}

function stripLongPrefix(target) {
  const text = String(target ?? '')
  return text.startsWith('\\\\?\\') ? text.slice(4) : text
}

function safeLstat(path) {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

/**
 * Turn one finished native command into a plain result. The lane records this
 * instead of letting PowerShell stop on a stderr line.
 */
export function probeResult({ exitCode, stdout, stderr } = {}) {
  const output = String(stdout ?? '').trim()
  const errors = String(stderr ?? '').trim()
  const code = Number(exitCode)
  if (!Number.isInteger(code)) {
    return { ok: false, exitCode: null, message: 'the command did not report an exit code', output }
  }
  if (code !== 0) {
    const detail = errors || output || 'no output'
    return { ok: false, exitCode: code, message: 'exit ' + code + ': ' + detail.split(/\r?\n/)[0].slice(0, 300), output }
  }
  return { ok: true, exitCode: 0, message: '', output }
}

/**
 * Describe one path and, when it is a junction or symlink, the directory it
 * really points at. A dangling junction is reported, never thrown.
 */
export function resolveLink(path) {
  const stat = safeLstat(path)
  if (!stat) {
    return { path, exists: false, isLink: false, linkType: null, target: null, targetExists: false, targetError: null }
  }
  if (!stat.isSymbolicLink()) {
    return { path, exists: true, isLink: false, linkType: 'directory', target: null, targetExists: true, targetError: null }
  }
  let raw = null
  try {
    raw = stripLongPrefix(readlinkSync(path))
  } catch {
    raw = null
  }
  // A junction target is absolute; a symlink target may be relative.
  const target = raw && !isAbsolute(raw) ? join(dirname(path), raw) : raw
  // A missing target and an unreadable one both block, but they are different
  // faults: a USB drive that drops out answers EIO, it does not stop existing.
  let targetExists = false
  let targetError = null
  if (target) {
    try {
      targetExists = statSync(target).isDirectory()
      if (!targetExists) targetError = 'NOT_A_DIRECTORY'
    } catch (error) {
      targetError = error && error.code ? String(error.code) : 'UNKNOWN'
    }
  }
  return {
    path,
    exists: true,
    isLink: true,
    linkType: 'junction-or-symlink',
    target,
    targetExists,
    targetError,
  }
}

/** VHDX files directly inside one directory. A missing directory is empty. */
export function listVhdx(dir) {
  if (!dir || !existsSync(dir)) return []
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && VHDX.test(entry.name))
      .map((entry) => join(dir, entry.name))
      .sort()
  } catch {
    return []
  }
}

/**
 * Every VHDX below `root` without ever following a junction. Docker's own
 * `disk` entry is a junction, which is why the recursive PowerShell walk
 * missed the data disk.
 */
export function walkVhdx(root, depth = 0, maxDepth = 4) {
  if (depth > maxDepth || !root || !existsSync(root)) return []
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return []
  }
  const found = []
  for (const entry of entries) {
    const full = join(root, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) found.push(...walkVhdx(full, depth + 1, maxDepth))
    else if (entry.isFile() && VHDX.test(entry.name)) found.push(full)
  }
  return found
}

/**
 * Collect the storage facts the gate needs: which file is the data disk, where
 * it really lives, and which files could not be classified.
 */
export function inspectDockerStorage(wslDir) {
  const root = String(wslDir ?? '')
  const dataDirPath = join(root, DATA_DIR_NAMES[0])
  const legacyDataDirPath = join(root, LEGACY_DATA_DIR_NAMES[0])
  const vmDirPaths = VM_DIR_NAMES.map((name) => join(root, name))

  const dataDir = resolveLink(dataDirPath)
  // Follow the junction ourselves, so a relocated data disk is still found.
  const dataSource = dataDir.targetExists ? dataDir.target : dataDir.exists && !dataDir.isLink ? dataDirPath : null
  const dataVhdx = [...listVhdx(dataSource)]
  const legacyVhdx = [...listVhdx(legacyDataDirPath)]
  dataVhdx.push(...legacyVhdx)

  const vmVhdx = vmDirPaths.flatMap((dir) => listVhdx(dir))

  // `docker_data.vhdx` is the data disk wherever it is found.
  const walked = walkVhdx(root)
  const dataSeen = new Set(dataVhdx.map(normalise))
  for (const path of walked) {
    const name = normalise(path).split('\\').pop()
    if (DATA_DISK_NAMES.includes(name) && !dataSeen.has(normalise(path))) {
      dataVhdx.push(path)
      dataSeen.add(normalise(path))
    }
  }
  const known = new Set([...dataVhdx, ...vmVhdx].map(normalise))
  const unknownVhdx = walked.filter((path) => !known.has(normalise(path)))

  return {
    wsl_dir: root,
    data_dir: {
      path: dataDirPath,
      exists: dataDir.exists,
      is_link: dataDir.isLink,
      target: dataDir.target,
      target_exists: dataDir.targetExists,
      target_error: dataDir.targetError,
      vhdx: listVhdx(dataSource),
    },
    data_dir_missing: dataSource === null,
    data_dir_error: dataDir.isLink ? dataDir.targetError : null,
    legacy_data_vhdx: legacyVhdx,
    vm_vhdx: vmVhdx,
    data_vhdx: dataVhdx,
    unknown_vhdx: unknownVhdx,
  }
}

function defaultWslDir() {
  const local = process.env.LOCALAPPDATA || ''
  return local ? join(local, 'Docker', 'wsl') : ''
}

function main(argv) {
  const i = argv.indexOf('--wsl')
  const wslDir = i === -1 ? defaultWslDir() : argv[i + 1]
  if (!wslDir) {
    console.error('LOCALAPPDATA is not set; pass --wsl <dir>')
    process.exit(2)
  }
  try {
    const facts = inspectDockerStorage(wslDir)
    console.log(JSON.stringify(facts, null, 2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'storage inspection failed')
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1].endsWith('storage-inspect.mjs')) main(process.argv.slice(2))

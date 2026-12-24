#!/usr/bin/env node
/**
 * RC22 migration tracking. Three rules, enforced here and tested in src/lib/__tests__/migrationLedgerAtomic.test.ts:
 *
 *   1. Content, not just name. Every migration file has a SHA-256 in supabase/migrations/MANIFEST.sha256.
 *      `check` fails when a file has changed since the manifest was written, so an edit to an applied
 *      file is visible instead of silent. Hashes are taken over LF-normalised text.
 *   2. No duplicate application. A file already recorded in supabase_migrations.schema_migrations is
 *      skipped, and it is refused outright if its recorded checksum differs from the file on disk.
 *   3. One transaction per file. The file's own top-level begin; and commit; are removed and the
 *      body is wrapped with the ledger insert and the checksum insert, so a failure anywhere in the
 *      file, including a failure after the last statement, leaves no partial effect and no ledger row.
 *      A file with no transaction markers (0260) is wrapped the same way without editing its text.
 *
 * Usage:
 *   node scripts/migration-ledger-atomic.mjs manifest   write supabase/migrations/MANIFEST.sha256
 *   node scripts/migration-ledger-atomic.mjs check      fail if any file differs from the manifest
 *   node scripts/migration-ledger-atomic.mjs wrap <f>   print the atomic script for one file (for psql -f)
 *
 * The ledger key is the file stem (the filename without .sql). Numbered files share prefixes (0188
 * appears twice), so the number alone cannot be the key.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// Kept outside supabase/migrations: several repo readers enumerate that folder without filtering by extension.
export const MANIFEST_FILE = 'migration-manifest.sha256'

export const LEDGER_DDL = `
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, name text);
create table if not exists supabase_migrations.applied_checksums (
  version text primary key,
  sha256 text not null,
  applied_at timestamptz not null default now()
);`

const normalise = (text) => text.replace(/\r\n/g, '\n')

export function sha256(text) {
  return createHash('sha256').update(normalise(text), 'utf8').digest('hex')
}

/** Every .sql file in the directory, in plain byte order (the order the repo scripts use). */
export function listMigrations(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((file) => ({ file, stem: basename(file, '.sql'), text: normalise(readFileSync(join(dir, file), 'utf8')) }))
}

export function buildManifest(files) {
  return files.map((f) => `${sha256(f.text)}  ${f.file}`).join('\n') + '\n'
}

export function parseManifest(text) {
  const map = new Map()
  for (const line of normalise(text).split('\n')) {
    const m = line.match(/^([0-9a-f]{64})\s{2}(\S+\.sql)$/)
    if (m) map.set(m[2], m[1])
  }
  return map
}

/** Compares the files on disk with a manifest. Returns the drift; an empty list means the files match. */
export function checkManifest(files, manifestText) {
  const expected = parseManifest(manifestText)
  const drift = []
  const onDisk = new Set(files.map((f) => f.file))
  for (const f of files) {
    if (!expected.has(f.file)) drift.push({ file: f.file, reason: 'not in manifest' })
    else if (expected.get(f.file) !== sha256(f.text)) drift.push({ file: f.file, reason: 'content differs from manifest' })
  }
  for (const file of expected.keys()) {
    if (!onDisk.has(file)) drift.push({ file, reason: 'in manifest but missing from disk' })
  }
  return drift
}

/**
 * Removes the file's own top-level transaction markers so the file can run inside the wrapper.
 * A file has either no markers, or exactly one begin; and one commit; line. Anything else is refused.
 */
export function stripTopLevelTransaction(text) {
  const lines = normalise(text).split('\n')
  const isBegin = (l) => /^\s*begin\s*;\s*$/i.test(l)
  const isCommit = (l) => /^\s*commit\s*;\s*$/i.test(l)
  const begins = lines.map((l, i) => (isBegin(l) ? i : -1)).filter((i) => i >= 0)
  const commits = lines.map((l, i) => (isCommit(l) ? i : -1)).filter((i) => i >= 0)
  if (begins.length === 0 && commits.length === 0) return { body: text, hadMarkers: false }
  if (begins.length !== 1 || commits.length !== 1 || commits[0] < begins[0]) {
    throw new Error(`transaction markers: ${begins.length} begin, ${commits.length} commit; expected 0/0 or 1/1`)
  }
  // Remove the later line first so the earlier index stays valid.
  lines.splice(commits[0], 1)
  lines.splice(begins[0], 1)
  return { body: lines.join('\n'), hadMarkers: true }
}

const quote = (s) => `'${String(s).replace(/'/g, "''")}'`

/** The script that applies one file atomically and records it in the same transaction. */
export function atomicApplySql(file) {
  const { body } = stripTopLevelTransaction(file.text)
  return `begin;
set local lock_timeout = '10s';
${body}
;
insert into supabase_migrations.schema_migrations (version, name) values (${quote(file.stem)}, ${quote(file.stem)});
insert into supabase_migrations.applied_checksums (version, sha256) values (${quote(file.stem)}, ${quote(sha256(file.text))});
commit;
`
}

/**
 * Applies every file that is not yet recorded, in order. `exec` runs a multi-statement script and
 * `query` returns rows; both are supplied by the caller (PGlite, pg or psql).
 * Throws on the first failure. Nothing after a failed file runs.
 */
export async function applyPending({ exec, query }, files) {
  await exec(LEDGER_DDL)
  const recorded = new Set((await query('select version from supabase_migrations.schema_migrations')).map((r) => r.version))
  const sums = new Map((await query('select version, sha256 from supabase_migrations.applied_checksums')).map((r) => [r.version, r.sha256]))
  const applied = []
  const skipped = []
  for (const f of files) {
    if (recorded.has(f.stem)) {
      if (!sums.has(f.stem)) {
        throw new Error(`${f.file} is recorded without a checksum; verify it by hand before applying anything else`)
      }
      if (sums.get(f.stem) !== sha256(f.text)) {
        throw new Error(`${f.file} is recorded as applied with a different checksum; refusing to run an edited applied file`)
      }
      skipped.push(f.file)
      continue
    }
    try {
      await exec(atomicApplySql(f))
    } catch (error) {
      await exec('rollback').catch(() => undefined)
      throw new Error(`${f.file} failed and was rolled back: ${String(error?.message ?? error).split('\n')[0]}`)
    }
    applied.push(f.file)
  }
  return { applied, skipped }
}

function cli(argv) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  const dir = join(root, 'supabase', 'migrations')
  const manifestPath = join(root, 'supabase', MANIFEST_FILE)
  const command = argv[0]
  const files = listMigrations(dir)
  if (command === 'manifest') {
    writeFileSync(manifestPath, buildManifest(files))
    console.log(`wrote ${files.length} entries to supabase/${MANIFEST_FILE}`)
    return 0
  }
  if (command === 'check') {
    const manifest = readFileSync(manifestPath, 'utf8')
    const drift = checkManifest(files, manifest)
    if (drift.length === 0) {
      console.log(`manifest matches ${files.length} migration files`)
      return 0
    }
    for (const d of drift) console.error(`DRIFT ${d.file}: ${d.reason}`)
    return 1
  }
  if (command === 'wrap') {
    const name = argv[1]
    const file = files.find((f) => f.file === name || f.stem === name)
    if (!file) {
      console.error(`no migration named ${name}`)
      return 2
    }
    process.stdout.write(atomicApplySql(file))
    return 0
  }
  console.error('usage: migration-ledger-atomic.mjs manifest | check | wrap <file>')
  return 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = cli(process.argv.slice(2))
}

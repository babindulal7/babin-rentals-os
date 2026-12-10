import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertApplyScriptIsLocal,
  assertLocalDatabaseUrl,
  assertNoRemoteFlags,
  assertSingleDbContainer,
} from './local-migration-target-guard.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const APPLY_SOURCE = readFileSync(join(HERE, 'apply-migrations-local.mjs'), 'utf8')

test('the shipped apply script is container-only and cannot reach a remote target', () => {
  assert.doesNotThrow(() => assertApplyScriptIsLocal(APPLY_SOURCE, 'babin-rentals-os'))
})

test('a remote flag in the apply script is refused', () => {
  assert.throws(() => assertApplyScriptIsLocal(APPLY_SOURCE + '\nexec("psql --db-url postgres://remote/db")\n'), /remote target/)
  assert.throws(() => assertApplyScriptIsLocal('exec("supabase db push")'), /remote target/)
  assert.throws(() => assertApplyScriptIsLocal(''), /source is empty/)
})

test('an apply script without the local container is refused', () => {
  assert.throws(() => assertApplyScriptIsLocal('exec("psql -U postgres")'), /does not use the local Docker container/)
  assert.throws(() => assertApplyScriptIsLocal('exec("docker", ["exec", "other", "psql"])'), /does not select a supabase_db_/)
})

test('argv carrying a remote target flag is refused', () => {
  assert.deepEqual(assertNoRemoteFlags(['--list', '--include-held-back']), { checked: 2 })
  assert.throws(() => assertNoRemoteFlags(['--db-url', 'postgres://x']), /--db-url/)
  assert.throws(() => assertNoRemoteFlags(['--project-ref', 'abcd']), /--project-ref/)
  assert.throws(() => assertNoRemoteFlags(['db push']), /db push/)
})

test('exactly one local database container, belonging to this project', () => {
  assert.equal(assertSingleDbContainer(['supabase_db_babin-rentals-os'], 'babin-rentals-os'), 'supabase_db_babin-rentals-os')
  assert.equal(assertSingleDbContainer(['other', ' supabase_db_babin-rentals-os '], 'babin-rentals-os'), 'supabase_db_babin-rentals-os')
  assert.throws(() => assertSingleDbContainer([], 'babin-rentals-os'), /no supabase_db_/)
  assert.throws(
    () => assertSingleDbContainer(['supabase_db_a', 'supabase_db_b'], 'a'),
    /more than one Supabase database container/,
  )
  assert.throws(() => assertSingleDbContainer(['supabase_db_other'], 'babin-rentals-os'), /does not belong/)
})

test('a database URL handed to the lane must be loopback PostgreSQL', () => {
  assert.equal(assertLocalDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:54322/postgres'), 'postgresql://127.0.0.1:54322')
  assert.throws(() => assertLocalDatabaseUrl('postgresql://u:p@db.example.com:5432/postgres'), /loopback/)
  assert.throws(() => assertLocalDatabaseUrl('https://127.0.0.1:54321'), /PostgreSQL/)
  assert.throws(() => assertLocalDatabaseUrl('not a url'), /cannot be parsed/)
})

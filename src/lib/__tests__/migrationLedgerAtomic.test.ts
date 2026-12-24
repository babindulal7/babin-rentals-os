// @vitest-environment node
/**
 * RC22 migration tracking (scripts/migration-ledger-atomic.mjs). Covers:
 *   - the checksum manifest matches the migration files on disk (any edit to a file shows up here);
 *   - a file's own transaction markers are handled, and a file with unbalanced markers is refused;
 *   - a failing file is rolled back with its ledger row, a repaired file applies, a second run applies
 *     nothing, and an edited applied file is refused;
 *   - 0260, which has no transaction markers, is protected by the runner, not by editing the file: an
 *     injected failure after its constraint drop leaves the old constraint in place.
 * Nothing here touches a live project: an in-process PGlite database.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { describe, expect, it } from 'vitest'
import {
  applyPending,
  checkManifest,
  listMigrations,
  parseManifest,
  sha256,
  stripTopLevelTransaction,
  type MigrationFile,
} from '../../../scripts/migration-ledger-atomic.mjs'

const MIGRATIONS_DIR = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url))
const MANIFEST_PATH = fileURLToPath(new URL('../../../supabase/migration-manifest.sha256', import.meta.url))
const PRELUDE_PATH = fileURLToPath(new URL('../../../supabase/pglite-prelude.sql', import.meta.url))

function runnerFor(db: PGlite) {
  return {
    exec: (sql: string) => db.exec(sql),
    query: async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows,
  }
}

describe('migration checksum manifest', () => {
  it('matches every migration file on disk', () => {
    const drift = checkManifest(listMigrations(MIGRATIONS_DIR), readFileSync(MANIFEST_PATH, 'utf8'))
    expect(drift, drift.map((d) => `${d.file}: ${d.reason}`).join('; ')).toEqual([])
  })

  it('has one entry per file, with distinct stems', () => {
    const files = listMigrations(MIGRATIONS_DIR)
    expect(parseManifest(readFileSync(MANIFEST_PATH, 'utf8')).size).toBe(files.length)
    expect(new Set(files.map((f) => f.stem)).size).toBe(files.length)
  })
})

describe('transaction markers', () => {
  it('removes the one begin and the one commit of a file, and keeps the body', () => {
    const { body, hadMarkers } = stripTopLevelTransaction('begin;\ncreate table t (x int);\ncommit;\n-- note\n')
    expect(hadMarkers).toBe(true)
    expect(body).toMatch(/create table t/)
    expect(body).not.toMatch(/^\s*(begin|commit)\s*;\s*$/im)
  })

  it('accepts a file with no markers unchanged', () => {
    const text = 'create table t (x int);\n'
    expect(stripTopLevelTransaction(text)).toEqual({ body: text, hadMarkers: false })
  })

  it('refuses two begins, or a commit before its begin', () => {
    expect(() => stripTopLevelTransaction('begin;\nbegin;\ncommit;\n')).toThrow(/transaction markers/)
    expect(() => stripTopLevelTransaction('commit;\ncreate table t (x int);\nbegin;\n')).toThrow(/transaction markers/)
  })
})

describe('applyPending on a synthetic chain', () => {
  const file = (stem: string, text: string): MigrationFile => ({ file: `${stem}.sql`, stem, text })

  it('rolls a failing file back with its ledger row, repairs it, applies once, and refuses an edited applied file', async () => {
    const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const runner = runnerFor(db)
    try {
      const good1 = file('0001_one', 'begin;\ncreate table t1 (x int);\ncommit;\n')
      const bad2 = file('0002_two', 'begin;\ncreate table t2 (x int);\ninsert into t2 values (1);\nselect 1/0;\ncommit;\n')

      await expect(applyPending(runner, [good1, bad2])).rejects.toThrow(/0002_two\.sql failed and was rolled back/)
      // The failed file left nothing behind: no table, and no ledger row.
      expect((await db.query("select to_regclass('public.t2') as r")).rows[0]).toEqual({ r: null })
      const ledger = await db.query<{ version: string }>('select version from supabase_migrations.schema_migrations order by 1')
      expect(ledger.rows.map((r) => r.version)).toEqual(['0001_one'])

      // Repair the file and run again: only the repaired file applies.
      const fixed2 = file('0002_two', 'begin;\ncreate table t2 (x int);\ninsert into t2 values (1);\ncommit;\n')
      const second = await applyPending(runner, [good1, fixed2])
      expect(second.applied).toEqual(['0002_two.sql'])
      expect(second.skipped).toEqual(['0001_one.sql'])

      // A third run applies nothing: no duplicate application.
      const third = await applyPending(runner, [good1, fixed2])
      expect(third.applied).toEqual([])
      expect(third.skipped).toEqual(['0001_one.sql', '0002_two.sql'])
      expect((await db.query<{ n: number }>('select count(*)::int as n from t2')).rows[0]?.n).toBe(1)

      // An applied file that has been edited is refused, and nothing runs.
      const edited1 = file('0001_one', 'begin;\ncreate table t1 (x int);\ncreate table t1b (x int);\ncommit;\n')
      await expect(applyPending(runner, [edited1, fixed2])).rejects.toThrow(/different checksum/)
      expect((await db.query("select to_regclass('public.t1b') as r")).rows[0]).toEqual({ r: null })
      expect(sha256(fixed2.text)).toMatch(/^[0-9a-f]{64}$/)
    } finally {
      await db.close()
    }
  }, 120_000)
})

describe('0260 is protected by the runner, not by editing the applied file', () => {
  it('an injected failure after the constraint drop leaves the old constraint in place; the real file then applies', async () => {
    const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const runner = runnerFor(db)
    try {
      await db.exec(readFileSync(PRELUDE_PATH, 'utf8'))
      const all = listMigrations(MIGRATIONS_DIR)
      const real0260 = all.find((f) => f.stem.startsWith('0260_'))
      if (!real0260) throw new Error('0260 is not in the migrations folder')
      await applyPending(runner, all.filter((f) => f.file < real0260.file))

      const constraint = async () =>
        (await db.query<{ def: string }>(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'payment_intents_status_check'",
        )).rows[0]?.def ?? null
      const oldDef = await constraint()
      expect(oldDef).not.toBeNull()

      const injected: MigrationFile = { ...real0260, text: `${real0260.text}\nselect 1/0;\n` }
      await expect(applyPending(runner, [injected])).rejects.toThrow(/0260_.*rolled back/)
      expect(await constraint(), 'the constraint drop is rolled back with the failed file').toBe(oldDef)
      const rows = await db.query<{ n: number }>(
        `select count(*)::int as n from supabase_migrations.schema_migrations where version = '${real0260.stem}'`,
      )
      expect(rows.rows[0]?.n).toBe(0)

      const applied = await applyPending(runner, [real0260])
      expect(applied.applied).toEqual([real0260.file])
      expect(await constraint()).not.toBe(oldDef)
    } finally {
      await db.close()
    }
  }, 900_000)
})

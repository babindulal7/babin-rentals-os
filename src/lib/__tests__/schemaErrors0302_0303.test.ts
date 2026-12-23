// @vitest-environment node
/**
 * RC22: do 0302 and 0303 address the production schema errors seen in the retained logs, and does
 * anonymous access stay refused? In-process PGlite, the same as check:pglite. No live project is touched.
 *
 * Observed on production (project sxguwvgoserhdolewibb, retained logs 22 to 23 Dec 2026):
 *   - column damage_findings_v.declined_at does not exist (0303 creates the column and the view field);
 *   - relation "qr_tokens" does not exist (0302 creates the table);
 *   - permission denied for view damage_findings_v and purchase_requests_v, requested with the anon role.
 *     That last one is an expected denial: anon must not read money views. The test asserts it stays denied.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { describe, expect, it } from 'vitest'
import { applyPending, listMigrations } from '../../../scripts/migration-ledger-atomic.mjs'

const MIGRATIONS_DIR = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url))
const PRELUDE_PATH = fileURLToPath(new URL('../../../supabase/pglite-prelude.sql', import.meta.url))

describe('0302 and 0303 against the production schema errors', () => {
  it('removes declined_at and qr_tokens errors for authenticated, keeps anon denied on money views', async () => {
    const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const runner = {
      exec: (sql: string) => db.exec(sql),
      query: async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows,
    }
    /** Runs one probe as the given role and returns the error text, or null when it succeeds. */
    const probe = async (role: 'anon' | 'authenticated' | 'postgres', sql: string): Promise<string | null> => {
      await db.exec(role === 'postgres' ? 'reset role' : `set role ${role}`)
      try {
        await db.query(sql)
        return null
      } catch (error) {
        return String((error as Error).message).split('\n')[0] ?? ''
      } finally {
        await db.exec('reset role')
      }
    }
    try {
      await db.exec(readFileSync(PRELUDE_PATH, 'utf8'))
      const all = listMigrations(MIGRATIONS_DIR)
      await applyPending(runner, all.filter((f) => f.file < '0302_'))

      // Before 0302 and 0303: reproduce the production errors.
      expect(await probe('authenticated', 'select declined_at from damage_findings_v limit 0'))
        .toMatch(/declined_at.*does not exist/)
      expect(await probe('postgres', 'select 1 from qr_tokens limit 0')).toMatch(/qr_tokens.*does not exist/)
      expect(await probe('anon', 'select * from damage_findings_v limit 0')).toMatch(/permission denied/)
      expect(await probe('anon', 'select * from purchase_requests_v limit 0')).toMatch(/permission denied/)

      await applyPending(runner, all.filter((f) => f.file.startsWith('0302_') || f.file.startsWith('0303_')))

      // After: the authenticated reads succeed, and the anon reads are still refused.
      expect(await probe('authenticated', 'select declined_at, decline_reason from damage_findings_v limit 0')).toBeNull()
      expect(await probe('postgres', 'select 1 from qr_tokens limit 0')).toBeNull()
      expect(await probe('anon', 'select * from damage_findings_v limit 0')).toMatch(/permission denied/)
      expect(await probe('anon', 'select * from purchase_requests_v limit 0')).toMatch(/permission denied/)
      expect(await probe('anon', 'select * from qr_tokens limit 0')).toMatch(/permission denied/)

      const anonCanReadQr = await db.query<{ ok: boolean }>(
        "select has_table_privilege('anon', 'public.qr_tokens', 'select') as ok",
      )
      expect(anonCanReadQr.rows[0]?.ok).toBe(false)
    } finally {
      await db.close()
    }
  }, 600_000)
})

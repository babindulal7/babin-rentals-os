// @vitest-environment node
/**
 * Proves the reverts for 0346-0349 (the AGB audit fixes, 22 Dec 2026) return the catalogue to the
 * state each forward file started from. Nothing here touches a live project: an in-process PGlite
 * database, the same as check:pglite.
 *
 * One chain, applied in filename order up to 0346, then, for 0346, 0347, 0348 and 0349 in turn:
 * forward, revert, forward. Each revert must return the catalogue to the snapshot taken just before
 * its forward file, and each forward file must reproduce the snapshot it gave the first time.
 * A revert does not rewrite data.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { expect, it } from 'vitest'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../../../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../../../supabase/pglite-prelude.sql', import.meta.url)

const FORWARD = [
  ['0346', '0346_deposit_balance_and_expense_authority.sql'],
  ['0347', '0347_evidence_lock_on_close_and_anchor_scope.sql'],
  ['0348', '0348_purchase_request_decision_integrity.sql'],
  ['0349', '0349_payment_integrity_and_identity.sql'],
] as const

const CATALOGUE: Record<string, string> = {
  functions: `select p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def,
                coalesce(p.proacl::text, '') as acl
              from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' order by 1`,
  relations: `select c.relname as name, c.relkind::text as kind, coalesce(c.relacl::text, '') as acl,
                case when c.relkind = 'v' then pg_get_viewdef(c.oid, true) else '' end as viewdef
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') order by 1`,
  columns: `select table_name, column_name, data_type, udt_name, is_nullable,
                coalesce(column_default, '') as column_default
              from information_schema.columns where table_schema = 'public' order by 1, 2`,
  constraints: `select c.relname as table_name, con.conname as name, pg_get_constraintdef(con.oid) as def
              from pg_constraint con join pg_class c on c.oid = con.conrelid
                join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' order by 1, 2`,
  policies: `select tablename, policyname, cmd, coalesce(qual, '') as qual,
                coalesce(with_check, '') as with_check, array_to_string(roles, ',') as roles
              from pg_policies where schemaname = 'public' order by 1, 2`,
  triggers: `select c.relname as table_name, t.tgname as name, pg_get_triggerdef(t.oid) as def
              from pg_trigger t join pg_class c on c.oid = t.tgrelid
                join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and not t.tgisinternal order by 1, 2`,
  indexes: `select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1`,
}

let db: PGlite

async function apply(label: string, file: string, dir: URL = MIGRATIONS): Promise<void> {
  try {
    await db.exec(readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n'))
  } catch (error) {
    throw new Error(`${label} failed: ${String((error as Error).message).split('\n')[0]}`)
  }
}

async function snapshot(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const [name, query] of Object.entries(CATALOGUE)) {
    out[name] = (await db.query<Record<string, unknown>>(query)).rows
  }
  return out
}

it('0346, 0347, 0348 and 0349: each revert restores the catalogue its forward file started from, and each forward file applies again', async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (f >= FORWARD[0][1]) break
      await apply(f, f)
    }

    for (const [num, file] of FORWARD) {
      const before = await snapshot()
      await apply(file, file)
      const after = await snapshot()
      expect(after, `${num} changes the catalogue`).not.toEqual(before)
      await apply(`${num}_revert.sql`, `${num}_revert.sql`, ROLLBACKS)
      expect(await snapshot(), `${num} revert restores the catalogue its forward file started from`).toEqual(before)
      await apply(file, file)
      expect(await snapshot(), `${num} applies again to the same catalogue`).toEqual(after)
    }
  } finally {
    await db.close()
  }
}, 900_000)

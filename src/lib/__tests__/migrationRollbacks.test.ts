// @vitest-environment node
/**
 * Proves the reverts for the batch-2 security migrations (O-61) return the catalogue to the
 * state each forward file started from. Nothing here touches a live project: this is an
 * in-process PGlite database, the same as check:pglite.
 *
 * For each target, in order (0298, then 0300, then 0301):
 *   1. fingerprint the public catalogue (functions and ACLs, views, tables and columns,
 *      policies, triggers, indexes) and the data the forward file writes (the
 *      paymentHoldEnabled setting row);
 *   2. apply the forward file;
 *   3. revert it;
 *   4. the catalogue must equal step 1 exactly, and the data must equal step 2: a revert does
 *      not rewrite data (Law 3: nothing is deleted; 0298 does not record the value it replaced);
 *   5. apply the forward file again: everything must equal step 2 (the revert leaves nothing
 *      behind that blocks a re-apply).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../../../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../../../supabase/pglite-prelude.sql', import.meta.url)

const FORWARD_0298 = '0298_payment_security_rpc_hardening.sql'
const FORWARD_0300 = '0300_identity_doc_privacy_hardening.sql'
const FORWARD_0301 = '0301_partial_pickup_quantity_guards.sql'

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
  policies: `select tablename, policyname, cmd, coalesce(qual, '') as qual,
                coalesce(with_check, '') as with_check, array_to_string(roles, ',') as roles
              from pg_policies where schemaname = 'public' order by 1, 2`,
  triggers: `select c.relname as table_name, t.tgname as name, pg_get_triggerdef(t.oid) as def
              from pg_trigger t join pg_class c on c.oid = t.tgrelid
                join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and not t.tgisinternal order by 1, 2`,
  indexes: `select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1`,
}

const DATA: Record<string, string> = {
  settings: `select key, scope, coalesce(location_id::text, '') as location, value::text as value
              from public.settings where key = 'paymentHoldEnabled' order by 1, 2, 3`,
}

let db: PGlite

function sql(url: URL, name: string): string {
  return readFileSync(new URL(name, url), 'utf8')
}

async function apply(label: string, text: string): Promise<void> {
  try {
    await db.exec(text)
  } catch (error) {
    throw new Error(`${label} failed: ${String((error as Error).message).split('\n')[0]}`)
  }
}

async function snapshot(queries: Record<string, string>): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const [name, query] of Object.entries(queries)) {
    out[name] = (await db.query<Record<string, unknown>>(query)).rows
  }
  return out
}

const catalogue = () => snapshot(CATALOGUE)
const data = () => snapshot(DATA)

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  await apply('prelude', readFileSync(PRELUDE, 'utf8'))
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    if (f >= FORWARD_0298) break
    await apply(f, sql(MIGRATIONS, f))
  }
}, 120_000)

describe('no revert hands anonymous callers a write', () => {
  it('grants anon no insert, update, delete or truncate', () => {
    const dir = new URL('../../../supabase/rollbacks/', import.meta.url)
    const offenders = readdirSync(dir).filter((f) =>
      /grant\s[^;]*\b(insert|update|delete|truncate|all)\b[^;]*\bto\b[^;]*\banon\b/i.test(
        readFileSync(new URL(f, dir), 'utf8').replace(/--.*$/gm, ''),
      ),
    )
    expect(offenders).toEqual([])
  })
})

describe('batch-2 reverts restore the catalogue they forward-migrate (O-61)', () => {
  it('0298: the catalogue is restored, data is left as the forward file set it, and the forward file applies again', async () => {
    const catBefore = await catalogue()
    await apply(FORWARD_0298, sql(MIGRATIONS, FORWARD_0298))
    const catApplied = await catalogue()
    const dataApplied = await data()
    expect(catApplied).not.toEqual(catBefore)

    await apply('0298_revert.sql', sql(ROLLBACKS, '0298_revert.sql'))
    expect(await catalogue()).toEqual(catBefore)
    expect(await data()).toEqual(dataApplied)

    // The restored payment function must not read the hold 0298 added.
    const restored = await db.query<{ def: string }>(
      "select pg_get_functiondef('public.create_payment_intent(text, uuid, uuid, text)'::regprocedure) as def",
    )
    expect(restored.rows[0]?.def ?? '').not.toMatch(/paymentHoldEnabled/)

    await apply(FORWARD_0298, sql(MIGRATIONS, FORWARD_0298))
    expect(await catalogue()).toEqual(catApplied)
    expect(await data()).toEqual(dataApplied)
  }, 120_000)

  it('0300: revert restores the pre-0300 catalogue, and the forward file applies again', async () => {
    const catBefore = await catalogue()
    await apply(FORWARD_0300, sql(MIGRATIONS, FORWARD_0300))
    const catApplied = await catalogue()
    const dataApplied = await data()
    expect(catApplied).not.toEqual(catBefore)

    await apply('0300_revert.sql', sql(ROLLBACKS, '0300_revert.sql'))
    expect(await catalogue()).toEqual(catBefore)
    expect(await data()).toEqual(dataApplied)

    await apply(FORWARD_0300, sql(MIGRATIONS, FORWARD_0300))
    expect(await catalogue()).toEqual(catApplied)
    expect(await data()).toEqual(dataApplied)
  }, 120_000)

  it('0301: revert restores the pre-0301 catalogue, and the forward file applies again', async () => {
    const catBefore = await catalogue()
    await apply(FORWARD_0301, sql(MIGRATIONS, FORWARD_0301))
    const catApplied = await catalogue()
    const dataApplied = await data()
    expect(catApplied).not.toEqual(catBefore)

    await apply('0301_revert.sql', sql(ROLLBACKS, '0301_revert.sql'))
    expect(await catalogue()).toEqual(catBefore)
    expect(await data()).toEqual(dataApplied)

    await apply(FORWARD_0301, sql(MIGRATIONS, FORWARD_0301))
    expect(await catalogue()).toEqual(catApplied)
    expect(await data()).toEqual(dataApplied)
  }, 120_000)
})

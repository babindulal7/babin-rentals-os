// @vitest-environment node
/**
 * Proves the reverts for 0315, 0316 and 0319 (R-1219.16, O-61, batch 3) return the catalogue to the
 * state each forward file started from. Nothing here touches a live project: an in-process PGlite
 * database, the same as check:pglite.
 *
 * One chain, applied in filename order up to 0315, then, in this order:
 *   0315 forward, 0315 revert, 0315 forward;
 *   0316 forward, 0316 revert, 0316 forward;
 *   0317 and 0318 forward (no revert: 0319 needs them applied first);
 *   0319 forward, 0319 revert, 0319 forward.
 * Each revert must return the catalogue to the snapshot taken just before its forward file, and each
 * forward file must reproduce the snapshot it gave the first time. A revert does not rewrite data.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { expect, it } from 'vitest'

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url)
const ROLLBACKS = new URL('../../../supabase/rollbacks/', import.meta.url)
const PRELUDE = new URL('../../../supabase/pglite-prelude.sql', import.meta.url)

const F0315 = '0315_create_booking_included_parts_unpriced.sql'
const F0316 = '0316_membership_discount_follows_current_gear.sql'
const F0317 = '0317_confirm_booking_releases_surplus_units.sql'
const F0318 = '0318_confirm_booking_capacity_uses_effective_window.sql'
const F0319 = '0319_client_message_events_hardening.sql'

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

it('0315, 0316 and 0319: each revert restores the catalogue its forward file started from, and each forward file applies again', async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (f >= F0315) break
      await apply(f, f)
    }

    // 0315
    const s0 = await snapshot()
    await apply(F0315, F0315)
    const s1 = await snapshot()
    expect(s1, '0315 changes the catalogue').not.toEqual(s0)
    await apply('0315_revert.sql', '0315_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0315 revert restores the pre-0315 catalogue').toEqual(s0)
    await apply(F0315, F0315)
    expect(await snapshot(), '0315 applies again to the same catalogue').toEqual(s1)

    // 0316 (on top of 0315)
    await apply(F0316, F0316)
    const s2 = await snapshot()
    expect(s2, '0316 changes the catalogue').not.toEqual(s1)
    await apply('0316_revert.sql', '0316_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0316 revert restores the catalogue as 0315 left it').toEqual(s1)
    await apply(F0316, F0316)
    expect(await snapshot(), '0316 applies again to the same catalogue').toEqual(s2)

    // 0317 and 0318 (forward only: 0319 is applied on top of them)
    await apply(F0317, F0317)
    await apply(F0318, F0318)
    const s3 = await snapshot()

    // 0319
    await apply(F0319, F0319)
    const s4 = await snapshot()
    expect(s4, '0319 changes the catalogue').not.toEqual(s3)
    await apply('0319_revert.sql', '0319_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0319 revert restores the catalogue as 0318 left it').toEqual(s3)
    await apply(F0319, F0319)
    expect(await snapshot(), '0319 applies again to the same catalogue').toEqual(s4)
  } finally {
    await db.close()
  }
}, 600_000)

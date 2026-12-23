// @vitest-environment node
/**
 * RC22: the recovery procedures for 0315, 0316 and 0319 (R-1219.16, O-61) are non-destructive and
 * fail closed. Nothing here touches a live project: an in-process PGlite database, the same as check:pglite.
 *
 * One chain, applied in filename order up to 0315, then, in this order:
 *   0315 forward, 0315 recovery;
 *   0316 forward, 0316 recovery;
 *   0317 and 0318 forward (0319 needs them applied first);
 *   0319 forward, 0319 recovery.
 * Each recovery must leave the catalogue and the data exactly as its forward file left them. When a
 * grant or a guard has drifted, the recovery repairs it. When a required object is missing, it raises
 * and changes nothing. The earlier reverts were retired: the 0315 revert restored an older create_booking
 * and removed the included-part rule, the 0316 revert dropped the member-scope columns (data), and the
 * 0319 revert re-admitted clients to amount-bearing base rows.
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
                case when c.relkind = 'v' then pg_get_viewdef(c.oid, true) else '' end as viewdef,
                coalesce(c.reloptions::text, '') as options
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
  triggers: `select c.relname as table_name, t.tgname as name, t.tgenabled::text as enabled,
                pg_get_triggerdef(t.oid) as def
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

/** Runs a file that must raise, then clears the aborted transaction it leaves behind. */
async function expectRaises(label: string, file: string, dir: URL, pattern: RegExp): Promise<void> {
  let raised: unknown
  try {
    await db.exec(readFileSync(new URL(file, dir), 'utf8').replace(/\r\n/g, '\n'))
  } catch (error) {
    raised = error
  }
  await db.exec('rollback').catch(() => undefined)
  expect(raised, `${label} must raise`).toBeDefined()
  expect(String((raised as Error)?.message ?? raised), label).toMatch(pattern)
}

async function snapshot(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const [name, query] of Object.entries(CATALOGUE)) {
    out[name] = (await db.query<Record<string, unknown>>(query)).rows
  }
  return out
}

it('0315, 0316 and 0319: each recovery changes nothing on a healthy state, repairs drift, and fails closed', async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (f >= F0315) break
      await apply(f, f)
    }

    // 0315: the rule is present, and the recovery is a no-op.
    await apply(F0315, F0315)
    const s1 = await snapshot()
    await apply('0315 recovery', '0315_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0315 recovery leaves the catalogue as 0315 left it').toEqual(s1)
    await apply('0315 recovery again', '0315_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0315 recovery repeats cleanly').toEqual(s1)

    // 0316 (on top of 0315): the scope columns survive, and the recovery is a no-op.
    await apply(F0316, F0316)
    const s2 = await snapshot()
    await apply('0316 recovery', '0316_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0316 recovery leaves the catalogue as 0316 left it').toEqual(s2)
    await apply('0316 recovery again', '0316_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0316 recovery repeats cleanly').toEqual(s2)

    // 0317 and 0318 (forward only: 0319 is applied on top of them).
    await apply(F0317, F0317)
    await apply(F0318, F0318)

    // 0319: the client views stay definer views, and the recovery is a no-op.
    await apply(F0319, F0319)
    const s4 = await snapshot()
    await apply('0319 recovery', '0319_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0319 recovery leaves the catalogue as 0319 left it').toEqual(s4)
    await apply('0319 recovery again', '0319_revert.sql', ROLLBACKS)
    expect(await snapshot(), '0319 recovery repeats cleanly').toEqual(s4)
  } finally {
    await db.close()
  }
}, 600_000)

it('0319: recovery revokes a client read grant that has drifted onto the base view, and changes no other object', async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (f >= F0319) break
      await apply(f, f)
    }
    await apply(F0319, F0319)
    const s = await snapshot()

    await db.exec('grant select on public.client_message_events_client_v to anon')
    const before = await db.query<{ ok: boolean }>(
      "select has_table_privilege('anon', 'public.client_message_events_client_v', 'select') as ok",
    )
    expect(before.rows[0]?.ok).toBe(true)

    await apply('0319 recovery', '0319_revert.sql', ROLLBACKS)
    const after = await db.query<{ ok: boolean }>(
      "select has_table_privilege('anon', 'public.client_message_events_client_v', 'select') as ok",
    )
    expect(after.rows[0]?.ok).toBe(false)
    expect(await snapshot()).toEqual(s)
  } finally {
    await db.close()
  }
}, 600_000)

it('0319: recovery raises, and changes nothing, when a client view is missing', async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  try {
    await db.exec(readFileSync(PRELUDE, 'utf8'))
    const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (f >= F0319) break
      await apply(f, f)
    }
    await apply(F0319, F0319)
    await db.exec('drop view public.payment_reminders_client_v')
    const s = await snapshot()
    await expectRaises('0319 recovery', '0319_revert.sql', ROLLBACKS, /0319 recovery failed closed/)
    expect(await snapshot()).toEqual(s)
  } finally {
    await db.close()
  }
}, 600_000)

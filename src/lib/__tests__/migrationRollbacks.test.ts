// @vitest-environment node
/**
 * RC22: the recovery procedures for 0298, 0300 and 0301 are non-destructive and fail closed.
 * Nothing here touches a live project: an in-process PGlite database, the same as check:pglite.
 *
 * The earlier reverts were replaced because they destroyed data (0300 dropped every share-token row)
 * or broke the application (0301 dropped the Handover views and RPC the floor flow calls). For each
 * recovery, the contract checked here is:
 *   1. on a healthy forward state the recovery changes no catalogue object and no row, and it can run
 *      again without effect;
 *   2. when a grant has drifted, the recovery repairs it and leaves the rows alone;
 *   3. when a required object is missing, the recovery raises before repairing anything, and the
 *      database is left as it was.
 * The 0298 and 0301 cases share one forward state, in order, because 0301 is not re-runnable.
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
  triggers: `select c.relname as table_name, t.tgname as name, t.tgenabled::text as enabled,
                pg_get_triggerdef(t.oid) as def
              from pg_trigger t join pg_class c on c.oid = t.tgrelid
                join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and not t.tgisinternal order by 1, 2`,
  indexes: `select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1`,
}

const DATA: Record<string, string> = {
  settings: `select key, scope, coalesce(location_id::text, '') as location, value::text as value
              from public.settings where key = 'paymentHoldEnabled' order by 1, 2, 3`,
  tokens: `select client_uuid, document_type, token_hash, access_count, max_accesses
             from public.document_access_tokens order by 1`,
}

let db: PGlite

function sql(url: URL, name: string): string {
  return readFileSync(new URL(name, url), 'utf8').replace(/\r\n/g, '\n')
}

async function apply(label: string, text: string): Promise<void> {
  try {
    await db.exec(text)
  } catch (error) {
    throw new Error(`${label} failed: ${String((error as Error).message).split('\n')[0]}`)
  }
}

/** Runs a file that must raise, then clears the aborted transaction it leaves behind. */
async function expectRaises(label: string, text: string, pattern: RegExp): Promise<void> {
  let raised: unknown
  try {
    await db.exec(text)
  } catch (error) {
    raised = error
  }
  await db.exec('rollback').catch(() => undefined)
  expect(raised, `${label} must raise`).toBeDefined()
  expect(String((raised as Error)?.message ?? raised), label).toMatch(pattern)
}

async function snapshot(queries: Record<string, string>): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const [name, query] of Object.entries(queries)) {
    out[name] = (await db.query<Record<string, unknown>>(query)).rows
  }
  return out
}

/** The catalogue without privilege lists, to check structure separately from grants. */
function withoutAcl(s: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, rows] of Object.entries(s)) {
    out[key] = (rows as Array<Record<string, unknown>>).map(({ acl: _acl, ...rest }) => rest)
  }
  return out
}

const catalogue = () => snapshot(CATALOGUE)
const data = (keys: string[]) => snapshot(Object.fromEntries(keys.map((k) => [k, DATA[k] ?? ''])))

async function scalar(query: string): Promise<boolean> {
  const r = await db.query<{ ok: boolean }>(query)
  return Boolean(r.rows[0]?.ok)
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  await apply('prelude', readFileSync(PRELUDE, 'utf8'))
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    if (f >= FORWARD_0298) break
    await apply(f, sql(MIGRATIONS, f))
  }
}, 600_000)

describe('RC22 recovery procedures are non-destructive and fail closed', () => {
  it('0298: recovery changes no object and no row on a healthy forward state, and repeats cleanly', async () => {
    await apply(FORWARD_0298, sql(MIGRATIONS, FORWARD_0298))
    const cat = await catalogue()
    const dat = await data(['settings'])

    await apply('0298 recovery', sql(ROLLBACKS, '0298_revert.sql'))
    expect(await catalogue()).toEqual(cat)
    expect(await data(['settings'])).toEqual(dat)

    await apply('0298 recovery again', sql(ROLLBACKS, '0298_revert.sql'))
    expect(await catalogue()).toEqual(cat)
    expect(await data(['settings'])).toEqual(dat)
  }, 120_000)

  it('0298: recovery raises, and changes nothing, when the hold function is missing', async () => {
    // Rename rather than drop: other 0298 functions depend on it, and a drop would fail for that reason.
    await db.exec('alter function public.payment_creation_allowed() rename to payment_creation_allowed_rc22_probe')
    const cat = await catalogue()
    await expectRaises('0298 recovery', sql(ROLLBACKS, '0298_revert.sql'), /0298 recovery failed closed/)
    expect(await catalogue()).toEqual(cat)
    await db.exec('alter function public.payment_creation_allowed_rc22_probe() rename to payment_creation_allowed')
  }, 120_000)

  it('0300: quarantine keeps every token row, RLS and the functions, and removes every grant to anon and authenticated', async () => {
    await apply(FORWARD_0300, sql(MIGRATIONS, FORWARD_0300))
    await db.exec(`set session_replication_role = replica;
      insert into public.document_access_tokens
        (client_uuid, document_type, document_id, token_hash, expires_at, created_by, access_count, max_accesses)
      values
        ('rc22-tok-1', 'collateral', '00000000-0000-4000-8000-0000000000a1', 'hash-1', now() + interval '1 day', '00000000-0000-4000-8000-00000000f001', 0, 1),
        ('rc22-tok-2', 'evidence',   '00000000-0000-4000-8000-0000000000a2', 'hash-2', now() + interval '1 day', '00000000-0000-4000-8000-00000000f001', 1, 1);
      set session_replication_role = origin;`)
    const cat = await catalogue()
    const dat = await data(['tokens'])
    expect(dat.tokens).toHaveLength(2)

    await apply('0300 recovery', sql(ROLLBACKS, '0300_revert.sql'))

    // Rows survive, unchanged.
    expect(await data(['tokens'])).toEqual(dat)
    // Structure is unchanged: only privilege lists differ.
    expect(withoutAcl(await catalogue())).toEqual(withoutAcl(cat))
    // The table keeps RLS, and no non-owner role holds a privilege on it.
    expect(await scalar("select relrowsecurity as ok from pg_class where oid = 'public.document_access_tokens'::regclass")).toBe(true)
    for (const role of ['anon', 'authenticated']) {
      expect(await scalar(`select has_table_privilege('${role}', 'public.document_access_tokens', 'select') as ok`), `${role} select`).toBe(false)
      expect(await scalar(`select has_table_privilege('${role}', 'public.document_access_tokens', 'insert') as ok`), `${role} insert`).toBe(false)
    }
    for (const fn of [
      'public.create_document_access_token(text, uuid, integer, integer)',
      'public.verify_document_access_token(text)',
      'public.revoke_document_access_token(uuid, text)',
      'public.log_collateral_document_access(uuid)',
    ]) {
      for (const role of ['anon', 'authenticated']) {
        expect(await scalar(`select has_function_privilege('${role}', '${fn}', 'execute') as ok`), `${role} execute ${fn}`).toBe(false)
      }
    }

    // Repeatable, and the rows are still there.
    await apply('0300 recovery again', sql(ROLLBACKS, '0300_revert.sql'))
    expect(await data(['tokens'])).toEqual(dat)
  }, 120_000)

  it('0301: recovery repairs a drifted view grant, re-enables a disabled guard, and changes no row', async () => {
    await apply(FORWARD_0301, sql(MIGRATIONS, FORWARD_0301))
    const cat = await catalogue()

    // Drift 1: anon can read a Handover view.
    await db.exec('grant select on public.handover_pickup_totals to anon')
    expect(await scalar("select has_table_privilege('anon', 'public.handover_pickup_totals', 'select') as ok")).toBe(true)
    await apply('0301 recovery (grant drift)', sql(ROLLBACKS, '0301_revert.sql'))
    expect(await scalar("select has_table_privilege('anon', 'public.handover_pickup_totals', 'select') as ok")).toBe(false)
    expect(await catalogue()).toEqual(cat)

    // Drift 2: a guard has been switched off. Recovery must switch it back on, not leave it off.
    await db.exec('alter table public.session_line_movements disable trigger trg_guard_quantity_pickup_total')
    await apply('0301 recovery (guard drift)', sql(ROLLBACKS, '0301_revert.sql'))
    const enabled = await db.query<{ tgenabled: string }>(
      "select t.tgenabled::text as tgenabled from pg_trigger t where t.tgname = 'trg_guard_quantity_pickup_total'",
    )
    expect(enabled.rows[0]?.tgenabled).toBe('O')
    expect(await catalogue()).toEqual(cat)

    // Missing object: recovery raises before repairing, and leaves the database as it was.
    await db.exec('alter view public.handover_resumable_sessions rename to handover_resumable_sessions_rc22_probe')
    const beforeMissing = await catalogue()
    await expectRaises('0301 recovery (missing view)', sql(ROLLBACKS, '0301_revert.sql'), /0301 recovery failed closed/)
    expect(await catalogue()).toEqual(beforeMissing)
    await db.exec('alter view public.handover_resumable_sessions_rc22_probe rename to handover_resumable_sessions')
  }, 120_000)
})

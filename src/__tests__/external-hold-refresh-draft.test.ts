import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'

// Narrow disposable SQL contract fixture, not the canonical migration chain.
// Full-chain permissions, triggers and multi-connection contention remain separate gates.
let db: PGlite
const product = '11111111-1111-4111-8111-111111111111'
const allocation = {
  source_allocation_key: 'synthetic-allocation-1',
  booqable_order_id: 'synthetic-order-1',
  booqable_order_number: '1001',
  product_id: product,
  asset_id: null,
  qty: 1,
  start_date: '2030-01-01T00:15:00Z',
  end_date: '2030-01-02T00:15:00Z',
  status: 'active',
}

describe('review-only external hold SQL contract (disposable PGlite)', () => {
  beforeEach(async () => {
    db = await PGlite.create()
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create table public.product_units (id uuid primary key, product_id uuid not null);
      create table public.external_holds (
        id bigint generated always as identity primary key,
        booqable_order_id text not null, booqable_order_number text not null,
        product_id uuid not null, asset_id uuid, qty integer not null,
        period tstzrange not null, status text not null,
        updated_at timestamptz not null default clock_timestamp()
      );
      alter table public.external_holds enable row level security;
      create view public.external_holds_v as select
        id, booqable_order_number, 'Synthetic camera'::text as product_name,
        asset_id, null::text as asset_tag, qty, lower(period) as start_date_utc,
        upper(period) as end_date_utc, status from public.external_holds;
      create function public.auth_is_staff() returns boolean language sql stable
        as $$ select current_setting('test.staff', true) = 'yes' $$;
      create function public.sync_external_holds(jsonb) returns void language plpgsql
        as $$ begin return; end; $$;
    `)
    await db.exec(readFileSync('docs/security/external-hold-refresh-draft.sql', 'utf8'))
  })
  afterEach(async () => { await db?.close() })

  async function publish(rows: unknown[], observed: string) {
    await db.exec('set role service_role')
    try {
      return await db.query('select public.publish_external_hold_snapshot($1::jsonb,$2::timestamptz,$3)', [
        JSON.stringify(rows), observed, rows.length,
      ])
    } finally {
      await db.exec('reset role')
    }
  }

  it('compiles both draft functions and preserves their invoker security', async () => {
    const { rows } = await db.query<{ proname: string; prosecdef: boolean }>(
      "select proname, prosecdef from pg_proc where pronamespace = 'public'::regnamespace and proname in ('publish_external_hold_snapshot','read_external_calendar_holds') order by proname")
    expect(rows).toEqual([
      { proname: 'publish_external_hold_snapshot', prosecdef: false },
      { proname: 'read_external_calendar_holds', prosecdef: false },
    ])
  })

  it('rolls back a valid first allocation if a later allocation is rejected', async () => {
    const observed = new Date(Date.now() - 60_000).toISOString()
    await expect(publish([allocation, { ...allocation, source_allocation_key: 'synthetic-allocation-2', qty: 0 }], observed))
      .rejects.toMatchObject({ code: '22023' })
    const { rows } = await db.query('select (select count(*)::int from public.external_holds) as holds, (select count(*)::int from public.external_hold_refresh_receipt) as receipts')
    expect(rows).toEqual([{ holds: 0, receipts: 0 }])
  })

  it('rejects whitespace aliases and leaves holds and receipt unchanged', async () => {
    const observed = new Date(Date.now() - 60_000).toISOString()
    const alias = { ...allocation, source_allocation_key: ' ' + allocation.source_allocation_key + ' ' }
    await expect(publish([allocation, alias], observed)).rejects.toMatchObject({ code: '22023' })
    await expect(publish([alias], observed)).rejects.toMatchObject({ code: '22023' })
    const { rows } = await db.query('select (select count(*)::int from public.external_holds) as holds, (select count(*)::int from public.external_hold_refresh_receipt) as receipts')
    expect(rows).toEqual([{ holds: 0, receipts: 0 }])
  })

  it('upserts the same allocation and refuses a stale snapshot without replacing its receipt', async () => {
    const first = new Date(Date.now() - 120_000).toISOString()
    const second = new Date(Date.now() - 60_000).toISOString()
    await publish([allocation], first)
    await publish([{ ...allocation, qty: 2 }], second)
    await expect(publish([allocation], first)).rejects.toMatchObject({ code: '22023' })
    const { rows } = await db.query('select qty from public.external_holds')
    expect(rows).toEqual([{ qty: 2 }])
    const receipt = await db.query('select observed_at = $1::timestamptz as current_receipt, row_count from public.external_hold_refresh_receipt', [second])
    expect(receipt.rows).toEqual([{ current_receipt: true, row_count: 1 }])
  })

  it('denies anonymous calendar reads and hides synthetic holds from a nonstaff authenticated role', async () => {
    await publish([allocation], new Date(Date.now() - 60_000).toISOString())
    const read = () => db.query("select public.read_external_calendar_holds('2030-01-01','2030-01-03') as data")
    await db.exec('set role anon')
    try { await expect(read()).rejects.toMatchObject({ code: '42501' }) }
    finally { await db.exec('reset role') }
    await db.exec("set role authenticated; set test.staff = 'no'")
    try { expect((await read()).rows).toEqual([{ data: null }]) }
    finally { await db.exec('reset role') }
    await db.exec("set role authenticated; set test.staff = 'yes'")
    try {
      expect((await read()).rows).toEqual([{ data: expect.objectContaining({
        rows: [expect.objectContaining({ order_number: '1001', qty: 1 })],
      }) }])
    } finally { await db.exec('reset role') }
  })
})

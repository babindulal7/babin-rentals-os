-- =============================================================================
-- 0335_external_hold_sync_sums_bulk_lines.sql — 22 Dec 2026
-- Renumbered 22 Dec 2026 from 0329 (claude/booqable-bridge-audit-59nd3i, PR #687): 0329 is backend_security_hardening on the RC line. Neither database has applied any migration from 0323 up.
-- Booqable bridge audit 2026-12-22 (docs/bridge/BRIDGE_2026-12-22_ROOT_CAUSES.md, RC-1).
--
-- RULING 2026-12-22 (Babin, O-93): sync_external_holds sums the quantities of matching bulk lines of one order into one hold and keeps each Booqable line ID on it; anything it cannot store faithfully is refused.
--
-- ## Why
--
-- 0311 keys a live hold on (booqable_order_id, product_id, asset_id). Three
-- inputs were accepted and then lost, with no error to the caller:
--
-- 1. Two lines of the SAME bulk product in ONE Booqable order (asset_id NULL)
--    share the key. The second line overwrote the first in the same batch:
--    qty 1 + qty 2 of a 3-unit product held 2, and 1 unit showed free while
--    Booqable had all 3 out (double-booking risk). Lifecycle L155 reproduced it.
-- 2. A line with end_date <= start_date was stored as an ACTIVE hold with an
--    empty period, which overlaps nothing, so it held nothing.
-- 3. A line missing order id, order number, product, start or end was skipped
--    with `continue`; the returned count was simply lower.
--
-- ## What this does (O-93: aggregate, keep line identities, no double count)
--
-- * New column external_holds.booqable_line_ids text[]: the Booqable line IDs
--   whose quantities make up the hold, sorted. Nothing else in the table changes.
-- * Rows of one batch that share a sync key (order + product + unit) are summed
--   into ONE hold, so qty 1 + qty 2 holds 3. To prevent double counting, every
--   row in such a group must carry its own distinct booqable_line_id; a group
--   without line IDs, or with one line ID twice, is refused (it could be the
--   same line sent twice). A single row needs no line ID (0311 callers keep working).
-- * Matching lines must share one rental period and status: one hold row has
--   one period, so lines with different periods are refused rather than merged
--   into a period that is not Booqable's.
-- * A serial unit (asset_id set) holds qty 1; the same unit twice in one order
--   is refused.
-- * A row missing a required field, or ending at or before it starts, is
--   refused with its row index.
-- All refusals are error 22023 and come before any write; the function runs in
-- the caller's transaction, so a refused batch writes nothing. The return value
-- is the number of holds written (one per sync key). Role check, grants,
-- conflict target and the 0311 supersede history are unchanged. No existing row
-- is changed by this migration (the new column defaults to an empty array).
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert:
--   1. re-run the 0311 definition of sync_external_holds (the function
--      section of 0311_external_hold_sync_idempotent.sql);
--   2. alter table public.external_holds drop column if exists booqable_line_ids;
-- =============================================================================

begin;

alter table public.external_holds
  add column if not exists booqable_line_ids text[] not null default '{}';

comment on column public.external_holds.booqable_line_ids is
  'Booqable order-line IDs whose quantities are summed into this hold (0335, O-93). Empty for holds synced without line IDs.';

create or replace function public.sync_external_holds(
  p_holds jsonb
) returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  -- A trusted server bridge (Edge Function with the service key) has no auth.uid().
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role'
    or coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_hold jsonb;
  v_idx int := 0;
  v_upsert_count int := 0;
  v_bad record;
  v_grp record;
begin
  -- RULING 2026-12-10: sync_external_holds refuses a caller with no identity unless it is service_role (B-1 stricter wins).
  if v_actor is null then
    if not v_is_service then
      raise exception 'Unauthorized to sync external holds' using errcode = '42501';
    end if;
  elsif v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'Unauthorized to sync external holds' using errcode = '42501';
  end if;

  if p_holds is null or jsonb_typeof(p_holds) != 'array' then
    raise exception 'p_holds must be a jsonb array';
  end if;

  -- 0335: every row must be storable before anything is written.
  for v_hold in select * from jsonb_array_elements(p_holds) loop
    if v_hold->>'booqable_order_id' is null or v_hold->>'booqable_order_number' is null
       or v_hold->>'product_id' is null or v_hold->>'start_date' is null or v_hold->>'end_date' is null then
      raise exception 'sync_external_holds: row % is missing booqable_order_id, booqable_order_number, product_id, start_date or end_date', v_idx
        using errcode = '22023';
    end if;
    if (v_hold->>'end_date')::timestamptz <= (v_hold->>'start_date')::timestamptz then
      raise exception 'sync_external_holds: row % (order %) ends at or before it starts', v_idx, v_hold->>'booqable_order_id'
        using errcode = '22023';
    end if;
    if coalesce((v_hold->>'qty')::int, 1) < 1 then
      raise exception 'sync_external_holds: row % (order %) has a qty below 1', v_idx, v_hold->>'booqable_order_id'
        using errcode = '22023';
    end if;
    v_idx := v_idx + 1;
  end loop;

  -- 0335 (O-93): rows that share a sync key are summed only when they are
  -- provably different lines of the same period and status.
  for v_bad in
    with r as (
      select h->>'booqable_order_id' as order_id,
             h->>'product_id' as product_id,
             coalesce(h->>'asset_id', '') as asset_id,
             nullif(h->>'booqable_line_id', '') as line_id,
             (h->>'start_date')::timestamptz as s,
             (h->>'end_date')::timestamptz as e,
             coalesce(h->>'status', 'active') as st
        from jsonb_array_elements(p_holds) h
    )
    select order_id, product_id, asset_id, count(*) as n,
           count(line_id) as with_id, count(distinct line_id) as distinct_ids,
           count(distinct (s, e, st)) as periods
      from r
     group by order_id, product_id, asset_id
    having count(*) > 1
  loop
    if v_bad.asset_id <> '' then
      raise exception '%', format('sync_external_holds: order %s lists unit %s %s times; a serial unit is held once',
        v_bad.order_id, v_bad.asset_id, v_bad.n) using errcode = '22023';
    end if;
    if v_bad.with_id < v_bad.n or v_bad.distinct_ids < v_bad.n then
      raise exception '%', format('sync_external_holds: order %s has %s rows for product %s without a distinct booqable_line_id on each; they could be one line sent twice, so they are not summed',
        v_bad.order_id, v_bad.n, v_bad.product_id) using errcode = '22023';
    end if;
    if v_bad.periods > 1 then
      raise exception '%', format('sync_external_holds: order %s has lines of product %s with different periods or statuses; one hold has one period, so they are not merged',
        v_bad.order_id, v_bad.product_id) using errcode = '22023';
    end if;
  end loop;

  for v_grp in
    select h->>'booqable_order_id' as order_id,
           min(h->>'booqable_order_number') as order_no,
           (h->>'product_id')::uuid as product_id,
           nullif(h->>'asset_id', '')::uuid as asset_id,
           sum(coalesce((h->>'qty')::int, 1))::int as qty,
           min((h->>'start_date')::timestamptz) as s,
           min((h->>'end_date')::timestamptz) as e,
           min(coalesce(h->>'status', 'active')) as st,
           coalesce(array_agg(distinct nullif(h->>'booqable_line_id', '') order by nullif(h->>'booqable_line_id', ''))
                      filter (where nullif(h->>'booqable_line_id', '') is not null), '{}') as line_ids
      from jsonb_array_elements(p_holds) h
     group by 1, 3, 4
  loop
    insert into public.external_holds (
      booqable_order_id,
      booqable_order_number,
      product_id,
      asset_id,
      qty,
      period,
      status,
      created_by,
      booqable_line_ids
    ) values (
      v_grp.order_id,
      v_grp.order_no,
      v_grp.product_id,
      v_grp.asset_id,
      v_grp.qty,
      tstzrange(v_grp.s, v_grp.e, '[)'),
      v_grp.st,
      v_actor,
      v_grp.line_ids
    )
    on conflict (booqable_order_id, product_id, (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid)))
      where superseded_at is null
    do update set
      period = excluded.period,
      status = excluded.status,
      qty = excluded.qty,
      booqable_line_ids = excluded.booqable_line_ids,
      updated_at = now();

    v_upsert_count := v_upsert_count + 1;
  end loop;

  return v_upsert_count;
end;
$$;

revoke all on function public.sync_external_holds(jsonb) from public, anon;
grant execute on function public.sync_external_holds(jsonb) to authenticated, service_role;

commit;

-- =============================================================================
-- 0341_external_hold_planning_key.sql — 22 Dec 2026
-- RULING 2026-12-22 (R-1222.14, Babin "Use all five picks"): one Booqable hold per planning.
--
-- ## Why
--
-- 0311 keyed a live hold on (booqable_order_id, product_id, asset_id). A Booqable order that
-- books the same bulk product twice (two plannings: different dates or a second quantity)
-- collapsed into one row and the last planning in the batch won, so the OS held less stock
-- than Booqable had out.
--
-- ## What this does
--
-- 1. external_holds.booqable_planning_id (new, nullable text). NULL for rows written before it.
-- 2. The live sync key adds coalesce(booqable_planning_id, ''), so each planning is its own row
--    and a sync without planning ids keeps 0311's behaviour exactly.
-- 3. sync_external_holds reads booqable_planning_id from each hold. When a planning-keyed hold
--    arrives, the older order-level row for the same order/product/unit is superseded (kept as
--    history, cancelled), so nothing is held twice during the switch.
--    The rest of the function is the 0335 body (PR #687, O-93): every row is validated before
--    anything is written, and rows that share a sync key are summed into one hold that keeps
--    their Booqable line IDs, only when each has a distinct line ID and they share one period.
--    0341 only adds the planning id to that sync key, so lines of two plannings are two holds
--    and lines of one planning (or of no planning) are summed exactly as 0335 does.
--
-- Reconciled 22 Dec 2026 on the candidate branch: as first written, 0341 replaced the 0335
-- body with the 0311 loop and lost its validation and summing. Both rulings now hold.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run the 0335 function body and recreate 0311's sync-key index, then
--   alter table public.external_holds drop column if exists booqable_planning_id;
-- (superseded rows stay superseded).
-- =============================================================================

begin;

alter table public.external_holds
  add column if not exists booqable_planning_id text;

comment on column public.external_holds.booqable_planning_id is
  'Booqable planning id for this hold (R-1222.14). NULL on rows synced before 0341 or without a planning id.';

drop index if exists public.external_holds_sync_key_uidx;
create unique index external_holds_sync_key_uidx
  on public.external_holds (
    booqable_order_id,
    (coalesce(booqable_planning_id, '')),
    product_id,
    (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  where superseded_at is null;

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
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role'
    or coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_hold jsonb;
  v_idx int := 0;
  v_upsert_count int := 0;
  v_bad record;
  v_grp record;
begin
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

  -- 0335 (O-93) with the 0341 key (R-1222.14): rows that share order, planning, product and
  -- unit are summed only when each has a distinct line ID and they share one period.
  for v_bad in
    with r as (
      select h->>'booqable_order_id' as order_id,
             coalesce(nullif(btrim(coalesce(h->>'booqable_planning_id', '')), ''), '') as planning_id,
             h->>'product_id' as product_id,
             coalesce(h->>'asset_id', '') as asset_id,
             nullif(h->>'booqable_line_id', '') as line_id,
             (h->>'start_date')::timestamptz as s,
             (h->>'end_date')::timestamptz as e,
             coalesce(h->>'status', 'active') as st
        from jsonb_array_elements(p_holds) h
    )
    select order_id, planning_id, product_id, asset_id, count(*) as n,
           count(line_id) as with_id, count(distinct line_id) as distinct_ids,
           count(distinct (s, e, st)) as periods
      from r
     group by order_id, planning_id, product_id, asset_id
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
           nullif(btrim(coalesce(h->>'booqable_planning_id', '')), '') as planning_id,
           (h->>'product_id')::uuid as product_id,
           nullif(h->>'asset_id', '')::uuid as asset_id,
           sum(coalesce((h->>'qty')::int, 1))::int as qty,
           min((h->>'start_date')::timestamptz) as s,
           min((h->>'end_date')::timestamptz) as e,
           min(coalesce(h->>'status', 'active')) as st,
           coalesce(array_agg(distinct nullif(h->>'booqable_line_id', '') order by nullif(h->>'booqable_line_id', ''))
                      filter (where nullif(h->>'booqable_line_id', '') is not null), '{}') as line_ids
      from jsonb_array_elements(p_holds) h
     group by 1, 3, 4, 5
  loop
    -- 0341: a planning-keyed hold supersedes the older order-level row for the same
    -- order, product and unit, kept as cancelled history, so nothing is held twice.
    if v_grp.planning_id is not null then
      update public.external_holds eh
         set superseded_at = now(),
             status = case when eh.status = 'active' then 'cancelled' else eh.status end,
             updated_at = now()
       where eh.booqable_order_id = v_grp.order_id
         and eh.product_id = v_grp.product_id
         and eh.asset_id is not distinct from v_grp.asset_id
         and eh.booqable_planning_id is null
         and eh.superseded_at is null;
    end if;

    insert into public.external_holds (
      booqable_order_id,
      booqable_order_number,
      booqable_planning_id,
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
      v_grp.planning_id,
      v_grp.product_id,
      v_grp.asset_id,
      v_grp.qty,
      tstzrange(v_grp.s, v_grp.e, '[)'),
      v_grp.st,
      v_actor,
      v_grp.line_ids
    )
    on conflict (booqable_order_id, (coalesce(booqable_planning_id, '')), product_id, (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid)))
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

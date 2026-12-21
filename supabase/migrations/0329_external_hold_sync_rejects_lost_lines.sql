-- =============================================================================
-- 0329_external_hold_sync_rejects_lost_lines.sql — 22 Dec 2026
-- Booqable bridge audit 2026-12-22 (docs/bridge/BRIDGE_2026-12-22_ROOT_CAUSES.md, RC-1).
--
-- RULING 2026-12-22: sync_external_holds refuses a batch it cannot store faithfully instead of silently losing a line (engineering, B-1 stricter; no product rule changed).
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
-- ## What this does
--
-- The 0311 body, with three refusals before any row is written (the function
-- runs in the caller's transaction, so a refusal writes nothing):
--   * a sync key that appears twice in one batch -> error 22023, telling the
--     caller to send one row per order + product + unit with the summed qty;
--   * a row missing a required field -> error 22023 naming the row index;
--   * end_date <= start_date -> error 22023 naming the row index.
-- Nothing else changes: role check, grants, upsert and conflict target are
-- the 0311 ones. No row is changed by this migration.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run the 0311 definition of sync_external_holds (the function
-- section of 0311_external_hold_sync_idempotent.sql).
-- =============================================================================

begin;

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
  v_order_id text;
  v_order_no text;
  v_prod_id uuid;
  v_asset_id uuid;
  v_qty int;
  v_start timestamptz;
  v_end timestamptz;
  v_status text;
  v_dup record;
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

  -- 0329 (bridge audit RC-1): one row per live sync key per batch. A second
  -- row for the same order + product + unit would overwrite the first.
  select h->>'booqable_order_id' as order_id,
         h->>'product_id' as product_id,
         coalesce(h->>'asset_id', '') as asset_id,
         count(*) as n
    into v_dup
    from jsonb_array_elements(p_holds) h
   group by 1, 2, 3
  having count(*) > 1
   limit 1;
  if found then
    raise exception '%', format(
      'sync_external_holds: order %s has %s rows for product %s%s; send one row per order, product and unit with the summed qty',
      v_dup.order_id, v_dup.n, v_dup.product_id,
      case when v_dup.asset_id = '' then '' else ' unit ' || v_dup.asset_id end)
      using errcode = '22023';
  end if;

  for v_hold in select * from jsonb_array_elements(p_holds) loop
    v_order_id := v_hold->>'booqable_order_id';
    v_order_no := v_hold->>'booqable_order_number';
    v_prod_id := (v_hold->>'product_id')::uuid;
    v_asset_id := (v_hold->>'asset_id')::uuid;
    v_qty := coalesce((v_hold->>'qty')::int, 1);
    v_start := (v_hold->>'start_date')::timestamptz;
    v_end := (v_hold->>'end_date')::timestamptz;
    v_status := coalesce(v_hold->>'status', 'active');

    -- 0329: a row the sync cannot store is an error, not a silent skip.
    if v_order_id is null or v_order_no is null or v_prod_id is null or v_start is null or v_end is null then
      raise exception 'sync_external_holds: row % is missing booqable_order_id, booqable_order_number, product_id, start_date or end_date', v_idx
        using errcode = '22023';
    end if;

    -- 0329: an empty or reversed period would be stored as a hold that holds nothing.
    if v_end <= v_start then
      raise exception 'sync_external_holds: row % (order %) ends at or before it starts', v_idx, v_order_id
        using errcode = '22023';
    end if;

    insert into public.external_holds (
      booqable_order_id,
      booqable_order_number,
      product_id,
      asset_id,
      qty,
      period,
      status,
      created_by
    ) values (
      v_order_id,
      v_order_no,
      v_prod_id,
      v_asset_id,
      v_qty,
      tstzrange(v_start, v_end, '[)'),
      v_status,
      v_actor
    )
    on conflict (booqable_order_id, product_id, (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid)))
      where superseded_at is null
    do update set
      period = excluded.period,
      status = excluded.status,
      qty = excluded.qty,
      updated_at = now();

    v_upsert_count := v_upsert_count + 1;
    v_idx := v_idx + 1;
  end loop;

  return v_upsert_count;
end;
$$;

revoke all on function public.sync_external_holds(jsonb) from public, anon;
grant execute on function public.sync_external_holds(jsonb) to authenticated, service_role;

commit;

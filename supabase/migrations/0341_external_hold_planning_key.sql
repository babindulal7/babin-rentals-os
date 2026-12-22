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
--    The rest of the function is the 0311 body unchanged.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run 0311 step 3 and step 4 (index and function), then
--   alter table public.external_holds drop column if exists booqable_planning_id;
-- (superseded rows stay superseded).
-- =============================================================================

begin;

alter table public.external_holds
  add column if not exists booqable_planning_id text;

comment on column public.external_holds.booqable_planning_id is
  'Booqable planning id for this hold (R-1222.14). NULL on rows synced before 0341, which hold per order line.';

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
  -- A trusted server bridge (Edge Function with the service key) has no auth.uid().
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role'
    or coalesce(auth.jwt() ->> 'role', '') = 'service_role';
  v_hold jsonb;
  v_upsert_count int := 0;
  v_order_id text;
  v_order_no text;
  v_prod_id uuid;
  v_asset_id uuid;
  v_qty int;
  v_start timestamptz;
  v_end timestamptz;
  v_status text;
  v_planning_id text;
begin
  -- RULING 2026-12-10: sync_external_holds refuses a caller with no identity unless it is service_role (B-1 stricter wins).
  -- 0261 skipped the check when auth.uid() was null (anon) and when the caller had
  -- no active staff row (v_role null => `not in` is NULL => no raise).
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

  for v_hold in select * from jsonb_array_elements(p_holds) loop
    v_order_id := v_hold->>'booqable_order_id';
    v_order_no := v_hold->>'booqable_order_number';
    v_prod_id := (v_hold->>'product_id')::uuid;
    v_asset_id := (v_hold->>'asset_id')::uuid;
    v_qty := coalesce((v_hold->>'qty')::int, 1);
    v_start := (v_hold->>'start_date')::timestamptz;
    v_end := (v_hold->>'end_date')::timestamptz;
    v_status := coalesce(v_hold->>'status', 'active');
    v_planning_id := nullif(btrim(coalesce(v_hold->>'booqable_planning_id', '')), '');

    if v_order_id is null or v_order_no is null or v_prod_id is null or v_start is null or v_end is null then
      continue;
    end if;

    -- RULING 2026-12-22 (R-1222.14): one hold per Booqable planning. A planning-keyed row replaces
    -- the order-level row an older sync wrote for the same line (planning id NULL), so the move to
    -- planning keys never holds the same stock twice. Nothing is deleted; the old row is superseded.
    if v_planning_id is not null then
      update public.external_holds eh
         set superseded_at = now(),
             status = case when eh.status = 'active' then 'cancelled' else eh.status end,
             updated_at = now()
       where eh.booqable_order_id = v_order_id
         and eh.product_id = v_prod_id
         and eh.asset_id is not distinct from v_asset_id
         and eh.booqable_planning_id is null
         and eh.superseded_at is null;
    end if;

    -- Upsert hold by booqable_order_id + planning + product_id + asset_id.
    -- 0311 (#11): conflict on the live sync key, not on id (the insert never
    -- supplies an id, so `on conflict (id)` never fired and every sync added
    -- rows). A NULL asset_id (bulk hold) is one key, not a fresh one each time.
    insert into public.external_holds (
      booqable_order_id,
      booqable_order_number,
      booqable_planning_id,
      product_id,
      asset_id,
      qty,
      period,
      status,
      created_by
    ) values (
      v_order_id,
      v_order_no,
      v_planning_id,
      v_prod_id,
      v_asset_id,
      v_qty,
      tstzrange(v_start, v_end, '[)'),
      v_status,
      v_actor
    )
    on conflict (booqable_order_id, (coalesce(booqable_planning_id, '')), product_id, (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid)))
      where superseded_at is null
    do update set
      period = excluded.period,
      status = excluded.status,
      qty = excluded.qty,
      updated_at = now();

    v_upsert_count := v_upsert_count + 1;
  end loop;

  return v_upsert_count;
end;
$$;

revoke all on function public.sync_external_holds(jsonb) from public, anon;
grant execute on function public.sync_external_holds(jsonb) to authenticated, service_role;

commit;

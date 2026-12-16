-- =============================================================================
-- 0302_external_hold_sync_idempotent.sql — 16 Dec 2026
-- Fixes bug-review 2026-12-15 #11: Booqable hold sync adds duplicate holds
-- every run.
--
-- ## Why
--
-- sync_external_holds (0261, guard replaced in 0274) upserted with
-- `on conflict (id)`, but the insert never supplies an id, so the conflict
-- never fired: two identical syncs held 6 units instead of 3, a later
-- "cancelled" sync added a cancelled row and left the active ones in place,
-- and a second sync of a serial hold aborted the whole batch on
-- external_holds_no_duplicate_serial.
--
-- ## What this does
--
-- 1. external_holds.superseded_at (new, nullable): set on a row that an
--    older run of the sync duplicated. Rows are never deleted (nothing is
--    deleted); a superseded row stays as history and is left out of the key.
-- 2. De-duplicates existing rows per (booqable_order_id, product_id,
--    asset_id), NULL asset_id counted as one value. The NEWEST row of each
--    group is kept, because every sync inserted a fresh row and so the newest
--    one carries Booqable's latest word for that line (active, completed or
--    cancelled); on a tie the active row is kept. Every older row is marked
--    superseded and, if still active, set to 'cancelled' so it holds nothing.
-- 3. A unique index on the live key, as an expression
--    coalesce(asset_id, nil uuid) so a bulk hold (asset_id NULL) is one key.
--    The expression form works on every Postgres version; NULLS NOT DISTINCT
--    would need PG15+ on the live project, which this repo cannot confirm.
-- 4. sync_external_holds conflicts on that index and updates the row in
--    place (period, status, qty), so a re-sync is a no-op and a later
--    "cancelled" or "completed" sync releases the same row. The rest of the
--    function is the 0274 body unchanged (latest definition).
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert (the de-duplication itself is not undone; superseded rows stay
-- cancelled):
--   re-run the 0274 definition of sync_external_holds;
--   drop index if exists public.external_holds_sync_key_uidx;
--   alter table public.external_holds drop column if exists superseded_at;
-- =============================================================================

begin;

alter table public.external_holds
  add column if not exists superseded_at timestamptz;

comment on column public.external_holds.superseded_at is
  'Set when a later row for the same Booqable order line replaced this one (0302, bug-review #11). A superseded row holds nothing and is kept as history.';

-- 2. De-duplicate: newest row per sync key stays live; older rows are superseded.
with ranked as (
  select eh.id,
         row_number() over (
           partition by eh.booqable_order_id, eh.product_id,
                        coalesce(eh.asset_id, '00000000-0000-0000-0000-000000000000'::uuid)
           order by eh.created_at desc, (eh.status = 'active') desc, eh.updated_at desc, eh.id desc
         ) as rn
    from public.external_holds eh
   where eh.superseded_at is null
)
update public.external_holds eh
   set superseded_at = now(),
       status = case when eh.status = 'active' then 'cancelled' else eh.status end,
       updated_at = now()
  from ranked r
 where r.id = eh.id
   and r.rn > 1;

-- 3. One live row per Booqable order line.
create unique index if not exists external_holds_sync_key_uidx
  on public.external_holds (
    booqable_order_id,
    product_id,
    (coalesce(asset_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  where superseded_at is null;

-- 4. sync_external_holds upserts on that key.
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

    if v_order_id is null or v_order_no is null or v_prod_id is null or v_start is null or v_end is null then
      continue;
    end if;

    -- Upsert hold by booqable_order_id + product_id + asset_id.
    -- 0302 (#11): conflict on the live sync key, not on id (the insert never
    -- supplies an id, so `on conflict (id)` never fired and every sync added
    -- rows). A NULL asset_id (bulk hold) is one key, not a fresh one each time.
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
  end loop;

  return v_upsert_count;
end;
$$;

revoke all on function public.sync_external_holds(jsonb) from public, anon;
grant execute on function public.sync_external_holds(jsonb) to authenticated, service_role;

commit;

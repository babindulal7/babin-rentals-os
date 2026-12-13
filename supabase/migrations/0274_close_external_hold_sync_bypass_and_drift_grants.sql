-- 0274_close_external_hold_sync_bypass_and_drift_grants.sql
--
-- Backend audit 2026-12-10 (Supabase linter + read-only probes of staging
-- klhmsrunqrdxjudyhnkm and the older project sxguwvgoserhdolewibb).
--
-- 1. sync_external_holds (0261) had two NULL bypasses in its role guard:
--      a. `if v_actor is not null and ...` skipped the check entirely when
--         auth.uid() was null. Harmless on staging (anon EXECUTE revoked by
--         0261) but the older project grants EXECUTE to anon, so anyone with
--         the publishable key could write external holds and block stock.
--      b. A signed-in caller with no active users row (a portal client, a
--         deactivated staff member) got v_role = null; `null not in (...)` is
--         NULL, so the raise never fired.
--    Fix: no identity => service_role only; identity => active staff role in
--    the 0261 list. Behaviour for Owner/Admin/Manager/Coordinator is unchanged.
--
-- 2. The older project carries functions that are NOT in this repository
--    (applied outside the ledger as unnamed versions 20261123000261..269) and
--    are executable by anon. They are revoked from anon/public if present;
--    each is a no-op on a database built from this repository.
--
-- RULING 2026-12-10: no product rule changes; both edits narrow access only (B-1).
-- Revert = re-run the 0261 definition of sync_external_holds, and
--          `grant execute on function <fn> to anon` for each drift function.
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).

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

    -- Upsert hold by booqable_order_id + product_id + asset_id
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
    on conflict (id) do update set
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

-- 2. Drift-only functions (exist on the older project, not in this repo).
do $drift$
declare
  v_sig text;
begin
  foreach v_sig in array array[
    'public.get_unreconciled_online_payments(integer)',
    'public.resolve_approval_target_role(text, uuid)',
    'public.get_product_availability_with_holds(uuid, timestamptz, timestamptz)',
    'public.record_online_payment_refund(uuid, text, text, text, text)'
  ] loop
    if to_regprocedure(v_sig) is not null then
      execute format('revoke all on function %s from public, anon', v_sig);
    end if;
  end loop;
end
$drift$;

-- 3. Verification
do $verify$
declare
  v_src text;
begin
  select prosrc into v_src from pg_proc where oid = 'public.sync_external_holds(jsonb)'::regprocedure;
  if v_src not like '%v_is_service%' or v_src like '%if v_actor is not null and v_role not in%' then
    raise exception '0274 verify: sync_external_holds guard not replaced';
  end if;
  if has_function_privilege('anon', 'public.sync_external_holds(jsonb)', 'execute') then
    raise exception '0274 verify: anon can still execute sync_external_holds';
  end if;
  if not has_function_privilege('authenticated', 'public.sync_external_holds(jsonb)', 'execute') then
    raise exception '0274 verify: authenticated lost execute on sync_external_holds';
  end if;
end
$verify$;

-- 0308_staff_helper_functions_staff_only.sql
-- bug-review 2026-12-15 #33: four staff helper functions were executable by
-- any signed-in user, portal clients included:
--   recompute_unit_status(uuid)            granted to authenticated in 0150
--   client_has_id_on_file(uuid)            granted to authenticated in 0182
--   get_available_product_capacity(...)    granted to authenticated in 0252
--   get_product_availability_with_holds(...) granted to authenticated in 0277
--
-- recompute_unit_status writes a unit's status. Nothing in src calls it; every
-- caller is a SECURITY DEFINER trigger or RPC (0114, 0173, 0184, 0253), which
-- runs as the function owner, so execute is revoked from authenticated and
-- kept for service_role.
--
-- The other three are read-only staff lookups that the staff app may call, so
-- they keep their grant and gain an auth_is_staff() guard instead. The guard
-- applies only when a JWT is present: SECURITY DEFINER callers run by the
-- server and service_role are unchanged. Apart from the guard each body is its
-- latest definition (0253, 0277, 0182), unchanged.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
-- REVERT: grant execute on recompute_unit_status(uuid) to authenticated, and
-- re-apply the three functions from 0253, 0277 and 0182.

begin;

revoke execute on function public.recompute_unit_status(uuid) from public, anon, authenticated;
grant execute on function public.recompute_unit_status(uuid) to service_role;

create or replace function public.get_available_product_capacity(
  p_product_id  uuid,
  p_period      tstzrange,
  p_ignore_booking_id uuid default null
)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_tracking_mode  product_tracking_mode;
  v_total_quantity integer;
  v_capacity       integer;
  v_peak           integer;
begin
  -- bug-review 2026-12-15 #33: staff-only helper. A signed-in caller who is
  -- not staff (a portal client) is refused. No JWT (service_role, the owner,
  -- or a SECURITY DEFINER caller run by the server) passes as before.
  if auth.uid() is not null and not public.auth_is_staff() then
    raise exception 'Only staff can read product capacity' using errcode = '42501';
  end if;

  select tracking_mode, total_quantity
    into v_tracking_mode, v_total_quantity
    from products
   where id = p_product_id;

  if not found then
    return 0;
  end if;

  if v_tracking_mode = 'Serialised' then
    -- Count owned units that are not retired, maintenance, or missing
    select count(*) into v_capacity
      from product_units pu
     where pu.product_id = p_product_id
       and coalesce(pu.is_partner_unit, false) = false
       and pu.status not in ('Maintenance', 'Missing', 'Retired');

    -- Plus partner units whose agreement is Active AND covers the requested period
    select v_capacity + count(*) into v_capacity
      from product_units pu
      join temporary_stock ts on ts.id = pu.temporary_stock_id
     where pu.product_id = p_product_id
       and pu.is_partner_unit = true
       and ts.status = 'Active'
       and tstzrange(ts.available_from, ts.available_until, '[)') @> p_period
       and pu.status not in ('Maintenance', 'Missing', 'Retired');
  else
    v_capacity := coalesce(v_total_quantity, 0);

    -- Plus active partner stock quantity covering the requested period
    select v_capacity + coalesce(sum(ts.quantity), 0) into v_capacity
      from temporary_stock ts
     where ts.product_id = p_product_id
       and ts.tracking_mode = 'Quantity'
       and ts.status = 'Active'
       and tstzrange(ts.available_from, ts.available_until, '[)') @> p_period;
  end if;

  with live as (
    select r.period, r.qty
      from inventory_reservations r
     where r.released_at is null
       and r.hold_state in ('confirmed', 'active_hold')
       and (p_ignore_booking_id is null or r.booking_id is distinct from p_ignore_booking_id)
       and r.product_id = p_product_id
       and r.period && p_period
    union all
    select r.period, r.qty
      from inventory_reservations r
      join product_units pu on pu.id = r.asset_id
     where r.released_at is null
       and r.hold_state in ('confirmed', 'active_hold')
       and (p_ignore_booking_id is null or r.booking_id is distinct from p_ignore_booking_id)
       and pu.product_id = p_product_id
       and r.period && p_period
  ),
  candidates as (
    select distinct lower(l.period) as at
      from live l
     where p_period @> lower(l.period)
  )
  select coalesce(max(occupancy.held), 0) into v_peak
    from (
      select (
        select coalesce(sum(l.qty), 0)
          from live l
         where l.period @> c.at
      ) as held
      from candidates c
    ) occupancy;

  return greatest(0, v_capacity - v_peak);
end;
$$;


create or replace function public.get_product_availability_with_holds(p_product_id uuid, p_start timestamp with time zone, p_end timestamp with time zone)
 returns table(total_stock integer, reserved_count integer, external_hold_count integer, available_count integer)
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_total_stock int := 0;
  v_reserved int := 0;
  v_holds int := 0;
  v_period tstzrange;
begin
  -- bug-review 2026-12-15 #33: staff-only helper. A signed-in caller who is
  -- not staff (a portal client) is refused. No JWT (service_role, the owner,
  -- or a SECURITY DEFINER caller run by the server) passes as before.
  if auth.uid() is not null and not public.auth_is_staff() then
    raise exception 'Only staff can read product availability' using errcode = '42501';
  end if;

  v_period := tstzrange(p_start, p_end, '[)');

  select coalesce(p.total_quantity, 0)
    into v_total_stock
    from public.products p
   where p.id = p_product_id;

  select coalesce(sum(r.qty), 0)
    into v_reserved
    from public.inventory_reservations r
   where r.product_id = p_product_id
     and r.hold_state in ('confirmed', 'active_hold')
     and r.released_at is null
     and r.period && v_period;

  select coalesce(sum(h.qty), 0)
    into v_holds
    from public.external_holds h
   where h.product_id = p_product_id
     and h.status = 'active'
     and h.period && v_period;

  total_stock := v_total_stock;
  reserved_count := v_reserved;
  external_hold_count := v_holds;
  available_count := greatest(0, v_total_stock - v_reserved - v_holds);
  return next;
end;
$function$;


create or replace function public.client_has_id_on_file(p_client_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- bug-review 2026-12-15 #33: staff-only helper. A signed-in caller who is
  -- not staff (a portal client) gets false, never the answer. No JWT
  -- (service_role, the owner) behaves as before.
  select (auth.uid() is null or public.auth_is_staff()) and exists (
    select 1 from public.client_id_documents
    where client_id = p_client_id
      and (expiry_date is null or expiry_date >= current_date)
  );
$$;


commit;

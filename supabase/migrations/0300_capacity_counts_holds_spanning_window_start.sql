-- =============================================================================
-- 0300_capacity_counts_holds_spanning_window_start.sql — 16 Dec 2026
-- Fixes bug-review 2026-12-15 #9 (server half): get_available_product_capacity
-- could miss a clash.
--
-- ## Why
--
-- The peak-occupancy sweep only sampled the START instants of existing holds
-- that fall inside the requested window. A hold that started before the window
-- and is still running through it (hold 10-20 Dec, new booking 12-14 Dec) was
-- never sampled, so the product read as fully free. confirm_booking_atomic uses
-- this function to decide the shortage for "Allow overbooking" products and to
-- fail closed for the rest, so the wrong answer let it record no shortage and
-- then the reservation trigger refused the Confirm with a raw error.
--
-- enforce_inventory_reservation_capacity() is an AFTER trigger, so the new row
-- is itself in its sweep and its own start is always a candidate; this function
-- has no such row, so lower(p_period) is added to the candidate instants.
--
-- The same sweep also left out active Booqable holds (external_holds), which
-- 0261 added to the reservation trigger but not here, so an "Allow
-- overbooking" line could again be judged covered and then refused by the
-- trigger. The two Booqable terms are copied from the 0261 trigger body.
--
-- Everything else is the 0253 body unchanged, plus the 0299 staff guard
-- (bug-review #33), which this replacement must keep.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run the 0299 definition of get_available_product_capacity.
-- =============================================================================

begin;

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
  -- bug-review 2026-12-15 #33 (0299): staff-only helper, kept here because this
  -- migration replaces the whole body. A signed-in caller who is not staff (a
  -- portal client) is refused. No JWT (service_role, the owner, or a SECURITY
  -- DEFINER caller run by the server) passes as before.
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
    union all
    -- 0300 (#9): active Booqable holds by product, as in the 0261 trigger
    select eh.period, eh.qty
      from external_holds eh
     where eh.status = 'active'
       and eh.product_id = p_product_id
       and eh.period && p_period
    union all
    -- 0300 (#9): active Booqable holds by asset, as in the 0261 trigger
    select eh.period, eh.qty
      from external_holds eh
      join product_units pu on pu.id = eh.asset_id
     where eh.status = 'active'
       and pu.product_id = p_product_id
       and eh.period && p_period
  ),
  candidates as (
    -- 0300 (#9): the window's own start, so a hold already running when the
    -- window opens is counted.
    select lower(p_period) as at
    union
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

revoke all on function public.get_available_product_capacity(uuid, tstzrange, uuid) from public, anon;
grant execute on function public.get_available_product_capacity(uuid, tstzrange, uuid) to authenticated;

commit;

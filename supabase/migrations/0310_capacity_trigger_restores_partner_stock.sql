-- =============================================================================
-- 0310_capacity_trigger_restores_partner_stock.sql — 16 Dec 2026
-- Fixes bug-review 2026-12-15 #10: 0261 dropped partner stock from the
-- reservation capacity check.
--
-- ## Why
--
-- 0253 taught enforce_inventory_reservation_capacity() about borrowed partner
-- stock (temporary_stock): bulk partner quantity adds to the ceiling inside its
-- agreement window, and a serialised partner unit counts only inside its
-- window. 0261 then recreated the trigger function from the older 0188 body to
-- add Booqable holds, and the partner terms were lost:
--   * a Quantity booking that relies on partner stock is refused at Confirm;
--   * a serialised partner unit counts toward the ceiling even outside its
--     agreement window.
--
-- This is the 0261 body (latest definition; 0291 adds separate triggers and
-- does not touch this function) with only the capacity block replaced by the
-- 0253 partner terms. The 0261 hold_state filter, the early return for
-- released / expired holds, the Booqable asset collision check and the
-- Booqable terms in the peak sweep are all kept as they are.
--
-- Owned serialised units keep 0261's status filter (Maintenance, Missing and
-- Retired do not count); partner units use the same filter as
-- get_available_product_capacity (0253), so the trigger and the capacity read
-- agree.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run the 0261 definition of enforce_inventory_reservation_capacity.
-- =============================================================================

begin;

create or replace function public.enforce_inventory_reservation_capacity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product_id     uuid;
  v_tracking_mode  product_tracking_mode;
  v_total_quantity int;
  v_capacity       int;
  v_peak           int;
  v_held_order_no  text;
begin
  -- Released or expired holds consume nothing
  if NEW.released_at is not null or NEW.hold_state in ('released', 'expired_hold') then
    return NEW;
  end if;

  -- 3a. Serialized asset collision check against active external holds
  if NEW.asset_id is not null then
    select eh.booqable_order_number into v_held_order_no
    from public.external_holds eh
    where eh.asset_id = NEW.asset_id
      and eh.status = 'active'
      and eh.period && NEW.period
    limit 1;

    if v_held_order_no is not null then
      raise exception
        'Reservation rejected: asset % is held by Booqable booking #% over period %.',
        NEW.asset_id, v_held_order_no, NEW.period
        using errcode = '23P01';
    end if;
  end if;

  if NEW.product_id is not null then
    v_product_id := NEW.product_id;
  else
    select pu.product_id into v_product_id
    from public.product_units pu
    where pu.id = NEW.asset_id;

    if v_product_id is null then
      raise exception
        'Reservation rejected: asset % does not resolve to a product.', NEW.asset_id;
    end if;
  end if;

  select p.tracking_mode, p.total_quantity
    into v_tracking_mode, v_total_quantity
  from public.products p
  where p.id = v_product_id
  for update;

  if not found then
    raise exception
      'Reservation rejected: product % does not exist.', v_product_id;
  end if;

  -- 0310 (#10): partner stock terms from 0253, restored. Owned units as in
  -- 0261; a partner unit counts only while its agreement is Active and covers
  -- the whole held period; bulk partner stock adds its quantity on the same
  -- condition. Same terms as get_available_product_capacity (0253/0309).
  if v_tracking_mode = 'Serialised' then
    select count(*) into v_capacity
    from public.product_units pu
    where pu.product_id = v_product_id
      and pu.status not in ('Maintenance', 'Missing', 'Retired')
      and (
        coalesce(pu.is_partner_unit, false) = false
        or exists (
          select 1 from public.temporary_stock ts
           where ts.id = pu.temporary_stock_id
             and ts.status = 'Active'
             and tstzrange(ts.available_from, ts.available_until, '[)') @> NEW.period
        )
      );
  else
    v_capacity := coalesce(v_total_quantity, 0) + coalesce((
      select sum(ts.quantity) from public.temporary_stock ts
       where ts.product_id = v_product_id
         and ts.tracking_mode = 'Quantity'
         and ts.status = 'Active'
         and tstzrange(ts.available_from, ts.available_until, '[)') @> NEW.period
    ), 0);
  end if;

  -- 3b. Peak concurrency calculation including OS reservations AND active external holds
  with live as (
    -- OS reservations (by product)
    select r.period, r.qty
    from public.inventory_reservations r
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and r.product_id = v_product_id
      and r.period && NEW.period
    union all
    -- OS reservations (by asset)
    select r.period, r.qty
    from public.inventory_reservations r
    join public.product_units pu on pu.id = r.asset_id
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and pu.product_id = v_product_id
      and r.period && NEW.period
    union all
    -- External holds from Booqable (by product)
    select eh.period, eh.qty
    from public.external_holds eh
    where eh.status = 'active'
      and eh.product_id = v_product_id
      and eh.period && NEW.period
    union all
    -- External holds from Booqable (by asset)
    select eh.period, eh.qty
    from public.external_holds eh
    join public.product_units pu on pu.id = eh.asset_id
    where eh.status = 'active'
      and pu.product_id = v_product_id
      and eh.period && NEW.period
  ),
  candidates as (
    select distinct lower(l.period) as at
    from live l
    where NEW.period @> lower(l.period)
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

  if v_peak > v_capacity then
    raise exception
      'Reservation rejected: product % would have % units held at once (including Booqable holds) between % and %, but stock on hand is %.',
      v_product_id, v_peak, lower(NEW.period), upper(NEW.period), v_capacity;
  end if;

  return NEW;
end;
$$;

commit;

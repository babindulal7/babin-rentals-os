-- Proposed follow-up to certified RC25 45427c1833084f30cb6ee5e5b65eb9ae63c593cb.
-- T9-02: external_holds.product_id is NOT NULL and asset_id may also be set.
-- 0345 counted the same serialized hold twice (product path AND asset path).
-- Keep UNION ALL for genuinely different holds; make the asset fallback disjoint.
-- Preserve capacity locking, partner-stock, damage, period and access rules.
-- Not applied to hosted projects. Requires integration review, exact-SHA tests,
-- migration allocation confirmation, verified backup, and owner rollout approval.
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
    ), 0)
    -- RULING 2026-12-22 (R-1222.16): open quantity damage is out of stock.
    - public.quantity_damage_out(v_product_id, NEW.period);
  end if;

  -- 3b. Peak concurrency calculation including OS reservations AND active external holds
  with live as (
    select r.period, r.qty
    from public.inventory_reservations r
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and r.product_id = v_product_id
      and r.period && NEW.period
    union all
    select r.period, r.qty
    from public.inventory_reservations r
    join public.product_units pu on pu.id = r.asset_id
    where r.released_at is null
      and r.hold_state in ('confirmed', 'active_hold')
      and pu.product_id = v_product_id
      and r.period && NEW.period
    union all
    select eh.period, eh.qty
    from public.external_holds eh
    where eh.status = 'active'
      and eh.product_id = v_product_id
      and eh.period && NEW.period
    union all
    select eh.period, eh.qty
    from public.external_holds eh
    join public.product_units pu on pu.id = eh.asset_id
    where eh.status = 'active'
      and pu.product_id = v_product_id
      and eh.product_id is distinct from v_product_id -- count a physical hold once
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

-- 4b. get_available_product_capacity (0309 body; only the quantity capacity changes).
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
    select count(*) into v_capacity
      from product_units pu
     where pu.product_id = p_product_id
       and coalesce(pu.is_partner_unit, false) = false
       and pu.status not in ('Maintenance', 'Missing', 'Retired');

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

    select v_capacity + coalesce(sum(ts.quantity), 0) into v_capacity
      from temporary_stock ts
     where ts.product_id = p_product_id
       and ts.tracking_mode = 'Quantity'
       and ts.status = 'Active'
       and tstzrange(ts.available_from, ts.available_until, '[)') @> p_period;

    -- RULING 2026-12-22 (R-1222.16): open quantity damage is out of stock.
    v_capacity := v_capacity - public.quantity_damage_out(p_product_id, p_period);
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
    select eh.period, eh.qty
      from external_holds eh
     where eh.status = 'active'
       and eh.product_id = p_product_id
       and eh.period && p_period
    union all
    select eh.period, eh.qty
      from external_holds eh
      join product_units pu on pu.id = eh.asset_id
     where eh.status = 'active'
       and pu.product_id = p_product_id
       and eh.product_id is distinct from p_product_id -- count a physical hold once
       and eh.period && p_period
  ),
  candidates as (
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

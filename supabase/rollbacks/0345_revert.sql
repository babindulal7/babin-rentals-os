begin;

-- Revert for 0345_quantity_stock_damage_findings.sql (R-1222.13, R-1222.16).
-- Refuses while any damage finding has no unit: putting unit_id back to NOT NULL would need those rows
-- deleted or rewritten, and nothing is deleted (Law 3). Void or migrate them first, then run this.
-- Restores the bodies 0345 replaced, from 0177, 0234, 0303, 0308, 0309, 0310 and 0343, then drops
-- the quantity damage functions, trigger and checks. The new columns (and their two foreign keys) stay,
-- unused: no data is changed.
-- A write-off already made stays made: products.total_quantity and its stock_adjustments row are kept.

do $$
begin
  if exists (select 1 from public.damage_findings where unit_id is null) then
    raise exception '0345 revert refused: damage findings without a unit exist. Void or migrate them first.';
  end if;
end;
$$;

drop trigger if exists trg_validate_quantity_damage_finding on public.damage_findings;

-- release_reservations_on_verified_return_receipt: the 0177_verified_return_reservations.sql body.
create or replace function public.release_reservations_on_verified_return_receipt()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  session_row operation_sessions;
  inspection return_lines;
  original_receipt record;
  reversed_quantity bigint;
  maximum_quantity integer;
  current_quantity bigint;
  v_delta integer;
begin
  if tg_table_name = 'session_line_movements' then
    select * into session_row from operation_sessions where id = new.session_id;
    if session_row.operation='Return' and session_row.state <> 'In Progress' then
      raise exception 'GATE:return.session.sealed|A completed Return cannot accept another receipt.';
    end if;
    if session_row.operation = 'Return' and new.unit_id is null and new.resulting_item_state = 'Returned' then
      if not exists(select 1 from bookings where id=session_row.booking_id and stage='On Rent' and cancelled_at is null) then
        raise exception 'GATE:return.quantity.stage|Quantity receipts require an active On Rent booking.';
      end if;
      perform 1 from booking_lines where id = new.booking_line_id and booking_id = session_row.booking_id for update;
      if not found then raise exception 'GATE:return.quantity.line|Receipt does not belong to this Return booking.'; end if;
      select * into inspection from return_lines where booking_line_id = new.booking_line_id
        and session_id = new.session_id and inspection_state = 'Inspected'
        and inspected_at >= coalesce(session_row.started_at, session_row.created_at)
        and condition in ('Excellent', 'Good', 'Fair');
      if not found then raise exception 'GATE:return.quantity.inspection|Inspect the received quantity before recording its usable Return.'; end if;
      if new.reverses_movement_id is not null then
        select * into original_receipt from record_editor_private.verified_return_quantities vq
         where vq.movement_id = new.reverses_movement_id and vq.booking_line_id = new.booking_line_id and vq.quantity_delta > 0;
        if not found then raise exception 'GATE:return.quantity.reversal|Only a verified receipt on the same line may be reversed.'; end if;
        select coalesce(sum(sm.qty),0) into reversed_quantity from session_line_movements sm
         where sm.reverses_movement_id = new.reverses_movement_id;
        if reversed_quantity > original_receipt.quantity_delta then
          raise exception 'GATE:return.quantity.reversal|A correction cannot exceed its original receipt.';
        end if;
      end if;
      select greatest(0, bl.qty - (select count(*)::integer from booking_line_units blu
        where blu.booking_line_id=bl.id and blu.asset_id is not null and blu.released_at is null))
        into maximum_quantity from booking_lines bl where bl.id=new.booking_line_id;
      select coalesce(sum(vq.quantity_delta),0) into current_quantity
        from record_editor_private.verified_return_quantities vq where vq.booking_line_id=new.booking_line_id;
      v_delta := case when new.reverses_movement_id is null then new.qty else -new.qty end;
      if current_quantity + v_delta < 0 or current_quantity + v_delta > maximum_quantity then
        raise exception 'GATE:return.quantity.bounds|Verified receipts cannot exceed the line quantity or reverse more than was received.';
      end if;
      insert into record_editor_private.verified_return_quantities(movement_id,booking_line_id,quantity_delta,inspected_at,verified_by)
        values(new.id,new.booking_line_id,v_delta,
          inspection.inspected_at,inspection.inspected_by);
    end if;
  end if;
  perform record_editor_private.release_verified_return_holds(new.booking_line_id);
  return new;
end; $$;

revoke all on function public.release_reservations_on_verified_return_receipt() from public, anon, authenticated;

-- guard_verified_return_facts: the 0177_verified_return_reservations.sql body.
create or replace function public.guard_verified_return_facts()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare s operation_sessions;
begin
  if tg_table_name='operation_sessions' then
    if old.operation='Return' and old.state='Completed' and new.state is distinct from old.state then
      raise exception 'GATE:return.session.sealed|A completed Return cannot be reopened.';
    end if;
  elsif tg_table_name='booking_line_units' then
    if row(new.returned_at,new.return_session_id,new.condition,new.unit_state)
      is not distinct from row(old.returned_at,old.return_session_id,old.condition,old.unit_state) then return new; end if;
    if exists(select 1 from operation_sessions where id=old.return_session_id and operation='Return' and state='Completed') then
      raise exception 'GATE:return.session.sealed|A completed Return receipt cannot be changed.';
    end if;
    if new.return_session_id is not null then
      select * into s from operation_sessions where id=new.return_session_id;
      if s.operation is distinct from 'Return' or s.state is distinct from 'In Progress'
        or not exists(select 1 from booking_lines where id=new.booking_line_id and booking_id=s.booking_id) then
        raise exception 'GATE:return.session.sealed|New Return facts require this booking''s open Return session.';
      end if;
    end if;
  else
    select * into s from operation_sessions where id=new.session_id;
    if s.operation='Return' and s.state <> 'In Progress' then
      raise exception 'GATE:return.session.sealed|Inspection facts require an open Return session.';
    end if;
    if exists(select 1 from record_editor_private.verified_return_quantities vq
      join session_line_movements sm on sm.id=vq.movement_id
      where sm.session_id=new.session_id and vq.booking_line_id=new.booking_line_id)
      and (new.inspection_state is distinct from 'Inspected' or new.inspected_at is null
        or not coalesce(new.condition in ('Excellent','Good','Fair'),false)) then
      raise exception 'GATE:return.quantity.retry|A persisted usable receipt cannot be changed on retry.';
    end if;
  end if;
  return new;
end; $$;

revoke all on function public.guard_verified_return_facts() from public, anon, authenticated;

-- enforce_inventory_reservation_capacity: the 0310_capacity_trigger_restores_partner_stock.sql body.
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

-- get_available_product_capacity: the 0309_capacity_counts_holds_spanning_window_start.sql body.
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
  -- bug-review 2026-12-15 #33 (0308): staff-only helper, kept here because this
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
    -- 0309 (#9): active Booqable holds by product, as in the 0261 trigger
    select eh.period, eh.qty
      from external_holds eh
     where eh.status = 'active'
       and eh.product_id = p_product_id
       and eh.period && p_period
    union all
    -- 0309 (#9): active Booqable holds by asset, as in the 0261 trigger
    select eh.period, eh.qty
      from external_holds eh
      join product_units pu on pu.id = eh.asset_id
     where eh.status = 'active'
       and pu.product_id = p_product_id
       and eh.period && p_period
  ),
  candidates as (
    -- 0309 (#9): the window's own start, so a hold already running when the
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

-- get_product_availability_with_holds: the 0308_staff_helper_functions_staff_only.sql body.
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

-- public_availability: the 0343_public_availability_counts_booqable_holds.sql body.
create or replace function public.public_availability(
  p_product_ids uuid[],
  p_from date,
  p_to date
)
returns table (
  product_id uuid,
  day date,
  available boolean
)
language plpgsql
security definer
stable
set search_path = public, pg_temp
set statement_timeout = '2s'
as $$
declare
  v_count integer;
  v_span integer;
begin
  if p_product_ids is null then
    raise exception 'public_availability: product_ids array is required';
  end if;

  v_count := cardinality(p_product_ids);
  if v_count is null or v_count < 1 or v_count > 30 then
    raise exception 'public_availability: product_ids count must be between 1 and 30 (got %)', coalesce(v_count, 0);
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'public_availability: invalid date range';
  end if;

  v_span := p_to - p_from;
  if v_span > 60 then
    raise exception 'public_availability: date range cannot exceed 60 days (got %)', v_span;
  end if;

  if p_from < (current_date - 1) then
    raise exception 'public_availability: date range cannot start before yesterday';
  end if;

  return query
  with dates as (
    select d::date as day
    from generate_series(p_from::timestamp, p_to::timestamp, '1 day'::interval) as d
  ),
  queried_items as (
    select distinct unnest(p_product_ids) as pid
  ),
  -- Only published catalogue IDs can be queried anonymously. Reuse the
  -- catalogue view's visibility/rate/active rules to prevent drift. A private
  -- component can still contribute to a *published bundle*'s availability
  -- without becoming independently queryable by UUID.
  publicly_queryable as (
    select qi.pid, catalogue.kind
    from queried_items qi
    join public.public_catalogue_v catalogue on catalogue.id = qi.pid
  ),
  -- Map the *visible request IDs* to products or published bundle components.
  product_expansion as (
    -- Visible standalone products; bundle-only and unpublished IDs are omitted.
    select
      qi.pid as requested_id,
      p.id as underlying_product_id,
      1 as required_qty,
      false as is_bundle
    from publicly_queryable qi
    join public.products p on p.id = qi.pid
    where qi.kind = 'product'
    union all
    -- Published bundles: include private/bundle-only components for capacity.
    select
      qi.pid as requested_id,
      bi.product_id as underlying_product_id,
      bi.quantity as required_qty,
      true as is_bundle
    from publicly_queryable qi
    join public.bundles b on b.id = qi.pid
    join public.bundle_items bi on bi.bundle_id = b.id
    where qi.kind = 'bundle'
  ),
  -- Compute capacity of each underlying product
  product_capacity as (
    select
      p.id as product_id,
      case
        when p.tracking_mode = 'Serialised' then (
          select count(*)::integer
          from public.product_units pu
          where pu.product_id = p.id
            and pu.retired_at is null
            and pu.status not in ('Maintenance', 'Missing', 'Retired')
        )
        else coalesce(p.total_quantity, 0)
      end as capacity
    from public.products p
    where p.id in (select underlying_product_id from product_expansion)
  ),
  -- Check availability for each (requested_id, underlying_product_id, day)
  component_day_status as (
    select
      pe.requested_id,
      pe.underlying_product_id,
      d.day,
      pe.required_qty,
      pc.capacity,
      coalesce(
        (
          select sum(ir.qty)::integer
          from public.inventory_reservations ir
          where ir.released_at is null
            and (
              ir.product_id = pe.underlying_product_id
              or ir.asset_id in (
                select pu.id
                from public.product_units pu
                where pu.product_id = pe.underlying_product_id
              )
            )
            and ir.period && tstzrange(
              (d.day::text || ' 06:00:00+05:45')::timestamptz,
              ((d.day + 1)::text || ' 06:00:00+05:45')::timestamptz,
              '[)'
            )
        ),
        0
      )
      -- RULING 2026-12-22 (T9-02, built): open Booqable rentals hold stock for the public
      -- calendar too, counted with the same day window. status = 'active' is the trigger's
      -- own liveness test (0291, 0310); superseded rows are cancelled by the sync (0311, 0341).
      + coalesce(
        (
          select sum(eh.qty)::integer
          from public.external_holds eh
          where eh.status = 'active'
            and eh.product_id = pe.underlying_product_id
            and eh.period && tstzrange(
              (d.day::text || ' 06:00:00+05:45')::timestamptz,
              ((d.day + 1)::text || ' 06:00:00+05:45')::timestamptz,
              '[)'
            )
        ),
        0
      ) as reserved_qty
    from product_expansion pe
    cross join dates d
    join product_capacity pc on pc.product_id = pe.underlying_product_id
  )
  select
    cds.requested_id as product_id,
    cds.day,
    -- Available if capacity minus reservations is at least required_qty
    bool_and((cds.capacity - cds.reserved_qty) >= cds.required_qty) as available
  from component_day_status cds
  group by cds.requested_id, cds.day
  order by cds.requested_id, cds.day;
end;
$$;

revoke all on function public.public_availability(uuid[], date, date) from public;
grant execute on function public.public_availability(uuid[], date, date) to anon, authenticated;

-- require_return_damage_photo_per_unit: the 0234_return_damage_photo_per_unit.sql body.
create or replace function public.require_return_damage_photo_per_unit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_return_session_id uuid;
begin
  if tg_table_name = 'operation_sessions' then
    if new.operation <> 'Return' or new.state <> 'Completed'
      or old.state is not distinct from new.state then
      return new;
    end if;
    v_return_session_id := new.id;
  else
    if new.to_stage <> 'Returned' or new.from_stage is distinct from 'On Rent' then
      return new;
    end if;
    select session.id into v_return_session_id
    from public.operation_sessions session
    where session.booking_id = new.booking_id and session.operation = 'Return'
      and session.state in ('In Progress', 'Completed')
    order by session.created_at desc
    limit 1;
  end if;

  if exists (
    select 1
    from (
      select finding.unit_id
      from public.damage_findings finding
      join public.return_lines receipt on receipt.id = finding.return_line_id
      where receipt.session_id = v_return_session_id and finding.voided_at is null
      union
      select unit.asset_id
      from public.booking_line_units unit
      where unit.return_session_id = v_return_session_id
        and unit.unit_state = 'Damaged'
    ) flagged
    where not exists (
      select 1
      from public.evidence_references reference
      join public.evidence_files file on file.id = reference.evidence_file_id
      where reference.booking_id = new.booking_id
        and reference.item_id = flagged.unit_id
        and reference.removed_at is null
        and file.removed_at is null
        and file.media_type = 'Image'
        and file.category = 'Damage'
    )
  ) then
    raise exception 'GATE:gate.return.damage_photo_per_unit|Save a damage photo for each flagged unit before completing Return.';
  end if;

  return new;
end;
$$;

revoke all on function public.require_return_damage_photo_per_unit() from public, anon, authenticated;

-- damage_findings_v: the 0303 shape. CREATE OR REPLACE VIEW cannot drop columns, so it is recreated.
drop view if exists public.damage_findings_v;
create view public.damage_findings_v as
select
  id,
  client_uuid,
  source,
  return_line_id,
  cleaning_queue_entry_id,
  unit_id,
  damage_type,
  description,
  severity,
  case
    when auth_can_view_money() then estimated_cost
    else null::numeric
  end as estimated_cost,
  approval_state,
  approved_by,
  approved_at,
  disposition,
  case_id,
  charge_id,
  voided_at,
  created_at,
  created_by,
  updated_at,
  repaired_at,
  repaired_by,
  repair_maintenance_id,
  repair_notes,
  declined_at,
  declined_by,
  case when auth_can_view_money() then decline_reason else null::text end as decline_reason
from public.damage_findings
where auth_is_staff();

revoke all on public.damage_findings_v from anon, public, authenticated;
grant select on public.damage_findings_v to authenticated;

drop function if exists public.resolve_quantity_damage_finding(uuid, text, text, uuid);
drop function if exists public.read_quantity_damage_out(uuid[]);
drop function if exists public.quantity_damage_out(uuid, tstzrange);
drop function if exists public.validate_quantity_damage_finding();

drop index if exists public.idx_damage_findings_open_quantity;
alter table public.damage_findings
  drop constraint if exists damage_findings_resolution_key_is_quantity,
  drop constraint if exists damage_findings_one_resolution,
  drop constraint if exists damage_findings_write_off_is_whole,
  drop constraint if exists damage_findings_quantity_on_return_line,
  drop constraint if exists damage_findings_unit_or_quantity,
  drop constraint if exists damage_findings_resolution_client_uuid_key;
alter table public.damage_findings alter column unit_id set not null;

commit;

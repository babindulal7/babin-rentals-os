-- =============================================================================
-- 0330_reservation_locks_no_key_update.sql — 21 Dec 2026
-- Duet review F-12 (engineering, R-1221.5): two staff holding the last units of a quantity
-- product at the same moment could get "deadlock detected" instead of the stock refusal.
-- Cause: inserting a reservation takes a FOR KEY SHARE lock on the product row (foreign key
-- check); the capacity trigger then asked for FOR UPDATE on that row, which conflicts with the
-- other session's KEY SHARE, so the two waited on each other. FOR NO KEY UPDATE still makes the
-- capacity checks take turns (it conflicts with itself and with FOR UPDATE) but not with KEY
-- SHARE. Nothing here changes a key column of products or product_units, so the weaker lock is
-- enough. confirm_booking_atomic takes the same product and unit locks, changed the same way.
-- Bodies are 0310's and 0318's, unchanged apart from the three lock clauses.
--
-- FORWARD-ONLY. Not applied to any project (N-5). Apply after 0329.
-- REVERT: re-run the function bodies from 0310 (enforce_inventory_reservation_capacity) and
-- 0318 (confirm_booking_atomic).
-- =============================================================================

begin;

-- RULING 2026-12-21 (R-1221.5): reservation capacity locks use FOR NO KEY UPDATE, so same-moment bookings get the stock refusal, not a deadlock.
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
  for no key update;  -- 0330 (review F-12): does not conflict with the KEY SHARE an FK check takes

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

create or replace function public.confirm_booking_atomic(
  p_booking_id  uuid,
  p_actor_id    uuid,
  p_client_uuid uuid,
  p_occurred_at timestamptz default now(),
  p_reason      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking         record;
  v_role            text;
  v_line_count      int;
  v_occurred_at     timestamptz;
  v_res_units       int;
  v_res_qty         int;
  v_actor           uuid;
  v_period          tstzrange;
  v_line_rec        record;
  v_free_cap        int;
  v_short_qty       int;
  v_assigned_count  int;
  v_line_period     tstzrange;
begin
  v_role := auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Permission denied: role % cannot confirm bookings.', v_role
      using errcode = '42501';
  end if;

  v_actor := auth_user_id();
  if v_actor is null or p_actor_id is distinct from v_actor then
    raise exception 'Permission denied: confirmation actor must match the signed-in staff session.'
      using errcode = '42501';
  end if;
  if p_client_uuid is null then
    raise exception 'A confirmation idempotency key is required.';
  end if;

  v_occurred_at := coalesce(p_occurred_at, now());

  -- 1. Lock the booking row for update
  select id, booking_no, branch_id, client_id, stage, cancelled_at, closed_at, project_type, pickup_at, return_at
    into v_booking
    from bookings
   where id = p_booking_id
     for update;

  if not found then
    raise exception 'Booking % not found. Nothing was confirmed.', p_booking_id;
  end if;

  if v_role in ('Coordinator', 'Warehouse')
     and (auth_user_branch_id() is null
          or v_booking.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'Permission denied: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  if v_booking.cancelled_at is not null then
    raise exception '% was cancelled. A cancelled booking cannot be confirmed.', v_booking.booking_no;
  end if;

  if v_booking.closed_at is not null then
    raise exception '% is Closed. A closed booking cannot be confirmed.', v_booking.booking_no;
  end if;

  if v_booking.stage <> 'Quote' then
    if v_booking.stage = 'Booked' then
      return jsonb_build_object(
        'success', true,
        'booking_id', v_booking.id,
        'booking_no', v_booking.booking_no,
        'stage', 'Booked',
        'already_confirmed', true
      );
    end if;
    raise exception 'Confirm moves a booking from Quote to Booked; % is at %. Nothing was confirmed.',
      v_booking.booking_no, v_booking.stage;
  end if;

  if coalesce(trim(v_booking.project_type), '') = '' then
    raise exception 'Select a project type before confirming this rental. % has none recorded.',
      v_booking.booking_no;
  end if;

  -- 2. Verify live lines
  select count(*) into v_line_count
    from booking_lines
   where booking_id = p_booking_id
     and voided_at is null;

  if v_line_count = 0 then
    raise exception '% has no live lines, so there is nothing to commit.', v_booking.booking_no;
  end if;

  v_period := tstzrange(v_booking.pickup_at, v_booking.return_at, '[)');

  -- 3. Deterministically lock affected products
  perform p.id
     from products p
    where p.id in (
      select distinct bl.product_id
        from booking_lines bl
       where bl.booking_id = p_booking_id
         and bl.voided_at is null
         and bl.product_id is not null
    )
    order by p.id
      for no key update;  -- 0330 (review F-12)

  -- 4. Deterministically lock affected units
  perform pu.id
     from product_units pu
    where pu.id in (
      select distinct blu.asset_id
        from booking_line_units blu
        join booking_lines bl on bl.id = blu.booking_line_id
       where bl.booking_id = p_booking_id
         and bl.voided_at is null
         and blu.released_at is null
    )
    order by pu.id
      for no key update;  -- 0330 (review F-12)

  -- 5. Atomically reclaim expired holds for affected products and units
  update inventory_reservations
     set hold_state = 'expired_hold',
         released_at = v_occurred_at,
         released_reason = 'Hold expired automatically prior to confirmation'
   where hold_state = 'active_hold'
     and expires_at <= v_occurred_at
     and released_at is null
     and (
       asset_id in (
         select distinct blu.asset_id
           from booking_line_units blu
           join booking_lines bl on bl.id = blu.booking_line_id
          where bl.booking_id = p_booking_id
            and bl.voided_at is null
            and blu.released_at is null
       )
       or product_id in (
         select distinct bl.product_id
           from booking_lines bl
          where bl.booking_id = p_booking_id
            and bl.voided_at is null
            and bl.product_id is not null
       )
     );

  -- 6. Convert any existing active holds owned by this booking to confirmed
  update inventory_reservations
     set hold_state = 'confirmed',
         expires_at = null
   where booking_id = p_booking_id
     and hold_state = 'active_hold'
     and released_at is null;

  -- 6b. Evaluate available capacity vs demand for overbooking-enabled products
  for v_line_rec in
    select bl.id as line_id,
           bl.product_id,
           bl.qty,
           bl.description,
           coalesce(p.allow_overbooking, false) as allow_overbooking,
           p.tracking_mode,
           p.prep_time_minutes,
           p.cleaning_time_minutes
      from booking_lines bl
      join products p on p.id = bl.product_id
     where bl.booking_id = p_booking_id
       and bl.voided_at is null
       and bl.product_id is not null
     order by bl.id
  loop
    -- 0318 (bug-review #9 follow-up): measure free stock over the same
    -- turnaround-widened window the reservation trigger will write (0252
    -- reservations_follow_stage_transition), not the raw pickup/return.
    v_line_period := public.get_effective_rental_window(
      v_booking.pickup_at, v_booking.return_at,
      v_line_rec.prep_time_minutes, v_line_rec.cleaning_time_minutes);
    v_free_cap := public.get_available_product_capacity(v_line_rec.product_id, v_line_period, p_booking_id);

    if v_line_rec.allow_overbooking then
      if v_line_rec.qty > v_free_cap then
        v_short_qty := v_line_rec.qty - v_free_cap;
        update booking_lines
           set short_quantity = v_short_qty
         where id = v_line_rec.line_id;

        -- If serialised: prune any pre-assigned units exceeding free capacity or colliding
        if v_line_rec.tracking_mode = 'Serialised' then
          select count(*) into v_assigned_count
            from booking_line_units blu
           where blu.booking_line_id = v_line_rec.line_id
             and blu.released_at is null;

          if v_assigned_count > v_free_cap then
            -- 0317 (bug-review #9 follow-up): Law 3 — nothing is deleted. End the
            -- surplus assignments with the 0076 release pair instead; the row
            -- stays as history and 0176's trigger releases any hold it carried.
            update booking_line_units
               set released_at = v_occurred_at,
                   released_by = v_actor
             where id in (
               select id from booking_line_units
                where booking_line_id = v_line_rec.line_id
                  and released_at is null
                order by created_at desc, id desc
                limit (v_assigned_count - v_free_cap)
             );
          end if;
        end if;

        -- Record shortage in booking_at_risk
        insert into public.booking_at_risk (
          client_uuid,
          booking_id,
          booking_no,
          cause,
          product_id,
          product_name,
          resolution_notes,
          raised_by
        ) values (
          gen_random_uuid(),
          p_booking_id,
          v_booking.booking_no,
          'overbooking_shortage',
          v_line_rec.product_id,
          v_line_rec.description,
          format('%s short — sub-rent or swap', v_short_qty),
          v_actor
        );
      else
        update booking_lines
           set short_quantity = 0
         where id = v_line_rec.line_id;
      end if;
    else
      -- allow_overbooking is FALSE: fail closed if capacity is exceeded
      if v_line_rec.qty > v_free_cap then
        raise exception 'Reservation rejected: product "%" would have % units held at once, but stock on hand is %.',
          v_line_rec.description, v_line_rec.qty, v_free_cap;
      end if;

      update booking_lines
         set short_quantity = 0
       where id = v_line_rec.line_id;
    end if;
  end loop;

  -- 7. Insert the stage transition (which invokes triggers to move stage and write reservations)
  insert into booking_stage_transitions
    (client_uuid, booking_id, branch_id, from_stage, to_stage, actor_id, actor_role, occurred_at, reason)
  values
    (p_client_uuid, p_booking_id, v_booking.branch_id, 'Quote', 'Booked', p_actor_id, v_role, v_occurred_at, p_reason);

  -- Read back counts of reservations committed
  select count(asset_id), coalesce(sum(qty), 0)
    into v_res_units, v_res_qty
    from inventory_reservations
   where booking_id = p_booking_id
     and released_at is null;

  return jsonb_build_object(
    'success', true,
    'booking_id', v_booking.id,
    'booking_no', v_booking.booking_no,
    'client_id', v_booking.client_id,
    'branch_id', v_booking.branch_id,
    'stage', 'Booked',
    'lines', v_line_count,
    'units_reserved', v_res_units,
    'quantity_reserved', v_res_qty
  );
end;
$$;

commit;

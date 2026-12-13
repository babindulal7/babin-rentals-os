-- 0288 — A booking keeps the rental-day start it was created with (RD-02)
--
-- Why: bookings.rental_day_start (0238) fixes where a booking's rental days
-- begin, and the day count prices the rental. 0243 let change_booking's patch
-- carry rental_day_start, so an edit could quietly move the boundary and
-- reprice a confirmed booking. The app never sends it on an edit; this closes
-- the door in the database too.
--
-- What: change_booking(uuid, text, uuid, jsonb) is recreated with the 0243 body
-- plus one check: a patch may echo the stored rental_day_start (the edit
-- screen's snapshot carries it), but any other value is refused with
-- GATE:gate.booking.rental_day_start_fixed. New bookings still take it from
-- create_booking (payload or the operationalDayStart setting, 0238). Grants
-- are restated as in 0243.
--
-- Also fixed here: the 0243 body wrote v_role (text) into
-- audit_events.actor_role (system_role), so every edit that passed all checks
-- failed at the audit insert ("column actor_role is of type system_role but
-- expression is of type text"). No earlier test saved an edit; L102 does.
--
-- Status: WRITTEN. Not applied to staging or live.

create or replace function public.change_booking(
  p_id uuid,
  p_revision text,
  p_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_actor uuid;
  b bookings;
  req jsonb;
  receipt record;
  result jsonb;
  row_data jsonb;
  patch jsonb;
  existing jsonb;
  row_id uuid;
  kept uuid[] := '{}';
  kept_crew uuid[] := '{}';
  mapping jsonb := '{}';
  parent_id uuid;
  transport_id uuid;
  audit_id uuid := gen_random_uuid();
  first_discount uuid;
  discount_pct numeric;
  rate numeric;
  base_rate numeric;
  v_pickup timestamptz;
  v_return timestamptz;
  v_dates_changed boolean := false;
  v_now timestamptz := clock_timestamp();
  v_packed_unit_count integer;
  v_existing_line record;
begin
  -- 1. Authorization: C+ only (Owner, Admin, Manager, Coordinator)
  v_role := auth_user_role();
  if auth.uid() is null or v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'You cannot edit this booking.' using errcode = '42501';
  end if;
  v_actor := auth.uid();

  if p_key is null or p_revision is null then
    raise exception 'Reload this booking before saving.';
  end if;

  -- 2. Idempotency & Concurrency lock
  req := jsonb_build_object('booking', p_id, 'revision', p_revision, 'payload', p_payload);
  perform pg_advisory_xact_lock(hashtextextended(p_key::text, 0));

  select * into receipt from record_editor_private.receipts where key = p_key;
  if found then
    if receipt.actor <> v_actor or receipt.request <> req then
      raise exception 'This save key belongs to another change.';
    end if;
    return receipt.response;
  end if;

  -- 3. Lock booking and child rows
  select * into b from bookings where id = p_id for update;
  if b.id is null then
    raise exception 'Booking not found.';
  end if;

  if b.cancelled_at is not null then
    raise exception 'Cancelled bookings cannot be edited.';
  end if;

  if b.stage in ('Returned', 'Closed') or b.closed_at is not null then
    raise exception 'Returned or closed bookings cannot be edited. Use operational corrections.';
  end if;

  if v_role = 'Coordinator' and (auth_user_branch_id() is null or b.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'You cannot edit a booking from another branch.' using errcode = '42501';
  end if;

  perform 1 from booking_lines where booking_id = p_id for update;
  perform 1 from booking_crew_lines where booking_id = p_id for update;
  perform 1 from booking_transport where booking_id = p_id for update;
  perform 1 from booking_discounts where booking_id = p_id for update;
  perform 1 from invoices where booking_id = p_id for update;

  if exists (select 1 from invoices where booking_id = p_id and status::text not in ('Draft', 'Void')) then
    raise exception 'This booking has an issued financial document. Use the finance correction workflow.';
  end if;

  -- 4. Revision check (Law 8 / concurrency)
  if (read_booking_for_change(p_id::text) ->> 'revision') <> p_revision then
    raise exception 'GATE:gate.booking.concurrent_change|This booking changed since you opened it. Reload the latest record before saving.'
      using errcode = '40001';
  end if;

  if jsonb_typeof(p_payload -> 'lines') <> 'array' or jsonb_typeof(p_payload -> 'crew') <> 'array' then
    raise exception 'Invalid booking lines.';
  end if;

  patch := p_payload -> 'values';
  if exists (
    select 1 from jsonb_object_keys(patch) k
     where not k = any(array[
       'client_id', 'contact_id', 'branch_id', 'project', 'project_name', 'shoot_location',
       'project_type', 'project_type_other', 'pickup_at', 'return_at',
       'delivery_type', 'pickup_location', 'return_location', 'deposit_required',
       'parent_booking_id', 'rental_day_start'
     ])
  ) then
    raise exception 'This booking field cannot be edited.';
  end if;

  -- 0288 (RD-02): the rental-day start is fixed when the booking is created.
  -- read_booking_for_change returns it in 'values', so an echo of the stored
  -- value is accepted; any other value is refused.
  if patch ? 'rental_day_start'
     and (patch ->> 'rental_day_start')::integer is distinct from b.rental_day_start then
    raise exception 'GATE:gate.booking.rental_day_start_fixed|The rental-day start is set when the booking is created and cannot change on an edit.'
      using errcode = 'P0001';
  end if;

  if patch ? 'client_id' and (patch ->> 'client_id')::uuid is distinct from b.client_id and exists (select 1 from invoices where booking_id = p_id) then
    raise exception 'The client cannot change after a financial document has been created.';
  end if;

  -- 5. Date validation and change detection
  v_pickup := coalesce((patch ->> 'pickup_at')::timestamptz, b.pickup_at);
  v_return := coalesce((patch ->> 'return_at')::timestamptz, b.return_at);
  if v_pickup is null or v_return is null or v_return <= v_pickup then
    raise exception 'Choose valid pickup and return dates.';
  end if;
  if v_pickup <> b.pickup_at or v_return <> b.return_at then
    v_dates_changed := true;
  end if;

  -- 6. Packed units removal guard (W88 / gate.booking.packed_line_removed)
  for v_existing_line in
    select bl.id, bl.description, bl.qty,
           coalesce((select count(*) from packing_lines pl where pl.booking_line_id = bl.id and pl.state = 'Packed'), 0) as packed_count,
           coalesce((select count(*) from booking_line_units blu where blu.booking_line_id = bl.id and blu.released_at is null), 0) as assigned_count
      from booking_lines bl
     where bl.booking_id = p_id and bl.voided_at is null
  loop
    v_packed_unit_count := case
      when b.stage in ('Packed', 'On Rent') then greatest(v_existing_line.packed_count, v_existing_line.assigned_count)
      else v_existing_line.packed_count
    end;

    if v_packed_unit_count > 0 then
      select value into row_data
        from jsonb_array_elements(p_payload -> 'lines')
       where (value ->> 'id')::uuid = v_existing_line.id;

      if row_data is null or (row_data ->> 'qty')::integer < v_packed_unit_count then
        raise exception 'GATE:gate.booking.packed_line_removed|Packed items cannot be silently removed. Unpack them on the floor first.'
          using errcode = 'P0001';
      end if;
    end if;
  end loop;

  -- 7. Update bookings header row
  perform record_editor_private.write_row('bookings', p_id, patch || jsonb_build_object('updated_at', v_now, 'updated_by', v_actor));

  -- 8. Upsert booking lines
  for row_data in select value from jsonb_array_elements(p_payload -> 'lines') loop
    row_id := (row_data ->> 'id')::uuid;
    if row_id is not null then
      select to_jsonb(l) into existing from booking_lines l where id = row_id and booking_id = p_id and voided_at is null;
      if existing is null then
        raise exception 'A line no longer belongs to this booking. Reload before saving.';
      end if;
      if row_data ->> 'client_uuid' is distinct from existing ->> 'client_uuid' then
        raise exception 'A line identity cannot change.';
      end if;
    else
      existing := null;
    end if;

    if row_data ->> 'client_uuid' is null then
      raise exception 'Every line needs a stable key.';
    end if;

    patch := record_editor_private.pick(row_data, array[
      'line_type', 'product_id', 'bundle_id', 'description', 'qty', 'days',
      'rate', 'discount_amount', 'is_included', 'service_basis', 'line_note', 'sort_order'
    ]);

    if row_data ->> 'parent_client_uuid' is not null or coalesce((patch ->> 'is_included')::boolean, false) then
      rate := 0;
      base_rate := 0;
    else
      base_rate := get_model_daily_rate((patch ->> 'product_id')::uuid, (patch ->> 'bundle_id')::uuid);
      rate := coalesce((patch ->> 'rate')::numeric, base_rate, 0);
    end if;

    patch := patch || jsonb_build_object('rate', rate, 'rate_overridden', base_rate is not null and rate <> base_rate);
    if row_id is null then
      patch := patch || jsonb_build_object('booking_id', p_id, 'client_uuid', row_data ->> 'client_uuid', 'created_by', v_actor);
    end if;

    row_id := record_editor_private.write_row('booking_lines', row_id, patch);
    if row_id = any(kept) then
      raise exception 'A booking line appears twice.';
    end if;

    kept := array_append(kept, row_id);
    mapping := mapping || jsonb_build_object(row_data ->> 'client_uuid', row_id);
  end loop;

  -- 9. Resolve parent_line_id
  for row_data in select value from jsonb_array_elements(p_payload -> 'lines') loop
    row_id := (mapping ->> (row_data ->> 'client_uuid'))::uuid;
    parent_id := (mapping ->> (row_data ->> 'parent_client_uuid'))::uuid;
    if row_data ->> 'parent_client_uuid' is not null and parent_id is null then
      raise exception 'The bundle parent is missing.';
    end if;
    update booking_lines set parent_line_id = parent_id where id = row_id;
  end loop;

  -- 10. Void unkept lines and release their holds
  update booking_lines
     set voided_at = v_now,
         voided_reason = 'Removed while changing booking'
   where booking_id = p_id
     and voided_at is null
     and not id = any(kept);

  update inventory_reservations
     set released_at = v_now,
         released_reason = 'Released: booking line removed'
   where booking_id = p_id
     and booking_line_id is not null
     and booking_line_id not in (select unnest(kept))
     and released_at is null;

  -- Quantity check: assigned units cannot exceed new quantity
  if exists (
    select 1 from booking_lines l
     where l.id = any(kept)
       and (select count(*) from booking_line_units u where u.booking_line_id = l.id and u.released_at is null) > l.qty
  ) then
    raise exception 'Release assigned units before reducing this quantity.';
  end if;

  -- 11. Inventory reservations updates (GiST exclusion enforces no double booking)
  if b.stage in ('Booked', 'Packed', 'On Rent') then
    -- If dates changed, update period on all active reservations
    if v_dates_changed then
      update inventory_reservations r
         set period = public.get_effective_rental_window(v_pickup, v_return, p.prep_time_minutes, p.cleaning_time_minutes)
        from booking_lines bl
        left join products p on p.id = bl.product_id
       where r.booking_id = p_id
         and r.booking_line_id = bl.id
         and r.released_at is null;

      update inventory_reservations
         set period = tstzrange(v_pickup, v_return, '[)')
       where booking_id = p_id
         and booking_line_id is null
         and released_at is null;
    end if;

    -- Adjust quantity reservations if line quantity was decreased
    update inventory_reservations r
       set qty = bl.qty - coalesce((select count(*) from booking_line_units blu where blu.booking_line_id = bl.id and blu.released_at is null), 0)
      from booking_lines bl
     where r.booking_id = p_id
       and r.booking_line_id = bl.id
       and r.asset_id is null
       and r.released_at is null
       and (bl.qty - coalesce((select count(*) from booking_line_units blu where blu.booking_line_id = bl.id and blu.released_at is null), 0)) > 0
       and r.qty > (bl.qty - coalesce((select count(*) from booking_line_units blu where blu.booking_line_id = bl.id and blu.released_at is null), 0));

    -- Release excess quantity reservations if line quantity is now completely satisfied by units
    update inventory_reservations r
       set released_at = v_now,
           released_reason = 'Released: line quantity covered by assigned units'
      from booking_lines bl
     where r.booking_id = p_id
       and r.booking_line_id = bl.id
       and r.asset_id is null
       and r.released_at is null
       and bl.qty <= coalesce((select count(*) from booking_line_units blu where blu.booking_line_id = bl.id and blu.released_at is null), 0);

    -- Insert quantity holds for any line item not yet fully reserved
    insert into inventory_reservations
      (client_uuid, booking_id, booking_line_id, product_id, qty, period, created_by, hold_state)
    select gen_random_uuid(), p_id, bl.id, bl.product_id,
           bl.qty - coalesce(u.n, 0) - coalesce(res.n, 0),
           public.get_effective_rental_window(v_pickup, v_return, p.prep_time_minutes, p.cleaning_time_minutes),
           v_actor, 'confirmed'
      from booking_lines bl
      join products p on p.id = bl.product_id
      left join lateral (
        select count(*) as n
          from booking_line_units blu
         where blu.booking_line_id = bl.id
           and blu.released_at is null
      ) u on true
      left join lateral (
        select coalesce(sum(r.qty), 0) as n
          from inventory_reservations r
         where r.booking_line_id = bl.id
           and r.product_id = bl.product_id
           and r.asset_id is null
           and r.released_at is null
      ) res on true
     where bl.booking_id = p_id
       and bl.id = any(kept)
       and bl.voided_at is null
       and bl.product_id is not null
       and (bl.qty - coalesce(u.n, 0) - coalesce(res.n, 0)) > 0;
  end if;

  -- 12. Crew lines
  for row_data in select value from jsonb_array_elements(p_payload -> 'crew') loop
    row_id := (row_data ->> 'id')::uuid;
    if row_id is not null and not exists (select 1 from booking_crew_lines where id = row_id and booking_id = p_id and voided_at is null) then
      raise exception 'This crew row does not belong to the booking.';
    end if;

    patch := record_editor_private.pick(row_data, array[
      'crew_member_id', 'name', 'crew_role', 'phone', 'day_rate', 'days', 'overtime', 'accommodation', 'meals'
    ]);

    if row_id is null then
      patch := patch || jsonb_build_object('booking_id', p_id, 'client_uuid', gen_random_uuid(), 'created_by', v_actor);
    end if;

    row_id := record_editor_private.write_row('booking_crew_lines', row_id, patch);
    kept_crew := array_append(kept_crew, row_id);
  end loop;

  update booking_crew_lines
     set voided_at = v_now
   where booking_id = p_id
     and voided_at is null
     and not id = any(kept_crew);

  -- 13. Transport
  select id into transport_id from booking_transport where booking_id = p_id;
  patch := record_editor_private.pick(coalesce(p_payload -> 'transport', '{}'::jsonb), array[
    'vehicle', 'number_plate', 'driver_contact', 'delivery_charge', 'fuel_charge', 'special_instructions'
  ]);

  if transport_id is not null or patch <> '{}'::jsonb then
    if transport_id is null then
      patch := patch || jsonb_build_object('booking_id', p_id, 'client_uuid', gen_random_uuid(), 'created_by', v_actor);
    end if;
    perform record_editor_private.write_row('booking_transport', transport_id, patch);
  end if;

  -- 14. Audit event
  insert into audit_events (
    id, client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values
  ) values (
    audit_id, p_key, 'status change', 'Rentals', 'Rentals', 'Update', 'Informational', 'Success',
    'bookings', p_id, v_actor, v_role::system_role, b.branch_id,  -- 0288: audit_events.actor_role is system_role
    jsonb_build_object('revision', p_revision),
    jsonb_build_object('edited', b.stage)
  );

  -- 15. Discounts
  discount_pct := (p_payload ->> 'discount_percent')::numeric;
  if discount_pct is not null then
    if discount_pct < 0 or discount_pct > 100 then
      raise exception 'Discount must be between 0 and 100 percent.';
    end if;

    if discount_pct is distinct from (select coalesce(sum(percent), 0) from booking_discounts where booking_id = p_id) then
      select id into first_discount from booking_discounts where booking_id = p_id order by id limit 1;
      if first_discount is null and discount_pct > 0 then
        insert into booking_discounts (client_uuid, booking_id, branch_id, discount_source, percent, reason, applied_by, audit_event_id)
        values (gen_random_uuid(), p_id, b.branch_id, 'Manual', discount_pct, 'Booking changed', v_actor, audit_id);
      else
        update booking_discounts
           set percent = case when id = first_discount then discount_pct else 0 end,
               reason = 'Booking changed',
               audit_event_id = audit_id
         where booking_id = p_id;
      end if;
    end if;
  end if;

  -- 16. Draft invoice resync (T3-14 / T3-18)
  if exists (select 1 from invoices where booking_id = p_id and status = 'Draft') then
    perform public.resync_draft_invoice(p_id);
  end if;

  -- 17. Snapshot and receipt
  result := read_booking_for_change(p_id::text);
  insert into record_editor_private.receipts (key, actor, request, response)
  values (p_key, v_actor, req, result);

  return result;
end;
$$;

revoke all on function public.change_booking(uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.change_booking(uuid, text, uuid, jsonb) to authenticated;

-- Post-condition: change_booking carries the rental-day-start guard.
do $$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.change_booking(uuid, text, uuid, jsonb)'::regprocedure);
  if position('gate.booking.rental_day_start_fixed' in v_def) = 0 then
    raise exception '0288: change_booking is missing the rental_day_start guard';
  end if;
end
$$;

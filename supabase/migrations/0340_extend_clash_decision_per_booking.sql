-- 0340_extend_clash_decision_per_booking.sql
-- RULING 2026-12-22 (R-1222.12, Babin "Use all five picks"): on Extend Rental, one Manager decision
-- for each clashing booking covers all of that booking's clashing units.
--
-- Before: extend_booking looked up "any unapplied decision for this booking and day count" for each
-- clashing UNIT and marked it applied inside the loop. A next booking holding two clashing units
-- consumed the decision on the first unit and refused the second; a decision recorded for booking B
-- could clear a clash with booking C.
-- After: the decision must name the clashing booking (conflicting_booking_id); it is consumed once
-- the loop ends, so it covers every unit of that booking. record_extension_clash_decision replays on
-- (client_uuid, booking, clashing booking) so the screen can record one row per clashing booking.
-- Revert = re-run the 0241 definitions of both functions.

create or replace function public.record_extension_clash_decision(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_other_id      uuid := nullif(p_payload ->> 'conflicting_booking_id', '')::uuid;
  v_days          integer := (p_payload ->> 'days')::integer;
  v_decision      text := p_payload ->> 'decision';
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_client_uuid   uuid := nullif(p_payload ->> 'client_uuid', '')::uuid;
  v_role          system_role;
  v_actor         uuid;
  v_decision_id   uuid;
begin
  if v_booking_id is null then
    raise exception 'record_extension_clash_decision: booking_id is required.';
  end if;
  if v_days is null or v_days < 1 then
    raise exception 'record_extension_clash_decision: days must be at least 1.';
  end if;
  if v_decision not in ('move_next_booking', 'mark_at_risk', 'refuse') then
    raise exception 'record_extension_clash_decision: invalid decision "%".', v_decision;
  end if;
  if char_length(v_reason) < 10 then
    raise exception 'record_extension_clash_decision: reason must be at least 10 characters.';
  end if;

  v_role := auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager') then
    raise exception 'record_extension_clash_decision: Owner, Admin, or Manager only (B41).'
      using errcode = '42501';
  end if;

  v_actor := auth_user_id();

  -- RULING 2026-12-22 (R-1222.12): one decision per clashing booking. The screen records one row
  -- per clashing booking with the same client_uuid, so a replay is matched on the pair (Law 8).
  if v_client_uuid is not null then
    select id into v_decision_id
      from public.extension_clash_decisions
     where client_uuid = v_client_uuid
       and booking_id = v_booking_id
       and conflicting_booking_id is not distinct from v_other_id
     limit 1;
    if v_decision_id is not null then
      return jsonb_build_object(
        'success', true,
        'decision_id', v_decision_id,
        'decision', v_decision,
        'days', v_days,
        'booking_id', v_booking_id,
        'replayed', true
      );
    end if;
  end if;

  insert into public.extension_clash_decisions (
    client_uuid, booking_id, conflicting_booking_id, days, decision, reason, decided_by
  ) values (
    coalesce(v_client_uuid, gen_random_uuid()), v_booking_id, v_other_id, v_days, v_decision, v_reason, v_actor
  ) returning id into v_decision_id;

  return jsonb_build_object(
    'success', true,
    'decision_id', v_decision_id,
    'decision', v_decision,
    'days', v_days,
    'booking_id', v_booking_id
  );
end;
$$;

revoke all on function public.record_extension_clash_decision(jsonb) from public, anon;
grant execute on function public.record_extension_clash_decision(jsonb) to authenticated;

create or replace function public.extend_booking(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_days          integer := coalesce((p_payload ->> 'days')::integer, (p_payload ->> 'extension_days')::integer, 0);
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_actor         uuid;
  v_claimed_actor uuid := nullif(p_payload ->> 'actor_id', '')::uuid;
  v_claimed_by    uuid := nullif(p_payload ->> 'extended_by', '')::uuid;
  v_role          system_role;
  v_booking       bookings%rowtype;
  v_now           timestamptz := now();
  v_old_return    timestamptz;
  v_new_return    timestamptz;
  v_client_uuid   uuid := nullif(coalesce(p_payload ->> 'client_uuid', ''), '')::uuid;
  v_resync        jsonb;
  v_clash         record;
  v_decision_id   uuid;
  v_decision      text;
  v_used_pairs    uuid[] := '{}';
begin
  if v_booking_id is null then
    raise exception 'extend_booking: booking_id is required.';
  end if;

  if v_days < 1 then
    raise exception 'extend_booking: extension days must be at least 1 (got %).', v_days;
  end if;

  if char_length(v_reason) < 10 then
    raise exception
      'extend_booking: extension reason must be at least 10 characters (got % characters). State why the booking is being extended.',
      char_length(v_reason);
  end if;

  -- 1. Read booking
  select * into v_booking from bookings where id = v_booking_id;
  if not found then
    raise exception 'extend_booking: booking % does not exist.', v_booking_id;
  end if;

  if v_booking.cancelled_at is not null then
    raise exception 'extend_booking: booking % is cancelled and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.closed_at is not null or v_booking.stage = 'Closed' then
    raise exception 'extend_booking: booking % is Closed and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage = 'Returned' then
    raise exception 'extend_booking: booking % has already Returned and cannot be extended.', v_booking.booking_no;
  end if;

  if v_booking.stage not in ('Quote', 'Booked', 'Packed', 'On Rent') then
    raise exception 'extend_booking: booking % is at stage % and cannot be extended.', v_booking.booking_no, v_booking.stage;
  end if;

  -- 2. Role validation (C+: Coordinator, Manager, Admin, Owner)
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception
      'extend_booking: this session (%) may not extend a booking. Coordinator, Manager, Admin and Owner only.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  -- 3. Resolve actor
  v_actor := auth_user_id();
  if v_actor is null then
    raise exception 'extend_booking: an authenticated staff user is required.'
      using errcode = '42501';
  end if;
  if (v_claimed_actor is not null and v_claimed_actor is distinct from v_actor)
     or (v_claimed_by is not null and v_claimed_by is distinct from v_actor) then
    raise exception 'extend_booking: supplied actor does not match the authenticated session.'
      using errcode = '42501';
  end if;

  if v_role = 'Coordinator'
     and (auth_user_branch_id() is null
          or v_booking.branch_id is distinct from auth_user_branch_id()) then
    raise exception 'extend_booking: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  -- 4. Calculate new return timestamp
  v_old_return := v_booking.return_at;
  v_new_return := v_old_return + (v_days || ' days')::interval;

  -- 5. T3-29: Check for reservation clashes on physical units
  for v_clash in
    select r.id as res_id, r.booking_id as next_booking_id, b.booking_no as next_booking_no,
           r.asset_id, r.product_id, p.name as product_name, a.asset_tag
    from inventory_reservations r
    join bookings b on b.id = r.booking_id
    left join products p on p.id = r.product_id
    left join product_units a on a.id = r.asset_id
    where r.booking_id <> v_booking_id
      and r.released_at is null
      and r.asset_id is not null
      and r.asset_id in (
        select asset_id from inventory_reservations
        where booking_id = v_booking_id and released_at is null and asset_id is not null
      )
      and r.period && tstzrange(v_old_return, v_new_return, '[)')
  loop
    -- Look for approved manager decision
    -- RULING 2026-12-22 (R-1222.12): one Manager decision for each clashing booking covers all of
    -- that booking's clashing units. The decision must name the clashing booking; a decision for
    -- another booking (or one naming none) no longer clears this clash. Decisions stay unapplied
    -- until the loop ends, so the second unit of the same booking finds the same decision.
    v_decision_id := null;
    v_decision := null;
    select id, decision into v_decision_id, v_decision
    from public.extension_clash_decisions
    where booking_id = v_booking_id
      and conflicting_booking_id = v_clash.next_booking_id
      and days = v_days
      and decision in ('move_next_booking', 'mark_at_risk')
      and not applied
    order by decided_at desc
    limit 1;

    if v_decision_id is null then
      raise exception 'GATE:gate.extend.clash|Extension creates an equipment clash with booking % (no_double_booking) and requires an Owner, Admin, or Manager decision.', v_clash.next_booking_no
        using errcode = 'P0001';
    end if;

    if v_decision = 'mark_at_risk' then
      -- Mark the conflicting upcoming booking at risk
      insert into public.booking_at_risk (
        client_uuid, booking_id, booking_no, cause,
        clashing_booking_id, clashing_booking_no,
        product_id, product_name, asset_id, asset_tag,
        raised_by
      ) values (
        gen_random_uuid(), v_clash.next_booking_id, v_clash.next_booking_no, 'extension_clash',
        v_booking.id, v_booking.booking_no,
        v_clash.product_id, v_clash.product_name, v_clash.asset_id, v_clash.asset_tag,
        v_actor
      );

      -- Release conflicting unit hold on next booking so extension can proceed without GiST exclusion failure
      update inventory_reservations
         set released_at = v_now,
             released_reason = 'Released due to extension clash; marked At Risk'
       where id = v_clash.res_id;
    elsif v_decision = 'move_next_booking' then
      update inventory_reservations
         set released_at = v_now,
             released_reason = 'Released due to extension clash; moved to similar or sub-rent'
       where id = v_clash.res_id;
    end if;

    if not (v_clash.next_booking_id = any(v_used_pairs)) then
      v_used_pairs := v_used_pairs || v_clash.next_booking_id;
    end if;
  end loop;

  -- Consume every open decision for each clashing booking used above (duplicates included), so no
  -- leftover row can clear a later extension without a fresh Manager decision.
  if array_length(v_used_pairs, 1) is not null then
    update public.extension_clash_decisions
       set applied = true
     where booking_id = v_booking_id
       and conflicting_booking_id = any(v_used_pairs)
       and days = v_days
       and not applied;
  end if;

  -- 6. Update bookings.return_at
  update bookings
     set return_at = v_new_return,
         updated_at = v_now
   where id = v_booking_id;

  -- 7. Update booking_lines days
  update booking_lines
     set days = days + v_days,
         updated_at = v_now
   where booking_id = v_booking_id
     and voided_at is null
     and days is not null;

  -- 8. Update inventory_reservations
  update inventory_reservations
     set period = tstzrange(lower(period), v_new_return, '[)')
   where booking_id = v_booking_id
     and released_at is null;

  -- 9. Invoice resync if draft exists
  if exists (select 1 from invoices where booking_id = v_booking_id and status = 'Draft') then
    v_resync := public.resync_draft_invoice(v_booking_id);
  end if;

  -- 10. Audit log
  insert into audit_events (
    client_uuid,
    event_class,
    module,
    category,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    old_values,
    new_values,
    reason
  ) values (
    coalesce(v_client_uuid, gen_random_uuid()),
    'status change',
    'Rentals',
    'Rentals',
    'Update',
    'Informational',
    'Success',
    'bookings',
    v_booking_id,
    v_actor,
    v_role,
    v_booking.branch_id,
    jsonb_build_object(
      'return_at', v_old_return
    ),
    jsonb_build_object(
      'return_at', v_new_return,
      'days_added', v_days,
      'reason', v_reason,
      'clash_decision', v_decision
    ),
    v_reason
  );

  return jsonb_build_object(
    'success', true,
    'booking_id', v_booking_id,
    'booking_no', v_booking.booking_no,
    'old_return_at', v_old_return,
    'new_return_at', v_new_return,
    'days_added', v_days,
    'clash_decision', v_decision,
    'invoice_resync', v_resync
  );
end;
$$;

revoke all on function public.extend_booking(jsonb) from public, anon;
grant execute on function public.extend_booking(jsonb) to authenticated;

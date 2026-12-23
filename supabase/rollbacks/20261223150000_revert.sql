-- Reverts 20261223150000: puts back the direct-edit cancellation of 0115, desk-only cancel_booking and the
-- audit log that trusts updated_by. This reopens AUD-002.

begin;

CREATE OR REPLACE FUNCTION public.reject_direct_booking_stage_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if current_user in ('postgres', 'supabase_admin', 'service_role') then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.stage is distinct from 'Quote'::booking_stage then
      raise exception
        'A booking is created at Quote and moves by recorded transitions. Refused an INSERT '
        'straight at %, which would leave a booking with no stage history that no gate ever '
        'checked.', NEW.stage;
    end if;

    if NEW.closed_at is not null then
      raise exception
        'A booking is created open. Refused an INSERT carrying closed_at — a booking born closed '
        'can never be moved by any transition and can never be deleted, so it would be stuck '
        'forever. Closing is a transition to Closed, which sets this column itself.';
    end if;
    if NEW.cancelled_at is not null then
      raise exception
        'A booking is created live. Refused an INSERT carrying cancelled_at — cancellation is the '
        'sixth state (0015) and a booking cannot be born in it.';
    end if;
    return NEW;
  end if;

  if NEW.stage is distinct from OLD.stage or NEW.closed_at is distinct from OLD.closed_at then
    raise exception
      'bookings.stage and bookings.closed_at are written only by booking_stage_transitions '
      '(0021). Refused a direct write moving % from % to %. Insert a transition row instead — '
      'that is what validates the stage order, records who did it, and runs the gates.',
      NEW.booking_no, OLD.stage, NEW.stage;
  end if;

  -- Cancellation discipline (0115 S1-1):
  if NEW.cancelled_at is distinct from OLD.cancelled_at
     or NEW.cancelled_by is distinct from OLD.cancelled_by
     or NEW.cancellation_reason is distinct from OLD.cancellation_reason then

    if OLD.cancelled_at is not null and NEW.cancelled_at is null then
      raise exception 'A cancelled booking cannot be uncancelled.' using errcode = 'P0001';
    end if;

    if OLD.cancelled_at is null and NEW.cancelled_at is not null then
      if OLD.stage in ('Packed', 'On Rent', 'Returned', 'Closed') then
        if not (auth_is_manager_or_above() or coalesce(current_setting('app.override_role', true), '') in ('Owner', 'Admin', 'Manager')) then
          raise exception 'GATE:gate.cancel.stage_too_late|Cannot cancel a booking at or past Packed without Manager approval.' using errcode = 'P0001';
        end if;
      end if;

      if NEW.cancellation_reason is null or length(btrim(NEW.cancellation_reason)) < 10 then
        raise exception 'GATE:gate.cancel.reason_missing|Cancellation requires a reason of at least 10 characters.' using errcode = 'P0001';
      end if;
    end if;
  end if;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_booking(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_actor         uuid;
  v_role          public.system_role;
  v_booking       public.bookings%rowtype;
  v_now           timestamptz := now();
  v_client_uuid   uuid := nullif(coalesce(p_payload ->> 'client_uuid', ''), '')::uuid;
begin
  if v_booking_id is null then
    raise exception 'cancel_booking: booking_id is required.';
  end if;

  if char_length(v_reason) < 10 then
    raise exception
      'cancel_booking: cancellation reason must be at least 10 characters (got % characters). State why the booking is being cancelled.',
      char_length(v_reason);
  end if;

  -- 2. Role & permission validation (R-05, PERMISSIONS.md)
  v_role := public.auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception
      'cancel_booking: this session (%) may not cancel a booking. Coordinator, Manager, Admin and Owner only.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  -- 3. Resolve actor strictly from authenticated session (never forgeable by caller)
  v_actor := public.auth_user_id();
  if v_actor is null then
    raise exception 'cancel_booking: an authenticated user is required to cancel a booking.'
      using errcode = '42501';
  end if;

  -- Authorization must precede lookup and state disclosure. Coordinator is
  -- branch-scoped (0233); retain Manager authority pending explicit ruling.
  select * into v_booking
    from public.bookings
   where id = v_booking_id
     and (v_role <> 'Coordinator' or branch_id = public.auth_user_branch_id())
   for update;
  if not found then
    raise exception 'cancel_booking: booking unavailable or access denied.'
      using errcode = '42501';
  end if;

  if v_booking.cancelled_at is not null then
    raise exception 'cancel_booking: booking % is already cancelled (at %).',
      v_booking.booking_no, v_booking.cancelled_at;
  end if;

  if v_booking.closed_at is not null or v_booking.stage = 'Closed' then
    raise exception 'cancel_booking: booking % is Closed and cannot be cancelled.', v_booking.booking_no;
  end if;

  if v_booking.stage in ('On Rent', 'Returned') then
    raise exception
      'cancel_booking: booking % is at stage % and cannot be cancelled. Gear in the field must be returned and settled.',
      v_booking.booking_no, v_booking.stage;
  end if;

  -- Check if any unit lines are picked up
  if exists (
    select 1 from public.booking_line_units blu
     join public.booking_lines bl on bl.id = blu.booking_line_id
     where bl.booking_id = v_booking_id
       and blu.unit_state = 'Picked Up'
  ) then
    raise exception 'cancel_booking: booking % has units already picked up and cannot be cancelled.', v_booking.booking_no;
  end if;

  if v_booking.stage = 'Packed' and v_role = 'Coordinator' then
    raise exception
      'cancel_booking: booking % is Packed. Cancelling a Packed booking requires Manager, Admin or Owner authority.',
      v_booking.booking_no
      using errcode = '42501';
  end if;

  -- 4. Update bookings row (SECURITY DEFINER bypasses reject_direct_booking_stage_write)
  update public.bookings
     set cancelled_at        = v_now,
         cancelled_by        = v_actor,
         cancellation_reason = v_reason,
         updated_at          = v_now
   where id = v_booking_id;

  -- 5. Record audit event
  if v_client_uuid is null then
    v_client_uuid := gen_random_uuid();
  end if;

  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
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
    v_client_uuid,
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
      'cancelled_at', null,
      'stage', v_booking.stage
    ),
    jsonb_build_object(
      'cancelled_at', v_now,
      'cancelled_by', v_actor,
      'cancellation_reason', v_reason,
      'stage', v_booking.stage
    ),
    v_reason
  );

  return jsonb_build_object(
    'success', true,
    'booking_id', v_booking_id,
    'booking_no', v_booking.booking_no,
    'cancelled_at', v_now,
    'cancelled_by', v_actor,
    'cancellation_reason', v_reason
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.log_audit_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor_id uuid;
  v_client_uuid uuid := gen_random_uuid();
  v_action audit_action;
  v_event_class audit_event_class := 'status change';
  v_category audit_category := 'Rentals';
  v_module audit_module := 'Rentals';
  -- Column-safe reads: NULL when the table does not define the column, instead
  -- of a 42703 that aborts the caller's statement.
  v_row_created_by uuid := nullif(to_jsonb(NEW) ->> 'created_by', '')::uuid;
  v_row_updated_by uuid := nullif(to_jsonb(NEW) ->> 'updated_by', '')::uuid;
begin
  -- Resolve actor from session setting or default to system
  begin
    v_actor_id := nullif(current_setting('app.current_user_id', true), '')::uuid;
  exception when others then
    v_actor_id := null;
  end;

  if (TG_OP = 'INSERT') then
    v_action := 'Create';
    insert into audit_events (
      client_uuid,
      event_class,
      category,
      module,
      action,
      severity,
      status,
      table_name,
      record_id,
      actor_id,
      new_values
    ) values (
      v_client_uuid,
      v_event_class,
      v_category,
      v_module,
      v_action,
      'Informational',
      'Success',
      TG_TABLE_NAME,
      NEW.id,
      coalesce(v_row_created_by, v_actor_id),
      to_jsonb(NEW)
    );
    return NEW;
  elsif (TG_OP = 'UPDATE') then
    v_action := 'Update';
    insert into audit_events (
      client_uuid,
      event_class,
      category,
      module,
      action,
      severity,
      status,
      table_name,
      record_id,
      actor_id,
      old_values,
      new_values
    ) values (
      v_client_uuid,
      v_event_class,
      v_category,
      v_module,
      v_action,
      'Informational',
      'Success',
      TG_TABLE_NAME,
      NEW.id,
      coalesce(v_row_updated_by, v_actor_id),
      to_jsonb(OLD),
      to_jsonb(NEW)
    );
    return NEW;
  end if;

  return null;
end;
$function$;

commit;

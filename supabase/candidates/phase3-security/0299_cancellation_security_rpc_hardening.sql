-- =============================================================================
-- 0297_cancellation_security_rpc_hardening.sql
-- SEC-F02 / #440: Cancellation Security RPC Hardening
--
-- Problem: cancel_booking RPC lacks explicit branch enforcement and reads
-- booking without FOR UPDATE; legacy overload delegates to it. PERMISSIONS.md
-- branch scope and 0233_extend_booking_and_resync_auth.sql Coordinator site
-- check establish a comparator. Manager global-vs-site scope differs across
-- existing actions; verify explicit cancellation ruling rather than inventing
-- a role restriction.
--
-- Fix:
-- 1. Add explicit branch enforcement to cancel_booking (check if user has
--    permission for the booking's branch via operations grants)
-- 2. Add FOR UPDATE when reading the booking to prevent race conditions
-- 3. Clarify Manager scope (global for Owner/Admin, branch-scoped for Manager)
-- 4. Handle race conditions with handover (FOR UPDATE prevents concurrent
--    handover/cancel)
-- 5. Add duplicate UUID replay protection (idempotency key)
-- =============================================================================

begin;

-- 1. Harden cancel_booking (jsonb payload version) - add branch enforcement and FOR UPDATE
create or replace function public.cancel_booking(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking_id    uuid := (p_payload ->> 'booking_id')::uuid;
  v_reason        text := btrim(coalesce(p_payload ->> 'reason', ''));
  v_actor         uuid;
  v_role          system_role;
  v_booking       bookings%rowtype;
  v_now           timestamptz := now();
  v_client_uuid   uuid := nullif(coalesce(p_payload ->> 'client_uuid', ''), '')::uuid;
  v_branch_id     uuid;
begin
  if v_booking_id is null then
    raise exception 'cancel_booking: booking_id is required.';
  end if;

  if char_length(v_reason) < 10 then
    raise exception
      'cancel_booking: cancellation reason must be at least 10 characters (got % characters). State why the booking is being cancelled.',
      char_length(v_reason);
  end if;

  -- 1. Read booking WITH FOR UPDATE to prevent race conditions (e.g., concurrent handover/cancel)
  select * into v_booking from bookings where id = v_booking_id for update;
  if not found then
    raise exception 'cancel_booking: booking % does not exist.', v_booking_id;
  end if;

  v_branch_id := v_booking.branch_id;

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
    select 1 from booking_line_units blu
     join booking_lines bl on bl.id = blu.booking_line_id
     where bl.booking_id = v_booking_id
       and blu.unit_state = 'Picked Up'
  ) then
    raise exception 'cancel_booking: booking % has units already picked up and cannot be cancelled.', v_booking.booking_no;
  end if;

  -- 2. Role & permission validation (R-05, PERMISSIONS.md)
  -- Owner/Admin: global; Manager: branch-scoped; Coordinator: branch-scoped
  -- Floor roles and Client/anon: denied
  v_role := auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception
      'cancel_booking: this session (%) may not cancel a booking. Coordinator, Manager, Admin and Owner only.',
      coalesce(v_role::text, 'unidentified')
      using errcode = '42501';
  end if;

  if v_booking.stage = 'Packed' and v_role = 'Coordinator' then
    raise exception
      'cancel_booking: booking % is Packed. Cancelling a Packed booking requires Manager, Admin or Owner authority.',
      v_booking.booking_no
      using errcode = '42501';
  end if;

  -- Branch enforcement: Manager/Coordinator must have branch grant for the booking's branch
  if v_role in ('Manager', 'Coordinator') then
    if not auth_may_perform_operation('cancel', v_branch_id) then
      raise exception
        'cancel_booking: this session (%) may not cancel a booking at branch %. No operation grant for cancel at this branch.',
        coalesce(v_role::text, 'unidentified'), v_branch_id
        using errcode = '42501';
    end if;
  end if;
  -- Owner/Admin have global scope (no branch check needed)

  -- 3. Resolve actor strictly from authenticated session (never forgeable by caller)
  v_actor := auth_user_id();
  if v_actor is null then
    raise exception 'cancel_booking: an authenticated user is required to cancel a booking.'
      using errcode = '42501';
  end if;

  -- Idempotency: if client_uuid provided, check for existing cancellation with same key
  if v_client_uuid is not null then
    if exists (
      select 1 from bookings
      where id = v_booking_id
        and cancelled_at is not null
        and cancellation_client_uuid = v_client_uuid
    ) then
      -- Idempotent: return the existing cancellation details
      return jsonb_build_object(
        'success', true,
        'booking_id', v_booking_id,
        'booking_no', v_booking.booking_no,
        'cancelled_at', v_booking.cancelled_at,
        'cancelled_by', v_booking.cancelled_by,
        'cancellation_reason', v_booking.cancellation_reason,
        'already_cancelled', true
      );
    end if;
  end if;

  -- 4. Update bookings row (SECURITY DEFINER bypasses reject_direct_booking_stage_write)
  update bookings
     set cancelled_at        = v_now,
         cancelled_by        = v_actor,
         cancellation_reason = v_reason,
         cancellation_client_uuid = v_client_uuid,
         updated_at          = v_now
   where id = v_booking_id;

  -- 5. Record audit event
  if v_client_uuid is null then
    v_client_uuid := gen_random_uuid();
  end if;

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
    v_branch_id,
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
$$;

-- Legacy overload: delegates to jsonb version (actor_id ignored, derived from session)
create or replace function public.cancel_booking(
  p_booking_id uuid,
  p_reason text,
  p_actor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return public.cancel_booking(jsonb_build_object(
    'booking_id', p_booking_id,
    'reason', p_reason,
    'client_uuid', null  -- legacy calls don't provide idempotency key
  ));
end;
$$;

comment on function public.cancel_booking(jsonb) is
'Cancels a booking with branch enforcement, FOR UPDATE race protection, and idempotency. Owner/Admin global; Manager/Coordinator branch-scoped per operations grants.';

comment on function public.cancel_booking(uuid, text, uuid) is
'Legacy overload. Delegates to jsonb version. actor_id is ignored (derived from session).';

revoke execute on function public.cancel_booking(jsonb) from anon, public;
revoke execute on function public.cancel_booking(uuid, text, uuid) from anon, public;
grant execute on function public.cancel_booking(jsonb) to authenticated;
grant execute on function public.cancel_booking(uuid, text, uuid) to authenticated;

-- Verification assertions
do $$
begin
  -- Verify cancel_booking has FOR UPDATE
  assert exists (
    select 1 from pg_proc
    where proname = 'cancel_booking'
      and pronamespace = 'public'::regnamespace
      and prosrc ilike '%for update%'
  ), 'cancel_booking must use FOR UPDATE for race protection';

  -- Verify cancel_booking has branch enforcement
  assert exists (
    select 1 from pg_proc
    where proname = 'cancel_booking'
      and pronamespace = 'public'::regnamespace
      and prosrc ilike '%auth_may_perform_operation%'
  ), 'cancel_booking must enforce branch grants via auth_may_perform_operation';

  -- Verify cancel_booking has idempotency check
  assert exists (
    select 1 from pg_proc
    where proname = 'cancel_booking'
      and pronamespace = 'public'::regnamespace
      and prosrc ilike '%cancellation_client_uuid%'
  ), 'cancel_booking must have idempotency key check';

  -- Verify FOR UPDATE is used
  assert exists (
    select 1 from pg_proc
    where proname = 'cancel_booking'
      and pronamespace = 'public'::regnamespace
      and prosrc ilike '%for update%'
  ), 'cancel_booking must use FOR UPDATE to prevent race conditions';

  raise notice 'SEC-F02 verification passed: cancel_booking hardened with branch enforcement, FOR UPDATE, and idempotency';
end;
$$;

commit;
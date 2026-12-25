-- AUDIT 2026-12-23 (AUD-003): bring the live and staging databases back to the build the gates test.
--
-- The structure of both servers was read and compared with a database built from this folder. Bundles
-- applied by hand left older versions behind that no later migration replaces, so applying every
-- pending migration would still not give the tested behaviour:
--   live     an old gate on bookings refuses a handover against an ID card and a closing with a
--            deposit-skip reason; holds ignore preparation and cleaning time; a second refund function
--            makes every online refund "not unique"; an unreadable two-step setting counts as off.
--   staging  the sign-in recorder is an older version the app cannot call, so no sign-in is recorded;
--            two unused refund functions and a rule letting staff rewrite their two-step rows remain.
-- Each function below is the tested version, unchanged. A database built from this folder loses one
-- unused trigger function and nothing else changes. No row is changed or removed (Law 3).
-- Kept on staging: the unused table online_booking_away_mode (closed below) and the extra columns on
-- payment_intents and products.
-- N-5: tested locally only. The owner approves and applies it, after a backup.
-- Revert: there is nothing to go back to but the drift. Restore the backup taken before applying it.

begin;

-- 1. Live: every gate runs in apply_booking_stage_transition() (0116). The old body here ran a second, older set.
create or replace function public.validate_booking_gates()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- All gates (Pack, Handover, Return, Close) now centrally evaluated in apply_booking_stage_transition().
  return NEW;
end;
$function$;

-- 2. Live: a hold covers preparation and cleaning time (0240).
create or replace function public.create_or_extend_hold(p_booking_id uuid, p_booking_line_id uuid, p_asset_id uuid DEFAULT NULL::uuid, p_product_id uuid DEFAULT NULL::uuid, p_qty integer DEFAULT 1, p_period tstzrange DEFAULT NULL::tstzrange, p_duration_minutes integer DEFAULT 240, p_client_uuid uuid DEFAULT gen_random_uuid(), p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_role         text;
  v_expires_at   timestamptz;
  v_period       tstzrange;
  v_hold_id      uuid;
  v_actor_id     uuid;
  v_booking      record;
  v_line         record;
  v_existing     inventory_reservations%rowtype;
  v_prep_min     int := 0;
  v_clean_min    int := 0;
begin
  v_role := auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'Permission denied: role % cannot place inventory holds.', v_role
      using errcode = '42501';
  end if;

  -- Never trust an actor, product, period, or line identity supplied by the browser.
  v_actor_id := auth_user_id();
  if v_actor_id is null or (p_actor_id is not null and p_actor_id is distinct from v_actor_id) then
    raise exception 'Permission denied: hold actor must match the signed-in staff session.'
      using errcode = '42501';
  end if;
  if p_client_uuid is null then
    raise exception 'Hold idempotency key is required.';
  end if;
  if p_duration_minutes is not null and p_duration_minutes < 1 then
    raise exception 'Hold duration must be positive.';
  end if;
  if p_qty is null or p_qty < 1 then
    raise exception 'Hold quantity must be positive.';
  end if;
  if (p_asset_id is null) = (p_product_id is null) then
    raise exception 'Hold must reference exactly one asset or product.';
  end if;

  select b.branch_id, b.stage, b.pickup_at, b.return_at
    into v_booking
    from bookings b
   where b.id = p_booking_id
     for update;
  if not found then
    raise exception 'Cannot hold equipment for a missing booking.';
  end if;
  if v_booking.stage <> 'Quote' then
    raise exception 'Temporary inventory holds may only be created for a Quote.';
  end if;
  if v_role = 'Coordinator' and not exists (
    select 1 from users u
    where u.id = v_actor_id and u.branch_id is not distinct from v_booking.branch_id
  ) then
    raise exception 'Permission denied: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  select bl.product_id, bl.qty
    into v_line
    from booking_lines bl
   where bl.id = p_booking_line_id
     and bl.booking_id = p_booking_id
     and bl.voided_at is null;
  if not found or v_line.product_id is null then
    raise exception 'Hold line is not an active equipment line on this booking.';
  end if;
  if p_qty > v_line.qty then
    raise exception 'Hold quantity exceeds the booking line quantity.';
  end if;
  if p_asset_id is not null and p_qty <> 1 then
    raise exception 'A single serialized asset hold must have quantity one.';
  end if;
  if p_product_id is not null and p_product_id is distinct from v_line.product_id then
    raise exception 'Hold product does not match its booking line.';
  end if;
  if p_asset_id is not null and not exists (
    select 1 from product_units pu
     where pu.id = p_asset_id and pu.product_id = v_line.product_id
  ) then
    raise exception 'Hold asset does not belong to its booking line product.';
  end if;

  if v_booking.pickup_at is null or v_booking.return_at is null
     or v_booking.return_at <= v_booking.pickup_at then
    raise exception 'Cannot create hold: booking rental period is incomplete.';
  end if;

  select coalesce(p.prep_time_minutes, 0), coalesce(p.cleaning_time_minutes, 0)
    into v_prep_min, v_clean_min
    from products p
   where p.id = v_line.product_id;

  v_period := public.get_effective_rental_window(v_booking.pickup_at, v_booking.return_at, v_prep_min, v_clean_min);

  if p_period is not null and p_period <> v_period and p_period <> tstzrange(v_booking.pickup_at, v_booking.return_at, '[)') then
    raise exception 'Hold period must match the booking rental period.';
  end if;
  v_expires_at := now() + (coalesce(p_duration_minutes, 240) || ' minutes')::interval;

  -- Law 8: retries must not reserve the same stock twice. The booking row
  -- was locked above, serializing duplicate requests on this booking.
  select * into v_existing
    from inventory_reservations
   where client_uuid = p_client_uuid
     for update;
  if found then
    if v_existing.created_by is distinct from v_actor_id
       or v_existing.booking_id is distinct from p_booking_id
       or v_existing.booking_line_id is distinct from p_booking_line_id
       or v_existing.asset_id is distinct from p_asset_id
       or v_existing.product_id is distinct from p_product_id
       or v_existing.qty is distinct from p_qty
       or (v_existing.period is distinct from v_period and v_existing.period is distinct from tstzrange(v_booking.pickup_at, v_booking.return_at, '[)')) then
      raise exception 'Hold idempotency key belongs to a different request.'
        using errcode = '23505';
    end if;
    if v_existing.hold_state <> 'active_hold'
       or v_existing.released_at is not null
       or v_existing.expires_at is null
       or v_existing.expires_at <= now() then
      raise exception 'Hold idempotency key was already consumed; start a new hold request.'
        using errcode = '23505';
    end if;
    return jsonb_build_object(
      'success', true,
      'reservation_id', v_existing.id,
      'hold_state', 'active_hold',
      'expires_at', v_existing.expires_at,
      'qty', v_existing.qty,
      'already_held', true
    );
  end if;

  -- Reclaim expired holds on this asset/product first
  if p_asset_id is not null then
    update inventory_reservations
       set hold_state = 'expired_hold',
           released_at = now(),
           released_reason = 'Hold expired automatically'
     where asset_id = p_asset_id
       and hold_state = 'active_hold'
       and expires_at <= now()
       and released_at is null;
  elsif p_product_id is not null then
    update inventory_reservations
       set hold_state = 'expired_hold',
           released_at = now(),
           released_reason = 'Hold expired automatically'
     where product_id = p_product_id
       and hold_state = 'active_hold'
       and expires_at <= now()
       and released_at is null;
  end if;

  insert into inventory_reservations (
    client_uuid,
    booking_id,
    booking_line_id,
    asset_id,
    product_id,
    qty,
    period,
    state,
    hold_state,
    expires_at,
    created_by
  ) values (
    p_client_uuid,
    p_booking_id,
    p_booking_line_id,
    p_asset_id,
    p_product_id,
    coalesce(p_qty, 1),
    v_period,
    'Reserved',
    'active_hold',
    v_expires_at,
    v_actor_id
  )
  returning id into v_hold_id;

  return jsonb_build_object(
    'success', true,
    'reservation_id', v_hold_id,
    'hold_state', 'active_hold',
    'expires_at', v_expires_at,
    'qty', coalesce(p_qty, 1),
    'already_held', false
  );
end;
$function$;

-- 3. Live: an unreadable two-step setting hides money (0267).
create or replace function public.auth_can_view_money()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
declare
  v_role text;
  v_enforced boolean := false;
  v_aal text;
begin
  -- Step 1: Strict allow-list — ONLY approved money roles can EVER view money figures (PERMISSIONS.md §5 / Law 6)
  -- All floor roles (Warehouse, Technician, Driver), Clients, Anon, NULL, or unknown roles fail closed.
  v_role := public.auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') or v_role is null then
    return false;
  end if;

  -- Step 2: Read enforcement setting (default FALSE for staged rollout)
  begin
    select (value #>> '{}')::boolean into v_enforced
    from public.settings
    where key = 'twoStepAuthRequired' and scope = 'org';
  exception when others then
    -- Fail closed: if settings cannot be read or query errors, do NOT disable security
    return false;
  end;

  if not coalesce(v_enforced, false) then
    -- Unarmed: approved money roles can view money during staging enrolment
    return true;
  end if;

  -- Step 3: Armed — evaluate Supabase Auth AAL claim from JWT
  begin
    v_aal := auth.jwt() ->> 'aal';
  exception when others then
    return false;
  end;

  return coalesce(v_aal, 'aal1') = 'aal2';
end;
$function$;
revoke all on function public.auth_can_view_money() from public;
grant execute on function public.auth_can_view_money() to anon, authenticated;

-- 4. Live: a session without a role is refused too (0267).
create or replace function public.set_two_step_auth_enforcement(p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_caller_role text;
  v_caller_id uuid;
begin
  v_caller_role := public.auth_user_role();
  v_caller_id := public.auth_user_id();

  if v_caller_role is distinct from 'Owner' then
    raise exception 'GATE:gate.settings.role|Only the Owner may change two-step authentication enforcement.' using errcode = '42501';
  end if;

  insert into public.settings (key, value, scope, is_money, updated_by, updated_at)
  values ('twoStepAuthRequired', to_jsonb(p_enabled), 'org', false, v_caller_id, now())
  on conflict (key, scope, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set value = to_jsonb(p_enabled), updated_by = v_caller_id, updated_at = now();

  if v_caller_id is not null then
    insert into public.staff_mfa_audit (user_id, action, actor_id, actor_role, metadata)
    values (
      v_caller_id,
      'enforcement_toggled',
      v_caller_id,
      v_caller_role,
      jsonb_build_object('enforced', p_enabled)
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'is_enforced', p_enabled
  );
end;
$function$;

-- 5. Live: the older five-argument refund writes a column that does not exist and hides the real one (0277).
drop function if exists public.record_online_payment_refund(uuid, text, text, text, text);

-- 6. Live: external holds as in 0261, 0276 and 0292. The table holds no money, and a role that cannot read it
--    is shown gear held in Booqable as free.
drop policy if exists external_holds_staff_insert on public.external_holds;
drop policy if exists external_holds_staff_update on public.external_holds;
drop policy if exists external_holds_staff_select on public.external_holds;
create policy external_holds_staff_select on public.external_holds for select using (public.auth_is_staff());
drop policy if exists external_holds_staff_write on public.external_holds;
create policy external_holds_staff_write on public.external_holds for all
  using ((exists (select 1 from users u where ((u.id = (select auth.uid())) and u.is_active and (u.primary_role = any (array['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role]))))));
do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.external_holds_v'::regclass and attname = 'start_at') then
    alter view public.external_holds_v rename column start_at to start_date_utc;
    alter view public.external_holds_v rename column end_at to end_date_utc;
  end if;
end $$;

-- 7. Live: stock adjustments are written by the server only (0140).
revoke all on public.stock_adjustments from public, anon, authenticated;
grant select on public.stock_adjustments to authenticated;

-- 8. Live: two money rules on booking lines were added without checking the rows already there.
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.booking_lines'::regclass and not convalidated
            and conname in ('booking_lines_discount_within_line', 'booking_lines_money_non_negative') loop
    begin
      execute format('alter table public.booking_lines validate constraint %I', c.conname);
    exception when check_violation then
      raise warning '0358: some booking lines break %. They were left as they are for the owner to decide.', c.conname;
    end;
  end loop;
end $$;

-- 9. Staging: the sign-in recorder the app calls (0268).
drop function if exists public.record_sign_in_event(text, text, text);
create or replace function public.record_sign_in_event(p_device_hash text, p_user_agent text, p_ip_address text, p_kind text, p_metadata jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_caller_id uuid;
  v_caller_role text;
  v_device_known boolean := false;
  v_is_new_device boolean := false;
  v_should_alert boolean := false;
  v_new_event_id uuid;
begin
  v_caller_id := public.auth_user_id();
  v_caller_role := public.auth_user_role();

  if v_caller_id is null then
    raise exception 'GATE:gate.auth.unauthenticated|Authentication required to log sign-in event.' using errcode = '42501';
  end if;

  if p_kind not in ('sign-in', 'failed', 'pin_switch', 'new_device') then
    raise exception 'GATE:gate.audit.invalid_kind|Invalid sign-in event kind.' using errcode = '22023';
  end if;

  -- Allow write through trigger for this transaction
  perform set_config('app.allow_sign_in_events_write', 'true', true);

  -- New device evaluation for Owner and Admin (B23)
  if v_caller_role in ('Owner', 'Admin') and p_kind = 'sign-in' then
    select exists (
      select 1
      from public.sign_in_events
      where user_id = v_caller_id
        and device_hash = p_device_hash
        and kind in ('sign-in', 'new_device')
    ) into v_device_known;

    if not v_device_known then
      v_is_new_device := true;
      v_should_alert := true;
    end if;
  end if;

  -- Insert primary event row
  insert into public.sign_in_events (user_id, device_hash, user_agent, ip_address, kind, metadata)
  values (v_caller_id, p_device_hash, p_user_agent, p_ip_address, p_kind, coalesce(p_metadata, '{}'::jsonb))
  returning id into v_new_event_id;

  -- If this is a newly observed device for Owner or Admin, record the dedicated new_device event
  if v_is_new_device then
    insert into public.sign_in_events (user_id, device_hash, user_agent, ip_address, kind, metadata)
    values (
      v_caller_id,
      p_device_hash,
      p_user_agent,
      p_ip_address,
      'new_device',
      jsonb_build_object(
        'triggered_by_event_id', v_new_event_id,
        'alert_dispatched', true,
        'role', v_caller_role
      )
    );
  end if;

  return jsonb_build_object(
    'success', true,
    'event_id', v_new_event_id,
    'is_new_device', v_is_new_device,
    'should_alert', v_should_alert,
    'user_role', v_caller_role
  );
end;
$function$;

create or replace function public.record_sign_in_event(p_device_hash text, p_user_agent text, p_ip_address text)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.record_sign_in_event(p_device_hash, p_user_agent, p_ip_address, 'sign-in'::text, '{}'::jsonb);
$function$;
revoke all on function public.record_sign_in_event(text, text, text, text, jsonb) from public, anon;
grant execute on function public.record_sign_in_event(text, text, text, text, jsonb) to authenticated;
revoke all on function public.record_sign_in_event(text, text, text) from public, anon;
grant execute on function public.record_sign_in_event(text, text, text) to authenticated;

-- 10. Staging: leftovers of drafts that were never merged.
drop function if exists public.request_payment_refund(uuid, text, bigint);
drop function if exists public.complete_payment_refund(uuid, text);
drop policy if exists staff_mfa_factors_modify on public.staff_mfa_factors;
drop policy if exists staff_view_own_sign_ins on public.sign_in_events;
drop policy if exists staff_manage_product_families on public.product_families;
drop policy if exists public_view_product_families on public.product_families;
do $$
begin
  if to_regclass('public.online_booking_away_mode') is not null then
    execute 'revoke all on public.online_booking_away_mode from public, anon, authenticated';
  end if;
end $$;

-- 11. Never attached to a trigger (0115), and missing on live.
drop function if exists public.write_reservations_on_stage_transition();

do $$
declare v_bad text;
begin
  select string_agg(f, ', ') into v_bad from (
    select p.proname || ' has ' || count(*) || ' versions' f from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname in ('record_online_payment_refund', 'record_sign_in_event')
     group by p.proname having count(*) <> case p.proname when 'record_sign_in_event' then 2 else 1 end
    union all
    select 'policy ' || policyname from pg_policies where schemaname = 'public'
       and policyname in ('external_holds_staff_insert', 'external_holds_staff_update', 'staff_mfa_factors_modify')
    union all
    select 'stock_adjustments can be written from the app'
     where has_table_privilege('authenticated', 'public.stock_adjustments', 'INSERT')
        or has_table_privilege('authenticated', 'public.stock_adjustments', 'UPDATE')
        or has_table_privilege('anon', 'public.stock_adjustments', 'SELECT')
  ) x;
  if v_bad is not null then
    raise exception '0358 POST-CONDITION FAILED: %', v_bad;
  end if;
end $$;

commit;

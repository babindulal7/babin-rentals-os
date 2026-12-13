-- 0275_null_safe_staff_role_guards.sql
--
-- Backend audit 2026-12-10, follow-up to 0274. These eight SECURITY DEFINER
-- functions read the caller's role straight from public.users:
--     v_role text := (select primary_role from public.users where id = auth.uid() ...)
-- A signed-in caller with no active users row (a portal client, a deactivated
-- staff member) gets v_role = NULL. `NULL not in (...)` is NULL, so
--     if v_actor is null or v_role not in (...) then raise ...
-- evaluates to NULL and the raise never runs: the role check AND the branch
-- check after it are both skipped. Proven in PGlite: a non-staff caller passed
-- the guard of revoke_calendar_feed_token and set_client_map_pin.
--
-- Fix: every `v_role not in (` becomes `coalesce(v_role, '') not in (`. Nothing
-- else in these bodies changes; they are the current definitions from the chain,
-- emitted with pg_get_functiondef. Staff behaviour is identical.
--
-- Functions that use auth_user_role() are not affected: it resolves an unknown
-- caller to 'Client', never NULL.
--
-- RULING 2026-12-10: role guards are NULL-safe; a caller with no staff row is refused (B-1).
-- Revert = re-run the previous definitions (0187/0190/0206/0209/0235 era) of these eight functions.
-- Guarded by scripts/check-null-role-guards.mjs (part of check:security).
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).

-- create_calendar_feed_token: 1 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.create_calendar_feed_token()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    v_actor uuid := auth.uid();
    v_role text := (
        select u.primary_role::text from public.users u
        where u.id = auth.uid() and u.is_active
    );
    v_raw_token text;
    v_token_hash text;
    v_token_id uuid;
begin
    -- Any authenticated staff can create their own feed token
    if v_actor is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Driver', 'Accounts') then
        raise exception 'Only staff can create calendar feed tokens' using errcode = '42501';
    end if;

    -- Generate raw token (128-bit)
    v_raw_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 32);
    v_token_hash := md5(v_raw_token) || md5(v_raw_token || 'salt'); -- 64 hex chars

    -- Upsert: one token per user
    insert into public.calendar_feed_tokens (user_id, token_hash)
    values (v_actor, v_token_hash)
    on conflict (user_id) do update set
        token_hash = excluded.token_hash,
        revoked_at = null,
        created_at = now()
    returning id into v_token_id;

    -- Audit
    insert into public.audit_events (
        client_uuid, event_class, category, module, action, severity, status,
        table_name, record_id, actor_id, actor_role, branch_id, new_values
    ) values (
        gen_random_uuid(),
        'status change',
        'Operations',
        'Calendar',
        'Create',
        'Informational',
        'Success',
        'calendar_feed_tokens',
        v_token_id,
        v_actor,
        v_role::system_role,
        (select branch_id from public.users where id = v_actor),
        jsonb_build_object('action', 'create_calendar_feed_token')
    );

    -- Return RAW token ONLY on creation (never again)
    return v_raw_token;
end;
$function$;

-- create_rider_link: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.create_rider_link(p_client_uuid uuid, p_job_id uuid, p_rider_name text, p_rider_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_job public.delivery_jobs%rowtype;
  v_link_id uuid;
  v_raw_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_already_issued boolean := false;
begin
  -- Authorization: same as before
  if v_actor is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Unauthorized to create rider links' using errcode = '42501';
  end if;

  select * into v_job from public.delivery_jobs where id = p_job_id;
  if not found then
    raise exception 'Delivery job not found';
  end if;

  if coalesce(v_role, '') not in ('Owner', 'Admin') and not exists (
    select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
  ) then
    raise exception 'Branch access denied' using errcode = '42501';
  end if;

  if v_job.status in ('Delivered', 'Failed') then
    raise exception 'Cannot create a rider link for a finished delivery job';
  end if;

  -- Validate inputs
  if length(btrim(coalesce(p_rider_name, ''))) < 2 then
    raise exception 'Rider name is required (minimum 2 characters)';
  end if;
  if length(btrim(coalesce(p_rider_phone, ''))) < 7 then
    raise exception 'Rider phone is required (minimum 7 characters)';
  end if;

  -- Idempotency: check if client_uuid already has a link for this job
  select id into v_link_id
  from public.delivery_job_links
  where client_uuid = p_client_uuid and job_id = p_job_id;

  if v_link_id is not null then
    v_already_issued := true;
    v_expires_at := (select expires_at from public.delivery_job_links where id = v_link_id);
    return jsonb_build_object(
      'link_id', v_link_id,
      'raw_token', null,
      'already_issued', true
    );
  end if;

  -- Server-side token minting (128-bit raw token)
  -- Use extensions schema for pgcrypto functions (search_path = public, pg_temp)
  v_raw_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_token_hash := encode(extensions.digest(convert_to(v_raw_token, 'UTF8'), 'sha256'), 'hex');
  v_expires_at := now() + interval '24 hours';

  insert into public.delivery_job_links (
    job_id, token_hash, rider_name, rider_phone, client_uuid, created_by, expires_at
  ) values (
    p_job_id, v_token_hash, btrim(p_rider_name), btrim(p_rider_phone),
    p_client_uuid, v_actor, v_expires_at
  ) returning id into v_link_id;

  -- Audit creation
  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(),
    'status change',
    'Rentals',
    'Operations',
    'Create',
    'Informational',
    'Success',
    'delivery_job_links',
    v_link_id,
    v_actor,
    v_role::system_role,
    v_job.branch_id,
    jsonb_build_object(
      'job_id', p_job_id,
      'rider_name', btrim(p_rider_name),
      'rider_phone', btrim(p_rider_phone)
    )
  );

  -- Return raw token ONLY on first issuance (never stored)
  return jsonb_build_object(
    'link_id', v_link_id,
    'raw_token', v_raw_token,
    'already_issued', false
  );
end;
$function$;

-- delivery_assign_driver: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.delivery_assign_driver(p_job_id uuid, p_driver_id uuid DEFAULT NULL::uuid, p_request_key uuid DEFAULT NULL::uuid, p_vehicle text DEFAULT NULL::text, p_rider_name text DEFAULT NULL::text, p_rider_phone text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_job public.delivery_jobs%rowtype;
  v_receipt public.delivery_job_events%rowtype;
begin
  if v_actor is null or coalesce(v_role, '') not in ('Owner','Admin','Manager','Coordinator')
     or not exists (select 1 from public.users u where u.id = v_actor and u.is_active)
     or p_job_id is null or p_request_key is null then
    raise exception 'Driver assignment not authorized' using errcode = '42501';
  end if;

  if p_driver_id is null and nullif(btrim(coalesce(p_rider_name, '')), '') is null then
    raise exception 'Either a staff driver or an external rider name is required for assignment';
  end if;

  select * into v_job from public.delivery_jobs where id = p_job_id for update;
  if not found then raise exception 'Delivery job not found'; end if;

  if coalesce(v_role, '') not in ('Owner','Admin') and not exists (
    select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
  ) then raise exception 'Branch access denied' using errcode = '42501'; end if;

  select * into v_receipt from public.delivery_job_events where request_key = p_request_key;
  if found then
    if v_receipt.job_id = p_job_id and v_receipt.actor_id = v_actor
       and v_receipt.event_kind = 'Assigned' then
      return p_job_id;
    end if;
    raise exception 'Assignment key belongs to a different request';
  end if;

  if not exists (select 1 from public.bookings b where b.id = v_job.booking_id and b.cancelled_at is null) then
    raise exception 'Cancelled booking cannot receive a driver assignment';
  end if;

  if v_job.status not in ('Scheduled','Ready') then
    raise exception 'Driver cannot be reassigned during or after dispatch';
  end if;

  if p_driver_id is not null and not exists (
    select 1 from public.users u
    where u.id = p_driver_id and u.primary_role = 'Driver'
      and u.is_active and u.branch_id = v_job.branch_id
  ) then
    raise exception 'The driver is not active in this branch';
  end if;

  update public.delivery_jobs
     set assigned_driver_id = p_driver_id,
         rider_name = coalesce(nullif(btrim(p_rider_name), ''), rider_name),
         rider_phone = coalesce(nullif(btrim(p_rider_phone), ''), rider_phone),
         vehicle = coalesce(nullif(btrim(p_vehicle), ''), vehicle),
         version = version + 1,
         updated_at = now(),
         updated_by = v_actor
   where id = p_job_id;

  insert into public.delivery_job_events (
    request_key, job_id, event_kind, previous_status, next_status, actor_id, metadata
  ) values (
    p_request_key, p_job_id, 'Assigned', v_job.status, v_job.status, v_actor,
    jsonb_strip_nulls(jsonb_build_object(
      'driver_id', p_driver_id,
      'rider_name', nullif(btrim(p_rider_name), ''),
      'vehicle', nullif(btrim(p_vehicle), '')
    ))
  );

  return p_job_id;
end;
$function$;

-- delivery_create_job: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.delivery_create_job(p_booking_id uuid, p_leg text, p_scheduled_at timestamp with time zone, p_key uuid, p_vehicle text DEFAULT NULL::text, p_rider_name text DEFAULT NULL::text, p_rider_phone text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_booking public.bookings%rowtype;
  v_job public.delivery_jobs%rowtype;
begin
  if v_actor is null or coalesce(v_role, '') not in ('Owner','Admin','Manager','Coordinator')
     or not exists (select 1 from public.users u where u.id = v_actor and u.is_active)
     or p_key is null or p_leg not in ('Outbound','Return') or p_scheduled_at is null then
    raise exception 'Delivery creation is not authorized or required fields are missing' using errcode = '42501';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for share;
  if not found or v_booking.cancelled_at is not null or v_booking.stage = 'Quote'
     or (p_leg = 'Outbound' and v_booking.delivery_type = 'Client Pickup') then
    raise exception 'No active booked delivery is eligible for this leg';
  end if;

  if coalesce(v_role, '') not in ('Owner','Admin') and not exists (
    select 1 from public.users u
    where u.id = v_actor and u.branch_id = v_booking.branch_id
  ) then
    raise exception 'Delivery branch access denied' using errcode = '42501';
  end if;

  select * into v_job from public.delivery_jobs where client_uuid = p_key;
  if found then
    if v_job.booking_id = p_booking_id and v_job.leg = p_leg
       and v_job.scheduled_at = p_scheduled_at and v_job.created_by = v_actor then
      return v_job.id;
    end if;
    raise exception 'Delivery creation key was already used for different data';
  end if;

  insert into public.delivery_jobs (
    client_uuid, booking_id, branch_id, leg, scheduled_at,
    vehicle, rider_name, rider_phone,
    created_by, updated_by
  ) values (
    p_key, p_booking_id, v_booking.branch_id, p_leg, p_scheduled_at,
    nullif(btrim(p_vehicle), ''), nullif(btrim(p_rider_name), ''), nullif(btrim(p_rider_phone), ''),
    v_actor, v_actor
  ) returning * into v_job;

  insert into public.delivery_job_events (
    request_key, job_id, event_kind, next_status, actor_id, metadata
  ) values (
    p_key, v_job.id, 'Created', 'Scheduled', v_actor,
    jsonb_strip_nulls(jsonb_build_object(
      'vehicle', nullif(btrim(p_vehicle), ''),
      'rider_name', nullif(btrim(p_rider_name), '')
    ))
  );

  return v_job.id;
end;
$function$;

-- revoke_calendar_feed_token: 1 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.revoke_calendar_feed_token(p_user_id uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
    v_actor uuid := auth.uid();
    v_role text := (
        select u.primary_role::text from public.users u
        where u.id = auth.uid() and u.is_active
    );
    v_target_user uuid := coalesce(p_user_id, v_actor);
    v_updated boolean;
begin
    -- Self-revoke: any staff can revoke their own
    -- Owner/Admin: can revoke anyone's
    if v_target_user <> v_actor then
        if coalesce(v_role, '') not in ('Owner', 'Admin') then
            raise exception 'Only Owner/Admin can revoke another user token' using errcode = '42501';
        end if;
    end if;

    update public.calendar_feed_tokens
    set revoked_at = now()
    where user_id = v_target_user
      and revoked_at is null;

    get diagnostics v_updated = row_count;

    if v_updated then
        insert into public.audit_events (
            client_uuid, event_class, category, module, action, severity, status,
            table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values
        ) values (
            gen_random_uuid(),
            'status change',
            'Operations',
            'Calendar',
            'Update',
            'Informational',
            'Success',
            'calendar_feed_tokens',
            (select id from public.calendar_feed_tokens where user_id = v_target_user),
            v_actor,
            v_role::system_role,
            (select branch_id from public.users where id = v_actor),
            jsonb_build_object('revoked', false),
            jsonb_build_object('revoked', true)
        );
    end if;

    return v_updated;
end;
$function$;

-- revoke_rider_link: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.revoke_rider_link(p_link_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_link public.delivery_job_links%rowtype;
  v_job public.delivery_jobs%rowtype;
begin
  if v_actor is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Unauthorized to revoke rider links' using errcode = '42501';
  end if;

  select * into v_link from public.delivery_job_links where id = p_link_id;
  if not found then
    raise exception 'Rider link not found';
  end if;

  select * into v_job from public.delivery_jobs where id = v_link.job_id;
  if coalesce(v_role, '') not in ('Owner', 'Admin') and not exists (
    select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
  ) then
    raise exception 'Branch access denied' using errcode = '42501';
  end if;

  update public.delivery_job_links
     set revoked_at = now(), revoked_by = v_actor
   where id = p_link_id;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values
  ) values (
    gen_random_uuid(),
    'status change',
    'Rentals',
    'Operations',
    'Update',
    'Informational',
    'Success',
    'delivery_job_links',
    p_link_id,
    v_actor,
    v_role::system_role,
    v_job.branch_id,
    jsonb_build_object('revoked', false),
    jsonb_build_object('revoked', true, 'job_id', v_link.job_id, 'rider_name', v_link.rider_name)
  );

  return true;
end;
$function$;

-- set_client_map_pin: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.set_client_map_pin(p_client_id uuid, p_lat double precision, p_lng double precision)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text;
  v_branch_id uuid;
  v_updated boolean;
begin
  select u.primary_role::text, u.branch_id
    into v_role, v_branch_id
    from public.users u
    where u.id = v_actor and u.is_active;

  if v_actor is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Unauthorized to set client map pin' using errcode = '42501';
  end if;

  if p_client_id is null or p_lat is null or p_lng is null
     or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid client or latitude/longitude' using errcode = '22023';
  end if;

  -- A client is not intrinsically branch-owned. For branch-scoped staff, only
  -- edit a client with a real delivery job in the actor's branch. This matches
  -- the route workspace's map-pin workflow without exposing unrelated clients.
  if coalesce(v_role, '') not in ('Owner', 'Admin') and not exists (
    select 1
      from public.delivery_jobs dj
      join public.bookings b on b.id = dj.booking_id
      where b.client_id = p_client_id
        and b.branch_id = v_branch_id
        and dj.branch_id = v_branch_id
  ) then
    raise exception 'Client map pin is outside your delivery branch' using errcode = '42501';
  end if;

  update public.clients
     set map_pin_lat = p_lat,
         map_pin_lng = p_lng,
         updated_at = now()
   where id = p_client_id;
  get diagnostics v_updated = row_count;
  return v_updated;
end;
$function$;

-- set_delivery_route_position: 2 guard(s) made NULL-safe
CREATE OR REPLACE FUNCTION public.set_delivery_route_position(p_job_id uuid, p_route_position integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := (
    select u.primary_role::text from public.users u
    where u.id = auth.uid() and u.is_active
  );
  v_job public.delivery_jobs%rowtype;
  v_updated boolean;
begin
  -- Authorization: Owner, Admin, Manager, Coordinator, Warehouse
  if v_actor is null or coalesce(v_role, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse') then
    raise exception 'Unauthorized to set route position' using errcode = '42501';
  end if;

  select * into v_job from public.delivery_jobs where id = p_job_id;
  if not found then
    raise exception 'Delivery job not found';
  end if;

  -- Branch check for non-Owner/Admin
  if coalesce(v_role, '') not in ('Owner', 'Admin') and not exists (
    select 1 from public.users u where u.id = v_actor and u.branch_id = v_job.branch_id
  ) then
    raise exception 'Branch access denied' using errcode = '42501';
  end if;

  update public.delivery_jobs
  set route_position = p_route_position,
      updated_at = now(),
      updated_by = v_actor
  where id = p_job_id;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$function$;

do $verify$
declare
  v_fn text;
  v_src text;
begin
  foreach v_fn in array array['create_calendar_feed_token','create_rider_link','delivery_assign_driver',
    'delivery_create_job','revoke_calendar_feed_token','revoke_rider_link','set_client_map_pin',
    'set_delivery_route_position'] loop
    select prosrc into v_src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if v_src ~* '(^|[^(])v_role\s+not\s+in\s*\(' then
      raise exception '0275 verify: % still has a NULL-unsafe role guard', v_fn;
    end if;
  end loop;
end
$verify$;

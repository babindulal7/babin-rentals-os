-- 0277 PRODUCTION APPLY TEXT (NOT applied; needs Babin's N-5 approval). Mirrors supabase/migrations/0277 for the five captured functions.
-- Differences from the captured production bodies, made after Codex review of PR #597 (11 Dec 2026): get_unreconciled_online_payments adds
-- the auth_can_view_money() AAL2 gate; log_sign_in_event delegates to record_sign_in_event (production's body writes columns that do not exist on live).
-- The 5-arg record_online_payment_refund is excluded (O-33). Its revoke/grant lines below are kept from the earlier draft and must be reviewed before any apply.
-- and grants set to the production ACL. NOT applied to production; applying it needs Babin's N-5 approval.
-- Deliberately NOT captured here: public.validate_mfa_provider_proof(text, text). Its live body returns valid=true for any 6-character code
-- to any signed-in user, and nothing in the repo or app calls it. It needs a separate decision (see O-34 in docs/OPEN_DECISIONS.md).
-- RULING 2026-12-10: O-31 keep-and-capture (Babin). Revert = drop the six functions from the repo only; production unaffected.

create or replace function public.auth_is_aal2()
 returns boolean
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(
    nullif(current_setting('request.jwt.claim.aal', true), '') = 'aal2',
    false
  );
$function$;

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

create or replace function public.get_unreconciled_online_payments(p_days_threshold integer default 3)
 returns table(intent_id uuid, client_uuid text, booking_id uuid, booking_request_id uuid, client_id uuid, provider text, amount_paisa bigint, amount_rupees numeric, status text, paid_at timestamp with time zone, days_unreconciled integer, provider_ref text)
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_role system_role;
begin
  v_role := public.auth_user_role();
  if not public.auth_can_view_money() or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'get_unreconciled_online_payments: permission denied for role %', v_role
      using errcode = '42501';
  end if;

  return query
  select
    pi.id as intent_id,
    pi.client_uuid,
    pi.booking_id,
    pi.booking_request_id,
    pi.client_id,
    pi.provider,
    pi.amount_paisa,
    round((pi.amount_paisa::numeric / 100.0), 2) as amount_rupees,
    pi.status,
    pi.paid_at,
    extract(day from (now() - pi.paid_at))::integer as days_unreconciled,
    pi.provider_ref
  from public.payment_intents pi
  where pi.status = 'paid'
    and pi.paid_at <= (now() - (p_days_threshold || ' days')::interval)
  order by pi.paid_at asc;
end;
$function$;

create or replace function public.log_sign_in_event(p_payload jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_device_hash text;
begin
  -- Delegates to the authorised writer (0268). Direct inserts into sign_in_events are refused by trigger.
  v_device_hash := nullif(trim(p_payload ->> 'device_fingerprint'), '');
  if v_device_hash is null then
    raise exception 'log_sign_in_event: device_fingerprint is required' using errcode = '22023';
  end if;

  return public.record_sign_in_event(
    v_device_hash,
    p_payload ->> 'user_agent',
    p_payload ->> 'ip',
    'sign-in',
    jsonb_strip_nulls(jsonb_build_object(
      'device_type', p_payload ->> 'device_type',
      'os', p_payload ->> 'os',
      'browser', p_payload ->> 'browser',
      'city', p_payload ->> 'city',
      'country', p_payload ->> 'country'
    ))
  );
end;
$function$;

-- record_online_payment_refund (5-arg) NOT applied to production: production keeps its DEFAULT NULL (CREATE OR REPLACE cannot remove a default). See O-33.

create or replace function public.resolve_approval_target_role(p_request_type text, p_requested_by uuid)
 returns text
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_requester_role text;
begin
  select primary_role::text into v_requester_role
  from public.users
  where id = p_requested_by and is_active = true;

  -- If requester is already a Manager or Admin, approval routes to Owner
  if v_requester_role in ('Manager', 'Admin') then
    return 'Owner';
  end if;

  -- Default operational approvals route to Manager
  return 'Manager';
end;
$function$;

-- DEVIATION FROM PRODUCTION (decide, O-33): production's 5-argument record_online_payment_refund has DEFAULT NULL on p_credit_notes,
-- and its 4-argument overload has defaults too, so a 4-argument call is ambiguous (PGlite: 'is not unique'). The DEFAULT is removed here so the
-- lifecycle test can run. Body is otherwise identical to production (checked by hash before this edit).
-- Grants: authenticated may execute. anon may not. auth_is_aal2 is the one place production differs: anon holds EXECUTE on it there,
-- which the function-leak gate refuses. This migration revokes it, so the repo and production will differ on that one grant until applied (N-5).
revoke all on function public.auth_is_aal2() from public, anon;
grant execute on function public.auth_is_aal2() to authenticated;
revoke all on function public.get_product_availability_with_holds(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.get_unreconciled_online_payments(integer) from public, anon;
revoke all on function public.log_sign_in_event(jsonb) from public, anon;
revoke all on function public.record_online_payment_refund(uuid, text, text, text, text) from public, anon;
revoke all on function public.resolve_approval_target_role(text, uuid) from public, anon;
grant execute on function public.get_product_availability_with_holds(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.get_unreconciled_online_payments(integer) to authenticated;
grant execute on function public.log_sign_in_event(jsonb) to authenticated;
grant execute on function public.record_online_payment_refund(uuid, text, text, text, text) to authenticated;
grant execute on function public.resolve_approval_target_role(text, uuid) to authenticated;

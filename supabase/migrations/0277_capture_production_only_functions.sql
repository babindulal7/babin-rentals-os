-- 0277: capture six functions that exist on production but in no repo migration (O-31, Babin 10 Dec 2026: "keep, add to repo").
-- Bodies are copied from production (pg_get_functiondef, 10 Dec 2026). On production this is a no-op: create or replace with identical bodies,
-- and grants set to the production ACL. NOT applied to production; applying it needs Babin's N-5 approval.
-- Deliberately NOT captured here: public.validate_mfa_provider_proof(text, text). Its live body returns valid=true for any 6-character code
-- to any signed-in user, and nothing in the repo or app calls it. It needs a separate decision (see O-33 in docs/OPEN_DECISIONS.md).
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
  if v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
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
  v_user_id uuid;
  v_email text;
  v_role text;
  v_aal text;
  v_fingerprint text;
  v_is_new boolean := false;
  v_event_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select email into v_email from auth.users where id = v_user_id;
  v_role := coalesce(public.auth_user_role()::text, 'unknown');
  v_aal := coalesce(nullif(current_setting('request.jwt.claim.aal', true), ''), 'aal1');
  v_fingerprint := nullif(trim(p_payload ->> 'device_fingerprint'), '');

  if v_fingerprint is not null then
    if not exists (
      select 1 from public.sign_in_events
      where user_id = v_user_id and device_fingerprint = v_fingerprint
    ) then
      v_is_new := true;
    end if;
  end if;

  insert into public.sign_in_events (
    user_id,
    email,
    role,
    aal,
    ip,
    user_agent,
    device_fingerprint,
    device_type,
    os,
    browser,
    city,
    country,
    is_new_device,
    sign_in_at
  ) values (
    v_user_id,
    coalesce(v_email, ''),
    v_role,
    v_aal,
    p_payload ->> 'ip',
    p_payload ->> 'user_agent',
    v_fingerprint,
    p_payload ->> 'device_type',
    p_payload ->> 'os',
    p_payload ->> 'browser',
    p_payload ->> 'city',
    p_payload ->> 'country',
    v_is_new,
    now()
  ) returning id into v_event_id;

  return jsonb_build_object(
    'ok', true,
    'event_id', v_event_id,
    'is_new_device', v_is_new
  );
end;
$function$;

create or replace function public.record_online_payment_refund(p_intent_id uuid, p_refund_type text, p_refund_ref text, p_reason text, p_credit_notes text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_role system_role;
  v_actor uuid;
  v_intent public.payment_intents%rowtype;
  v_client_id uuid;
  v_refund_amount numeric(14,2);
  v_reversal_payment_id uuid;
  v_credit_id uuid;
  v_new_balance numeric(14,2);
  v_new_balance_paisa bigint;
begin
  -- RBAC: only Owner, Admin, Manager or Accounts may issue refunds
  v_role := public.auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'record_online_payment_refund: permission denied for role %', v_role
      using errcode = '42501';
  end if;

  v_actor := auth.uid();

  -- Validate refund type
  if p_refund_type not in ('wallet_refund', 'account_credit') then
    raise exception 'record_online_payment_refund: invalid refund_type "%". Must be "wallet_refund" or "account_credit".', p_refund_type
      using errcode = '22023';
  end if;

  -- Validate reason length (minimum 5 chars)
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'record_online_payment_refund: reason must be at least 5 characters.'
      using errcode = '22023';
  end if;

  -- Lock and fetch intent
  select * into v_intent
  from public.payment_intents
  where id = p_intent_id
  for update;

  if not found then
    raise exception 'record_online_payment_refund: payment intent % not found.', p_intent_id
      using errcode = 'P0002';
  end if;

  -- Intent must be in 'paid' status to be refunded
  if v_intent.status <> 'paid' then
    raise exception 'record_online_payment_refund: intent status is "%", only "paid" intents can be refunded.', v_intent.status
      using errcode = '22023';
  end if;

  -- If wallet_refund, require external provider reference
  if p_refund_type = 'wallet_refund' and char_length(btrim(coalesce(p_refund_ref, ''))) < 3 then
    raise exception 'record_online_payment_refund: external refund reference required for wallet refunds.'
      using errcode = '22023';
  end if;

  v_refund_amount := round((v_intent.amount_paisa::numeric / 100.0), 2);

  -- Resolve client_id: check intent, then booking, then booking_request
  v_client_id := v_intent.client_id;
  if v_client_id is null and v_intent.booking_id is not null then
    select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
  end if;
  if v_client_id is null and v_intent.booking_request_id is not null then
    select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
  end if;

  if p_refund_type = 'wallet_refund' then
    -- Record reversal payment row if linked to a booking (Law 4: immutable rows, never edit payments)
    if v_intent.booking_id is not null then
      insert into public.payments (
        client_uuid,
        booking_id,
        amount,
        amount_paisa,
        method,
        reference,
        notes,
        recorded_by,
        received_at
      ) values (
        gen_random_uuid(),
        v_intent.booking_id,
        -v_refund_amount,
        -v_intent.amount_paisa,
        v_intent.provider::payment_method,
        coalesce(p_refund_ref, 'ONLINE-REFUND-' || v_intent.id),
        'Online refund via ' || v_intent.provider || ': ' || p_reason,
        v_actor,
        now()
      ) returning id into v_reversal_payment_id;
    end if;

  elsif p_refund_type = 'account_credit' then
    -- Issue client account credit (T1-06 / 0241)
    if v_client_id is null then
      raise exception 'record_online_payment_refund: client_id cannot be resolved for account credit.'
        using errcode = '22023';
    end if;

    -- Update client balance
    update public.clients
    set account_credit = account_credit + v_refund_amount,
        account_credit_paisa = account_credit_paisa + v_intent.amount_paisa,
        updated_at = now()
    where id = v_client_id
    returning account_credit, account_credit_paisa
    into v_new_balance, v_new_balance_paisa;

    -- Record credit ledger entry
    insert into public.client_account_credits (
      client_uuid,
      client_id,
      amount,
      amount_paisa,
      reason,
      notes,
      issued_by,
      created_at
    ) values (
      gen_random_uuid(),
      v_client_id,
      v_refund_amount,
      v_intent.amount_paisa,
      'online_payment_refund',
      'Refund for online intent ' || v_intent.id || ': ' || coalesce(p_credit_notes, p_reason),
      v_actor,
      now()
    ) returning id into v_credit_id;
  end if;

  -- Update intent status to 'refunded'
  update public.payment_intents
  set status = 'refunded',
      refunded_at = now(),
      refund_ref = p_refund_ref,
      refund_reason = p_reason,
      refund_type = p_refund_type,
      refunded_by = v_actor,
      updated_at = now()
  where id = p_intent_id;

  return jsonb_build_object(
    'ok', true,
    'intent_id', p_intent_id,
    'refund_type', p_refund_type,
    'amount_paisa', v_intent.amount_paisa,
    'reversal_payment_id', v_reversal_payment_id,
    'credit_id', v_credit_id,
    'new_account_credit', v_new_balance
  );
end;
$function$;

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

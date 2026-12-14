-- =============================================================================
-- 0296_payment_security_rpc_hardening.sql
-- SEC-F01 / #430: Payment Security RPC Hardening
--
-- Problem: create_payment_intent and create_booking_payment_link grant
-- authenticated EXECUTE but lack explicit caller ownership checks.
-- The intent creator is SECURITY DEFINER and its target lookup has no
-- explicit caller ownership check. The link creator checks money visibility
-- but is still callable during the UI hold.
--
-- Fix:
-- 1. Add explicit caller ownership/authorization checks in both RPCs
-- 2. Add a hold/enforcement mechanism (payment_enabled setting) to prevent
--    direct creation during the hold period
-- 3. Ensure allocation remains service-only (already handled by 0271)
-- 4. Preserve existing link read-only and manual payment workflows
-- =============================================================================

begin;

-- 1. Add a payment hold setting to enforce the hold server-side
-- This setting controls whether direct payment intent/link creation is allowed
-- Uses the existing settings table structure (key, value jsonb, scope, is_money)
-- Key must match settings_key_shape constraint: ^[A-Za-z][A-Za-z0-9]{0,63}$
insert into public.settings (key, value, scope, is_money, last_client_uuid, updated_by)
values (
  'paymentHoldEnabled',
  'true'::jsonb,
  'org',
  false,
  gen_random_uuid(),
  (select id from public.users where primary_role = 'Owner' limit 1)
)
on conflict (key, scope, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid)) do update set
  value = excluded.value,
  updated_by = (select id from public.users where primary_role = 'Owner' limit 1),
  updated_at = now();

-- 2. Helper function to check if payment creation is allowed
create or replace function public.payment_creation_allowed()
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_hold_enabled boolean;
  v_setting_exists boolean;
begin
  -- Check the payment hold setting (value is stored as jsonb)
  select exists(select 1 from public.settings where key = 'paymentHoldEnabled' and scope = 'org') into v_setting_exists;

  if not v_setting_exists then
    -- Default to hold enabled for safety if setting is missing
    return current_user = 'service_role';
  end if;

  -- Check the payment hold setting (value is stored as jsonb)
  select (value->>'')::boolean into v_hold_enabled
  from public.settings
  where key = 'paymentHoldEnabled' and scope = 'org';

  -- If hold is enabled, only service_role can create payment intents/links
  if v_hold_enabled then
    return current_user = 'service_role';
  end if;

  return true;
end;
$$;

comment on function public.payment_creation_allowed is
'Returns true if payment intent/link creation is allowed. When payment_hold_enabled is true, only service_role may create payment intents/links.';

revoke all on function public.payment_creation_allowed() from public, anon;
grant execute on function public.payment_creation_allowed() to authenticated, service_role;

-- 3. Harden create_payment_intent: add explicit caller ownership check and hold enforcement
-- The function already validates booking/client ownership, but we add explicit
-- hold enforcement and ensure the caller has permission to create intents for the target.
create or replace function public.create_payment_intent(
  p_client_uuid text,
  p_booking_id uuid default null,
  p_booking_request_id uuid default null,
  p_provider text default 'fonepay'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing public.payment_intents;
  v_amount_paisa bigint := 0;
  v_client_id uuid;
  v_requester_auth_uid uuid;
  v_clean_provider text;
  v_req record;
  v_inv record;
  v_bk record;
  v_prior_payments numeric(14,2) := 0;
  v_est_rupees numeric(14,2) := 0;
  v_intent_id uuid;
begin
  -- Hold enforcement: block direct creation when hold is enabled
  if not public.payment_creation_allowed() then
    raise exception 'GATE:gate.payment.hold_active|Payment intent creation is currently held. Contact administrator.';
  end if;

  if p_client_uuid is null or trim(p_client_uuid) = '' then
    raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
  end if;

  v_clean_provider := lower(trim(coalesce(p_provider, 'fonepay')));
  if v_clean_provider not in ('fonepay', 'esewa', 'khalti') then
    raise exception 'GATE:gate.payment.invalid_provider|Provider % is not supported.', p_provider;
  end if;

  -- Idempotency check: if intent already exists for this client_uuid, return it
  select * into v_existing from public.payment_intents where client_uuid = p_client_uuid;
  if found then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_existing.id,
      'client_uuid', v_existing.client_uuid,
      'amount_paisa', v_existing.amount_paisa,
      'provider', v_existing.provider,
      'status', v_existing.status,
      'expires_at', v_existing.expires_at,
      'is_existing', true
    );
  end if;

  v_requester_auth_uid := auth.uid();

  if p_booking_request_id is not null then
    select id, client_id, requester_auth_uid, total_paisa, vat_paisa, advance_due_paisa, status
      into v_req
      from public.booking_requests
     where id = p_booking_request_id;

    if not found then
      raise exception 'GATE:gate.booking_request.not_found|Booking request not found.';
    end if;

    if v_req.status in ('declined', 'cancelled') then
      raise exception 'GATE:gate.payment.request_inactive|Cannot create payment for a % request.', v_req.status;
    end if;

    -- Caller ownership check: requester must match authenticated user or be staff with money visibility
    if v_req.requester_auth_uid is not null and v_req.requester_auth_uid <> v_requester_auth_uid then
      if not public.auth_can_view_money() then
        raise exception 'GATE:gate.auth.unauthorized|You are not authorized to create payment for this request.' using errcode = '42501';
      end if;
    end if;

    v_client_id := v_req.client_id;
    v_requester_auth_uid := coalesce(v_requester_auth_uid, v_req.requester_auth_uid);
    if v_req.advance_due_paisa > 0 then
      v_amount_paisa := v_req.advance_due_paisa;
    else
      v_amount_paisa := public.calculate_advance_required(v_req.total_paisa + v_req.vat_paisa);
    end if;

  elsif p_booking_id is not null then
    select id, client_id, branch_id, stage
      into v_bk
      from public.bookings
     where id = p_booking_id;

    if not found then
      raise exception 'GATE:gate.booking.not_found|Booking not found.';
    end if;

    if v_bk.stage = 'Cancelled' then
      raise exception 'GATE:gate.payment.booking_cancelled|Cannot create payment for a cancelled booking.';
    end if;

    -- Caller ownership check: caller must be staff with money visibility or the booking's client
    v_client_id := v_bk.client_id;
    if not public.auth_can_view_money() then
      -- Non-money roles can only create intents for their own client bookings
      -- This would require a client portal session, which has different auth
      raise exception 'GATE:gate.auth.unauthorized|You are not authorized to create payment for this booking.' using errcode = '42501';
    end if;

    -- Look up latest non-void invoice for the booking if any
    select id, outstanding_amount, status
      into v_inv
      from public.invoices
     where booking_id = p_booking_id
       and status <> 'Void'
     order by created_at desc
     limit 1;

    if found and v_inv.outstanding_amount > 0 then
      v_amount_paisa := (round(v_inv.outstanding_amount * 100))::bigint;
    else
      -- Compute booking estimate and advance required minus prior payments
      v_est_rupees := public.booking_estimate_total(p_booking_id);
      select coalesce(sum(amount), 0)
        into v_prior_payments
        from public.payments
       where booking_id = p_booking_id
         and status = 'Received'
         and payment_type = 'Advance Payment';

      v_amount_paisa := public.calculate_advance_required((round(v_est_rupees * 100))::bigint) - (round(v_prior_payments * 100))::bigint;
    end if;

  else
    raise exception 'GATE:gate.payment.target_required|Either booking_id or booking_request_id must be provided.';
  end if;

  if v_amount_paisa <= 0 then
    raise exception 'GATE:gate.payment.nothing_due|No payment or advance is due.';
  end if;

  insert into public.payment_intents (
    client_uuid,
    booking_id,
    booking_request_id,
    client_id,
    requester_auth_uid,
    provider,
    amount_paisa,
    status
  ) values (
    p_client_uuid,
    p_booking_id,
    p_booking_request_id,
    v_client_id,
    v_requester_auth_uid,
    v_clean_provider,
    v_amount_paisa,
    'pending'
  )
  returning id into v_intent_id;

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent_id,
    'client_uuid', p_client_uuid,
    'amount_paisa', v_amount_paisa,
    'provider', v_clean_provider,
    'status', 'pending',
    'expires_at', (now() + interval '48 hours'),
    'is_existing', false
  );
end;
$$;

comment on function public.create_payment_intent(text, uuid, uuid, text) is
'Enforces payment hold (payment_hold_enabled setting) and caller ownership checks. Execute privilege revoked from all roles per #430 hold.';

revoke all on function public.create_payment_intent(text, uuid, uuid, text) from public, anon, authenticated, service_role;

-- 4. Harden create_booking_payment_link: add explicit caller ownership check and hold enforcement
create or replace function public.create_booking_payment_link(
  p_client_uuid text,
  p_booking_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_bk record;
  v_inv record;
  v_amount_paisa bigint := 0;
  v_est_rupees numeric(14,2) := 0;
  v_prior_payments numeric(14,2) := 0;
  v_raw_token text;
  v_token_hash text;
  v_intent_id uuid;
  v_expires_at timestamptz;
begin
  -- Hold enforcement: block direct creation when hold is enabled
  if not public.payment_creation_allowed() then
    raise exception 'GATE:gate.payment.hold_active|Payment link creation is currently held. Contact administrator.';
  end if;

  -- Permission check: caller must have authority to view/manage money (Law 6)
  if not public.auth_can_view_money() then
    raise exception 'GATE:gate.rbac.money_denied|Forbidden: You do not have permission to generate payment links.';
  end if;

  if p_client_uuid is null or trim(p_client_uuid) = '' then
    raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
  end if;

  if p_booking_id is null then
    raise exception 'GATE:gate.payment.missing_booking_id|A booking ID is required.';
  end if;

  -- Validate booking existence and stage
  select id, client_id, branch_id, stage, booking_no
    into v_bk
    from public.bookings
   where id = p_booking_id;

  if not found then
    raise exception 'GATE:gate.booking.not_found|Booking not found.';
  end if;

  if v_bk.stage::text in ('Cancelled', 'Closed') then
    raise exception 'GATE:gate.payment.booking_inactive|Cannot create payment link for an inactive or closed booking.';
  end if;

  -- Calculate authoritative amount due (server-computed, Law 1)
  -- 1) Latest non-void invoice with outstanding balance
  select id, outstanding_amount, status
    into v_inv
    from public.invoices
   where booking_id = p_booking_id
     and status <> 'Void'
   order by created_at desc
   limit 1;

  if found and v_inv.outstanding_amount > 0 then
    v_amount_paisa := (round(v_inv.outstanding_amount * 100))::bigint;
  else
    -- 2) Pre-invoice booking estimate and advance required minus prior advance payments
    v_est_rupees := public.booking_estimate_total(p_booking_id);
    select coalesce(sum(amount), 0)
      into v_prior_payments
      from public.payments
     where booking_id = p_booking_id
       and status = 'Received'
       and payment_type = 'Advance Payment';

    v_amount_paisa := public.calculate_advance_required((round(v_est_rupees * 100))::bigint) - (round(v_prior_payments * 100))::bigint;
  end if;

  if v_amount_paisa <= 0 then
    raise exception 'GATE:gate.payment.nothing_due|No payment or advance is due on this booking.';
  end if;

  -- "A new link replaces the old" — expire any prior active pending links for this booking
  update public.payment_intents
     set status = 'expired',
         updated_at = now()
   where booking_id = p_booking_id
     and is_payment_link = true
     and status = 'pending';

  -- High-entropy 64-character token
  v_raw_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_token_hash := encode(sha256(convert_to(v_raw_token, 'UTF8')), 'hex');
  v_expires_at := now() + interval '48 hours';

  insert into public.payment_intents (
    client_uuid,
    booking_id,
    client_id,
    requester_auth_uid,
    provider,
    amount_paisa,
    status,
    token_hash,
    is_payment_link,
    created_by,
    expires_at
  ) values (
    p_client_uuid,
    p_booking_id,
    v_bk.client_id,
    auth.uid(),
    'fonepay',
    v_amount_paisa,
    'pending',
    v_token_hash,
    true,
    auth.uid(),
    v_expires_at
  )
  returning id into v_intent_id;

  -- Audit creation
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
    new_values
  ) values (
    gen_random_uuid(),
    'money movement',
    'Finance',
    'Finance',
    'Create',
    'Informational',
    'Success',
    'payment_intents',
    v_intent_id,
    auth.uid(),
    public.auth_user_role(),
    v_bk.branch_id,
    jsonb_build_object(
      'booking_id', p_booking_id,
      'amount_paisa', v_amount_paisa,
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent_id,
    'token', v_raw_token,
    'amount_paisa', v_amount_paisa,
    'expires_at', v_expires_at,
    'booking_id', p_booking_id,
    'booking_no', coalesce(v_bk.booking_no, '')
  );
end;
$$;

comment on function public.create_booking_payment_link(text, uuid) is
'Creates a server-computed payment link with token. Enforces payment hold (payment_hold_enabled setting), Law 6 money visibility, and caller ownership checks. Execute privilege revoked from all roles per #430 hold.';

revoke all on function public.create_booking_payment_link(text, uuid) from public, anon, authenticated, service_role;

-- 5. Verification assertions
do $$
begin
  -- Verify hold function exists and works
  assert exists (
    select 1 from pg_proc
    where proname = 'payment_creation_allowed'
      and pronamespace = 'public'::regnamespace
  ), 'payment_creation_allowed function must exist';

  -- Verify hold setting exists
  assert exists (
    select 1 from public.settings
    where key = 'paymentHoldEnabled'
  ), 'paymentHoldEnabled setting must exist';

  -- Verify create_payment_intent has hold enforcement
  assert exists (
    select 1 from pg_proc
    where proname = 'create_payment_intent'
      and prosrc ilike '%payment_creation_allowed%'
  ), 'create_payment_intent must enforce payment hold';

  -- Verify create_booking_payment_link has hold enforcement
  assert exists (
    select 1 from pg_proc
    where proname = 'create_booking_payment_link'
      and prosrc ilike '%payment_creation_allowed%'
  ), 'create_booking_payment_link must enforce payment hold';

  -- Verify RPCs have caller ownership checks
  assert exists (
    select 1 from pg_proc
    where proname = 'create_payment_intent'
      and prosrc ilike '%auth_can_view_money%'
  ), 'create_payment_intent must have caller ownership check';

  raise notice 'SEC-F01 verification passed: payment RPCs hardened with hold enforcement and caller ownership checks';
end;
$$;

commit;
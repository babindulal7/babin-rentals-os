-- =============================================================================
-- 0298_payment_security_rpc_hardening.sql
-- SEC-F01 / #430: Payment Security RPC Hardening (R-03 repaired)
--
-- Repairs from quarantined phase3-security draft:
--   1. Reads paymentHoldEnabled via (value #>> '{}')::boolean (never value->>''),
--      failing closed to true when missing or non-boolean.
--   2. Detects caller role via request.jwt.claim.role (with current_user fallback)
--      so SECURITY DEFINER functions do not conflate owner 'postgres' with 'service_role'.
--   3. Preserves 0271's REVOKE ALL on create_payment_intent and
--      create_booking_payment_link from public, anon, authenticated, service_role.
--   4. Registers paymentHoldEnabled in 0293/settingsRegistry.
-- =============================================================================

begin;

-- 1. Seed paymentHoldEnabled = false (Off) when an Owner user exists. Owner answer, 19 Dec 2026
--    (R-1219.2): an existing row is kept, so a later choice is not reset when this file runs again.
--    A missing row still fails closed in payment_creation_allowed().
do $$
declare
  v_owner_id uuid;
begin
  select id into v_owner_id from public.users where primary_role = 'Owner' limit 1;
  if v_owner_id is not null then
    insert into public.settings (key, value, scope, is_money, last_client_uuid, updated_by)
    values (
      'paymentHoldEnabled',
      'false'::jsonb,
      'org',
      false,
      gen_random_uuid(),
      v_owner_id
    )
    on conflict (key, scope, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do nothing;
  end if;
end;
$$;

-- 2. Fail-closed helper function with accurate JWT caller-role detection
create or replace function public.payment_creation_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_val jsonb;
  v_hold_enabled boolean := true;
  v_caller_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
begin
  select value into v_val
    from public.settings
   where key = 'paymentHoldEnabled'
     and scope = 'org'
   limit 1;

  if found and jsonb_typeof(v_val) = 'boolean' then
    v_hold_enabled := (v_val #>> '{}')::boolean;
  else
    v_hold_enabled := true;
  end if;

  if v_hold_enabled is distinct from false then
    return v_caller_role = 'service_role';
  end if;

  return true;
end;
$$;

comment on function public.payment_creation_allowed() is
  'Returns true if payment intent/link creation is allowed. When paymentHoldEnabled is true/missing/invalid, only service_role (via JWT claim or direct role) may proceed.';

-- Internal SECURITY DEFINER helper. API roles must not query the hold state directly.
-- The owning SECURITY DEFINER RPCs can still call this helper as the function owner.
revoke all on function public.payment_creation_allowed() from public, anon, authenticated;
grant execute on function public.payment_creation_allowed() to service_role;

-- 3. Harden create_payment_intent: fail-closed hold + caller ownership/money checks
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
  if not public.payment_creation_allowed() then
    raise exception 'GATE:gate.payment.hold_active|Payment intent creation is currently held. Contact administrator.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null or trim(p_client_uuid) = '' then
    raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
  end if;

  v_clean_provider := lower(trim(coalesce(p_provider, 'fonepay')));
  if v_clean_provider not in ('fonepay', 'esewa', 'khalti') then
    raise exception 'GATE:gate.payment.invalid_provider|Provider % is not supported.', p_provider;
  end if;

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

    -- Authorization precedes state disclosure (FINAL-04)
    if not found or ((v_req.requester_auth_uid is null or v_req.requester_auth_uid <> v_requester_auth_uid) and not public.auth_can_view_money()) then
      raise exception 'GATE:gate.auth.unauthorized|You are not authorized to create payment for this request.'
        using errcode = '42501';
    end if;

    if v_req.status in ('declined', 'cancelled') then
      raise exception 'GATE:gate.payment.request_inactive|Cannot create payment for a % request.', v_req.status;
    end if;

    v_client_id := v_req.client_id;
    v_requester_auth_uid := coalesce(v_requester_auth_uid, v_req.requester_auth_uid);
    if v_req.advance_due_paisa > 0 then
      v_amount_paisa := v_req.advance_due_paisa;
    else
      v_amount_paisa := public.calculate_advance_required(v_req.total_paisa + v_req.vat_paisa);
    end if;

  elsif p_booking_id is not null then
    -- Authorization precedes booking lookup & state disclosure (FINAL-04)
    if not public.auth_can_view_money() then
      raise exception 'GATE:gate.auth.unauthorized|You are not authorized to create payment for this booking.'
        using errcode = '42501';
    end if;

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

    v_client_id := v_bk.client_id;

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

revoke all on function public.create_payment_intent(text, uuid, uuid, text) from public, anon, authenticated, service_role;

-- 4. Harden create_booking_payment_link: fail-closed hold + money visibility + 0271 revoke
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
  if not public.auth_can_view_money() then
    raise exception 'GATE:gate.rbac.money_denied|Forbidden: You do not have permission to generate payment links.'
      using errcode = '42501';
  end if;

  if not public.payment_creation_allowed() then
    raise exception 'GATE:gate.payment.hold_active|Payment link creation is currently held. Contact administrator.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null or trim(p_client_uuid) = '' then
    raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
  end if;

  if p_booking_id is null then
    raise exception 'GATE:gate.payment.missing_booking_id|A booking ID is required.';
  end if;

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

  update public.payment_intents
     set status = 'expired',
         updated_at = now()
   where booking_id = p_booking_id
     and is_payment_link = true
     and status = 'pending';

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

  -- Audit creation (kept from 0259): nothing else records a new payment link.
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
    'booking_id', p_booking_id,
    'booking_no', v_bk.booking_no,
    'amount_paisa', v_amount_paisa,
    'token', v_raw_token,
    'expires_at', v_expires_at,
    'status', 'pending'
  );
end;
$$;

revoke all on function public.create_booking_payment_link(text, uuid) from public, anon, authenticated, service_role;

commit;

-- RULING 2026-12-20: REVERT block for 0298 restores the 0258 create_payment_intent and 0259 create_booking_payment_link bodies with the 0271 revokes and drops payment_creation_allowed; the paymentHoldEnabled settings row is data and stays.
-- PRECONDITION (review finding, 20 Dec 2026): revert 0320 first. 0320 redefines these three functions. Running this block while 0320 is applied drops payment_creation_allowed and removes the Owner's payment hold check.
-- REVERT BEGIN
-- begin;
-- create or replace function public.create_payment_intent(
--   p_client_uuid text,
--   p_booking_id uuid default null,
--   p_booking_request_id uuid default null,
--   p_provider text default 'fonepay'
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_existing public.payment_intents;
--   v_amount_paisa bigint := 0;
--   v_client_id uuid;
--   v_requester_auth_uid uuid;
--   v_clean_provider text;
--   v_req record;
--   v_inv record;
--   v_bk record;
--   v_prior_payments numeric(14,2) := 0;
--   v_est_rupees numeric(14,2) := 0;
--   v_intent_id uuid;
-- begin
--   if p_client_uuid is null or trim(p_client_uuid) = '' then
--     raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
--   end if;
--   v_clean_provider := lower(trim(coalesce(p_provider, 'fonepay')));
--   if v_clean_provider not in ('fonepay', 'esewa', 'khalti') then
--     raise exception 'GATE:gate.payment.invalid_provider|Provider % is not supported.', p_provider;
--   end if;
--   -- Idempotency check: if intent already exists for this client_uuid, return it
--   select * into v_existing from public.payment_intents where client_uuid = p_client_uuid;
--   if found then
--     return jsonb_build_object(
--       'success', true,
--       'intent_id', v_existing.id,
--       'client_uuid', v_existing.client_uuid,
--       'amount_paisa', v_existing.amount_paisa,
--       'provider', v_existing.provider,
--       'status', v_existing.status,
--       'expires_at', v_existing.expires_at,
--       'is_existing', true
--     );
--   end if;
--   v_requester_auth_uid := auth.uid();
--   if p_booking_request_id is not null then
--     select id, client_id, requester_auth_uid, total_paisa, vat_paisa, advance_due_paisa, status
--       into v_req
--       from public.booking_requests
--      where id = p_booking_request_id;
--     if not found then
--       raise exception 'GATE:gate.booking_request.not_found|Booking request not found.';
--     end if;
--     if v_req.status in ('declined', 'cancelled') then
--       raise exception 'GATE:gate.payment.request_inactive|Cannot create payment for a % request.', v_req.status;
--     end if;
--     v_client_id := v_req.client_id;
--     v_requester_auth_uid := coalesce(v_requester_auth_uid, v_req.requester_auth_uid);
--     if v_req.advance_due_paisa > 0 then
--       v_amount_paisa := v_req.advance_due_paisa;
--     else
--       v_amount_paisa := public.calculate_advance_required(v_req.total_paisa + v_req.vat_paisa);
--     end if;
--   elsif p_booking_id is not null then
--     select id, client_id, branch_id, stage
--       into v_bk
--       from public.bookings
--      where id = p_booking_id;
--     if not found then
--       raise exception 'GATE:gate.booking.not_found|Booking not found.';
--     end if;
--     if v_bk.stage = 'Cancelled' then
--       raise exception 'GATE:gate.payment.booking_cancelled|Cannot create payment for a cancelled booking.';
--     end if;
--     v_client_id := v_bk.client_id;
--     -- Look up latest non-void invoice for the booking if any
--     select id, outstanding_amount, status
--       into v_inv
--       from public.invoices
--      where booking_id = p_booking_id
--        and status <> 'Void'
--      order by created_at desc
--      limit 1;
--     if found and v_inv.outstanding_amount > 0 then
--       v_amount_paisa := (round(v_inv.outstanding_amount * 100))::bigint;
--     else
--       -- Compute booking estimate and advance required minus prior payments
--       v_est_rupees := public.booking_estimate_total(p_booking_id);
--       select coalesce(sum(amount), 0)
--         into v_prior_payments
--         from public.payments
--        where booking_id = p_booking_id
--          and status = 'Received'
--          and payment_type = 'Advance Payment';
--       v_amount_paisa := public.calculate_advance_required((round(v_est_rupees * 100))::bigint) - (round(v_prior_payments * 100))::bigint;
--     end if;
--   else
--     raise exception 'GATE:gate.payment.target_required|Either booking_id or booking_request_id must be provided.';
--   end if;
--   if v_amount_paisa <= 0 then
--     raise exception 'GATE:gate.payment.nothing_due|No payment or advance is due.';
--   end if;
--   insert into public.payment_intents (
--     client_uuid,
--     booking_id,
--     booking_request_id,
--     client_id,
--     requester_auth_uid,
--     provider,
--     amount_paisa,
--     status
--   ) values (
--     p_client_uuid,
--     p_booking_id,
--     p_booking_request_id,
--     v_client_id,
--     v_requester_auth_uid,
--     v_clean_provider,
--     v_amount_paisa,
--     'pending'
--   )
--   returning id into v_intent_id;
--   return jsonb_build_object(
--     'success', true,
--     'intent_id', v_intent_id,
--     'client_uuid', p_client_uuid,
--     'amount_paisa', v_amount_paisa,
--     'provider', v_clean_provider,
--     'status', 'pending',
--     'expires_at', (now() + interval '48 hours'),
--     'is_existing', false
--   );
-- end;
-- $$;
-- revoke all on function public.create_payment_intent(text, uuid, uuid, text) from public, anon, authenticated, service_role;
-- create or replace function public.create_booking_payment_link(
--   p_client_uuid text,
--   p_booking_id uuid
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_bk record;
--   v_inv record;
--   v_amount_paisa bigint := 0;
--   v_est_rupees numeric(14,2) := 0;
--   v_prior_payments numeric(14,2) := 0;
--   v_raw_token text;
--   v_token_hash text;
--   v_intent_id uuid;
--   v_expires_at timestamptz;
-- begin
--   -- Permission check: caller must have authority to view/manage money (Law 6)
--   if not public.auth_can_view_money() then
--     raise exception 'GATE:gate.rbac.money_denied|Forbidden: You do not have permission to generate payment links.';
--   end if;
--   if p_client_uuid is null or trim(p_client_uuid) = '' then
--     raise exception 'GATE:gate.payment.missing_client_uuid|A client UUID is required.';
--   end if;
--   if p_booking_id is null then
--     raise exception 'GATE:gate.payment.missing_booking_id|A booking ID is required.';
--   end if;
--   -- Validate booking existence and stage
--   select id, client_id, branch_id, stage, booking_no
--     into v_bk
--     from public.bookings
--    where id = p_booking_id;
--   if not found then
--     raise exception 'GATE:gate.booking.not_found|Booking not found.';
--   end if;
--   if v_bk.stage::text in ('Cancelled', 'Closed') then
--     raise exception 'GATE:gate.payment.booking_inactive|Cannot create payment link for an inactive or closed booking.';
--   end if;
--   -- Calculate authoritative amount due (server-computed, Law 1)
--   -- 1) Latest non-void invoice with outstanding balance
--   select id, outstanding_amount, status
--     into v_inv
--     from public.invoices
--    where booking_id = p_booking_id
--      and status <> 'Void'
--    order by created_at desc
--    limit 1;
--   if found and v_inv.outstanding_amount > 0 then
--     v_amount_paisa := (round(v_inv.outstanding_amount * 100))::bigint;
--   else
--     -- 2) Pre-invoice booking estimate and advance required minus prior advance payments
--     v_est_rupees := public.booking_estimate_total(p_booking_id);
--     select coalesce(sum(amount), 0)
--       into v_prior_payments
--       from public.payments
--      where booking_id = p_booking_id
--        and status = 'Received'
--        and payment_type = 'Advance Payment';
--     v_amount_paisa := public.calculate_advance_required((round(v_est_rupees * 100))::bigint) - (round(v_prior_payments * 100))::bigint;
--   end if;
--   if v_amount_paisa <= 0 then
--     raise exception 'GATE:gate.payment.nothing_due|No payment or advance is due on this booking.';
--   end if;
--   -- "A new link replaces the old" — expire any prior active pending links for this booking
--   update public.payment_intents
--      set status = 'expired',
--          updated_at = now()
--    where booking_id = p_booking_id
--      and is_payment_link = true
--      and status = 'pending';
--   -- High-entropy 64-character token
--   v_raw_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
--   v_token_hash := encode(sha256(convert_to(v_raw_token, 'UTF8')), 'hex');
--   v_expires_at := now() + interval '48 hours';
--   insert into public.payment_intents (
--     client_uuid,
--     booking_id,
--     client_id,
--     requester_auth_uid,
--     provider,
--     amount_paisa,
--     status,
--     token_hash,
--     is_payment_link,
--     created_by,
--     expires_at
--   ) values (
--     p_client_uuid,
--     p_booking_id,
--     v_bk.client_id,
--     auth.uid(),
--     'fonepay',
--     v_amount_paisa,
--     'pending',
--     v_token_hash,
--     true,
--     auth.uid(),
--     v_expires_at
--   )
--   returning id into v_intent_id;
--   -- Audit creation
--   insert into public.audit_events (
--     client_uuid,
--     event_class,
--     category,
--     module,
--     action,
--     severity,
--     status,
--     table_name,
--     record_id,
--     actor_id,
--     actor_role,
--     branch_id,
--     new_values
--   ) values (
--     gen_random_uuid(),
--     'money movement',
--     'Finance',
--     'Finance',
--     'Create',
--     'Informational',
--     'Success',
--     'payment_intents',
--     v_intent_id,
--     auth.uid(),
--     public.auth_user_role(),
--     v_bk.branch_id,
--     jsonb_build_object(
--       'booking_id', p_booking_id,
--       'amount_paisa', v_amount_paisa,
--       'expires_at', v_expires_at
--     )
--   );
--   return jsonb_build_object(
--     'success', true,
--     'intent_id', v_intent_id,
--     'token', v_raw_token,
--     'amount_paisa', v_amount_paisa,
--     'expires_at', v_expires_at,
--     'booking_id', p_booking_id,
--     'booking_no', coalesce(v_bk.booking_no, '')
--   );
-- end;
-- $$;
-- revoke all on function public.create_booking_payment_link(text, uuid) from public, anon, authenticated, service_role;
-- drop function if exists public.payment_creation_allowed();
-- commit;
-- REVERT END

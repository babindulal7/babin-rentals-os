-- =============================================================================
-- 0327_sweep_2026_12_18_fixes.sql
-- Bug sweep of main, 18 Dec 2026 (findings 1, 4, 5, 7 and 9).
-- First written as 0320 on 18 Dec. The revert of #666 (#670) took 0320 off main and the
-- release candidate #681 did not bring it back, so it returns here as 0327, unchanged.
--
-- 1. request_jwt_role(): the caller's API role from either JWT setting. PostgREST on
--    Supabase sets request.jwt.claims (JSON); older stacks and the PGlite harness set
--    request.jwt.claim.role. Reading only the legacy one never sees service_role (#7).
-- 2. trg_bookings_booking_rules (0296): its "system writes are never refused" bypass
--    tested auth_user_role() is null, which never happens (it falls back to 'Client',
--    0120). Counter sales (one hour, one rental day) were refused under a 2-day minimum,
--    and service-role / bridge inserts were checked. Now: counter sales and real system
--    callers (service_role, or no JWT and no user at all) are skipped (#1).
-- 3. payment_creation_allowed (0298): caller role via request_jwt_role() (#7).
-- 4. create_payment_intent / create_booking_payment_link (0298): the cancelled-booking
--    check compared stage = 'Cancelled', which is not a stage, so the booking path
--    errored and a cancelled booking was never refused. Now cancelled_at is not null or
--    stage = 'Closed'. Both stay revoked from every API role exactly as 0298/0271 left them (#4).
-- 5. resolve_public_qr_token (0302): a hidden or inactive product reads 'internal_only'
--    instead of its details; a unit returns its product's public asset_code, never the
--    unit's own asset tag or barcode; 'case' labels read 'internal_only' (no public case
--    page exists) (#5).
-- 6. qr_tokens: authenticated loses INSERT, UPDATE, DELETE and TRUNCATE. Row security has
--    only a SELECT policy, and TRUNCATE ignores row security, so any signed-in client
--    could empty the token table and free retired tokens for reuse (#9, found while
--    fixing #5).
--
-- Not applied anywhere (N-5). Apply after 0296, 0298 and 0302.
-- Revert: re-run the function bodies from 0296 (section 2), 0298 (sections 2-4) and
-- 0302, `grant insert, update, delete, truncate on public.qr_tokens to authenticated;`,
-- and `drop function public.request_jwt_role();`.
-- =============================================================================

begin;

-- 1. Caller API role from either JWT setting --------------------------------------------
create or replace function public.request_jwt_role()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  );
$$;

comment on function public.request_jwt_role() is
  'The API role of the current request (anon, authenticated, service_role), or empty when there is no JWT. Reads both the JSON and the legacy setting.';

revoke all on function public.request_jwt_role() from public, anon, authenticated;

-- 2. Booking rules skip counter sales and real system writes ------------------------------
create or replace function public.trg_bookings_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text;
  v_problem text;
  v_api_role text := public.request_jwt_role();
begin
  select s.value #>> '{}' into v_scope
    from settings s
   where s.key = 'bookingRulesScope' and s.scope = 'org' and s.location_id is null;
  if coalesce(v_scope, 'Online requests only') <> 'Online requests and staff bookings' then
    return NEW;
  end if;
  -- Rental rules are about rentals; a counter sale is a one-hour walk-in sale.
  if NEW.booking_kind = 'counter_sale' then
    return NEW;
  end if;
  -- System, import and bridge writes are never refused: the service role, or a direct
  -- database session with no JWT and no acting user at all.
  if v_api_role = 'service_role'
     or (v_api_role = ''
         and auth.uid() is null
         and nullif(current_setting('app.current_user_id', true), '') is null) then
    return NEW;
  end if;

  v_problem := booking_rules_problem(
    rental_days_between(NEW.pickup_at, NEW.return_at, NEW.rental_day_start),
    NEW.pickup_at, now(), false);
  if v_problem is not null then
    raise exception 'GATE:gate.booking_rules.%', v_problem using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

revoke all on function public.trg_bookings_booking_rules() from public, anon;

-- 3. Payment hold recognises service_role from either JWT setting -------------------------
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
  v_caller_role text := coalesce(nullif(public.request_jwt_role(), ''), current_user);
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

-- Internal SECURITY DEFINER helper. API roles must not query the hold state directly.
-- The owning SECURITY DEFINER RPCs can still call this helper as the function owner.
revoke all on function public.payment_creation_allowed() from public, anon, authenticated;
grant execute on function public.payment_creation_allowed() to service_role;

-- 4. Cancelled and closed bookings take no payment ------------------------------------------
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

    select id, client_id, branch_id, stage, cancelled_at
      into v_bk
      from public.bookings
     where id = p_booking_id;

    if not found then
      raise exception 'GATE:gate.booking.not_found|Booking not found.';
    end if;

    -- Cancellation sets cancelled_at and keeps the stage; 'Cancelled' is not a stage (0015).
    if v_bk.cancelled_at is not null then
      raise exception 'GATE:gate.payment.booking_cancelled|Cannot create payment for a cancelled booking.';
    end if;
    if v_bk.stage = 'Closed' then
      raise exception 'GATE:gate.payment.booking_inactive|Cannot create payment for a closed booking.';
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

-- (same body as 0298 apart from the cancelled/closed check)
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

  select id, client_id, branch_id, stage, booking_no, cancelled_at
    into v_bk
    from public.bookings
   where id = p_booking_id;

  if not found then
    raise exception 'GATE:gate.booking.not_found|Booking not found.';
  end if;

  -- Cancellation sets cancelled_at and keeps the stage; 'Cancelled' is not a stage (0015).
  if v_bk.cancelled_at is not null or v_bk.stage = 'Closed' then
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

-- 5. Public QR resolver shows only public catalogue entries --------------------------------
create or replace function public.resolve_public_qr_token(p_token text)
returns table (
  status text,
  entity_type text,
  sku text,
  equipment_name text,
  brand text,
  category text,
  public_image_url text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.qr_tokens%rowtype;
  v_product_id uuid;
  v_public boolean;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9]{8,24}$' then
    return query select 'unknown'::text, null::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  select * into v_row from public.qr_tokens where token = p_token limit 1;

  if not found then
    return query select 'unknown'::text, null::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  if v_row.status = 'retired' then
    return query select 'retired'::text, null::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  if v_row.entity_type in ('rack', 'shelf', 'location', 'case') then
    return query select 'internal_only'::text, v_row.entity_type, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  if v_row.entity_type = 'equipment_unit' then
    select u.product_id into v_product_id from public.product_units u where u.id = v_row.entity_id;
  elsif v_row.entity_type = 'equipment_product' then
    v_product_id := v_row.entity_id;
  end if;

  if v_product_id is null then
    return query select 'unknown'::text, null::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  -- The same visibility the public catalogue applies (0255): active and shown online.
  select (p.is_active and p.show_online) into v_public from public.products p where p.id = v_product_id;
  if v_public is null then
    return query select 'unknown'::text, null::text, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;
  if not v_public then
    return query select 'internal_only'::text, v_row.entity_type, null::text, null::text, null::text, null::text, null::text;
    return;
  end if;

  -- Only catalogue columns; a unit's own asset tag, barcode and serial stay internal.
  return query
  select
    'resolved'::text,
    v_row.entity_type,
    p.asset_code::text,
    p.name::text,
    p.brand::text,
    c.name::text,
    p.thumbnail_url::text
  from public.products p
  left join public.inventory_categories c on c.id = p.category_id
  where p.id = v_product_id
  limit 1;
end;
$$;

revoke all on function public.resolve_public_qr_token(text) from public;
grant execute on function public.resolve_public_qr_token(text) to anon, authenticated;

-- 6. qr_tokens is read-only to signed-in users (TRUNCATE ignores row security) -------------
revoke insert, update, delete, truncate on table public.qr_tokens from authenticated;
grant select on table public.qr_tokens to authenticated;

commit;

-- 0344_booking_request_tiered_advance.sql
-- RULING 2026-12-22 (W65 + R-22.3, already ruled; built in this round). W65
-- (RULINGS-2026-10-26-workflow.md:144): the online payment amount is the advance rule
-- (full under Rs 5,000; Rs 5,000 up to Rs 10,000; 50% over Rs 10,000). R-22.3: whole rupees.
--
-- Before: submit_booking_request stored VAT unrounded and a flat 50% advance, so a Rs 4,000
--         request (Rs 4,520 with VAT) asked Rs 2,260 instead of Rs 4,520.
-- After:  VAT is whole rupees and advance_due_paisa follows the tiered rule, matching the cart
--         (onlineRequestTotals) and the staff desk (calculateAdvanceRequired).
--         Everything else is the 0307 body, unchanged.
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0344.
-- N-5: written, not applied. Babin applies after the backup step.
-- REVERT: re-apply 0307's create or replace function public.submit_booking_request.

begin;
create or replace function public.submit_booking_request(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_away_active boolean;
  v_away_msg text;
  v_client_name text;
  v_client_email text;
  v_client_phone text;
  v_project_name text;
  v_shoot_location text;
  v_start_date date;
  v_end_date date;
  v_fulfillment text;
  v_delivery_zone text;
  v_delivery_address text;
  v_lines jsonb;
  v_line jsonb;
  v_rental_days integer;
  v_request_id uuid;
  v_request_num text;
  v_total_paisa bigint := 0;
  v_vat_paisa bigint := 0;
  v_advance_due_paisa bigint := 0;
  v_product_id uuid;
  v_bundle_id uuid;
  v_quantity integer;
  v_rate bigint;
  v_line_total bigint;
  v_auth_uid uuid;
  v_client_id uuid;
  v_portal_user_id uuid;
begin
  -- T7-14 Away Mode Refusal Gate
  select coalesce(is_away, false), coalesce(message, 'Away — not taking online requests')
  into v_away_active, v_away_msg
  from jsonb_to_record(public.get_online_booking_away_status()) as (is_away boolean, message text);

  if v_away_active then
    raise exception 'GATE:gate.booking_request.away_mode|Online booking requests are temporarily disabled: %', v_away_msg
      using errcode = 'P0001';
  end if;
  -- Validate client info
  v_client_name := nullif(trim(p_payload ->> 'client_name'), '');
  v_client_email := nullif(trim(p_payload ->> 'client_email'), '');
  v_client_phone := nullif(trim(p_payload ->> 'client_phone'), '');
  v_project_name := nullif(trim(p_payload ->> 'project_name'), '');
  v_shoot_location := nullif(trim(p_payload ->> 'shoot_location'), '');
  v_fulfillment := coalesce(nullif(trim(p_payload ->> 'fulfillment_type'), ''), 'pickup');
  v_delivery_zone := nullif(trim(p_payload ->> 'delivery_zone_id'), '');
  v_delivery_address := nullif(trim(p_payload ->> 'delivery_address'), '');

  if v_client_name is null then
    raise exception 'GATE:gate.booking_request.name_required|Client name is required.';
  end if;
  if v_client_email is null then
    raise exception 'GATE:gate.booking_request.email_required|Client email is required.';
  end if;
  if v_client_phone is null then
    raise exception 'GATE:gate.booking_request.phone_required|Client phone is required.';
  end if;

  -- Validate dates
  begin
    v_start_date := (p_payload ->> 'start_date')::date;
    v_end_date := (p_payload ->> 'end_date')::date;
  exception when others then
    raise exception 'GATE:gate.booking_request.invalid_dates|Valid start and end dates are required.';
  end;

  if v_end_date < v_start_date then
    raise exception 'GATE:gate.booking_request.invalid_date_range|End date must be on or after start date.';
  end if;

  -- 12-hour advance notice check for pickup (W63)
  if v_fulfillment = 'pickup' then
    if v_start_date < (current_date) then
      raise exception 'GATE:gate.booking_request.advance_notice|Pickup must be at least 12 hours after the request.';
    end if;
  end if;

  -- Validate lines
  -- TODO(decision): bug-review 2026-12-15 #31 / B-5. A cap on lines per
  -- request, a cap on quantity per line and a per-sender rate limit are product
  -- figures for Babin; none is invented here. Server-side bot protection
  -- (a Turnstile-checking Edge Function in front of this RPC) is owner-pending:
  -- it needs Turnstile keys.
  v_lines := p_payload -> 'lines';
  if v_lines is null or jsonb_array_length(v_lines) = 0 then
    raise exception 'GATE:gate.booking_request.empty_cart|At least one item is required in the booking request.';
  end if;

  v_rental_days := (v_end_date - v_start_date) + 1;
  if v_rental_days <= 0 then
    v_rental_days := 1;
  end if;

  -- Resolve authenticated client identity and existing client/portal bindings
  v_auth_uid := auth.uid();
  if v_auth_uid is not null then
    -- Verify this auth user actually exists in auth.users and is a portal client (not internal staff)
    if exists (select 1 from auth.users where id = v_auth_uid) and not exists (select 1 from public.users where id = v_auth_uid) then
      -- bug-review 2026-12-15 #32: link only the caller's OWN active portal
      -- binding. The old join matched portal_users.phone to the self-typed,
      -- unverified online_profiles.phone, so anyone could type an existing
      -- client's number and file a request under that client.
      select pu.id, pu.client_id
      into v_portal_user_id, v_client_id
      from public.portal_users pu
      where pu.auth_user_id = v_auth_uid
        and pu.status = 'Active'
        and pu.deactivated_at is null
      limit 1;
    else
      v_auth_uid := null;
    end if;
  end if;

  -- Generate request number: REQ-YYYYMMDD-XXXX
  v_request_num := 'REQ-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.booking_request_seq')::text, 4, '0');
  v_request_id := gen_random_uuid();

  -- Insert header
  insert into public.booking_requests (
    id,
    request_number,
    client_name,
    client_email,
    client_phone,
    project_name,
    shoot_location,
    start_date,
    end_date,
    fulfillment_type,
    delivery_zone_id,
    delivery_address,
    status,
    requester_auth_uid,
    client_id,
    portal_user_id
  ) values (
    v_request_id,
    v_request_num,
    v_client_name,
    v_client_email,
    v_client_phone,
    v_project_name,
    v_shoot_location,
    v_start_date,
    v_end_date,
    v_fulfillment,
    v_delivery_zone,
    v_delivery_address,
    'pending',
    v_auth_uid,
    v_client_id,
    v_portal_user_id
  );

  -- Process and insert each line
  for v_line in select * from jsonb_array_elements(v_lines)
  loop
    v_product_id := (v_line ->> 'product_id')::uuid;
    v_bundle_id := (v_line ->> 'bundle_id')::uuid;
    v_quantity := coalesce((v_line ->> 'quantity')::integer, 1);

    if v_quantity <= 0 then
      raise exception 'GATE:gate.booking_request.invalid_quantity|Quantity must be at least 1.';
    end if;

    if v_product_id is null and v_bundle_id is null then
      raise exception 'GATE:gate.booking_request.item_required|Line must reference a product or bundle.';
    end if;

    -- bug-review 2026-12-15 #31: only items the public catalogue lists may be
    -- requested. An unpublished, inactive or bundle-only product (or a hidden
    -- bundle) used to be accepted and priced, leaking its server rate.
    if v_product_id is not null and not exists (
      select 1 from public.public_catalogue_v c where c.id = v_product_id and c.kind = 'product'
    ) then
      raise exception 'GATE:gate.booking_request.item_not_in_catalogue|One of the items is not available for online booking.';
    end if;
    if v_bundle_id is not null and not exists (
      select 1 from public.public_catalogue_v c where c.id = v_bundle_id and c.kind = 'bundle'
    ) then
      raise exception 'GATE:gate.booking_request.item_not_in_catalogue|One of the items is not available for online booking.';
    end if;

    v_rate := 0;
    if v_product_id is not null then
      select round(coalesce(daily_rate, 0) * 100)::bigint into v_rate
      from public.products
      where id = v_product_id;
    elsif v_bundle_id is not null then
      select round(coalesce(daily_rate, 0) * 100)::bigint into v_rate
      from public.bundles
      where id = v_bundle_id;
    end if;

    v_line_total := v_rate * v_rental_days * v_quantity;
    v_total_paisa := v_total_paisa + v_line_total;

    insert into public.booking_request_lines (
      request_id,
      product_id,
      bundle_id,
      quantity,
      daily_rate_paisa,
      line_total_paisa
    ) values (
      v_request_id,
      v_product_id,
      v_bundle_id,
      v_quantity,
      v_rate,
      v_line_total
    );
  end loop;

  -- RULING 2026-12-22 (W65 + R-22.3, built): 13% VAT rounded half-up to whole rupees, and the
  -- tiered advance of src/lib/pricingPipeline.ts calculateAdvanceRequired: the full amount up
  -- to Rs 5,000; Rs 5,000 up to Rs 10,000; 50% (whole rupees) above Rs 10,000.
  v_vat_paisa := round(v_total_paisa * 0.13 / 100.0) * 100;
  v_advance_due_paisa := case
    when v_total_paisa + v_vat_paisa <= 0 then 0
    when v_total_paisa + v_vat_paisa <= 500000 then v_total_paisa + v_vat_paisa
    when v_total_paisa + v_vat_paisa <= 1000000 then 500000
    else round((v_total_paisa + v_vat_paisa) * 0.50 / 100.0) * 100
  end;

  update public.booking_requests
  set total_paisa = v_total_paisa,
      vat_paisa = v_vat_paisa,
      advance_due_paisa = v_advance_due_paisa
  where id = v_request_id;

  return jsonb_build_object(
    'request_id', v_request_id,
    'request_number', v_request_num,
    'total_paisa', v_total_paisa,
    'vat_paisa', v_vat_paisa,
    'advance_due_paisa', v_advance_due_paisa,
    'status', 'pending'
  );
end;
$$;

revoke all on function public.submit_booking_request(jsonb) from public;
grant execute on function public.submit_booking_request(jsonb) to anon, authenticated;

commit;

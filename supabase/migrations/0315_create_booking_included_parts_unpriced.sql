begin;

-- 0315 — create_booking never prices an included bundle part (bug-review #5)
--
-- Why: bug-review 2026-12-15 #5. The client (commit 62bbbfd) stopped quoting
-- included bundle parts, but create_booking still KEPT what the payload sent:
-- for a money-visible caller an included part (is_included, or linked to a
-- parent line) took the payload's rate and its line_total, so a crafted or
-- stale payload billed the part on top of the bundle price. create_invoice and
-- resync_draft_invoice bill coalesce(line_total, ...), so the invoice charged it.
--
-- What: create_booking(jsonb) is recreated from its latest body (0243) with one
-- change: an included / parent-linked line is stored with rate 0,
-- discount_amount 0, line_total 0 and rate_overridden false, whatever the
-- payload carries. Everything else is the 0243 body unchanged. Grants restated.
--
-- Status: WRITTEN. Not applied to staging or live (N-5).

create or replace function public.create_booking(p_payload jsonb)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_client_uuid     uuid := (p_payload ->> 'client_uuid')::uuid;
  v_existing_id     uuid;
  v_existing_no     text;
  v_existing_stage  text;
  v_booking_id      uuid;
  v_booking_no      text;
  v_actor           uuid := (p_payload ->> 'created_by')::uuid;
  v_branch          uuid := (p_payload ->> 'branch_id')::uuid;
  v_lines           jsonb;
  v_line            jsonb;
  v_discount        jsonb;
  v_audit_id        uuid;
  v_line_count      integer := 0;
  v_unit_count      integer := 0;
  v_pending         jsonb;
  v_next            jsonb;
  v_parent_key      uuid;
  v_parent_id       uuid;
  v_wrote           integer;
  v_line_id         uuid;
  v_unit            jsonb;
  v_asset_product   uuid;
  v_dupe_assets     integer;
  v_base_rate       numeric;
  v_payload_rate    numeric;
  v_final_rate      numeric;
  v_rate_overridden boolean;
  /* 0168 */
  v_payload_total     numeric;
  v_payload_breakdown jsonb;
  v_final_total       numeric;
  v_line_qty          integer;
  v_line_days         integer;
  v_line_discount     numeric;
  v_computed_total    numeric;
  /* 0132 */
  v_crew            jsonb;
  v_transport       jsonb;
  v_crew_count      integer := 0;
  v_transport_written boolean := false;
  /* 0144 */
  v_project_type       text := nullif(btrim(p_payload ->> 'project_type'), '');
  v_project_type_other text := nullif(btrim(p_payload ->> 'project_type_other'), '');
  /* 0229 */
  v_project_name       text := nullif(btrim(coalesce(p_payload ->> 'project_name', p_payload ->> 'project', '')), '');
  v_shoot_location     text := nullif(btrim(coalesce(p_payload ->> 'shoot_location', '')), '');
  /* 0238 */
  v_rental_day_start          integer;
  v_existing_rental_day_start integer;
  v_setting_val               text;
  /* T3-30 */
  v_is_consumable     boolean;
  /* T3-18 */
  v_parent_booking_id  uuid := nullif(p_payload ->> 'parent_booking_id', '')::uuid;
  v_existing_parent_id uuid;
  /* 0315 (bug-review #5) */
  v_is_included_part   boolean;
begin
  if v_client_uuid is null then
    raise exception 'create_booking: client_uuid is required (Law 8 — every write carries one)';
  end if;
  if v_actor is null then
    raise exception 'create_booking: created_by is required; there is no system actor';
  end if;

  /* 0229 length validation */
  if length(v_project_name) > 120 then
    raise exception 'create_booking: project_name must be 120 characters or fewer. Nothing was created.'
      using errcode = '22026';
  end if;
  if length(v_shoot_location) > 120 then
    raise exception 'create_booking: shoot_location must be 120 characters or fewer. Nothing was created.'
      using errcode = '22026';
  end if;

  -- ── 0238: Resolve rental_day_start ───────────────────────────────────────
  if p_payload ? 'rental_day_start' and (p_payload ->> 'rental_day_start') is not null then
    v_rental_day_start := (p_payload ->> 'rental_day_start')::integer;
  else
    select s.value #>> '{}' into v_setting_val
      from settings s
     where s.key = 'operationalDayStart'
       and (s.location_id = v_branch or s.location_id is null)
     order by s.location_id nulls last
     limit 1;

    if v_setting_val is not null and v_setting_val ~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      v_rental_day_start := split_part(v_setting_val, ':', 1)::integer * 60 + split_part(v_setting_val, ':', 2)::integer;
    else
      v_rental_day_start := 360; -- 06:00 default
    end if;
  end if;

  if v_rental_day_start is null or v_rental_day_start < 0 or v_rental_day_start >= 1440 or (v_rental_day_start % 15) <> 0 then
    raise exception 'create_booking: rental_day_start must be between 0 and 1439 in 15-minute increments. Nothing was created.'
      using errcode = '22026';
  end if;

  -- ── 0144: Validate project_type ──────────────────────────────────────────
  if v_project_type is not null and v_project_type not in (
    'Feature Film',
    'Documentary',
    'Commercial / Ad',
    'Music Video',
    'Corporate Video',
    'Wedding / Event',
    'Short Film',
    'Television / Series',
    'Personal / Test Shoot',
    'Rental House / Sub-rental',
    'Other'
  ) then
    raise exception 'create_booking: project_type "%" is not an allowed value. Nothing was created.', v_project_type;
  end if;
  if v_project_type_other is not null and v_project_type <> 'Other' then
    raise exception 'create_booking: project_type_other is only used with project_type Other. Nothing was created.';
  end if;
  if v_project_type = 'Other' and v_project_type_other is null then
    raise exception 'create_booking: project_type Other requires project_type_other. Nothing was created.';
  end if;

  -- ── Law 8 replay check, BEFORE anything is written or any counter moves ──
  select id, booking_no, stage::text, rental_day_start, parent_booking_id
    into v_existing_id, v_existing_no, v_existing_stage, v_existing_rental_day_start, v_existing_parent_id
    from bookings
   where client_uuid = v_client_uuid;
  if found then
    return jsonb_build_object(
      'booking_id',        v_existing_id,
      'booking_no',        v_existing_no,
      'stage',             v_existing_stage,
      'project_name',      v_project_name,
      'shoot_location',    v_shoot_location,
      'rental_day_start',  v_existing_rental_day_start,
      'parent_booking_id', v_existing_parent_id,
      'replayed',          true
    );
  end if;

  -- Mark transaction as inside create_booking so the lines guard admits our writes
  perform set_config('app.in_create_booking', 'on', true);

  -- Never let money-blind callers override VAT (including selecting 0%).
  if p_payload ? 'vat_rate' and not coalesce(auth_can_view_money(), false) then
    raise exception 'GATE:gate.vat.money_blind|Only authorized money-visible staff can select a booking VAT rate'
      using errcode = '42501';
  end if;

  -- ── Discount gate for money-blind callers (Law 6) ─────────────────────────
  if jsonb_array_length(coalesce(p_payload -> 'discounts', '[]'::jsonb)) > 0 and not auth_can_view_money() then
    raise exception 'GATE:gate.discount.money_blind|Money-blind callers may not apply discounts (Law 6)'
      using errcode = 'P0001';
  end if;

  v_booking_no := next_document_number('booking');

  insert into bookings (
    client_uuid, booking_no, branch_id, client_id, contact_id,
    project, project_name, shoot_location, project_type, project_type_other, pickup_at, return_at, delivery_type,
    pickup_location, return_location, quote_expires_at, deposit_required,
    vat_rate, rental_day_start, parent_booking_id, created_by, updated_by
  )
  values (
    v_client_uuid,
    v_booking_no,
    v_branch,
    (p_payload ->> 'client_id')::uuid,
    (p_payload ->> 'contact_id')::uuid,
    coalesce(v_project_name, p_payload ->> 'project'),
    v_project_name,
    v_shoot_location,
    v_project_type,
    v_project_type_other,
    (p_payload ->> 'pickup_at')::timestamptz,
    (p_payload ->> 'return_at')::timestamptz,
    (p_payload ->> 'delivery_type')::delivery_type,
    p_payload ->> 'pickup_location',
    p_payload ->> 'return_location',
    (p_payload ->> 'quote_expires_at')::timestamptz,
    coalesce((p_payload ->> 'deposit_required')::numeric, 0),
    case when p_payload ? 'vat_rate' then (p_payload ->> 'vat_rate')::numeric else null end,
    v_rental_day_start,
    v_parent_booking_id,
    v_actor,
    v_actor
  )
  returning id into v_booking_id;

  -- ── Lines, in dependency order ────────────────────────────────────────────
  v_lines := coalesce(p_payload -> 'lines', '[]'::jsonb);

  for v_line in select * from jsonb_array_elements(v_lines)
  loop
    if v_line ->> 'client_uuid' is null then
      raise exception 'create_booking: every line needs its own client_uuid (one per ROW, not per action)';
    end if;
    if v_line ->> 'days' is null then
      raise exception 'create_booking: line % has no days; Law 9 requires it stated, not defaulted', v_line ->> 'client_uuid';
    end if;

    if jsonb_array_length(coalesce(v_line -> 'units', '[]'::jsonb))
         > coalesce((v_line ->> 'qty')::integer, 1) then
      raise exception
        'create_booking: line % carries more units (%) than its qty (%). Nothing was created.',
        v_line ->> 'client_uuid',
        jsonb_array_length(v_line -> 'units'),
        coalesce((v_line ->> 'qty')::integer, 1);
    end if;
  end loop;

  select count(*) - count(distinct u ->> 'asset_id')
    into v_dupe_assets
    from jsonb_array_elements(v_lines) l,
         jsonb_array_elements(coalesce(l -> 'units', '[]'::jsonb)) u;
  if coalesce(v_dupe_assets, 0) > 0 then
    raise exception 'create_booking: the same asset cannot be assigned to multiple lines. Nothing was created.';
  end if;

  v_pending := v_lines;

  while jsonb_array_length(v_pending) > 0 loop
    v_next := '[]'::jsonb;
    v_wrote := 0;

    for v_line in select * from jsonb_array_elements(v_pending)
    loop
      v_parent_key := (v_line ->> 'parent_client_uuid')::uuid;

      if v_parent_key is null then
        v_parent_id := null;
      else
        select id into v_parent_id
          from booking_lines
         where client_uuid = v_parent_key
           and booking_id = v_booking_id;

        if v_parent_id is null then
          v_next := v_next || jsonb_build_array(v_line);
          continue;
        end if;
      end if;

      -- T3-30: Check consumable tracking mode
      v_is_consumable := false;
      if (v_line ->> 'product_id') is not null then
        select (p.tracking_mode = 'Consumable') into v_is_consumable
          from products p where p.id = (v_line ->> 'product_id')::uuid;
        v_is_consumable := coalesce(v_is_consumable, false);
      end if;

      -- ── S1-7: Line pricing calculation ─────────────────────────────────────
      -- 0315 (bug-review #5): an included bundle part, or any line linked to a
      -- parent line, is inside its parent's price. It is never priced on its
      -- own, whatever rate / line_total / discount_amount the payload carries.
      v_is_included_part := v_parent_id is not null or coalesce((v_line ->> 'is_included')::boolean, false);
      if v_is_included_part then
        v_base_rate := 0;
      elsif (v_line ->> 'product_id') is not null or (v_line ->> 'bundle_id') is not null then
        v_base_rate := get_model_daily_rate((v_line ->> 'product_id')::uuid, (v_line ->> 'bundle_id')::uuid);
      else
        v_base_rate := coalesce((v_line ->> 'rate')::numeric, 0);
      end if;

      v_payload_rate := (v_line ->> 'rate')::numeric;
      v_rate_overridden := false;

      if auth_can_view_money() then
        if v_payload_rate is not null then
          v_final_rate := v_payload_rate;
          if v_base_rate is not null and v_final_rate <> v_base_rate then
            v_rate_overridden := true;
          end if;
        else
          v_final_rate := coalesce(v_base_rate, 0);
        end if;
      else
        -- Money-blind caller: silently use server price
        v_final_rate := coalesce(v_base_rate, 0);
        v_rate_overridden := false;

        if v_payload_rate is not null and v_payload_rate <> v_final_rate then
          insert into audit_events (
            id, client_uuid, event_class, category, module, action, severity, status,
            table_name, record_id, actor_id, branch_id, reason, new_values
          )
          values (
            gen_random_uuid(),
            gen_random_uuid(),
            'override',
            'Rentals',
            'Rentals',
            'price.server_applied',
            'Informational',
            'Success',
            'booking_lines',
            v_booking_id,
            v_actor,
            v_branch,
            'Server-side price applied for money-blind caller (Law 6)',
            jsonb_build_object(
              'booking_no',   v_booking_no,
              'product_id',   v_line ->> 'product_id',
              'payload_rate', v_payload_rate,
              'applied_rate', v_final_rate
            )
          );
        end if;
      end if;

      -- 0315 (bug-review #5): a money-visible caller's payload rate is not kept
      -- for an included part either.
      if v_is_included_part then
        v_final_rate := 0;
        v_rate_overridden := false;
      end if;

      -- ── S1-10: Total and breakdown ─────────────────────────────────────────
      v_payload_total := (v_line ->> 'line_total')::numeric;
      v_payload_breakdown := v_line -> 'price_breakdown';
      v_line_qty := coalesce((v_line ->> 'qty')::integer, 1);
      v_line_days := coalesce((v_line ->> 'days')::integer, 1);
      v_line_discount := case when v_is_included_part then 0 else coalesce((v_line ->> 'discount_amount')::numeric, 0) end;

      -- T3-30: Consumables do not multiply by days
      if v_is_consumable then
        v_computed_total := greatest(0, (v_line_qty * coalesce(v_final_rate, 0)) - v_line_discount);
      else
        v_computed_total := greatest(0, (v_line_qty * v_line_days * coalesce(v_final_rate, 0)) - v_line_discount);
      end if;

      if v_is_included_part then
        v_final_total := 0;  -- 0315 (bug-review #5): never the payload's line_total
      elsif auth_can_view_money() and v_payload_total is not null then
        v_final_total := v_payload_total;
      else
        v_final_total := v_computed_total;
      end if;

      insert into booking_lines (
        client_uuid, booking_id, line_type, parent_line_id, product_id, bundle_id,
        description, qty, days, rate, discount_amount, is_included, service_basis,
        supplier_id, supplier_cost, markup_amount, line_note, sort_order, created_by,
        rate_overridden, line_total, price_breakdown
      )
      values (
        (v_line ->> 'client_uuid')::uuid,
        v_booking_id,
        coalesce((v_line ->> 'line_type')::booking_line_type, 'Equipment'::booking_line_type),
        v_parent_id,
        (v_line ->> 'product_id')::uuid,
        (v_line ->> 'bundle_id')::uuid,
        v_line ->> 'description',
        coalesce((v_line ->> 'qty')::integer, 1),
        case when v_is_consumable then 1 else (v_line ->> 'days')::integer end,
        v_final_rate,
        case when auth_can_view_money() and not v_is_included_part then coalesce((v_line ->> 'discount_amount')::numeric, 0) else 0 end,
        coalesce((v_line ->> 'is_included')::boolean, false),
        (v_line ->> 'service_basis')::service_basis,
        (v_line ->> 'supplier_id')::uuid,
        case when auth_can_view_money() then (v_line ->> 'supplier_cost')::numeric else null end,
        case when auth_can_view_money() then (v_line ->> 'markup_amount')::numeric else null end,
        v_line ->> 'line_note',
        coalesce((v_line ->> 'sort_order')::integer, v_line_count),
        v_actor,
        v_rate_overridden,
        v_final_total,
        v_payload_breakdown
      )
      returning id into v_line_id;

      -- ── D5: creation-time unit assignment ──────────────────────────────────
      for v_unit in select * from jsonb_array_elements(coalesce(v_line -> 'units', '[]'::jsonb))
      loop
        if v_line ->> 'product_id' is not null then
          select product_id into v_asset_product
            from product_units
           where id = (v_unit ->> 'asset_id')::uuid;
          if v_asset_product is null then
            raise exception 'create_booking: unit % on line % names no known product_unit',
              v_unit ->> 'asset_id', v_line ->> 'client_uuid';
          end if;
          if v_asset_product <> (v_line ->> 'product_id')::uuid then
            raise exception
              'create_booking: unit % belongs to a different product than line %. Nothing was created.',
              v_unit ->> 'asset_id', v_line ->> 'client_uuid';
          end if;
        end if;

        insert into booking_line_units (client_uuid, booking_line_id, asset_id, qty, created_by)
        values (
          (v_unit ->> 'client_uuid')::uuid,
          v_line_id,
          (v_unit ->> 'asset_id')::uuid,
          1,
          v_actor
        );
        v_unit_count := v_unit_count + 1;
      end loop;

      v_line_count := v_line_count + 1;
      v_wrote := v_wrote + 1;
    end loop;

    if v_wrote = 0 and jsonb_array_length(v_pending) > 0 then
      raise exception 'create_booking: cyclic or unresolvable parent_client_uuid in lines payload. Nothing was created.';
    end if;

    v_pending := v_next;
  end loop;

  -- ── Discounts ─────────────────────────────────────────────────────────────
  for v_discount in select * from jsonb_array_elements(coalesce(p_payload -> 'discounts', '[]'::jsonb))
  loop
    v_audit_id := gen_random_uuid();

    insert into audit_events (
      id, client_uuid, event_class, category, module, action, severity, status,
      table_name, record_id, actor_id, branch_id, reason, new_values
    )
    values (
      v_audit_id,
      coalesce((v_discount ->> 'audit_client_uuid')::uuid, gen_random_uuid()),
      'discount',
      'Rentals',
      'Rentals',
      'Create',
      'Informational',
      'Success',
      'booking_discounts',
      v_booking_id,
      v_actor,
      v_branch,
      v_discount ->> 'reason',
      jsonb_build_object(
        'discount_source', v_discount ->> 'discount_source',
        'percent',         v_discount ->> 'percent',
        'booking_no',      v_booking_no
      )
    );

    insert into booking_discounts (
      client_uuid, booking_id, branch_id, discount_source, percent,
      reason, approver_id, applied_by, coupon_id, audit_event_id
    )
    values (
      (v_discount ->> 'client_uuid')::uuid,
      v_booking_id,
      v_branch,
      (v_discount ->> 'discount_source')::discount_source,
      (v_discount ->> 'percent')::numeric,
      v_discount ->> 'reason',
      (v_discount ->> 'approver_id')::uuid,
      v_actor,
      (v_discount ->> 'coupon_id')::uuid,
      v_audit_id
    );
  end loop;

  -- ── Crew (0132) ───────────────────────────────────────────────────────────
  for v_crew in select * from jsonb_array_elements(coalesce(p_payload -> 'crew', '[]'::jsonb))
  loop
    if v_crew ->> 'client_uuid' is null then
      raise exception 'create_booking: every crew row needs its own client_uuid (Law 8, one per ROW)';
    end if;

    insert into booking_crew_lines (
      client_uuid, booking_id, crew_member_id, name, crew_role, phone,
      day_rate, days, overtime, accommodation, meals, created_by
    )
    values (
      (v_crew ->> 'client_uuid')::uuid,
      v_booking_id,
      (v_crew ->> 'crew_member_id')::uuid,
      v_crew ->> 'name',
      (v_crew ->> 'crew_role')::crew_role,
      v_crew ->> 'phone',
      coalesce((v_crew ->> 'day_rate')::numeric, 0),
      (v_crew ->> 'days')::integer,
      coalesce((v_crew ->> 'overtime')::numeric, 0),
      coalesce((v_crew ->> 'accommodation')::numeric, 0),
      coalesce((v_crew ->> 'meals')::numeric, 0),
      v_actor
    );
    v_crew_count := v_crew_count + 1;
  end loop;

  -- ── Transport (0132) ──────────────────────────────────────────────────────
  if jsonb_typeof(p_payload -> 'transport') = 'object' then
    v_transport := p_payload -> 'transport';
    if v_transport ->> 'client_uuid' is null then
      raise exception 'create_booking: the transport row needs its own client_uuid (Law 8)';
    end if;

    insert into booking_transport (
      client_uuid, booking_id, delivery_charge, fuel_charge,
      vehicle, number_plate, driver_contact, special_instructions, created_by
    )
    values (
      (v_transport ->> 'client_uuid')::uuid,
      v_booking_id,
      coalesce((v_transport ->> 'delivery_charge')::numeric, 0),
      coalesce((v_transport ->> 'fuel_charge')::numeric, 0),
      v_transport ->> 'vehicle',
      v_transport ->> 'number_plate',
      v_transport ->> 'driver_contact',
      v_transport ->> 'special_instructions',
      v_actor
    );
    v_transport_written := true;
  end if;

  return jsonb_build_object(
    'booking_id',        v_booking_id,
    'booking_no',        v_booking_no,
    'stage',             'Quote',
    'line_count',        v_line_count,
    'unit_count',        v_unit_count,
    'crew_lines',        v_crew_count,
    'transport_written', v_transport_written,
    'project_name',      v_project_name,
    'shoot_location',    v_shoot_location,
    'rental_day_start',  v_rental_day_start,
    'parent_booking_id', v_parent_booking_id,
    'replayed',          false
  );
end;
$$;

revoke all on function public.create_booking(jsonb) from public, anon;
grant execute on function public.create_booking(jsonb) to authenticated;

-- RULING 2026-12-20: revert block for 0315 (batch revert-b). Restores create_booking to its 0243 body (the state before 0315); no other object changed.
-- REVERT BEGIN
-- create or replace function public.create_booking(p_payload jsonb)
-- returns jsonb
-- language plpgsql
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_client_uuid     uuid := (p_payload ->> 'client_uuid')::uuid;
--   v_existing_id     uuid;
--   v_existing_no     text;
--   v_existing_stage  text;
--   v_booking_id      uuid;
--   v_booking_no      text;
--   v_actor           uuid := (p_payload ->> 'created_by')::uuid;
--   v_branch          uuid := (p_payload ->> 'branch_id')::uuid;
--   v_lines           jsonb;
--   v_line            jsonb;
--   v_discount        jsonb;
--   v_audit_id        uuid;
--   v_line_count      integer := 0;
--   v_unit_count      integer := 0;
--   v_pending         jsonb;
--   v_next            jsonb;
--   v_parent_key      uuid;
--   v_parent_id       uuid;
--   v_wrote           integer;
--   v_line_id         uuid;
--   v_unit            jsonb;
--   v_asset_product   uuid;
--   v_dupe_assets     integer;
--   v_base_rate       numeric;
--   v_payload_rate    numeric;
--   v_final_rate      numeric;
--   v_rate_overridden boolean;
--   /* 0168 */
--   v_payload_total     numeric;
--   v_payload_breakdown jsonb;
--   v_final_total       numeric;
--   v_line_qty          integer;
--   v_line_days         integer;
--   v_line_discount     numeric;
--   v_computed_total    numeric;
--   /* 0132 */
--   v_crew            jsonb;
--   v_transport       jsonb;
--   v_crew_count      integer := 0;
--   v_transport_written boolean := false;
--   /* 0144 */
--   v_project_type       text := nullif(btrim(p_payload ->> 'project_type'), '');
--   v_project_type_other text := nullif(btrim(p_payload ->> 'project_type_other'), '');
--   /* 0229 */
--   v_project_name       text := nullif(btrim(coalesce(p_payload ->> 'project_name', p_payload ->> 'project', '')), '');
--   v_shoot_location     text := nullif(btrim(coalesce(p_payload ->> 'shoot_location', '')), '');
--   /* 0238 */
--   v_rental_day_start          integer;
--   v_existing_rental_day_start integer;
--   v_setting_val               text;
--   /* T3-30 */
--   v_is_consumable     boolean;
--   /* T3-18 */
--   v_parent_booking_id  uuid := nullif(p_payload ->> 'parent_booking_id', '')::uuid;
--   v_existing_parent_id uuid;
-- begin
--   if v_client_uuid is null then
--     raise exception 'create_booking: client_uuid is required (Law 8 — every write carries one)';
--   end if;
--   if v_actor is null then
--     raise exception 'create_booking: created_by is required; there is no system actor';
--   end if;
--
--   /* 0229 length validation */
--   if length(v_project_name) > 120 then
--     raise exception 'create_booking: project_name must be 120 characters or fewer. Nothing was created.'
--       using errcode = '22026';
--   end if;
--   if length(v_shoot_location) > 120 then
--     raise exception 'create_booking: shoot_location must be 120 characters or fewer. Nothing was created.'
--       using errcode = '22026';
--   end if;
--
--   -- ── 0238: Resolve rental_day_start ───────────────────────────────────────
--   if p_payload ? 'rental_day_start' and (p_payload ->> 'rental_day_start') is not null then
--     v_rental_day_start := (p_payload ->> 'rental_day_start')::integer;
--   else
--     select s.value #>> '{}' into v_setting_val
--       from settings s
--      where s.key = 'operationalDayStart'
--        and (s.location_id = v_branch or s.location_id is null)
--      order by s.location_id nulls last
--      limit 1;
--
--     if v_setting_val is not null and v_setting_val ~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
--       v_rental_day_start := split_part(v_setting_val, ':', 1)::integer * 60 + split_part(v_setting_val, ':', 2)::integer;
--     else
--       v_rental_day_start := 360; -- 06:00 default
--     end if;
--   end if;
--
--   if v_rental_day_start is null or v_rental_day_start < 0 or v_rental_day_start >= 1440 or (v_rental_day_start % 15) <> 0 then
--     raise exception 'create_booking: rental_day_start must be between 0 and 1439 in 15-minute increments. Nothing was created.'
--       using errcode = '22026';
--   end if;
--
--   -- ── 0144: Validate project_type ──────────────────────────────────────────
--   if v_project_type is not null and v_project_type not in (
--     'Feature Film',
--     'Documentary',
--     'Commercial / Ad',
--     'Music Video',
--     'Corporate Video',
--     'Wedding / Event',
--     'Short Film',
--     'Television / Series',
--     'Personal / Test Shoot',
--     'Rental House / Sub-rental',
--     'Other'
--   ) then
--     raise exception 'create_booking: project_type "%" is not an allowed value. Nothing was created.', v_project_type;
--   end if;
--   if v_project_type_other is not null and v_project_type <> 'Other' then
--     raise exception 'create_booking: project_type_other is only used with project_type Other. Nothing was created.';
--   end if;
--   if v_project_type = 'Other' and v_project_type_other is null then
--     raise exception 'create_booking: project_type Other requires project_type_other. Nothing was created.';
--   end if;
--
--   -- ── Law 8 replay check, BEFORE anything is written or any counter moves ──
--   select id, booking_no, stage::text, rental_day_start, parent_booking_id
--     into v_existing_id, v_existing_no, v_existing_stage, v_existing_rental_day_start, v_existing_parent_id
--     from bookings
--    where client_uuid = v_client_uuid;
--   if found then
--     return jsonb_build_object(
--       'booking_id',        v_existing_id,
--       'booking_no',        v_existing_no,
--       'stage',             v_existing_stage,
--       'project_name',      v_project_name,
--       'shoot_location',    v_shoot_location,
--       'rental_day_start',  v_existing_rental_day_start,
--       'parent_booking_id', v_existing_parent_id,
--       'replayed',          true
--     );
--   end if;
--
--   -- Mark transaction as inside create_booking so the lines guard admits our writes
--   perform set_config('app.in_create_booking', 'on', true);
--
--   -- Never let money-blind callers override VAT (including selecting 0%).
--   if p_payload ? 'vat_rate' and not coalesce(auth_can_view_money(), false) then
--     raise exception 'GATE:gate.vat.money_blind|Only authorized money-visible staff can select a booking VAT rate'
--       using errcode = '42501';
--   end if;
--
--   -- ── Discount gate for money-blind callers (Law 6) ─────────────────────────
--   if jsonb_array_length(coalesce(p_payload -> 'discounts', '[]'::jsonb)) > 0 and not auth_can_view_money() then
--     raise exception 'GATE:gate.discount.money_blind|Money-blind callers may not apply discounts (Law 6)'
--       using errcode = 'P0001';
--   end if;
--
--   v_booking_no := next_document_number('booking');
--
--   insert into bookings (
--     client_uuid, booking_no, branch_id, client_id, contact_id,
--     project, project_name, shoot_location, project_type, project_type_other, pickup_at, return_at, delivery_type,
--     pickup_location, return_location, quote_expires_at, deposit_required,
--     vat_rate, rental_day_start, parent_booking_id, created_by, updated_by
--   )
--   values (
--     v_client_uuid,
--     v_booking_no,
--     v_branch,
--     (p_payload ->> 'client_id')::uuid,
--     (p_payload ->> 'contact_id')::uuid,
--     coalesce(v_project_name, p_payload ->> 'project'),
--     v_project_name,
--     v_shoot_location,
--     v_project_type,
--     v_project_type_other,
--     (p_payload ->> 'pickup_at')::timestamptz,
--     (p_payload ->> 'return_at')::timestamptz,
--     (p_payload ->> 'delivery_type')::delivery_type,
--     p_payload ->> 'pickup_location',
--     p_payload ->> 'return_location',
--     (p_payload ->> 'quote_expires_at')::timestamptz,
--     coalesce((p_payload ->> 'deposit_required')::numeric, 0),
--     case when p_payload ? 'vat_rate' then (p_payload ->> 'vat_rate')::numeric else null end,
--     v_rental_day_start,
--     v_parent_booking_id,
--     v_actor,
--     v_actor
--   )
--   returning id into v_booking_id;
--
--   -- ── Lines, in dependency order ────────────────────────────────────────────
--   v_lines := coalesce(p_payload -> 'lines', '[]'::jsonb);
--
--   for v_line in select * from jsonb_array_elements(v_lines)
--   loop
--     if v_line ->> 'client_uuid' is null then
--       raise exception 'create_booking: every line needs its own client_uuid (one per ROW, not per action)';
--     end if;
--     if v_line ->> 'days' is null then
--       raise exception 'create_booking: line % has no days; Law 9 requires it stated, not defaulted', v_line ->> 'client_uuid';
--     end if;
--
--     if jsonb_array_length(coalesce(v_line -> 'units', '[]'::jsonb))
--          > coalesce((v_line ->> 'qty')::integer, 1) then
--       raise exception
--         'create_booking: line % carries more units (%) than its qty (%). Nothing was created.',
--         v_line ->> 'client_uuid',
--         jsonb_array_length(v_line -> 'units'),
--         coalesce((v_line ->> 'qty')::integer, 1);
--     end if;
--   end loop;
--
--   select count(*) - count(distinct u ->> 'asset_id')
--     into v_dupe_assets
--     from jsonb_array_elements(v_lines) l,
--          jsonb_array_elements(coalesce(l -> 'units', '[]'::jsonb)) u;
--   if coalesce(v_dupe_assets, 0) > 0 then
--     raise exception 'create_booking: the same asset cannot be assigned to multiple lines. Nothing was created.';
--   end if;
--
--   v_pending := v_lines;
--
--   while jsonb_array_length(v_pending) > 0 loop
--     v_next := '[]'::jsonb;
--     v_wrote := 0;
--
--     for v_line in select * from jsonb_array_elements(v_pending)
--     loop
--       v_parent_key := (v_line ->> 'parent_client_uuid')::uuid;
--
--       if v_parent_key is null then
--         v_parent_id := null;
--       else
--         select id into v_parent_id
--           from booking_lines
--          where client_uuid = v_parent_key
--            and booking_id = v_booking_id;
--
--         if v_parent_id is null then
--           v_next := v_next || jsonb_build_array(v_line);
--           continue;
--         end if;
--       end if;
--
--       -- T3-30: Check consumable tracking mode
--       v_is_consumable := false;
--       if (v_line ->> 'product_id') is not null then
--         select (p.tracking_mode = 'Consumable') into v_is_consumable
--           from products p where p.id = (v_line ->> 'product_id')::uuid;
--         v_is_consumable := coalesce(v_is_consumable, false);
--       end if;
--
--       -- ── S1-7: Line pricing calculation ─────────────────────────────────────
--       if v_parent_id is not null or coalesce((v_line ->> 'is_included')::boolean, false) then
--         v_base_rate := 0;
--       elsif (v_line ->> 'product_id') is not null or (v_line ->> 'bundle_id') is not null then
--         v_base_rate := get_model_daily_rate((v_line ->> 'product_id')::uuid, (v_line ->> 'bundle_id')::uuid);
--       else
--         v_base_rate := coalesce((v_line ->> 'rate')::numeric, 0);
--       end if;
--
--       v_payload_rate := (v_line ->> 'rate')::numeric;
--       v_rate_overridden := false;
--
--       if auth_can_view_money() then
--         if v_payload_rate is not null then
--           v_final_rate := v_payload_rate;
--           if v_base_rate is not null and v_final_rate <> v_base_rate then
--             v_rate_overridden := true;
--           end if;
--         else
--           v_final_rate := coalesce(v_base_rate, 0);
--         end if;
--       else
--         -- Money-blind caller: silently use server price
--         v_final_rate := coalesce(v_base_rate, 0);
--         v_rate_overridden := false;
--
--         if v_payload_rate is not null and v_payload_rate <> v_final_rate then
--           insert into audit_events (
--             id, client_uuid, event_class, category, module, action, severity, status,
--             table_name, record_id, actor_id, branch_id, reason, new_values
--           )
--           values (
--             gen_random_uuid(),
--             gen_random_uuid(),
--             'override',
--             'Rentals',
--             'Rentals',
--             'price.server_applied',
--             'Informational',
--             'Success',
--             'booking_lines',
--             v_booking_id,
--             v_actor,
--             v_branch,
--             'Server-side price applied for money-blind caller (Law 6)',
--             jsonb_build_object(
--               'booking_no',   v_booking_no,
--               'product_id',   v_line ->> 'product_id',
--               'payload_rate', v_payload_rate,
--               'applied_rate', v_final_rate
--             )
--           );
--         end if;
--       end if;
--
--       -- ── S1-10: Total and breakdown ─────────────────────────────────────────
--       v_payload_total := (v_line ->> 'line_total')::numeric;
--       v_payload_breakdown := v_line -> 'price_breakdown';
--       v_line_qty := coalesce((v_line ->> 'qty')::integer, 1);
--       v_line_days := coalesce((v_line ->> 'days')::integer, 1);
--       v_line_discount := coalesce((v_line ->> 'discount_amount')::numeric, 0);
--
--       -- T3-30: Consumables do not multiply by days
--       if v_is_consumable then
--         v_computed_total := greatest(0, (v_line_qty * coalesce(v_final_rate, 0)) - v_line_discount);
--       else
--         v_computed_total := greatest(0, (v_line_qty * v_line_days * coalesce(v_final_rate, 0)) - v_line_discount);
--       end if;
--
--       if auth_can_view_money() and v_payload_total is not null then
--         v_final_total := v_payload_total;
--       else
--         v_final_total := v_computed_total;
--       end if;
--
--       insert into booking_lines (
--         client_uuid, booking_id, line_type, parent_line_id, product_id, bundle_id,
--         description, qty, days, rate, discount_amount, is_included, service_basis,
--         supplier_id, supplier_cost, markup_amount, line_note, sort_order, created_by,
--         rate_overridden, line_total, price_breakdown
--       )
--       values (
--         (v_line ->> 'client_uuid')::uuid,
--         v_booking_id,
--         coalesce((v_line ->> 'line_type')::booking_line_type, 'Equipment'::booking_line_type),
--         v_parent_id,
--         (v_line ->> 'product_id')::uuid,
--         (v_line ->> 'bundle_id')::uuid,
--         v_line ->> 'description',
--         coalesce((v_line ->> 'qty')::integer, 1),
--         case when v_is_consumable then 1 else (v_line ->> 'days')::integer end,
--         v_final_rate,
--         case when auth_can_view_money() then coalesce((v_line ->> 'discount_amount')::numeric, 0) else 0 end,
--         coalesce((v_line ->> 'is_included')::boolean, false),
--         (v_line ->> 'service_basis')::service_basis,
--         (v_line ->> 'supplier_id')::uuid,
--         case when auth_can_view_money() then (v_line ->> 'supplier_cost')::numeric else null end,
--         case when auth_can_view_money() then (v_line ->> 'markup_amount')::numeric else null end,
--         v_line ->> 'line_note',
--         coalesce((v_line ->> 'sort_order')::integer, v_line_count),
--         v_actor,
--         v_rate_overridden,
--         v_final_total,
--         v_payload_breakdown
--       )
--       returning id into v_line_id;
--
--       -- ── D5: creation-time unit assignment ──────────────────────────────────
--       for v_unit in select * from jsonb_array_elements(coalesce(v_line -> 'units', '[]'::jsonb))
--       loop
--         if v_line ->> 'product_id' is not null then
--           select product_id into v_asset_product
--             from product_units
--            where id = (v_unit ->> 'asset_id')::uuid;
--           if v_asset_product is null then
--             raise exception 'create_booking: unit % on line % names no known product_unit',
--               v_unit ->> 'asset_id', v_line ->> 'client_uuid';
--           end if;
--           if v_asset_product <> (v_line ->> 'product_id')::uuid then
--             raise exception
--               'create_booking: unit % belongs to a different product than line %. Nothing was created.',
--               v_unit ->> 'asset_id', v_line ->> 'client_uuid';
--           end if;
--         end if;
--
--         insert into booking_line_units (client_uuid, booking_line_id, asset_id, qty, created_by)
--         values (
--           (v_unit ->> 'client_uuid')::uuid,
--           v_line_id,
--           (v_unit ->> 'asset_id')::uuid,
--           1,
--           v_actor
--         );
--         v_unit_count := v_unit_count + 1;
--       end loop;
--
--       v_line_count := v_line_count + 1;
--       v_wrote := v_wrote + 1;
--     end loop;
--
--     if v_wrote = 0 and jsonb_array_length(v_pending) > 0 then
--       raise exception 'create_booking: cyclic or unresolvable parent_client_uuid in lines payload. Nothing was created.';
--     end if;
--
--     v_pending := v_next;
--   end loop;
--
--   -- ── Discounts ─────────────────────────────────────────────────────────────
--   for v_discount in select * from jsonb_array_elements(coalesce(p_payload -> 'discounts', '[]'::jsonb))
--   loop
--     v_audit_id := gen_random_uuid();
--
--     insert into audit_events (
--       id, client_uuid, event_class, category, module, action, severity, status,
--       table_name, record_id, actor_id, branch_id, reason, new_values
--     )
--     values (
--       v_audit_id,
--       coalesce((v_discount ->> 'audit_client_uuid')::uuid, gen_random_uuid()),
--       'discount',
--       'Rentals',
--       'Rentals',
--       'Create',
--       'Informational',
--       'Success',
--       'booking_discounts',
--       v_booking_id,
--       v_actor,
--       v_branch,
--       v_discount ->> 'reason',
--       jsonb_build_object(
--         'discount_source', v_discount ->> 'discount_source',
--         'percent',         v_discount ->> 'percent',
--         'booking_no',      v_booking_no
--       )
--     );
--
--     insert into booking_discounts (
--       client_uuid, booking_id, branch_id, discount_source, percent,
--       reason, approver_id, applied_by, coupon_id, audit_event_id
--     )
--     values (
--       (v_discount ->> 'client_uuid')::uuid,
--       v_booking_id,
--       v_branch,
--       (v_discount ->> 'discount_source')::discount_source,
--       (v_discount ->> 'percent')::numeric,
--       v_discount ->> 'reason',
--       (v_discount ->> 'approver_id')::uuid,
--       v_actor,
--       (v_discount ->> 'coupon_id')::uuid,
--       v_audit_id
--     );
--   end loop;
--
--   -- ── Crew (0132) ───────────────────────────────────────────────────────────
--   for v_crew in select * from jsonb_array_elements(coalesce(p_payload -> 'crew', '[]'::jsonb))
--   loop
--     if v_crew ->> 'client_uuid' is null then
--       raise exception 'create_booking: every crew row needs its own client_uuid (Law 8, one per ROW)';
--     end if;
--
--     insert into booking_crew_lines (
--       client_uuid, booking_id, crew_member_id, name, crew_role, phone,
--       day_rate, days, overtime, accommodation, meals, created_by
--     )
--     values (
--       (v_crew ->> 'client_uuid')::uuid,
--       v_booking_id,
--       (v_crew ->> 'crew_member_id')::uuid,
--       v_crew ->> 'name',
--       (v_crew ->> 'crew_role')::crew_role,
--       v_crew ->> 'phone',
--       coalesce((v_crew ->> 'day_rate')::numeric, 0),
--       (v_crew ->> 'days')::integer,
--       coalesce((v_crew ->> 'overtime')::numeric, 0),
--       coalesce((v_crew ->> 'accommodation')::numeric, 0),
--       coalesce((v_crew ->> 'meals')::numeric, 0),
--       v_actor
--     );
--     v_crew_count := v_crew_count + 1;
--   end loop;
--
--   -- ── Transport (0132) ──────────────────────────────────────────────────────
--   if jsonb_typeof(p_payload -> 'transport') = 'object' then
--     v_transport := p_payload -> 'transport';
--     if v_transport ->> 'client_uuid' is null then
--       raise exception 'create_booking: the transport row needs its own client_uuid (Law 8)';
--     end if;
--
--     insert into booking_transport (
--       client_uuid, booking_id, delivery_charge, fuel_charge,
--       vehicle, number_plate, driver_contact, special_instructions, created_by
--     )
--     values (
--       (v_transport ->> 'client_uuid')::uuid,
--       v_booking_id,
--       coalesce((v_transport ->> 'delivery_charge')::numeric, 0),
--       coalesce((v_transport ->> 'fuel_charge')::numeric, 0),
--       v_transport ->> 'vehicle',
--       v_transport ->> 'number_plate',
--       v_transport ->> 'driver_contact',
--       v_transport ->> 'special_instructions',
--       v_actor
--     );
--     v_transport_written := true;
--   end if;
--
--   return jsonb_build_object(
--     'booking_id',        v_booking_id,
--     'booking_no',        v_booking_no,
--     'stage',             'Quote',
--     'line_count',        v_line_count,
--     'unit_count',        v_unit_count,
--     'crew_lines',        v_crew_count,
--     'transport_written', v_transport_written,
--     'project_name',      v_project_name,
--     'shoot_location',    v_shoot_location,
--     'rental_day_start',  v_rental_day_start,
--     'parent_booking_id', v_parent_booking_id,
--     'replayed',          false
--   );
-- end;
-- $$;
--
-- revoke all on function public.create_booking(jsonb) from public, anon;
-- grant execute on function public.create_booking(jsonb) to authenticated;
-- REVERT END
commit;

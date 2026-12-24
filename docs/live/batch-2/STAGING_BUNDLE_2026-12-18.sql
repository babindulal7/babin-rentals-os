-- STAGING BUNDLE, live batch 2. Prepared 18 Dec 2026 from main 506f49ecd. NOT RUN. Babin applies (N-5).
-- Eight files, in number order: 0293_settings_server_contract.sql, 0294_read_booking_for_change_money_and_vat.sql, 0296_booking_rules.sql, 0297_settings_revisions_and_reasons.sql, 0298_payment_security_rpc_hardening.sql, 0300_identity_doc_privacy_hardening.sql, 0301_partial_pickup_quantity_guards.sql, 0303_damage_finding_decline.sql.
-- 20 Dec 2026: 0291 and 0302 removed (O-59 (b), O-60 (b); RULINGS-2026-12-20.md). The begin/commit lines the bundle adds around 0301 stay.
-- Eight files, in number order: 0293_settings_server_contract.sql, 0294_read_booking_for_change_money_and_vat.sql, 0296_booking_rules.sql, 0297_settings_revisions_and_reasons.sql, 0298_payment_security_rpc_hardening.sql, 0300_identity_doc_privacy_hardening.sql, 0301_partial_pickup_quantity_guards.sql, 0303_damage_finding_decline.sql. 0291 and 0302 are held out of this bundle (O-60 and O-59; owner answers 19 Dec 2026).
-- 0299 does not exist on purpose (reserved number skipped, see docs/plans/MIGRATION_LEDGER.md).
-- Do not paste this whole file into one run. Apply one section at a time, then run the matching
-- section of docs/live/batch-2/POST_CHECKS_2026-12-18.sql and confirm landed = true before the next.
-- Read docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md first: sections 0 and 9 list what stops a plain apply.
-- Each file below is copied from the repository with line endings normalised to LF. Only 0301 has no begin/commit; the bundle adds
-- the two lines marked "added by the bundle" around it so it applies as one transaction.

-- ======================================================================================
-- SECTION 0293: 0293_settings_server_contract.sql
-- ======================================================================================
-- 0293_settings_server_contract.sql
-- CFG-01 F-1 (docs/audits/CONFIGURATION_COVERAGE.md): set_setting() stored ANY well-formed key and
-- validated only operationalDayStart. A direct RPC call could store vatRatePercent = 500 or a typo key;
-- the browser then dropped the bad value on read and silently used the default (F-6).
--
-- RULING 2026-12-12: implementation of contract §3.1 "one source, two mirrors" — no business figure,
-- role or default changes. The bounds below copy src/lib/settingsStore.ts SETTING_SPECS exactly.
--
-- 1. settings_registry_key(key): the shared registry keys set_setting may write. Device-local
--    (density) and per-user (language) keys never reach the database and are not listed.
--    onlineBookingAway* keys are written only by set_online_booking_away (0262) and stay out.
-- 2. settings_value_problem(key, value): the registry's bounds, or null when the value is valid.
--    Number keys accept a JSON number or numeric text (the edit form can send either).
--    managerApprovalsToOwner must be a JSON boolean: 0266 compares it with 'true'::jsonb.
-- 3. set_setting(): unchanged except two refusals, placed after the existing type and scope checks
--    so every existing refusal keeps its error code:
--      GATE:gate.settings.unknown_key  — not a registry key
--      GATE:gate.settings.value        — outside the registry bounds
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0293 (claimed above the Dec 11 release's 0283).
-- N-5: written, not applied. Babin applies after the backup step.
-- REVERT: re-run the 0238 body of public.set_setting;
--         drop function if exists settings_value_problem(text, jsonb);
--         drop function if exists settings_registry_key(text);

begin;

create or replace function public.settings_registry_key(p_key text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_key = any (array[
    'organisationName', 'businessDescription', 'vatNumber', 'vatRatePercent',
    'crewPayoutTdsPercent', 'crewCoordinationFeeRupees', 'lateNightDeliveryRupees',
    'paymentTermsDays', 'overdueStopDays', 'staffDiscountPercent', 'latePaymentPercentPerMonth',
    'allowDepositSkipOnClose', 'sessionTimeoutMinutes', 'passwordPolicy', 'dateFormat',
    'decimalPlaces', 'weekStarts', 'operationalDayStart', 'unitAvailabilityRule',
    'rentalTurnaround', 'timeBetweenRentals', 'packingTreeGrouping', 'packingPhotosRequired',
    'evidenceRetentionDays', 'resetNeededNextHours', 'businessPhone', 'ownerWhatsappNumber',
    'defaultPickupTime', 'defaultReturnTime', 'managerApprovalsToOwner', 'paymentHoldEnabled',
    'bookingMinRentalDays', 'bookingMaxRentalDays', 'bookingMinNoticeHours', 'bookingMaxAdvanceDays',
    'bookingRulesScope', 'rentalIntelligenceEnabled'
  ]::text[])
$$;

comment on function public.settings_registry_key(text) is
  'CFG-01 F-1: the shared Settings registry keys (src/lib/settingsStore.ts SETTING_SPECS, minus device and user keys). set_setting writes no other key.';

create or replace function public.settings_value_problem(p_key text, p_value jsonb)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_type text := jsonb_typeof(p_value);
  v_text text := btrim(coalesce(p_value #>> '{}', ''));
  v_num numeric;
begin
  -- Number keys ------------------------------------------------------------------------------
  if p_key in ('vatRatePercent', 'staffDiscountPercent', 'latePaymentPercentPerMonth',
               'crewCoordinationFeeRupees', 'lateNightDeliveryRupees', 'paymentTermsDays',
               'overdueStopDays', 'sessionTimeoutMinutes', 'packingPhotosRequired',
               'evidenceRetentionDays', 'resetNeededNextHours',
               'bookingMinRentalDays', 'bookingMaxRentalDays', 'bookingMinNoticeHours', 'bookingMaxAdvanceDays') then
    if v_type not in ('number', 'string') or v_text !~ '^-?[0-9]+(\.[0-9]+)?$' then
      return 'must be a number';
    end if;
    v_num := v_text::numeric;
    if p_key in ('vatRatePercent', 'staffDiscountPercent', 'latePaymentPercentPerMonth') then
      if v_num < 0 or v_num > 100 then return 'must be between 0 and 100'; end if;
    elsif p_key in ('crewCoordinationFeeRupees', 'lateNightDeliveryRupees') then
      if v_num < 0 then return 'cannot be negative'; end if;
    elsif p_key = 'paymentTermsDays' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 365 then return 'must be a whole number of days from 0 to 365'; end if;
    elsif p_key = 'overdueStopDays' then
      if v_num <> trunc(v_num) or v_num < 1 or v_num > 365 then return 'must be a whole number of days from 1 to 365'; end if;
    elsif p_key = 'sessionTimeoutMinutes' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 480 then return 'must be a whole number of minutes from 0 to 480'; end if;
    elsif p_key = 'packingPhotosRequired' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 20 then return 'must be a whole number from 0 to 20'; end if;
    elsif p_key = 'evidenceRetentionDays' then
      if v_num <> trunc(v_num) or v_num < 0 or (v_num > 0 and v_num < 30) or v_num > 3650 then
        return 'must be 0 (keep) or a whole number of days from 30 to 3650';
      end if;
    elsif p_key = 'resetNeededNextHours' then
      if v_num < 1 or v_num > 72 then return 'must be from 1 to 72 hours'; end if;
    -- Booking rules (0296). 1 / 0 = off; Law 9 already requires at least one day.
    elsif p_key = 'bookingMinRentalDays' then
      if v_num <> trunc(v_num) or v_num < 1 or v_num > 365 then return 'must be a whole number of days from 1 to 365'; end if;
    elsif p_key = 'bookingMaxRentalDays' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 3650 then return 'must be 0 (off) or a whole number of days up to 3650'; end if;
    elsif p_key = 'bookingMinNoticeHours' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 720 then return 'must be 0 (off) or a whole number of hours up to 720'; end if;
    elsif p_key = 'bookingMaxAdvanceDays' then
      if v_num <> trunc(v_num) or v_num < 0 or v_num > 1095 then return 'must be 0 (off) or a whole number of days up to 1095'; end if;
    end if;
    return null;
  end if;

  -- Boolean keys (read by auth_manager_approvals_to_owner(), 0266, and payment_creation_allowed(), 0298)
  if p_key = 'managerApprovalsToOwner' then
    if v_type <> 'boolean' then return 'must be true or false'; end if;
    return null;
  end if;
  if p_key = 'paymentHoldEnabled' then
    if v_type <> 'boolean' then return 'must be true or false'; end if;
    return null;
  end if;

  -- Every remaining key is text ----------------------------------------------------------------
  if v_type <> 'string' then
    return 'must be text';
  end if;
  if length(v_text) > 500 then
    return 'is too long';
  end if;

  if p_key = 'allowDepositSkipOnClose' and v_text not in ('Off', 'On') then return 'must be Off or On'; end if;
  -- RULING 2026-12-18: #649 Rental Intelligence pilot killswitch (Off/On select, org scope)
  if p_key = 'rentalIntelligenceEnabled' and v_text not in ('Off', 'On') then return 'must be Off or On'; end if;
  if p_key = 'passwordPolicy' and v_text not in ('Strict', 'Standard') then return 'is not an allowed choice'; end if;
  if p_key = 'dateFormat' and v_text not in ('D MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD') then return 'is not an allowed choice'; end if;
  if p_key = 'decimalPlaces' and v_text not in ('0 (2 when paise exist)', '2 always') then return 'is not an allowed choice'; end if;
  if p_key = 'weekStarts' and v_text not in ('Sunday', 'Monday') then return 'is not an allowed choice'; end if;
  if p_key = 'unitAvailabilityRule'
     and v_text not in ('Condition only', 'Condition and turnaround', 'Only In Stock') then return 'is not an allowed choice'; end if;
  if p_key = 'rentalTurnaround'
     and v_text not in ('Same-instant handover allowed', 'Turnaround required') then return 'is not an allowed choice'; end if;
  if p_key = 'timeBetweenRentals' and v_text not in ('Account-wide', 'Per product') then return 'is not an allowed choice'; end if;
  if p_key = 'bookingRulesScope'
     and v_text not in ('Online requests only', 'Online requests and staff bookings') then return 'is not an allowed choice'; end if;
  if p_key = 'packingTreeGrouping'
     and v_text not in ('Bundle, then category', 'Category only') then return 'is not an allowed choice'; end if;
  if p_key = 'operationalDayStart' and v_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
    return 'must be a quarter-hour clock time (HH:mm)';
  end if;
  if p_key = 'organisationName' and v_text = '' then return 'cannot be blank'; end if;
  if p_key = 'vatNumber' and v_text <> '' and v_text !~ '^[0-9]{9}$' then return 'must be nine digits'; end if;
  if p_key = 'crewPayoutTdsPercent' and v_text <> '' then
    if v_text !~ '^[0-9]+(\.[0-9]+)?$' or v_text::numeric > 100 then return 'must be blank or a percentage from 0 to 100'; end if;
  end if;
  if p_key in ('defaultPickupTime', 'defaultReturnTime') and v_text <> ''
     and v_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return 'must be blank or a clock time (HH:mm)';
  end if;
  if p_key = 'businessPhone' and v_text <> '' and length(regexp_replace(v_text, '[^0-9]', '', 'g')) < 6 then
    return 'must be blank or a phone number';
  end if;
  if p_key = 'ownerWhatsappNumber' and v_text <> '' and length(regexp_replace(v_text, '[^0-9]', '', 'g')) < 8 then
    return 'must be blank or a full WhatsApp number';
  end if;
  return null;
end;
$$;

comment on function public.settings_value_problem(text, jsonb) is
  'CFG-01 F-1: the registry bounds of src/lib/settingsStore.ts SETTING_SPECS. Null when valid, else the reason.';

-- set_setting: the 0238 body, plus the registry and bounds refusals after the existing checks.
create or replace function public.set_setting(
  p_client_uuid uuid,
  p_key text,
  p_value jsonb,
  p_scope text default 'org',
  p_location_id uuid default null
) returns table (setting_id uuid, value jsonb)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_hist settings_history%rowtype;
  v_row settings%rowtype;
  v_scope text := coalesce(p_scope, 'org');
  v_val_text text;
  v_problem text;
begin
  -- B26: Owner and Admin change operational settings; Manager is refused
  if auth_user_role() not in ('Owner', 'Admin') then
    raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
  end if;
  if p_client_uuid is null then
    raise exception 'GATE:gate.settings.idempotency|A settings change requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z][A-Za-z0-9]{0,63}$' then
    raise exception 'GATE:gate.settings.key|Not a valid setting key.' using errcode = 'P0001';
  end if;
  if p_value is null or jsonb_typeof(p_value) not in ('string', 'number', 'boolean') then
    raise exception 'GATE:gate.settings.value|A setting is a single text, number or yes/no value.' using errcode = 'P0001';
  end if;
  if v_scope not in ('org', 'location') then
    raise exception 'GATE:gate.settings.scope|Scope must be org or location.' using errcode = 'P0001';
  end if;
  if v_scope = 'location' and (p_location_id is null or not settings_location_overridable(p_key)) then
    raise exception 'GATE:gate.settings.not_overridable|This setting applies to the whole business and has no per-location override.' using errcode = 'P0001';
  end if;
  if v_scope = 'org' and p_location_id is not null then
    raise exception 'GATE:gate.settings.scope|An org setting carries no location.' using errcode = 'P0001';
  end if;

  -- Validate operationalDayStart: quarter-hour increments in HH:mm (0238, unchanged error code)
  if p_key = 'operationalDayStart' then
    v_val_text := p_value #>> '{}';
    if v_val_text is null or v_val_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception 'GATE:gate.settings.operational_day_start|Rental day start must be in HH:mm format at 15-minute increments.' using errcode = '22026';
    end if;
  end if;

  -- RULING 2026-12-12 (CFG-01 F-1): only registry keys, only within the registry bounds.
  if not settings_registry_key(p_key) then
    raise exception 'GATE:gate.settings.unknown_key|% is not a setting this build knows.', p_key using errcode = 'P0001';
  end if;
  v_problem := settings_value_problem(p_key, p_value);
  if v_problem is not null then
    raise exception 'GATE:gate.settings.value|% %.', p_key, v_problem using errcode = 'P0001';
  end if;

  select * into v_existing_hist from settings_history h where h.client_uuid = p_client_uuid;
  if found then
    if v_existing_hist.key <> p_key or v_existing_hist.new_value <> p_value
       or v_existing_hist.scope <> v_scope or v_existing_hist.location_id is distinct from p_location_id then
      raise exception 'GATE:gate.settings.idempotency_conflict|Client UUID already belongs to a different change.' using errcode = 'P0001';
    end if;
    return query select v_existing_hist.setting_id, v_existing_hist.new_value;
    return;
  end if;

  select * into v_row from settings s
   where s.key = p_key and s.scope = v_scope
     and coalesce(s.location_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(p_location_id, '00000000-0000-0000-0000-000000000000'::uuid)
   for update;

  if found then
    if v_row.value = p_value then
      return query select v_row.id, v_row.value;   -- no change, no history row
      return;
    end if;
    update settings
       set value = p_value, last_client_uuid = p_client_uuid, updated_by = auth_user_id(), updated_at = now()
     where id = v_row.id;
    return query select v_row.id, p_value;
  else
    insert into settings (key, value, scope, location_id, is_money, last_client_uuid, updated_by)
    values (p_key, p_value, v_scope, p_location_id, settings_is_money_key(p_key), p_client_uuid, auth_user_id())
    returning id into v_row.id;
    return query select v_row.id, p_value;
  end if;
end;
$$;

revoke all on function public.settings_registry_key(text) from public, anon;
revoke all on function public.settings_value_problem(text, jsonb) from public, anon;
grant execute on function public.settings_registry_key(text) to authenticated;
grant execute on function public.settings_value_problem(text, jsonb) to authenticated;

commit;
-- ===== END SECTION 0293 =====

-- ======================================================================================
-- SECTION 0294: 0294_read_booking_for_change_money_and_vat.sql
-- ======================================================================================
-- 0294_read_booking_for_change_money_and_vat.sql
-- CFG-01 second pass (docs/audits/CONFIGURATION_COVERAGE.md §1a).
--
-- 1. Law 6 (N-2 finding): read_booking_for_change (0243) admitted Warehouse, a money-blind role, and
--    returns line rates, crew day rates, accommodation and meals, delivery and fuel charges, discounts
--    and deposit_required — through SECURITY DEFINER, so column grants do not apply. Nothing lets
--    Warehouse save the result: change_booking admits only Owner, Admin, Manager and Coordinator, and
--    rbac.canChangeBooking matches. The read now admits the same four roles. Stricter only (B-1).
-- 2. CFG-01 N-1: the result carries the booking's vat_rate, so the change editor previews the stored
--    rate instead of a hard-coded 13%. The revision hash now includes it; both the read and
--    change_booking's revision check use this same function, so they stay consistent. An editor
--    opened before this migration and saved after it gets the existing "reload" message once.
--
-- Body otherwise identical to 0243. No figure, default or capability is added.
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0294. N-5: written, not applied.
-- REVERT: re-run the 0243 definition of public.read_booking_for_change.

begin;

create or replace function public.read_booking_for_change(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  b bookings;
  result jsonb;
  line_rows jsonb;
  crew_rows jsonb;
  transport_row jsonb;
  discounts jsonb;
  v_role text;
begin
  v_role := auth_user_role();
  -- RULING 2026-12-12 (CFG-01 N-2): Warehouse removed. This read returns line rates, crew day rates,
  -- delivery charges, discounts and the deposit; Warehouse is money-blind (Law 6, N-1) and
  -- change_booking already refuses it (C+ only), as does rbac.canChangeBooking.
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'You cannot edit this booking.' using errcode = '42501';
  end if;

  select * into b from bookings where id::text = p_id or booking_no = p_id;
  if b.id is null then
    raise exception 'Booking not found.';
  end if;

  if b.cancelled_at is not null then
    raise exception 'Cancelled bookings cannot be edited.';
  end if;

  if b.stage in ('Returned', 'Closed') or b.closed_at is not null then
    raise exception 'Returned or closed bookings cannot be edited. Use operational corrections.';
  end if;

  select coalesce(jsonb_agg(
    record_editor_private.pick(to_jsonb(l), array[
      'id', 'client_uuid', 'parent_line_id', 'line_type', 'product_id', 'bundle_id',
      'description', 'qty', 'days', 'rate', 'discount_amount', 'is_included',
      'service_basis', 'line_note', 'sort_order'
    ]) || jsonb_build_object(
      'name', coalesce(l.description, p.name, k.name),
      'parent_client_uuid', parent.client_uuid,
      'is_packed', exists (
        select 1 from packing_lines pl
         where pl.booking_line_id = l.id and pl.state = 'Packed'
      ) or (
        b.stage in ('Packed', 'On Rent') and exists (
          select 1 from booking_line_units blu
           where blu.booking_line_id = l.id and blu.released_at is null
        )
      )
    ) order by l.sort_order, l.id
  ), '[]'::jsonb) into line_rows
  from booking_lines l
  left join products p on p.id = l.product_id
  left join bundles k on k.id = l.bundle_id
  left join booking_lines parent on parent.id = l.parent_line_id
  where l.booking_id = b.id and l.voided_at is null;

  select coalesce(jsonb_agg(
    record_editor_private.pick(to_jsonb(c), array[
      'id', 'client_uuid', 'crew_member_id', 'name', 'crew_role', 'phone',
      'day_rate', 'days', 'overtime', 'accommodation', 'meals'
    ]) order by c.id
  ), '[]'::jsonb) into crew_rows
  from booking_crew_lines c
  where c.booking_id = b.id and c.voided_at is null;

  select record_editor_private.pick(to_jsonb(t), array[
    'id', 'vehicle', 'number_plate', 'driver_contact', 'delivery_charge', 'fuel_charge', 'special_instructions'
  ]) into transport_row
  from booking_transport t
  where t.booking_id = b.id;

  select coalesce(jsonb_agg(
    jsonb_build_object('id', id, 'percent', percent) order by id
  ), '[]'::jsonb) into discounts
  from booking_discounts
  where booking_id = b.id;

  result := jsonb_build_object(
    'id', b.id,
    'code', b.booking_no,
    'stage', b.stage,
    'parent_booking_id', b.parent_booking_id,
    'rental_day_start', b.rental_day_start,
    -- CFG-01 N-1: the booking's own VAT rate, so the change editor previews the rate the booking
    -- was priced at instead of a hard-coded 13%. Every caller admitted above is money-visible.
    'vat_rate', b.vat_rate,
    'values', record_editor_private.pick(to_jsonb(b), array[
      'client_id', 'contact_id', 'branch_id', 'project', 'project_name', 'shoot_location',
      'project_type', 'project_type_other', 'pickup_at', 'return_at',
      'delivery_type', 'pickup_location', 'return_location', 'deposit_required',
      'parent_booking_id', 'rental_day_start'
    ]),
    'lines', line_rows,
    'crew', crew_rows,
    'transport', transport_row,
    'discounts', discounts
  );

  return result || jsonb_build_object(
    'revision', md5((result || jsonb_build_object('updated_at', b.updated_at, 'version', b.version))::text)
  );
end;
$$;

revoke all on function public.read_booking_for_change(text) from public, anon;
grant execute on function public.read_booking_for_change(text) to authenticated;

commit;
-- ===== END SECTION 0294 =====

-- ======================================================================================
-- SECTION 0296: 0296_booking_rules.sql
-- ======================================================================================
-- 0296_booking_rules.sql
-- CFG-04 booking rules (docs/audits/COMPETITOR_CONFIGURATION_BENCHMARK.md §3 "Adopt" 1–2).
-- Owner-configurable limits on how long and how far ahead a booking may be, enforced by the database.
--
-- Settings (all organisation-wide, not money; registry: src/lib/settingsStore.ts, bounds: 0293):
--   bookingMinRentalDays   1  = no extra rule (Law 9 already requires at least 1 day). 1–365.
--   bookingMaxRentalDays   0  = off. 0–3650.
--   bookingMinNoticeHours  0  = off. 0–720. Online requests only (see below).
--   bookingMaxAdvanceDays  0  = off. 0–1095.
--   bookingRulesScope      'Online requests only' (default) | 'Online requests and staff bookings'.
--
-- Every default leaves behaviour exactly as today: no rule is on until the owner turns it on.
-- RULING 2026-12-12 engineering (E-6): the mechanism only; no limit is chosen here (B-5).
--
-- Where it is enforced
--   1. booking_requests (online requests from submit_booking_request): every rule.
--      A request has dates, not times, so its rental days are (end - start + 1) — the same count
--      submit_booking_request already prices with (0265) — and its pickup instant is the start of
--      the rental day on start_date (operationalDayStart, Kathmandu time).
--   2. bookings, only when bookingRulesScope = 'Online requests and staff bookings', and only for a
--      signed-in staff write (auth_user_role() is not null). System and import writes, such as the
--      Booqable bridge, are never refused. Minimum notice does NOT apply to staff bookings: staff
--      take walk-ins and confirm online requests after they arrive, and a notice rule measured at
--      confirmation would refuse a request that met it when it was made.
--      Rental days use the booking's own rental_day_start (0238), exactly like rentalDaysBetween().
--   Inserts only. Changing an existing booking's dates is a staff decision (change_booking) and
--   rules apply prospectively (contract §6).
--
-- Not done here (recorded as CFG-D11): products.min_rental_days is stored and editable on every
-- product but enforced nowhere. Turning it on could refuse bookings for existing products.
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0296. N-5: written, not applied.
-- REVERT: drop trigger trg_bookings_booking_rules on public.bookings;
--         drop trigger trg_booking_requests_booking_rules on public.booking_requests;
--         drop function public.trg_bookings_booking_rules(); drop function public.trg_booking_requests_booking_rules();
--         drop function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean);
--         drop function public.booking_rule_number(jsonb, numeric); drop function public.rental_days_between(timestamptz, timestamptz, integer);

begin;

-- The SQL twin of src/lib/rentalDays.ts rentalDaysBetween(). Half-open [pickup, return), shifted by
-- the rental-day start (minutes after Kathmandu midnight). Minimum 1 day (Law 9).
create or replace function public.rental_days_between(
  p_pickup timestamptz,
  p_return timestamptz,
  p_day_start_minutes integer default 360
) returns integer
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case
    when p_pickup is null or p_return is null or p_return <= p_pickup then null
    else greatest(
      1,
      (floor(((extract(epoch from p_return) * 1000) - 1 - ((coalesce(p_day_start_minutes, 360) - 345) * 60000)) / 86400000)
       - floor(((extract(epoch from p_pickup) * 1000) - ((coalesce(p_day_start_minutes, 360) - 345) * 60000)) / 86400000)
       + 1)::integer
    )
  end
$$;

comment on function public.rental_days_between(timestamptz, timestamptz, integer) is
  'Rental days for [pickup, return) under a rental-day start in minutes after Kathmandu midnight. Twin of rentalDaysBetween() in src/lib/rentalDays.ts.';

-- A booking-rule setting value as a whole number, or the default when it is missing or not a number.
create or replace function public.booking_rule_number(p_value jsonb, p_default numeric)
returns numeric
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case when (p_value #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$' then (p_value #>> '{}')::numeric else p_default end
$$;

-- The first rule a booking breaks, as 'code|message', or null when it breaks none.
create or replace function public.booking_rules_problem(
  p_rental_days integer,
  p_pickup timestamptz,
  p_now timestamptz,
  p_check_notice boolean
) returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_min_days numeric := 1;
  v_max_days numeric := 0;
  v_notice_h numeric := 0;
  v_advance_d numeric := 0;
begin
  select booking_rule_number(s.value, 1) into v_min_days from settings s
   where s.key = 'bookingMinRentalDays' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_max_days from settings s
   where s.key = 'bookingMaxRentalDays' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_notice_h from settings s
   where s.key = 'bookingMinNoticeHours' and s.scope = 'org' and s.location_id is null;
  select booking_rule_number(s.value, 0) into v_advance_d from settings s
   where s.key = 'bookingMaxAdvanceDays' and s.scope = 'org' and s.location_id is null;
  v_min_days := coalesce(v_min_days, 1);
  v_max_days := coalesce(v_max_days, 0);
  v_notice_h := coalesce(v_notice_h, 0);
  v_advance_d := coalesce(v_advance_d, 0);
  if p_rental_days is not null and v_min_days > 1 and p_rental_days < v_min_days then
    return 'min_days|Bookings must be at least ' || v_min_days::integer || ' rental days.';
  end if;
  if p_rental_days is not null and v_max_days > 0 and p_rental_days > v_max_days then
    return 'max_days|Bookings can be at most ' || v_max_days::integer || ' rental days.';
  end if;
  if p_check_notice and p_pickup is not null and v_notice_h > 0
     and p_pickup < p_now + make_interval(secs => (v_notice_h * 3600)::double precision) then
    return 'min_notice|Pickup must be at least ' || v_notice_h::integer || ' hours from now.';
  end if;
  if p_pickup is not null and v_advance_d > 0
     and p_pickup > p_now + make_interval(days => v_advance_d::integer) then
    return 'max_advance|Bookings can start at most ' || v_advance_d::integer || ' days ahead.';
  end if;
  return null;
end;
$$;

-- 1. Online requests ------------------------------------------------------------------------------
create or replace function public.trg_booking_requests_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start_text text;
  v_pickup timestamptz;
  v_problem text;
begin
  select coalesce(
           (select s.value #>> '{}' from settings s
             where s.key = 'operationalDayStart' and s.scope = 'org' and s.location_id is null),
           '06:00')
    into v_start_text;
  if v_start_text !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    v_start_text := '06:00';
  end if;
  v_pickup := (NEW.start_date::timestamp + v_start_text::time) at time zone 'Asia/Kathmandu';

  v_problem := booking_rules_problem((NEW.end_date - NEW.start_date) + 1, v_pickup, now(), true);
  if v_problem is not null then
    raise exception 'GATE:gate.booking_rules.%', v_problem using errcode = 'P0001';
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_booking_requests_booking_rules on public.booking_requests;
create trigger trg_booking_requests_booking_rules
  before insert on public.booking_requests
  for each row execute function public.trg_booking_requests_booking_rules();

-- 2. Staff bookings (opt-in) ----------------------------------------------------------------------
create or replace function public.trg_bookings_booking_rules()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text;
  v_problem text;
begin
  select s.value #>> '{}' into v_scope
    from settings s
   where s.key = 'bookingRulesScope' and s.scope = 'org' and s.location_id is null;
  if coalesce(v_scope, 'Online requests only') <> 'Online requests and staff bookings' then
    return NEW;
  end if;
  if auth_user_role() is null then
    return NEW;   -- system, import and bridge writes are never refused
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

drop trigger if exists trg_bookings_booking_rules on public.bookings;
create trigger trg_bookings_booking_rules
  before insert on public.bookings
  for each row execute function public.trg_bookings_booking_rules();

-- The two pure helpers are only called inside the SECURITY DEFINER functions above,
-- so anonymous callers need no direct EXECUTE (function-leak gate, check:pglite).
revoke all on function public.rental_days_between(timestamptz, timestamptz, integer) from public, anon;
revoke all on function public.booking_rule_number(jsonb, numeric) from public, anon;
revoke all on function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean) from public, anon;
revoke all on function public.trg_booking_requests_booking_rules() from public, anon;
revoke all on function public.trg_bookings_booking_rules() from public, anon;
grant execute on function public.rental_days_between(timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.booking_rules_problem(integer, timestamptz, timestamptz, boolean) to authenticated;

commit;
-- ===== END SECTION 0296 =====

-- ======================================================================================
-- SECTION 0297: 0297_settings_revisions_and_reasons.sql
-- ======================================================================================
-- 0297_settings_revisions_and_reasons.sql
-- CFG-03 (docs/architecture/CONFIGURATION_FIRST.md §5): no silent overwrite between two administrators,
-- and a reason recorded with a settings change.
--
-- 1. settings.revision: starts at 1, +1 on every change. Returned by set_setting and readable with the row.
-- 2. set_setting(..., p_expected_revision, p_reason): when the caller says which revision it saw and the row
--    has moved on, the save is refused with who changed it and when (GATE:gate.settings.stale). With no
--    revision the call behaves exactly as before, so scripts and older screens keep working.
--    The reason is optional (at most 500 characters) and is copied into settings_history. Whether it should
--    be REQUIRED for money or security settings is decision CFG-D13: a required field adds a step (R-39).
-- 3. settings_history.reason and .revision: written by the existing history trigger, still append-only.
--
-- The set_setting body is 0293's, plus the revision check and the columns. The Rental Intelligence pilot switch takes the same Owner and Admin gate as every setting (R-1219.5). The old five-argument function is
-- dropped first: a second overload with defaults would make every existing call ambiguous.
--
-- RULING 2026-12-13 (engineering E-7, not an owner ruling): stale settings saves are refused; reason optional (CFG-D13).
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0297. N-5: written, not applied.
-- REVERT: drop function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text);
--         re-run the 0293 definition of set_setting and its grants;
--         restore the 0158 settings_write_history(); the added columns can stay (nothing else reads them).

begin;

alter table public.settings add column if not exists revision bigint not null default 1;
alter table public.settings add column if not exists last_reason text;
alter table public.settings_history add column if not exists reason text;
alter table public.settings_history add column if not exists revision bigint;

-- The 0158 trigger, now also copying the reason and the revision. Still the only writer of history.
create or replace function public.settings_write_history()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into settings_history (client_uuid, setting_id, key, scope, location_id, old_value, new_value, changed_by, reason, revision)
  values (
    coalesce(NEW.last_client_uuid, gen_random_uuid()), NEW.id, NEW.key, NEW.scope, NEW.location_id,
    case when TG_OP = 'UPDATE' then OLD.value else null end,
    NEW.value, NEW.updated_by, NEW.last_reason, NEW.revision
  );
  return NEW;
end;
$$;

revoke all on function public.settings_write_history() from public, anon, authenticated;

drop function if exists public.set_setting(uuid, text, jsonb, text, uuid);

create function public.set_setting(
  p_client_uuid uuid,
  p_key text,
  p_value jsonb,
  p_scope text default 'org',
  p_location_id uuid default null,
  p_expected_revision bigint default null,
  p_reason text default null
) returns table (setting_id uuid, value jsonb, setting_revision bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_hist settings_history%rowtype;
  v_row settings%rowtype;
  v_scope text := coalesce(p_scope, 'org');
  v_val_text text;
  v_problem text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_current_revision bigint;
  v_changed_by text;
begin
  -- B26: Owner and Admin change operational settings; Manager is refused
  if auth_user_role() not in ('Owner', 'Admin') then
    raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
  end if;
  -- RULING 2026-12-19: R-1219.5 (O-75): the Rental Intelligence pilot switch takes this same Owner and Admin gate. The R-1219.4 Owner-only check is removed.
  if p_client_uuid is null then
    raise exception 'GATE:gate.settings.idempotency|A settings change requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z][A-Za-z0-9]{0,63}$' then
    raise exception 'GATE:gate.settings.key|Not a valid setting key.' using errcode = 'P0001';
  end if;
  if p_value is null or jsonb_typeof(p_value) not in ('string', 'number', 'boolean') then
    raise exception 'GATE:gate.settings.value|A setting is a single text, number or yes/no value.' using errcode = 'P0001';
  end if;
  if v_scope not in ('org', 'location') then
    raise exception 'GATE:gate.settings.scope|Scope must be org or location.' using errcode = 'P0001';
  end if;
  if v_scope = 'location' and (p_location_id is null or not settings_location_overridable(p_key)) then
    raise exception 'GATE:gate.settings.not_overridable|This setting applies to the whole business and has no per-location override.' using errcode = 'P0001';
  end if;
  if v_scope = 'org' and p_location_id is not null then
    raise exception 'GATE:gate.settings.scope|An org setting carries no location.' using errcode = 'P0001';
  end if;

  -- Validate operationalDayStart: quarter-hour increments in HH:mm (0238, unchanged error code)
  if p_key = 'operationalDayStart' then
    v_val_text := p_value #>> '{}';
    if v_val_text is null or v_val_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception 'GATE:gate.settings.operational_day_start|Rental day start must be in HH:mm format at 15-minute increments.' using errcode = '22026';
    end if;
  end if;

  -- RULING 2026-12-12 (CFG-01 F-1): only registry keys, only within the registry bounds.
  if not settings_registry_key(p_key) then
    raise exception 'GATE:gate.settings.unknown_key|% is not a setting this build knows.', p_key using errcode = 'P0001';
  end if;
  v_problem := settings_value_problem(p_key, p_value);
  if v_problem is not null then
    raise exception 'GATE:gate.settings.value|% %.', p_key, v_problem using errcode = 'P0001';
  end if;

  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'GATE:gate.settings.reason|A reason is at most 500 characters.' using errcode = 'P0001';
  end if;

  select * into v_existing_hist from settings_history h where h.client_uuid = p_client_uuid;
  if found then
    if v_existing_hist.key <> p_key or v_existing_hist.new_value <> p_value
       or v_existing_hist.scope <> v_scope or v_existing_hist.location_id is distinct from p_location_id then
      raise exception 'GATE:gate.settings.idempotency_conflict|Client UUID already belongs to a different change.' using errcode = 'P0001';
    end if;
    return query select v_existing_hist.setting_id, v_existing_hist.new_value, v_existing_hist.revision;
    return;
  end if;

  select * into v_row from settings s
   where s.key = p_key and s.scope = v_scope
     and coalesce(s.location_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(p_location_id, '00000000-0000-0000-0000-000000000000'::uuid)
   for update;

  -- RULING 2026-12-13 (CFG-03, E-7): optimistic concurrency. A caller that says which revision it saw
  -- is refused when someone else has saved since, instead of silently overwriting them. A caller that
  -- sends no revision (older screens, scripts) behaves exactly as before.
  v_current_revision := case when found then v_row.revision else 0 end;
  if p_expected_revision is not null and p_expected_revision <> v_current_revision then
    select coalesce(nullif(u.full_name, ''), 'another user') into v_changed_by from users u where u.id = v_row.updated_by;
    raise exception 'GATE:gate.settings.stale|This setting was changed by % at % (Kathmandu time) after you opened it. Their value is shown; keep it or save yours.',
      coalesce(v_changed_by, 'another user'),
      to_char(coalesce(v_row.updated_at, now()) at time zone 'Asia/Kathmandu', 'DD Mon HH24:MI')
      using errcode = 'P0001';
  end if;

  if v_current_revision > 0 then
    if v_row.value = p_value then
      return query select v_row.id, v_row.value, v_row.revision;   -- no change, no history row
      return;
    end if;
    update settings s
       set value = p_value, last_client_uuid = p_client_uuid, updated_by = auth_user_id(), updated_at = now(),
           revision = s.revision + 1, last_reason = v_reason
     where s.id = v_row.id;
    return query select v_row.id, p_value, v_row.revision + 1;
  else
    insert into settings (key, value, scope, location_id, is_money, last_client_uuid, updated_by, revision, last_reason)
    values (p_key, p_value, v_scope, p_location_id, settings_is_money_key(p_key), p_client_uuid, auth_user_id(), 1, v_reason)
    returning id into v_row.id;
    return query select v_row.id, p_value, 1::bigint;
  end if;
end;
$$;

revoke all on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) from public, anon;
grant execute on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) to authenticated;

commit;
-- ===== END SECTION 0297 =====

-- ======================================================================================
-- SECTION 0298: 0298_payment_security_rpc_hardening.sql
-- ======================================================================================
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
-- ===== END SECTION 0298 =====

-- ======================================================================================
-- SECTION 0300: 0300_identity_doc_privacy_hardening.sql
-- ======================================================================================
-- =============================================================================
-- 0300_identity_doc_privacy_hardening.sql
-- SEC-F03 / #447: Identity Document Privacy Hardening (R-03 repaired)
--
-- Repairs from quarantined phase3-security draft:
--   1. Preserves 0181's column-level masking on collateral_documents and
--      collateral_documents_v. It does NOT narrow who can read the rows: any
--      staff member in the branch, Driver and Technician included, can still
--      read the non-sensitive columns (0181). PERMISSIONS §10 hides identity
--      documents from Floor and Driver; that rule is not built here.
--   2. Prohibits direct INSERT/UPDATE/DELETE and token_hash SELECT on
--      document_access_tokens; mutations occur solely via SECURITY DEFINER RPCs.
--   3. Enforces auth_is_staff() + role + branch scope inside
--      create_document_access_token, verify_document_access_token,
--      revoke_document_access_token, and log_collateral_document_access.
--   4. Makes verify_document_access_token atomic (single UPDATE ... WHERE
--      access_count < max_accesses RETURNING *) to prevent TOCTOU replay.
-- =============================================================================

begin;

-- 1. Branch-scoped helper for document access authority
create or replace function public.auth_can_access_doc_in_branch(p_document_type text, p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
    and (
      (
        p_document_type = 'collateral'
        and exists (
          select 1 from public.collateral_documents cd
          join public.bookings b on b.id = cd.booking_id
          where cd.id = p_document_id
            and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
        )
      )
      or
      (
        p_document_type = 'evidence'
        and exists (
          select 1 from public.evidence_files ef
          join public.evidence_references er on er.evidence_file_id = ef.id
          left join public.operation_sessions os on os.id = er.session_id
          join public.bookings b on b.id = coalesce(er.booking_id, os.booking_id)
          where ef.id = p_document_id
            and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
        )
      )
    );
$$;

revoke all on function public.auth_can_access_doc_in_branch(text, uuid) from public, anon;
grant execute on function public.auth_can_access_doc_in_branch(text, uuid) to authenticated;

-- 2. Expiring document access tokens (RPC-only writes, token_hash hidden)
create table if not exists public.document_access_tokens (
  id uuid not null default gen_random_uuid() primary key,
  client_uuid text not null unique,
  document_type text not null check (document_type in ('collateral', 'evidence')),
  document_id uuid not null,
  token_hash text not null,
  expires_at timestamptz not null,
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  accessed_at timestamptz,
  access_count integer not null default 0,
  max_accesses integer not null default 1,
  revoked_at timestamptz,
  revoked_by uuid references public.users(id)
);

create index if not exists idx_document_access_tokens_hash on public.document_access_tokens(token_hash) where revoked_at is null;
create index if not exists idx_document_access_tokens_doc on public.document_access_tokens(document_type, document_id);
create index if not exists idx_document_access_tokens_expires on public.document_access_tokens(expires_at) where revoked_at is null;

alter table public.document_access_tokens enable row level security;

revoke all on public.document_access_tokens from public, anon, authenticated;
grant select (
  id, client_uuid, document_type, document_id,
  expires_at, created_by, created_at,
  accessed_at, access_count, max_accesses,
  revoked_at, revoked_by
) on public.document_access_tokens to authenticated;

drop policy if exists document_access_tokens_select on public.document_access_tokens;
create policy document_access_tokens_select on public.document_access_tokens
  for select
  to authenticated
  using (public.auth_can_access_doc_in_branch(document_type, document_id));

-- 3. RPC: create_document_access_token
create or replace function public.create_document_access_token(
  p_document_type text,
  p_document_id uuid,
  p_expires_in_hours integer default 24,
  p_max_accesses integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_token_id uuid;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.rbac.money_denied|Forbidden: insufficient role to create document access tokens.'
      using errcode = '42501';
  end if;

  if p_document_type not in ('collateral', 'evidence') then
    raise exception 'GATE:gate.doc.invalid_type|Document type must be collateral or evidence.';
  end if;

  if p_document_id is null then
    raise exception 'GATE:gate.doc.missing_id|Document ID is required.';
  end if;

  if p_expires_in_hours < 1 or p_expires_in_hours > 168 then
    raise exception 'GATE:gate.doc.invalid_expiry|Expiry must be between 1 and 168 hours.';
  end if;

  if p_max_accesses < 1 or p_max_accesses > 10 then
    raise exception 'GATE:gate.doc.invalid_max_accesses|Max accesses must be between 1 and 10.';
  end if;

  if not public.auth_can_access_doc_in_branch(p_document_type, p_document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  v_expires_at := now() + (p_expires_in_hours || ' hours')::interval;

  insert into public.document_access_tokens (
    client_uuid,
    document_type,
    document_id,
    token_hash,
    expires_at,
    created_by,
    max_accesses
  ) values (
    gen_random_uuid()::text,
    p_document_type,
    p_document_id,
    v_token_hash,
    v_expires_at,
    auth.uid(),
    p_max_accesses
  ) returning id into v_token_id;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Create', 'Informational', 'Success',
    'document_access_tokens', v_token_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'create_token', 'document_type', p_document_type, 'document_id', p_document_id, 'expires_at', v_expires_at, 'max_accesses', p_max_accesses)
  );

  return jsonb_build_object(
    'success', true,
    'token_id', v_token_id,
    'token', v_token,
    'expires_at', v_expires_at,
    'max_accesses', p_max_accesses
  );
end;
$$;

revoke all on function public.create_document_access_token(text, uuid, integer, integer) from public, anon;
grant execute on function public.create_document_access_token(text, uuid, integer, integer) to authenticated;

-- 4. RPC: verify_document_access_token (atomic, role + branch scoped)
create or replace function public.verify_document_access_token(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token_hash text;
  v_token_record public.document_access_tokens;
  v_updated public.document_access_tokens;
  v_doc_info jsonb;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.auth.unauthorized|Forbidden: insufficient role to verify document access tokens.'
      using errcode = '42501';
  end if;

  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object('valid', false, 'reason', 'missing_token');
  end if;

  v_token_hash := encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  select * into v_token_record
    from public.document_access_tokens
   where token_hash = v_token_hash
   limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;

  if not public.auth_can_access_doc_in_branch(v_token_record.document_type, v_token_record.document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  if v_token_record.revoked_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'revoked', 'revoked_at', v_token_record.revoked_at);
  end if;

  if now() > v_token_record.expires_at then
    return jsonb_build_object('valid', false, 'reason', 'expired', 'expires_at', v_token_record.expires_at);
  end if;

  -- Atomic redemption prevents concurrent bypass of max_accesses
  update public.document_access_tokens
     set access_count = access_count + 1,
         accessed_at = coalesce(accessed_at, now())
   where id = v_token_record.id
     and revoked_at is null
     and now() <= expires_at
     and access_count < max_accesses
   returning * into v_updated;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'max_accesses_exceeded');
  end if;

  if v_updated.document_type = 'collateral' then
    select jsonb_build_object(
      'document_id', cd.id,
      'document_type', 'collateral',
      'booking_id', cd.booking_id,
      'collateral_type', cd.collateral_type,
      'document_number_masked', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.document_number else '••••-••••-' || right(cd.document_number, 4) end,
      'evidence_file_id', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.evidence_file_id else null end
    ) into v_doc_info
    from public.collateral_documents cd
    where cd.id = v_updated.document_id;
  else
    select jsonb_build_object(
      'document_id', ef.id,
      'document_type', 'evidence',
      'booking_id', coalesce(er.booking_id, os.booking_id),
      'storage_path', ef.storage_path,
      'format', ef.format,
      'media_type', ef.media_type,
      'captured_at', ef.captured_at
    ) into v_doc_info
    from public.evidence_files ef
    left join public.evidence_references er on er.evidence_file_id = ef.id
    left join public.operation_sessions os on os.id = er.session_id
    where ef.id = v_updated.document_id
    limit 1;
  end if;

  if v_doc_info is null then
    return jsonb_build_object('valid', false, 'reason', 'document_not_found');
  end if;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Download', 'Informational', 'Success',
    'document_access_tokens', v_updated.id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'access_token_used', 'document_type', v_updated.document_type, 'document_id', v_updated.document_id, 'access_count', v_updated.access_count)
  );

  return jsonb_build_object(
    'valid', true,
    'document', v_doc_info,
    'expires_at', v_updated.expires_at,
    'accesses_remaining', v_updated.max_accesses - v_updated.access_count
  );
end;
$$;

revoke all on function public.verify_document_access_token(text) from public, anon;
grant execute on function public.verify_document_access_token(text) to authenticated;

-- 5. RPC: revoke_document_access_token (role + branch scoped)
create or replace function public.revoke_document_access_token(
  p_token_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token public.document_access_tokens;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.auth.unauthorized|Forbidden: insufficient role to revoke document access tokens.'
      using errcode = '42501';
  end if;

  if p_token_id is null then
    raise exception 'GATE:gate.doc.missing_token_id|Token ID is required.';
  end if;

  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'GATE:gate.doc.revoke_reason|Revocation requires a reason of at least 10 characters.';
  end if;

  select * into v_token
    from public.document_access_tokens
   where id = p_token_id
   limit 1;

  if not found or not public.auth_can_access_doc_in_branch(v_token.document_type, v_token.document_id) then
    raise exception 'GATE:gate.doc.token_not_found|Token not found or access denied.'
      using errcode = '42501';
  end if;

  if v_token.revoked_at is not null then
    return jsonb_build_object('success', true, 'already_revoked', true, 'revoked_at', v_token.revoked_at);
  end if;

  update public.document_access_tokens
     set revoked_at = now(),
         revoked_by = auth.uid()
   where id = p_token_id;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Update', 'Informational', 'Success',
    'document_access_tokens', p_token_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'revoke_token', 'reason', p_reason)
  );

  return jsonb_build_object('success', true, 'revoked_at', now());
end;
$$;

revoke all on function public.revoke_document_access_token(uuid, text) from public, anon;
grant execute on function public.revoke_document_access_token(uuid, text) to authenticated;

-- 6. RPC: log_collateral_document_access (role + branch scoped)
create or replace function public.log_collateral_document_access(
  p_document_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.auth_can_access_doc_in_branch('collateral', p_document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Download', 'Informational', 'Success',
    'collateral_documents_v', p_document_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'view_collateral_document', 'document_id', p_document_id)
  );
end;
$$;

revoke all on function public.log_collateral_document_access(uuid) from public, anon;
grant execute on function public.log_collateral_document_access(uuid) to authenticated;

commit;

-- RULING 2026-12-20: REVERT block for 0300 drops the four document-token and collateral-access RPCs, the auth_can_access_doc_in_branch helper and its policy; no earlier migration defines them, so none is restored. document_access_tokens is kept.
-- REVERT BEGIN
-- begin;
-- drop policy if exists document_access_tokens_select on public.document_access_tokens;
-- drop function if exists public.log_collateral_document_access(uuid);
-- drop function if exists public.revoke_document_access_token(uuid, text);
-- drop function if exists public.verify_document_access_token(text);
-- drop function if exists public.create_document_access_token(text, uuid, integer, integer);
-- drop function if exists public.auth_can_access_doc_in_branch(text, uuid);
-- drop index if exists public.idx_document_access_tokens_expires;
-- drop index if exists public.idx_document_access_tokens_doc;
-- drop index if exists public.idx_document_access_tokens_hash;
-- revoke all on public.document_access_tokens from public, anon, authenticated;
-- commit;
-- REVERT KEEPS table public.document_access_tokens
-- REVERT END
-- ===== END SECTION 0300 =====

-- ======================================================================================
-- SECTION 0301: 0301_partial_pickup_quantity_guards.sql
-- ======================================================================================
begin;  -- added by the bundle (the file has no begin/commit)
begin;

-- =============================================================================
-- Migration 0301 (was 0298; 0298-0300 are reserved for the security set, 16 Dec): partial pickup quantity guards (T3-19 family, #443 lineage)
--
-- Recovered from archived checkpoint #503 (pinned commit 08d94c46, branch
-- wip/partial-pickup-quantity-20261127, original file 20261126153000_guard_
-- partial_pickup_quantity.sql). Reconciled 14 Dec 2026 against main@9a06308f:
-- the guard machinery is absent from main; engine recovery ships in the same
-- change. SQL body preserved verbatim except this header, the file number and the begin/commit wrapper.
-- Renumbered 0296 -> 0298 on 14 Dec: open draft PR #636 (CFG part 2) had
-- already claimed 0296-0297 for booking rules and settings revisions; the
-- later lane renumbers per the ledger rule.
--
-- What it adds (all fail-closed, security_invoker, least privilege):
--   * idx_session_line_movements_reverses -- correction lookup index.
--   * handover_pickup_totals view -- net physical pickups per booking line
--     (original minus corrections), security_invoker, RLS preserved.
--   * booking_stage_transitions.handover_session_id + bind trigger -- binds a
--     Packed -> On Rent transition to the open handover session at insert.
--   * handover_resumable_sessions view -- open sessions with unreversed
--     pickups, plus transition-linked recoverable sessions.
--   * guard_quantity_pickup_total trigger -- serializes pickups under the
--     booking lock; refuses over-pickup, double unit pickup, bad corrections.
--   * guard_missing_handover_after_pickup trigger -- a fully picked line
--     cannot be recorded Missing.
--   * sync_handover_line_from_pickup trigger -- commits the handover_lines
--     projection in the same transaction as its movement.
--   * finish_handover_after_transition(p_booking_id, p_session_id) RPC --
--     repairs only a session whose own completion key moved the booking to
--     On Rent; least-privilege grants; role-checked.
--
-- Idempotency: client_uuid retries are preserved (guard returns NEW when the
-- movement's client_uuid already exists). Lock order: booking first, then
-- line -- matching the existing cancellation/pickup guard.
--
-- N-5: written and numbered in docs/plans/MIGRATION_LEDGER.md (0301, claimed
-- by feat/glm-checkpoint-recovery-20261214). Never applied to live by an
-- agent; Babin applies after the backup protocol.
-- =============================================================================

-- #443: serialize quantity pickups against the booked line and reject
-- movements that would take more than the line's booked quantity.
create index idx_session_line_movements_reverses
  on public.session_line_movements (reverses_movement_id)
  where reverses_movement_id is not null;

-- The read model uses the same original-and-correction arithmetic as the
-- guard. It carries only booking-line identifiers and physical quantities;
-- security_invoker preserves both source tables' row-level policies.
create view public.handover_pickup_totals
with (security_invoker = true) as
select m.booking_line_id,
       sum(m.qty - coalesce(r.reversed_qty, 0))::bigint as picked_qty
  from public.session_line_movements m
  join public.operation_sessions s on s.id = m.session_id
  left join lateral (
    select sum(reversal.qty) as reversed_qty
      from public.session_line_movements reversal
     where reversal.reverses_movement_id = m.id
  ) r on true
 where s.operation = 'Handover'
   and m.resulting_item_state = 'Picked Up'
   and m.reverses_movement_id is null
 group by m.booking_line_id;

revoke all on public.handover_pickup_totals from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.handover_pickup_totals from authenticated;
revoke maintain on public.handover_pickup_totals from anon, authenticated, public;
grant select on public.handover_pickup_totals to authenticated;

-- Bind a new transition to an already-open session at insertion time. A
-- later session cannot claim a historical transition by copying its key.
alter table public.booking_stage_transitions
  add column handover_session_id uuid references public.operation_sessions(id);
create function public.bind_handover_transition_session()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  NEW.handover_session_id := null;
  if NEW.from_stage = 'Packed' and NEW.to_stage = 'On Rent' and not NEW.is_reversal then
    select s.id into NEW.handover_session_id from public.operation_sessions s
     where s.booking_id = NEW.booking_id and s.operation = 'Handover'
       and s.state = 'In Progress' and s.client_uuid = NEW.client_uuid;
  end if;
  return NEW;
end
$$;

create trigger trg_bind_handover_transition_session
before insert on public.booking_stage_transitions
for each row execute function public.bind_handover_transition_session();

-- An open session with an unreversed pickup can finish without new marks.
-- A transition-linked On Rent session can also be recovered after a lost seal.
create view public.handover_resumable_sessions
with (security_invoker = true) as
select s.id as session_id, s.booking_id
  from public.operation_sessions s
  join public.session_line_movements m on m.session_id = s.id
  left join lateral (
    select coalesce(sum(reversal.qty), 0) as reversed_qty
      from public.session_line_movements reversal where reversal.reverses_movement_id = m.id
  ) r on true
 where s.operation = 'Handover' and s.state = 'In Progress'
   and m.resulting_item_state = 'Picked Up' and m.reverses_movement_id is null
group by s.id, s.booking_id
having sum(m.qty - r.reversed_qty) > 0
union
select s.id as session_id, s.booking_id
  from public.operation_sessions s
  join public.bookings b on b.id = s.booking_id and b.stage = 'On Rent'
  join public.booking_stage_transitions t on t.booking_id = s.booking_id and t.client_uuid = s.client_uuid and t.handover_session_id = s.id
 where s.operation = 'Handover' and s.state = 'In Progress'
   and t.from_stage = 'Packed' and t.to_stage = 'On Rent' and not t.is_reversal;
revoke all on public.handover_resumable_sessions from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.handover_resumable_sessions from authenticated;
revoke maintain on public.handover_resumable_sessions from anon, authenticated, public;
grant select on public.handover_resumable_sessions to authenticated;

create function public.guard_quantity_pickup_total()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_required integer;
  v_booking_id uuid;
  v_session_booking uuid;
  v_operation public.operation_kind;
  v_picked bigint;
  v_original_line uuid;
  v_original_booking uuid;
  v_original_qty integer;
  v_reversed bigint;
begin
  select operation, booking_id into v_operation, v_session_booking
    from public.operation_sessions where id = NEW.session_id;

  if NEW.reverses_movement_id is not null then
    select m.booking_line_id, s.booking_id, m.qty
      into v_original_line, v_original_booking, v_original_qty
      from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
     where m.id = NEW.reverses_movement_id
       and m.reverses_movement_id is null
       and s.operation = 'Handover'
       and m.resulting_item_state = 'Picked Up';
    if v_original_line is null then
      -- Review M1 vs 0177 (#575 GLM-F06): pass-through is deliberate. The
      -- verified return-correction flow (0177, test:partial-return) inserts
      -- corrections against RETURN movements, so a reversal whose original is
      -- not a handover pickup must not be refused here. This guard validates
      -- the handover-pickup class only; the totals view joins matching
      -- originals, so non-matching correction rows stay inert for pickup
      -- arithmetic.
      return NEW;
    end if;
    perform 1 from public.bookings where id = v_original_booking for update;
    perform 1 from public.booking_lines where id = v_original_line for update;
    if NEW.booking_line_id is distinct from v_original_line
       or v_session_booking is distinct from v_original_booking then
      raise exception 'Pickup correction must refer to the same booking line.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.session_line_movements where client_uuid = NEW.client_uuid) then
      return NEW;
    end if;
    select coalesce(sum(qty), 0) into v_reversed
      from public.session_line_movements where reverses_movement_id = NEW.reverses_movement_id;
    if v_reversed + NEW.qty > v_original_qty then
      raise exception 'Pickup correction exceeds the original movement quantity.' using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  if NEW.resulting_item_state is distinct from 'Picked Up'::public.item_quantity_state then
    return NEW;
  end if;
  if v_operation is distinct from 'Handover'::public.operation_kind then
    return NEW;
  end if;

  -- Match the existing cancellation/pickup guard's booking-first lock order.
  perform 1 from public.bookings where id = v_session_booking for update;
  select qty, booking_id into v_required, v_booking_id
    from public.booking_lines where id = NEW.booking_line_id for update;
  if v_required is null or v_booking_id is distinct from v_session_booking then
    raise exception 'Pickup quantity cannot be verified for this booking line.' using errcode = 'P0001';
  end if;

  -- Preserve idempotent retries. The existing unique key resolves the conflict.
  if exists (select 1 from public.session_line_movements where client_uuid = NEW.client_uuid) then
    return NEW;
  end if;

  if NEW.unit_id is not null or nullif(NEW.serial, '') is not null then
    if NEW.qty <> 1 then
      raise exception 'A pickup for a specific unit must have quantity one.' using errcode = 'P0001';
    end if;
    if exists (
      select 1 from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
      where m.booking_line_id = NEW.booking_line_id
        and s.operation = 'Handover' and m.resulting_item_state = 'Picked Up'
        and m.reverses_movement_id is null
        and ((NEW.unit_id is not null and m.unit_id = NEW.unit_id)
          or (nullif(NEW.serial, '') is not null and m.serial = NEW.serial))
        and m.qty > coalesce((select sum(r.qty) from public.session_line_movements r
          where r.reverses_movement_id = m.id), 0)
    ) then
      raise exception 'This unit was already recorded for pickup.' using errcode = 'P0001';
    end if;
  end if;

  select coalesce((select picked_qty from public.handover_pickup_totals
    where booking_line_id = NEW.booking_line_id), 0) into v_picked;

  if v_picked < 0 or v_picked + NEW.qty > v_required then
    raise exception 'Pickup quantity exceeds the remaining booked quantity.' using errcode = 'P0001';
  end if;
  return NEW;
end
$$;

create trigger trg_guard_quantity_pickup_total
before insert on public.session_line_movements
for each row execute function public.guard_quantity_pickup_total();

-- Recheck a Missing decision against pickup facts under the same booking lock.
-- A competing row update can deadlock with pickup's booking-first order; in
-- that case PostgreSQL aborts a transaction rather than accepting stale state.
create function public.guard_missing_handover_after_pickup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_booking uuid;
  v_qty integer;
  v_picked bigint;
begin
  if NEW.state <> 'Missing' then return NEW; end if;
  select booking_id into v_booking from public.booking_lines where id = NEW.booking_line_id;
  perform 1 from public.bookings where id = v_booking for update;
  select qty into v_qty from public.booking_lines where id = NEW.booking_line_id for update;
  select coalesce((select picked_qty from public.handover_pickup_totals where booking_line_id = NEW.booking_line_id), 0) into v_picked;
  if v_qty is null or v_picked >= v_qty then
    raise exception 'A fully picked up line cannot be recorded as missing.' using errcode = 'P0001';
  end if;
  return NEW;
end
$$;
create trigger trg_guard_missing_handover_after_pickup
before insert or update of state on public.handover_lines
for each row execute function public.guard_missing_handover_after_pickup();

-- Commit the line projection in the same transaction as its physical
-- movement. An interrupted client can then reload without a missing line.
create function public.sync_handover_line_from_pickup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line uuid;
  v_session uuid;
  v_actor uuid;
  v_required integer;
  v_picked bigint;
  v_state public.handover_line_state;
  v_unit uuid;
begin
  if NEW.reverses_movement_id is null then
    if NEW.resulting_item_state is distinct from 'Picked Up'::public.item_quantity_state
       or not exists (select 1 from public.operation_sessions where id = NEW.session_id and operation = 'Handover') then
      return NEW;
    end if;
    v_line := NEW.booking_line_id;
    v_session := NEW.session_id;
    v_actor := NEW.created_by;
    v_unit := NEW.unit_id;
  else
    select m.booking_line_id, m.session_id, m.created_by, m.unit_id
      into v_line, v_session, v_actor, v_unit
      from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
     where m.id = NEW.reverses_movement_id and m.reverses_movement_id is null
       and m.resulting_item_state = 'Picked Up' and s.operation = 'Handover';
    if v_line is null then return NEW; end if;
  end if;
  -- A serial movement and its assigned unit state must commit together. Do
  -- not infer individual units from an unscanned quantity movement.
  if v_unit is not null then
    if NEW.reverses_movement_id is null then
      update public.booking_line_units
         set unit_state = 'Picked Up', handover_session_id = NEW.session_id
       where booking_line_id = v_line and asset_id = v_unit and released_at is null
         and return_session_id is null and unit_state in ('Ready', 'Missing', 'Picked Up');
    elsif not exists (
      select 1 from public.session_line_movements m
      join public.operation_sessions s on s.id = m.session_id
      where m.booking_line_id = v_line and m.unit_id = v_unit and s.operation = 'Handover'
        and m.resulting_item_state = 'Picked Up' and m.reverses_movement_id is null
        and m.qty > coalesce((select sum(r.qty) from public.session_line_movements r
          where r.reverses_movement_id = m.id), 0)
    ) then
      update public.booking_line_units
         set unit_state = 'Ready', handover_session_id = null
       where booking_line_id = v_line and asset_id = v_unit and released_at is null
         and return_session_id is null and unit_state = 'Picked Up' and handover_session_id = v_session;
    end if;
  end if;
  select qty into v_required from public.booking_lines where id = v_line;
  select coalesce((select picked_qty from public.handover_pickup_totals where booking_line_id = v_line), 0)
    into v_picked;
  v_state := case when v_picked = v_required then 'Picked Up'::public.handover_line_state
                  else 'Remaining'::public.handover_line_state end;
  insert into public.handover_lines
    (client_uuid, booking_line_id, state, qty_required, first_session_id, completed_session_id, picked_up_at, created_by)
  values
    (gen_random_uuid(), v_line, v_state, v_required, v_session,
     case when v_state = 'Picked Up' then NEW.session_id end,
     case when v_state = 'Picked Up' then NEW.moved_at end, v_actor)
  on conflict (booking_line_id) do update
    set state = excluded.state, qty_required = excluded.qty_required,
        completed_session_id = excluded.completed_session_id, picked_up_at = excluded.picked_up_at,
        updated_at = now();
  return NEW;
end
$$;

create trigger trg_sync_handover_line_from_pickup
after insert on public.session_line_movements
for each row execute function public.sync_handover_line_from_pickup();
-- 0278 convention: trigger functions are not RPC endpoints. PostgreSQL does not
-- check EXECUTE when a trigger fires, so these revokes change no trigger behaviour.
revoke execute on function public.bind_handover_transition_session() from anon, public;
revoke execute on function public.guard_quantity_pickup_total() from anon, public;
revoke execute on function public.guard_missing_handover_after_pickup() from anon, public;
revoke execute on function public.sync_handover_line_from_pickup() from anon, public;

-- Repair only a session whose own completion key already moved this booking
-- to On Rent. The transition gate is the evidence that the handover passed.
create function public.finish_handover_after_transition(p_booking_id uuid, p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
  v_booking uuid;
  v_stage public.booking_stage;
  v_cancelled timestamptz;
  v_closed timestamptz;
  v_archived timestamptz;
  v_session public.operation_sessions%rowtype;
begin
  if v_actor is null or coalesce(public.auth_user_role()::text, '') not in ('Owner','Admin','Manager','Warehouse','Technician') then
    raise exception 'Only authorized floor staff can finish this handover.' using errcode = '42501';
  end if;
  select booking_id into v_booking from public.operation_sessions where id = p_session_id and booking_id = p_booking_id and operation = 'Handover';
  if v_booking is null then raise exception 'Handover session could not be verified.' using errcode = 'P0001'; end if;
  perform public.assert_operation_branch_grant('handover', v_booking);
  select stage, cancelled_at, closed_at, archived_at into v_stage, v_cancelled, v_closed, v_archived from public.bookings where id = v_booking for update;
  select * into v_session from public.operation_sessions where id = p_session_id and booking_id = v_booking for update;
  if v_stage is distinct from 'On Rent' or v_cancelled is not null or v_closed is not null or v_archived is not null or v_session.operation <> 'Handover'
     or v_session.state not in ('In Progress', 'Completed')
     or not exists (select 1 from public.booking_stage_transitions t
       where t.booking_id = v_booking and t.client_uuid = v_session.client_uuid and t.handover_session_id = v_session.id
         and t.from_stage = 'Packed' and t.to_stage = 'On Rent' and not t.is_reversal) then
    raise exception 'Handover completion cannot be verified for this session.' using errcode = 'P0001';
  end if;
  if v_session.state = 'In Progress' then
    update public.operation_sessions set state = 'Completed', completed_at = now(), completed_by = v_actor, updated_at = now()
      where id = p_session_id;
  end if;
  return jsonb_build_object('session_id', p_session_id, 'booking_id', v_booking, 'state', 'Completed');
end
$$;
revoke all on function public.finish_handover_after_transition(uuid, uuid) from public, anon;
grant execute on function public.finish_handover_after_transition(uuid, uuid) to authenticated;

-- RULING 2026-12-20: REVERT block for 0301 drops the two handover views, the four triggers, the RPC and its functions, and the reverses index; no earlier migration defines them. booking_stage_transitions.handover_session_id and its foreign key are kept.
-- REVERT BEGIN
-- begin;
-- drop view if exists public.handover_resumable_sessions;
-- drop view if exists public.handover_pickup_totals;
-- drop trigger if exists trg_bind_handover_transition_session on public.booking_stage_transitions;
-- drop trigger if exists trg_guard_quantity_pickup_total on public.session_line_movements;
-- drop trigger if exists trg_guard_missing_handover_after_pickup on public.handover_lines;
-- drop trigger if exists trg_sync_handover_line_from_pickup on public.session_line_movements;
-- drop function if exists public.finish_handover_after_transition(uuid, uuid);
-- drop function if exists public.sync_handover_line_from_pickup();
-- drop function if exists public.guard_missing_handover_after_pickup();
-- drop function if exists public.guard_quantity_pickup_total();
-- drop function if exists public.bind_handover_transition_session();
-- drop index if exists public.idx_session_line_movements_reverses;
-- commit;
-- REVERT KEEPS column public.booking_stage_transitions.handover_session_id
-- REVERT KEEPS constraint public.booking_stage_transitions.booking_stage_transitions_handover_session_id_fkey
-- REVERT END
commit;
commit;  -- added by the bundle
-- ===== END SECTION 0301 =====

-- ======================================================================================
-- SECTION 0303: 0303_damage_finding_decline.sql
-- ======================================================================================
-- =============================================================================
-- 0303_damage_finding_decline.sql — T12-07 (reopens T5-10)
--
-- WHY
-- ---
-- The Approvals inbox offers Approve and Decline on a damage finding, but a
-- decline had nowhere to be saved: damage_approval_state holds only
-- 'Pending Approval' and 'Approved'.
--
-- RULING 2026-12-16 (R-1216.1): a decline SENDS THE FINDING BACK. The decline
-- and its reason are saved; the finding stays 'Pending Approval', so the booking
-- still cannot close (0131 gate) until a corrected charge is approved.
--
-- WHAT
-- ----
--   1. damage_findings gains decline_reason, declined_at, declined_by.
--      No enum value is added, so every gate that reads 'Pending Approval'
--      keeps holding.
--   2. A trigger owns the three columns. The app writes decline_reason only;
--      the time and the person are stamped here from the session (as 0058 does
--      for approved_by). Rank is auth_can_approve_damage(), the same rule as an
--      approval, so a NULL cost needs the Owner and R-22.8 routing applies.
--   3. Approving the finding, or changing its cost, ends the decline: the three
--      columns clear and the finding is live again. The audit row keeps it.
--   4. Every approval and decline writes one audit row (0157's function).
--   5. damage_findings_v shows the new columns. decline_reason is masked for
--      money-blind roles: it is written about a charge and can name a figure
--      (Law 6). It is not granted on the base table.
--
-- NOT APPLIED to staging or live (N-5). Apply before the app that reads these
-- columns is deployed.
-- REVERT: drop the two triggers and enforce_damage_decline(); restore the 0184
--         view. Leave the columns: nothing is deleted (Law 3).
-- =============================================================================

begin;

alter table public.damage_findings
  add column if not exists decline_reason text,
  add column if not exists declined_at timestamptz,
  add column if not exists declined_by uuid references public.users (id);

alter table public.damage_findings
  add constraint damage_findings_decline_is_whole check (
    (decline_reason is null and declined_at is null and declined_by is null)
    or (char_length(btrim(decline_reason)) >= 10
        and declined_at is not null and declined_by is not null
        and approval_state = 'Pending Approval')
  );

comment on column public.damage_findings.decline_reason is
  'R-1216.1: why the charge was sent back. The finding stays Pending Approval until a corrected charge is approved. Masked for money-blind roles in damage_findings_v.';

-- decline_reason is deliberately not granted here; read it through the view.
grant select (declined_at, declined_by) on public.damage_findings to authenticated;

create or replace function public.enforce_damage_decline()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
begin
  if tg_op = 'INSERT' then
    if num_nonnulls(new.decline_reason, new.declined_at, new.declined_by) > 0 then
      raise exception 'GATE:gate.damage.decline A new damage finding cannot arrive already declined.'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if new.decline_reason is distinct from old.decline_reason and new.decline_reason is not null then
    v_actor := auth_user_id();
    if v_actor is null then
      raise exception 'GATE:gate.damage.decline A decline must be made by a signed-in person. Nothing was saved.'
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(new.decline_reason)) < 10 then
      raise exception 'GATE:gate.damage.decline_reason Give a reason of at least 10 characters.'
        using errcode = 'check_violation';
    end if;
    if old.approval_state = 'Approved' or new.approval_state = 'Approved' then
      raise exception 'GATE:gate.damage.decline This charge is already approved, so it cannot be declined.'
        using errcode = 'check_violation';
    end if;
    if old.voided_at is not null then
      raise exception 'GATE:gate.damage.decline This damage finding is voided.'
        using errcode = 'check_violation';
    end if;
    -- Otherwise a lower figure sent in the same write would lower the rank needed.
    if new.estimated_cost is distinct from old.estimated_cost then
      raise exception 'GATE:gate.damage.decline Decline the charge or change it, not both at once.'
        using errcode = 'check_violation';
    end if;
    if not auth_can_approve_damage(old.estimated_cost) then
      raise exception 'GATE:gate.damage.decline_rank Your role cannot decide this damage charge.'
        using errcode = 'insufficient_privilege';
    end if;
    new.declined_at := now();
    new.declined_by := v_actor;
    return new;
  end if;

  -- A corrected charge, or an approval, ends the decline.
  if old.decline_reason is not null
     and (new.approval_state = 'Approved' or new.estimated_cost is distinct from old.estimated_cost) then
    new.decline_reason := null;
    new.declined_at := null;
    new.declined_by := null;
    return new;
  end if;

  if (new.decline_reason, new.declined_at, new.declined_by)
     is distinct from (old.decline_reason, old.declined_at, old.declined_by) then
    raise exception 'GATE:gate.damage.decline The decline record is written by the database, not by hand.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_damage_decline() from public, anon, authenticated;

drop trigger if exists trg_damage_decline on public.damage_findings;
create trigger trg_damage_decline
  before insert or update on public.damage_findings
  for each row execute function public.enforce_damage_decline();

drop trigger if exists trg_audit_damage_decision on public.damage_findings;
create trigger trg_audit_damage_decision
  after update on public.damage_findings
  for each row
  when (old.approval_state is distinct from new.approval_state
        or old.decline_reason is distinct from new.decline_reason)
  execute function log_audit_event_actor();

create or replace view public.damage_findings_v as
select
  id,
  client_uuid,
  source,
  return_line_id,
  cleaning_queue_entry_id,
  unit_id,
  damage_type,
  description,
  severity,
  case
    when auth_can_view_money() then estimated_cost
    else null::numeric
  end as estimated_cost,
  approval_state,
  approved_by,
  approved_at,
  disposition,
  case_id,
  charge_id,
  voided_at,
  created_at,
  created_by,
  updated_at,
  repaired_at,
  repaired_by,
  repair_maintenance_id,
  repair_notes,
  declined_at,
  declined_by,
  case when auth_can_view_money() then decline_reason else null::text end as decline_reason
from public.damage_findings
where auth_is_staff();

revoke all on public.damage_findings_v from anon, public;
revoke insert, update, delete, truncate on public.damage_findings_v from authenticated;
grant select on public.damage_findings_v to authenticated;

do $$
begin
  if (select count(*) from pg_trigger
        where tgrelid = 'public.damage_findings'::regclass
          and tgname in ('trg_damage_decline', 'trg_audit_damage_decision')) <> 2 then
    raise exception '0303 post-condition failed: both decline triggers must exist.';
  end if;
  if has_column_privilege('authenticated', 'public.damage_findings', 'decline_reason', 'select') then
    raise exception '0303 post-condition failed: decline_reason is readable on the base table (Law 6).';
  end if;
end
$$;

commit;
-- ===== END SECTION 0303 =====

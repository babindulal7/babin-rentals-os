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

-- 0342_settings_crew_tds_staff_rate.sql
-- RULING 2026-12-22 R-1222.15 (Babin, "Use all five picks"): Crew TDS shows recorded and
-- estimated amounts separately, and estimates internal staff and freelance crew at their own
-- rates (O-5, 20 Nov: 1.5% staff, 15% freelance). Both settings stay BLANK by default: the
-- 2 Nov owner ruling keeps the accountant's confirmation ahead of any automated withholding,
-- so the ruled rates are shown as a hint and an estimate never reads as withheld money.
--
-- Before: settings_registry_key had one TDS key (crewPayoutTdsPercent) used for every crew row.
-- After:  crewPayoutTdsPercentStaff is a shared registry key with the same 0-100 / blank bound.
--         crewPayoutTdsPercent keeps its value and now means the freelance estimate rate.
--
-- Ledger: docs/plans/MIGRATION_LEDGER.md row 0342.
-- N-5: written, not applied. Babin applies after the backup step.
-- REVERT: re-run the two function bodies from 0293_settings_server_contract.sql.

begin;

create or replace function public.settings_registry_key(p_key text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_key = any (array[
    'organisationName', 'businessDescription', 'vatNumber', 'vatRatePercent',
    'crewPayoutTdsPercent', 'crewPayoutTdsPercentStaff', 'crewCoordinationFeeRupees', 'lateNightDeliveryRupees',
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
  -- RULING 2026-12-22 R-1222.15: a separate estimate rate for internal staff (blank = rate not set).
  if p_key in ('crewPayoutTdsPercent', 'crewPayoutTdsPercentStaff') and v_text <> '' then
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

commit;

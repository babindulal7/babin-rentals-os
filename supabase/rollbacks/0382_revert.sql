-- 0382_revert.sql
-- Reverts 0382_delegated_financial_approvals.sql: restores 0342 settings registry & drops financial_approval_requests.

begin;

drop function if exists public.approve_financial_action(uuid, text, text, boolean);
drop function if exists public.request_financial_approval(uuid, text, uuid, bigint, text, text, uuid, text);
drop table if exists public.financial_approval_requests;
drop function if exists public.refuse_financial_approval_direct_write();
drop function if exists public.financial_approval_limit_paisa(system_role);

create or replace function public.settings_is_money_key(p_key text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_key in (
    'vatRatePercent', 'crewCoordinationFeeRupees', 'paymentTermsDays', 'overdueStopDays',
    'latePaymentPercentPerMonth', 'allowDepositSkipOnClose',
    'staffDiscountPercent', 'lateNightDeliveryRupees'
  );
$$;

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

commit;

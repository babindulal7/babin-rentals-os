-- 0382_delegated_financial_approvals.sql - 25 Dec 2026
-- UAT-02 Phase C (WP-P0-1 / DEC-UAT2-3): Delegated Financial Approval Workflow.
--
-- 1. Adds 4 Owner-only approval limit settings in integer paisa (inclusive max):
--      approvalLimitAdminPaisa       = 5000000 (NPR 50,000)
--      approvalLimitManagerPaisa     = 2500000 (NPR 25,000)
--      approvalLimitAccountsPaisa    = 1000000 (NPR 10,000)
--      approvalLimitCoordinatorPaisa =  500000 (NPR  5,000)
--    Owner is unlimited. Floor/Driver/Client are unauthorized.
-- 2. Creates two-party `financial_approval_requests` table:
--      - `requester_id <> approver_id` enforced by CHECK + trigger (EVEN FOR OWNER!).
--      - Direct INSERT/UPDATE/DELETE by authenticated/anon blocked (RPC-only).
--      - Money-blind roles (Warehouse/Technician/Driver/Client) get 0 SELECT rows.
-- 3. Creates atomic SECURITY DEFINER RPCs:
--      - `request_financial_approval(p_client_uuid, p_request_type, p_target_id, p_amount_paisa, p_reason, p_method, p_bank_account_id, p_transaction_ref)`
--      - `approve_financial_action(p_request_id, p_decision, p_rejection_reason, p_override_unresolved_dues)`
--        * Locks request + target payment/deposit row FOR UPDATE
--        * Computes aggregate Pending + Approved requests on same parent payment/deposit
--          (split-transaction safeguard: splitting Rs 40k into 2x Rs 20k escalates!)
--        * Enforces inclusive role limit (`v_aggregate_paisa <= v_limit_paisa`); > escalates to Owner
--        * Enforces `requester_id <> auth_user_id()` (NO self-approval even for Owner)
--        * Inserts immutable `payment_reversals` or `deposit_movements` ('Released') row
--        * Writes `audit_events` with requester, approver, amount, and reason
-- 4. Preserves 0368 Owner-only direct RLS on `payment_reversals_insert` and `deposit_movements_insert` ('Released')
--    so raw REST inserts cannot bypass the two-party workflow.
--
-- Revert: supabase/rollbacks/0382_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

-- =============================================================================
-- 1. Settings registry & bounds for approvalLimit*Paisa (Owner-only via 0381)
-- =============================================================================

create or replace function public.settings_is_money_key(p_key text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_key in (
    'vatRatePercent', 'crewCoordinationFeeRupees', 'paymentTermsDays', 'overdueStopDays',
    'latePaymentPercentPerMonth', 'allowDepositSkipOnClose',
    'staffDiscountPercent', 'lateNightDeliveryRupees',
    'approvalLimitAdminPaisa', 'approvalLimitManagerPaisa',
    'approvalLimitAccountsPaisa', 'approvalLimitCoordinatorPaisa'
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
    'bookingRulesScope', 'rentalIntelligenceEnabled',
    'approvalLimitAdminPaisa', 'approvalLimitManagerPaisa', 'approvalLimitAccountsPaisa', 'approvalLimitCoordinatorPaisa'
  ]::text[])
$$;

comment on function public.settings_registry_key(text) is
  'CFG-01 F-1 + DEC-UAT2-3 (0382): shared Settings registry keys including delegated approval limits.';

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
  -- Integer paisa approval limits (DEC-UAT2-3)
  if p_key in ('approvalLimitAdminPaisa', 'approvalLimitManagerPaisa', 'approvalLimitAccountsPaisa', 'approvalLimitCoordinatorPaisa') then
    if v_type not in ('number', 'string') or v_text !~ '^[0-9]+$' then
      return 'must be a non-negative whole number of paisa';
    end if;
    v_num := v_text::numeric;
    if v_num < 0 or v_num > 10000000000 then
      return 'must be between 0 and 10,000,000,000 paisa';
    end if;
    return null;
  end if;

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

  if p_key = 'managerApprovalsToOwner' then
    if v_type <> 'boolean' then return 'must be true or false'; end if;
    return null;
  end if;
  if p_key = 'paymentHoldEnabled' then
    if v_type <> 'boolean' then return 'must be true or false'; end if;
    return null;
  end if;

  if v_type <> 'string' then
    return 'must be text';
  end if;
  if length(v_text) > 500 then
    return 'is too long';
  end if;

  if p_key = 'allowDepositSkipOnClose' and v_text not in ('Off', 'On') then return 'must be Off or On'; end if;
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

-- Helper: role limit in integer paisa (NULL = unlimited for Owner, 0 = unauthorized)
create or replace function public.financial_approval_limit_paisa(p_role system_role)
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_key text;
  v_default bigint;
  v_val jsonb;
  v_text text;
begin
  if p_role = 'Owner'::system_role then
    return null; -- Unlimited
  elsif p_role = 'Admin'::system_role then
    select s.value into v_val from public.settings s where s.key = 'approvalLimitAdminPaisa' and s.scope = 'org' and s.location_id is null limit 1;
    v_default := 5000000;
  elsif p_role = 'Manager'::system_role then
    select s.value into v_val from public.settings s where s.key = 'approvalLimitManagerPaisa' and s.scope = 'org' and s.location_id is null limit 1;
    v_default := 2500000;
  elsif p_role = 'Accounts'::system_role then
    select s.value into v_val from public.settings s where s.key = 'approvalLimitAccountsPaisa' and s.scope = 'org' and s.location_id is null limit 1;
    v_default := 1000000;
  elsif p_role = 'Coordinator'::system_role then
    select s.value into v_val from public.settings s where s.key = 'approvalLimitCoordinatorPaisa' and s.scope = 'org' and s.location_id is null limit 1;
    v_default := 500000;
  else
    return 0; -- Floor / Driver / Client unauthorized
  end if;

  if v_val is null then
    return v_default;
  end if;

  v_text := btrim(coalesce(v_val #>> '{}', ''));
  if v_text ~ '^[0-9]+$' then
    return v_text::bigint;
  end if;

  -- Fail closed to 0 if setting value is corrupted
  return 0;
end;
$$;

revoke all on function public.financial_approval_limit_paisa(system_role) from public, anon, authenticated;

-- =============================================================================
-- 2. Two-party `financial_approval_requests` table
-- =============================================================================

create table if not exists public.financial_approval_requests (
  id                   uuid primary key default gen_random_uuid(),
  client_uuid          uuid not null unique,
  request_type         text not null check (request_type in ('payment_reversal', 'deposit_release')),
  payment_id           uuid references public.payments(id),
  security_deposit_id  uuid references public.security_deposits(id),
  booking_id           uuid not null references public.bookings(id),
  branch_id            uuid not null references public.branches(id),
  amount_paisa         bigint not null check (amount_paisa > 0),
  reason               text not null check (char_length(btrim(reason)) >= 10),
  refund_method        text default 'Cash',
  bank_account_id      uuid references public.bank_accounts(id),
  transaction_ref      text,
  status               text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected', 'Cancelled')),
  requester_id         uuid not null references public.users(id),
  requester_role       system_role not null,
  approver_id          uuid references public.users(id),
  approver_role        system_role,
  approved_at          timestamptz,
  rejection_reason     text,
  resulting_record_id  uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint financial_approval_no_self_approval check (approver_id is null or requester_id <> approver_id),
  constraint financial_approval_target_xor check (
    (request_type = 'payment_reversal' and payment_id is not null and security_deposit_id is null)
    or (request_type = 'deposit_release' and security_deposit_id is not null and payment_id is null)
  )
);

create index if not exists idx_fin_approval_payment on public.financial_approval_requests (payment_id) where payment_id is not null;
create index if not exists idx_fin_approval_deposit on public.financial_approval_requests (security_deposit_id) where security_deposit_id is not null;
create index if not exists idx_fin_approval_status on public.financial_approval_requests (status, created_at desc);

alter table public.financial_approval_requests enable row level security;

drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts', 'Coordinator')
    and auth_can_view_money()
  );

revoke truncate on public.financial_approval_requests from public, anon, authenticated;

create or replace function public.refuse_financial_approval_direct_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon') and pg_trigger_depth() <= 1 then
    raise exception 'GATE:gate.record.direct_write|Financial approval requests change only through the approval workflow RPCs. Nothing was saved.'
      using errcode = '42501';
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

revoke all on function public.refuse_financial_approval_direct_write() from public, anon, authenticated;

drop trigger if exists a00_no_direct_write on public.financial_approval_requests;
create trigger a00_no_direct_write
  before insert or update or delete on public.financial_approval_requests
  for each row execute function public.refuse_financial_approval_direct_write();

-- =============================================================================
-- 3. Atomic RPCs: `request_financial_approval` and `approve_financial_action`
-- =============================================================================

create or replace function public.request_financial_approval(
  p_client_uuid     uuid,
  p_request_type    text,
  p_target_id       uuid,
  p_amount_paisa    bigint,
  p_reason          text,
  p_method          text default 'Cash',
  p_bank_account_id uuid default null,
  p_transaction_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor      uuid := public.auth_user_id();
  v_role       system_role := public.auth_user_role();
  v_reason     text := btrim(coalesce(p_reason, ''));
  v_method     text := coalesce(nullif(btrim(coalesce(p_method, '')), ''), 'Cash');
  v_existing   public.financial_approval_requests%rowtype;
  v_payment    public.payments%rowtype;
  v_deposit    public.security_deposits%rowtype;
  v_booking_id uuid;
  v_branch_id  uuid;
  v_avail_paisa bigint;
  v_reversed   numeric(14,2);
  v_req        public.financial_approval_requests%rowtype;
begin
  if v_actor is null or v_role is null
     or v_role not in ('Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Accounts'::system_role, 'Coordinator'::system_role)
     or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.financial.role_denied|Only authorized finance roles can request a reversal or deposit release.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:gate.financial.client_uuid|A retry key (client_uuid) is required (Law 8).'
      using errcode = '22023';
  end if;

  if p_request_type not in ('payment_reversal', 'deposit_release') then
    raise exception 'GATE:gate.financial.request_type|Invalid financial approval request type.'
      using errcode = '22023';
  end if;

  if p_amount_paisa is null or p_amount_paisa <= 0 then
    raise exception 'GATE:gate.financial.amount_invalid|Amount must be greater than zero paisa.'
      using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'GATE:gate.financial.reason_short|Reason must be at least 10 characters (Law 4).'
      using errcode = '22023';
  end if;

  -- Idempotency replay (Law 8)
  select * into v_existing from public.financial_approval_requests where client_uuid = p_client_uuid;
  if found then
    return jsonb_build_object(
      'status', 'replayed',
      'request_id', v_existing.id,
      'request_status', v_existing.status,
      'amount_paisa', v_existing.amount_paisa,
      'requester_id', v_existing.requester_id
    );
  end if;

  if p_request_type = 'payment_reversal' then
    select * into v_payment from public.payments where id = p_target_id for update;
    if not found then
      raise exception 'GATE:gate.financial.not_found|Target payment not found.' using errcode = 'P0002';
    end if;
    select coalesce(sum(r.amount), 0) into v_reversed
      from public.payment_reversals r where r.original_payment_id = v_payment.id;
    v_avail_paisa := round((v_payment.amount - v_reversed) * 100)::bigint;
    if p_amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Requested reversal exceeds remaining reversible balance.'
        using errcode = '23514';
    end if;
    v_booking_id := v_payment.booking_id;
    v_branch_id := v_payment.branch_id;
  else
    select * into v_deposit from public.security_deposits where id = p_target_id for update;
    if not found then
      raise exception 'GATE:gate.financial.not_found|Target security deposit not found.' using errcode = 'P0002';
    end if;
    v_avail_paisa := round((v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount) * 100)::bigint;
    if p_amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Requested release exceeds held deposit balance.'
        using errcode = '23514';
    end if;
    v_booking_id := v_deposit.booking_id;
    v_branch_id := v_deposit.branch_id;
  end if;

  insert into public.financial_approval_requests (
    client_uuid, request_type,
    payment_id, security_deposit_id, booking_id, branch_id,
    amount_paisa, reason, refund_method, bank_account_id, transaction_ref,
    status, requester_id, requester_role
  ) values (
    p_client_uuid, p_request_type,
    case when p_request_type = 'payment_reversal' then p_target_id else null end,
    case when p_request_type = 'deposit_release' then p_target_id else null end,
    v_booking_id, v_branch_id,
    p_amount_paisa, v_reason, v_method, p_bank_account_id, nullif(btrim(coalesce(p_transaction_ref, '')), ''),
    'Pending', v_actor, v_role
  ) returning * into v_req;

  return jsonb_build_object(
    'status', 'created',
    'request_id', v_req.id,
    'request_status', v_req.status,
    'amount_paisa', v_req.amount_paisa,
    'requester_id', v_req.requester_id
  );
end;
$$;

revoke all on function public.request_financial_approval(uuid, text, uuid, bigint, text, text, uuid, text) from public, anon;
grant execute on function public.request_financial_approval(uuid, text, uuid, bigint, text, text, uuid, text) to authenticated;

create or replace function public.approve_financial_action(
  p_request_id               uuid,
  p_decision                 text,
  p_rejection_reason         text default null,
  p_override_unresolved_dues boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor           uuid := public.auth_user_id();
  v_role            system_role := public.auth_user_role();
  v_req             public.financial_approval_requests%rowtype;
  v_limit_paisa     bigint;
  v_aggregate_paisa bigint := 0;
  v_payment         public.payments%rowtype;
  v_deposit         public.security_deposits%rowtype;
  v_reversed        numeric(14,2);
  v_avail_paisa     bigint;
  v_amount_rupees   numeric(14,2);
  v_dues            numeric(14,2);
  v_result_id       uuid;
  v_rev_no          text;
  v_move_no         text;
  v_rej_reason      text := nullif(btrim(coalesce(p_rejection_reason, '')), '');
begin
  if v_actor is null or v_role is null
     or v_role not in ('Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Accounts'::system_role, 'Coordinator'::system_role)
     or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.financial.role_denied|Only authorized finance roles can decide a financial request.'
      using errcode = '42501';
  end if;

  if p_decision not in ('Approved', 'Rejected') then
    raise exception 'GATE:gate.financial.invalid_decision|Decision must be Approved or Rejected.'
      using errcode = '22023';
  end if;

  select * into v_req from public.financial_approval_requests where id = p_request_id for update;
  if not found then
    raise exception 'GATE:gate.financial.not_found|Financial approval request not found.' using errcode = 'P0002';
  end if;

  if v_req.status <> 'Pending' then
    return jsonb_build_object(
      'status', 'already_decided',
      'request_id', v_req.id,
      'request_status', v_req.status,
      'approver_id', v_req.approver_id,
      'resulting_record_id', v_req.resulting_record_id
    );
  end if;

  -- DEC-UAT2-3: Strict two-party separation — NO self-approval, EVEN FOR OWNER!
  if v_req.requester_id = v_actor then
    raise exception 'GATE:gate.financial.self_approval|You cannot approve or reject your own financial request (two-party rule applies to all roles including Owner).'
      using errcode = '42501';
  end if;

  if p_decision = 'Rejected' then
    if v_rej_reason is null or char_length(v_rej_reason) < 5 then
      raise exception 'GATE:gate.financial.rejection_reason|A rejection reason (at least 5 characters) is required.'
        using errcode = '22023';
    end if;
    update public.financial_approval_requests
       set status = 'Rejected',
           approver_id = v_actor,
           approver_role = v_role,
           approved_at = now(),
           rejection_reason = v_rej_reason,
           updated_at = now()
     where id = v_req.id;

    return jsonb_build_object(
      'status', 'rejected',
      'request_id', v_req.id,
      'request_status', 'Rejected',
      'approver_id', v_actor
    );
  end if;

  -- Lock parent payment or deposit row BEFORE checking limits / split-tx / balances
  if v_req.request_type = 'payment_reversal' then
    select * into v_payment from public.payments where id = v_req.payment_id for update;
    -- Split-transaction safeguard: sum all Pending + Approved requests on this payment
    select coalesce(sum(amount_paisa), 0) into v_aggregate_paisa
      from public.financial_approval_requests
     where payment_id = v_req.payment_id
       and status in ('Pending', 'Approved');
  else
    select * into v_deposit from public.security_deposits where id = v_req.security_deposit_id for update;
    -- Split-transaction safeguard: sum all Pending + Approved requests on this deposit
    select coalesce(sum(amount_paisa), 0) into v_aggregate_paisa
      from public.financial_approval_requests
     where security_deposit_id = v_req.security_deposit_id
       and status in ('Pending', 'Approved');
  end if;

  v_limit_paisa := public.financial_approval_limit_paisa(v_role);
  if v_limit_paisa is not null and v_aggregate_paisa > v_limit_paisa then
    raise exception 'GATE:gate.financial.limit_exceeded|Request total (% paisa) exceeds % approval limit (% paisa) and must be approved by the Owner.',
      v_aggregate_paisa, v_role, v_limit_paisa
      using errcode = '42501';
  end if;

  v_amount_rupees := round((v_req.amount_paisa::numeric / 100.0), 2);

  if v_req.request_type = 'payment_reversal' then
    select coalesce(sum(r.amount), 0) into v_reversed
      from public.payment_reversals r where r.original_payment_id = v_payment.id;
    v_avail_paisa := round((v_payment.amount - v_reversed) * 100)::bigint;
    if v_req.amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Remaining reversible balance (% paisa) is less than requested (% paisa).',
        v_avail_paisa, v_req.amount_paisa
        using errcode = '23514';
    end if;

    v_rev_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || substr(replace(v_req.id::text, '-', ''), 1, 8);
    insert into public.payment_reversals (
      client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by, reversed_at
    ) values (
      v_req.client_uuid, v_rev_no, v_payment.id, v_amount_rupees, v_req.reason, v_req.requester_id, v_actor, now()
    ) returning id into v_result_id;
  else
    v_avail_paisa := round((v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount) * 100)::bigint;
    if v_req.amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Held deposit balance (% paisa) is less than requested (% paisa).',
        v_avail_paisa, v_req.amount_paisa
        using errcode = '23514';
    end if;

    v_dues := public.booking_unresolved_rental_dues(v_deposit.booking_id);
    if v_dues > 0 then
      if not coalesce(p_override_unresolved_dues, false) or v_role <> 'Owner'::system_role then
        raise exception 'GATE:gate.deposit.unresolved_dues|Deposit cannot be refunded while Rs % in rental dues remain without Owner override.', v_dues
          using errcode = '23514';
      end if;
      perform set_config('app.deposit_refund_override_verified', 'true', true);
    end if;

    select v_deposit.deposit_no || '-M' || min(n) into v_move_no
      from generate_series((select count(*) + 1 from public.deposit_movements where security_deposit_id = v_deposit.id),
                           (select 2 * count(*) + 1 from public.deposit_movements where security_deposit_id = v_deposit.id)) n
     where not exists (select 1 from public.deposit_movements where movement_no = v_deposit.deposit_no || '-M' || n);

    insert into public.deposit_movements (
      client_uuid, movement_no, security_deposit_id, movement_type, amount,
      bank_account_id, transaction_ref, applied_reason, notes, handled_by
    ) values (
      v_req.client_uuid, v_move_no, v_deposit.id, 'Released', v_amount_rupees,
      v_req.bank_account_id, v_req.transaction_ref, v_req.reason,
      'Method: ' || coalesce(v_req.refund_method, 'Cash') || ' [Two-party delegated approval]',
      v_actor
    ) returning id into v_result_id;

    if v_dues > 0 then
      perform set_config('app.deposit_refund_override_verified', '', true);
    end if;
  end if;

  update public.financial_approval_requests
     set status = 'Approved',
         approver_id = v_actor,
         approver_role = v_role,
         approved_at = now(),
         resulting_record_id = v_result_id,
         updated_at = now()
   where id = v_req.id;

  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
  ) values (
    gen_random_uuid(), 'money movement', 'Finance', 'Finance', 'Approve', 'High', 'Success',
    'financial_approval_requests', v_req.id, v_actor, v_role, v_req.branch_id, v_req.reason,
    jsonb_build_object(
      'request_type', v_req.request_type,
      'amount_paisa', v_req.amount_paisa,
      'aggregate_paisa', v_aggregate_paisa,
      'requester_id', v_req.requester_id,
      'requester_role', v_req.requester_role,
      'approver_id', v_actor,
      'approver_role', v_role,
      'resulting_record_id', v_result_id
    )
  );

  return jsonb_build_object(
    'status', 'approved',
    'request_id', v_req.id,
    'request_status', 'Approved',
    'approver_id', v_actor,
    'resulting_record_id', v_result_id,
    'amount_paisa', v_req.amount_paisa
  );
end;
$$;

revoke all on function public.approve_financial_action(uuid, text, text, boolean) from public, anon;
grant execute on function public.approve_financial_action(uuid, text, text, boolean) to authenticated;

commit;

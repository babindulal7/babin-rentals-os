-- 0384_phase_d1_security_closure.sql - 25 Dec 2026
-- UAT-02 Phase D1 Security Closure (UAT23-03, UAT23-04, UAT23-05, UAT23-06).
--
-- 1. UAT23-06: Atomic single-statement UPSERT in `record_login_attempt()` so
--    concurrent first-attempt failures never lose increments.
-- 2. UAT23-05: Bind `p_client_uuid` in `request_financial_approval()` to the
--    original `requester_id` and normalized request payload; reject conflicting
--    retries with `GATE:gate.financial.idempotency_conflict`.
-- 3. UAT23-04: Enforce branch authorization (`Coordinator` own-branch only) on
--    `financial_approval_requests_select`, `request_financial_approval`, and
--    `approve_financial_action`.
-- 4. UAT23-03: Enforce DEC-UAT2-3 two-person rule across ALL legacy refund,
--    deposit release, and payment reversal paths (`payment_reversals`,
--    `deposit_movements` `'Released'`, `refund_security_deposit`,
--    `record_online_payment_refund`).
--
-- Revert: supabase/rollbacks/0384_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

-- =============================================================================
-- 1. UAT23-06: Atomic concurrent login attempt counting
-- =============================================================================

create or replace function public.record_login_attempt(p_email text, p_success boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash       text;
  v_row        public.auth_login_attempts%rowtype;
  v_rem        integer := 0;
begin
  if p_email is null or btrim(p_email) = '' then
    return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
  end if;

  v_hash := public.normalize_email_hash(p_email);

  if coalesce(p_success, false) then
    select * into v_row from public.auth_login_attempts where email_hash = v_hash for update;
    if found and v_row.locked_until is not null and v_row.locked_until > now() then
      v_rem := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::integer);
      return jsonb_build_object('locked', true, 'retry_after_seconds', v_rem);
    end if;
    if found then
      update public.auth_login_attempts
         set failed_count = 0, locked_until = null, last_attempt_at = now()
       where email_hash = v_hash;
    end if;
    return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
  end if;

  -- Single atomic UPSERT so concurrent first-attempt failures serialize cleanly.
  insert into public.auth_login_attempts (email_hash, failed_count, locked_until, last_attempt_at)
  values (v_hash, 1, null, now())
  on conflict (email_hash) do update
    set failed_count = case
          when auth_login_attempts.locked_until is not null and auth_login_attempts.locked_until > now()
            then auth_login_attempts.failed_count
          when auth_login_attempts.locked_until is not null and auth_login_attempts.locked_until <= now()
            then 1
          else auth_login_attempts.failed_count + 1
        end,
        locked_until = case
          when auth_login_attempts.locked_until is not null and auth_login_attempts.locked_until > now()
            then auth_login_attempts.locked_until
          when (
            case
              when auth_login_attempts.locked_until is not null and auth_login_attempts.locked_until <= now()
                then 1
              else auth_login_attempts.failed_count + 1
            end
          ) >= 5
            then now() + interval '30 minutes'
          else null
        end,
        last_attempt_at = now()
  returning * into v_row;

  if v_row.locked_until is not null and v_row.locked_until > now() then
    v_rem := greatest(1, ceil(extract(epoch from (v_row.locked_until - now())))::integer);
    return jsonb_build_object('locked', true, 'retry_after_seconds', v_rem);
  end if;

  return jsonb_build_object('locked', false, 'retry_after_seconds', 0);
end;
$$;

revoke all on function public.record_login_attempt(text, boolean) from public, anon, authenticated;
grant execute on function public.record_login_attempt(text, boolean) to service_role;

-- =============================================================================
-- 2. UAT23-04: Branch authorization on financial_approval_requests_select
-- =============================================================================

drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_can_view_money()
    and (
      auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts')
      or (auth_user_role() = 'Coordinator' and branch_id = public.auth_user_branch_id())
    )
  );

-- =============================================================================
-- 3. UAT23-04 & UAT23-05: request_financial_approval with branch + idempotency binding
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
  v_actor       uuid := public.auth_user_id();
  v_role        system_role := public.auth_user_role();
  v_reason      text := btrim(coalesce(p_reason, ''));
  v_method      text := coalesce(nullif(btrim(coalesce(p_method, '')), ''), 'Cash');
  v_tx_ref      text := nullif(btrim(coalesce(p_transaction_ref, '')), '');
  v_existing    public.financial_approval_requests%rowtype;
  v_payment     public.payments%rowtype;
  v_deposit     public.security_deposits%rowtype;
  v_booking_id  uuid;
  v_branch_id   uuid;
  v_avail_paisa bigint;
  v_reversed    numeric(14,2);
  v_req         public.financial_approval_requests%rowtype;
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

  -- UAT23-05: Strict idempotency binding to actor + normalized request payload (Law 8)
  select * into v_existing from public.financial_approval_requests where client_uuid = p_client_uuid;
  if found then
    if v_existing.requester_id is distinct from v_actor
       or v_existing.request_type is distinct from p_request_type
       or coalesce(v_existing.payment_id, v_existing.security_deposit_id) is distinct from p_target_id
       or v_existing.amount_paisa is distinct from p_amount_paisa
       or v_existing.reason is distinct from v_reason
       or v_existing.refund_method is distinct from v_method
       or v_existing.bank_account_id is distinct from p_bank_account_id
       or v_existing.transaction_ref is distinct from v_tx_ref then
      raise exception 'GATE:gate.financial.idempotency_conflict|Client UUID already belongs to a different request or actor.'
        using errcode = '23505';
    end if;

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
    v_booking_id := v_payment.booking_id;
    v_branch_id := v_payment.branch_id;
    if v_role = 'Coordinator'::system_role and v_branch_id is distinct from public.auth_user_branch_id() then
      raise exception 'GATE:gate.financial.branch_denied|Coordinators can only request reversals for their own branch.'
        using errcode = '42501';
    end if;
    select coalesce(sum(r.amount), 0) into v_reversed
      from public.payment_reversals r where r.original_payment_id = v_payment.id;
    v_avail_paisa := round((v_payment.amount - v_reversed) * 100)::bigint;
    if p_amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Requested reversal exceeds remaining reversible balance.'
        using errcode = '23514';
    end if;
  else
    select * into v_deposit from public.security_deposits where id = p_target_id for update;
    if not found then
      raise exception 'GATE:gate.financial.not_found|Target security deposit not found.' using errcode = 'P0002';
    end if;
    v_booking_id := v_deposit.booking_id;
    v_branch_id := v_deposit.branch_id;
    if v_role = 'Coordinator'::system_role and v_branch_id is distinct from public.auth_user_branch_id() then
      raise exception 'GATE:gate.financial.branch_denied|Coordinators can only request deposit releases for their own branch.'
        using errcode = '42501';
    end if;
    v_avail_paisa := round((v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount) * 100)::bigint;
    if p_amount_paisa > v_avail_paisa then
      raise exception 'GATE:gate.financial.exceeds_balance|Requested release exceeds held deposit balance.'
        using errcode = '23514';
    end if;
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
    p_amount_paisa, v_reason, v_method, p_bank_account_id, v_tx_ref,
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

-- =============================================================================
-- 4. UAT23-03 & UAT23-04: Two-party enforcement on all reversal/release paths
-- =============================================================================

create or replace function public.enforce_payment_reversal_two_party()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if NEW.reversed_by is null or NEW.approved_by is null or NEW.reversed_by = NEW.approved_by then
    raise exception 'GATE:gate.financial.self_approval|Payment reversals require two distinct authenticated users (DEC-UAT2-3).'
      using errcode = '42501';
  end if;

  if current_user in ('authenticated', 'anon') and pg_trigger_depth() <= 1
     and current_setting('app.financial_approval_verified', true) is distinct from 'true' then
    raise exception 'GATE:gate.financial.two_party_required|Direct payment_reversals inserts are disabled; use the two-party financial approval workflow (DEC-UAT2-3).'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke all on function public.enforce_payment_reversal_two_party() from public, anon, authenticated;

drop trigger if exists a00_payment_reversal_two_party on public.payment_reversals;
drop trigger if exists z00_payment_reversal_two_party on public.payment_reversals;
create trigger z00_payment_reversal_two_party
  before insert on public.payment_reversals
  for each row execute function public.enforce_payment_reversal_two_party();

create or replace function public.enforce_deposit_release_two_party()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if NEW.movement_type = 'Released'::deposit_movement_type
     and current_user in ('authenticated', 'anon')
     and pg_trigger_depth() <= 1
     and current_setting('app.financial_approval_verified', true) is distinct from 'true' then
    raise exception 'GATE:gate.financial.two_party_required|Direct deposit release inserts are disabled; use the two-party financial approval workflow (DEC-UAT2-3).'
      using errcode = '42501';
  end if;
  return NEW;
end;
$$;

revoke all on function public.enforce_deposit_release_two_party() from public, anon, authenticated;

drop trigger if exists a00_deposit_release_two_party on public.deposit_movements;
create trigger a00_deposit_release_two_party
  before insert on public.deposit_movements
  for each row execute function public.enforce_deposit_release_two_party();

-- Update approve_financial_action to enforce Coordinator branch scope and set app.financial_approval_verified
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

  if v_role = 'Coordinator'::system_role and v_req.branch_id is distinct from public.auth_user_branch_id() then
    raise exception 'GATE:gate.financial.branch_denied|Coordinators can only decide financial requests in their own branch.'
      using errcode = '42501';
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

  if v_req.request_type = 'payment_reversal' then
    select * into v_payment from public.payments where id = v_req.payment_id for update;
    select coalesce(sum(amount_paisa), 0) into v_aggregate_paisa
      from public.financial_approval_requests
     where payment_id = v_req.payment_id
       and status in ('Pending', 'Approved');
  else
    select * into v_deposit from public.security_deposits where id = v_req.security_deposit_id for update;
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

  perform set_config('app.financial_approval_verified', 'true', true);

  if v_req.request_type = 'payment_reversal' then
    select coalesce(sum(r.amount), 0) into v_reversed
      from public.payment_reversals r where r.original_payment_id = v_payment.id;
    v_avail_paisa := round((v_payment.amount - v_reversed) * 100)::bigint;
    if v_req.amount_paisa > v_avail_paisa then
      perform set_config('app.financial_approval_verified', '', true);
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
      perform set_config('app.financial_approval_verified', '', true);
      raise exception 'GATE:gate.financial.exceeds_balance|Held deposit balance (% paisa) is less than requested (% paisa).',
        v_avail_paisa, v_req.amount_paisa
        using errcode = '23514';
    end if;

    v_dues := public.booking_unresolved_rental_dues(v_deposit.booking_id);
    if v_dues > 0 then
      if not coalesce(p_override_unresolved_dues, false) or v_role <> 'Owner'::system_role then
        perform set_config('app.financial_approval_verified', '', true);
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

  perform set_config('app.financial_approval_verified', '', true);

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

-- UAT23-03: Update record_online_payment_refund to enforce two-party approval when reversing a physical payment
drop function if exists public.record_online_payment_refund(uuid, text, text, text);
create or replace function public.record_online_payment_refund(
  p_intent_id           uuid,
  p_refund_type         text default 'wallet_refund',
  p_refund_ref          text default null,
  p_reason              text default null,
  p_approval_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role           text;
  v_user_id        uuid;
  v_intent         record;
  v_payment        record;
  v_req            public.financial_approval_requests%rowtype;
  v_reversal_id    uuid;
  v_reversal_no    text;
  v_reason         text;
  v_client_id      uuid;
  v_amount_numeric numeric(14,2);
begin
  v_role := auth_user_role();
  if v_role is distinct from 'Owner' then
    raise exception 'GATE:MONEY_ROLE_REQUIRED (attempted by %)', coalesce(v_role, 'anon');
  end if;

  v_user_id := public.auth_user_id();
  if v_user_id is null then
    raise exception 'GATE:gate.payment.refund_actor|An authenticated user is required to record a refund (0349).'
      using errcode = '42501';
  end if;

  select * into v_intent from public.payment_intents where id = p_intent_id for update;
  if not found then
    raise exception 'Payment intent not found: %', p_intent_id;
  end if;

  if v_intent.status = 'refunded' then
    return jsonb_build_object(
      'success', true,
      'intent_id', v_intent.id,
      'status', 'refunded',
      'already_refunded', true,
      'amount_paisa', v_intent.amount_paisa
    );
  end if;

  if v_intent.status not in ('paid', 'allocated') then
    raise exception 'Cannot refund payment intent with status % (must be paid or allocated)', v_intent.status;
  end if;

  v_reason := coalesce(nullif(trim(p_reason), ''), 'Online payment refund: ' || coalesce(p_refund_ref, 'Staff processed'));
  if length(v_reason) < 10 then
    v_reason := v_reason || ' (processed by staff)';
  end if;

  v_amount_numeric := round(v_intent.amount_paisa::numeric / 100.0, 2);
  v_client_id := v_intent.client_id;
  if v_client_id is null and v_intent.booking_id is not null then
    select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
  end if;
  if v_client_id is null and v_intent.booking_request_id is not null then
    select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
  end if;

  if v_intent.payment_id is not null then
    select * into v_payment from public.payments where id = v_intent.payment_id;
    if found then
      if p_approval_request_id is null then
        raise exception 'GATE:gate.financial.two_party_required|Allocated online payment refunds require a two-party financial approval request (DEC-UAT2-3).'
          using errcode = '42501';
      end if;

      select * into v_req from public.financial_approval_requests where id = p_approval_request_id for update;
      if not found or v_req.request_type <> 'payment_reversal' or v_req.payment_id is distinct from v_payment.id then
        raise exception 'GATE:gate.financial.not_found|Matching payment reversal approval request not found.'
          using errcode = 'P0002';
      end if;
      if v_req.requester_id = v_user_id then
        raise exception 'GATE:gate.financial.self_approval|You cannot approve your own financial request (DEC-UAT2-3).'
          using errcode = '42501';
      end if;
      if v_req.status <> 'Pending' then
        raise exception 'GATE:gate.financial.already_decided|Financial approval request is already %.', v_req.status
          using errcode = '23514';
      end if;

      begin
        v_reversal_no := public.next_document_number('reversal');
      exception when others then
        v_reversal_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 6);
      end;

      perform set_config('app.financial_approval_verified', 'true', true);
      insert into public.payment_reversals (
        client_uuid, reversal_no, original_payment_id, amount, reason, reversed_by, approved_by, reversed_at
      ) values (
        v_req.client_uuid, v_reversal_no, v_payment.id, v_amount_numeric, v_reason, v_req.requester_id, v_user_id, now()
      ) returning id into v_reversal_id;
      perform set_config('app.financial_approval_verified', '', true);

      update public.financial_approval_requests
         set status = 'Approved',
             approver_id = v_user_id,
             approver_role = 'Owner'::system_role,
             approved_at = now(),
             resulting_record_id = v_reversal_id,
             updated_at = now()
       where id = v_req.id;
    end if;
  end if;

  -- Case B: Client chose account credit (B39, O-2) -> Record client account credit
  if p_refund_type = 'account_credit' and v_client_id is not null then
    insert into public.client_account_credits (
      client_uuid,
      client_id,
      booking_id,
      amount,
      amount_paisa,
      reason,
      created_by
    ) values (
      gen_random_uuid(),
      v_client_id,
      v_intent.booking_id,
      v_amount_numeric,
      v_intent.amount_paisa,
      v_reason,
      v_user_id
    );

    update public.clients
    set account_credit = account_credit + v_amount_numeric,
        account_credit_paisa = account_credit_paisa + v_intent.amount_paisa,
        updated_at = now()
    where id = v_client_id;
  end if;

  update public.payment_intents
     set status = 'refunded',
         refunded_at = now(),
         refund_ref = coalesce(p_refund_ref, 'MERCHANT-REFUND'),
         refund_reason = v_reason,
         refund_type = coalesce(p_refund_type, 'wallet_refund'),
         refunded_by = v_user_id,
         updated_at = now()
   where id = v_intent.id;

  return jsonb_build_object(
    'success', true,
    'intent_id', v_intent.id,
    'status', 'refunded',
    'refund_type', coalesce(p_refund_type, 'wallet_refund'),
    'amount_paisa', v_intent.amount_paisa,
    'reversal_id', v_reversal_id
  );
end;
$$;

revoke all on function public.record_online_payment_refund(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.record_online_payment_refund(uuid, text, text, text, uuid) to authenticated;

-- UAT23-03: Revoke legacy single-party refund_security_deposit (0374) from authenticated/anon/public;
-- all deposit releases must route through request_financial_approval + approve_financial_action (DEC-UAT2-3).
revoke all on function public.refund_security_deposit(uuid, uuid, numeric, text, uuid, text, boolean, text) from public, anon, authenticated;

commit;

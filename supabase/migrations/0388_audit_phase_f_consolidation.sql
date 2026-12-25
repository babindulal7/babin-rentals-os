-- 0388_audit_phase_f_consolidation.sql - 25 Dec 2026
-- Audit Phase F Consolidation — layered forward-only on top of UAT Phase D (0384–0387)
-- without rewriting or removing any earlier security fix.
--
-- 1. UAT23-03 closure:
--    - Explicitly revoke legacy 4-arg record_online_payment_refund(uuid, text, text, text)
--      from public, anon, authenticated (Phase D 0384 added a 5-arg overload but left
--      the old 4-arg signature potentially executable for unallocated refunds).
--    - Re-assert RLS defense-in-depth alongside Phase D 0384 triggers:
--        * payment_reversals_insert -> with check (false)
--        * deposit_movements_insert -> movement_type <> 'Released'
--    - Re-assert revoke on legacy refund_security_deposit(...) from public, anon, authenticated.
-- 2. UAT23-04 + UAT23-05 (stricter-wins B-1 branch scope + replay binding):
--    - Owner/Admin remain org-wide; Manager, Accounts, AND Coordinator are restricted to
--      auth_user_branch_id() across SELECT, request, approve, reject, and replay
--      ('replayed' / 'already_decided') BEFORE any state disclosure.
--    - Preserves Phase D 0384's app.financial_approval_verified GUC so triggers pass.
-- 3. 0381 defense-in-depth:
--    - guard_damage_finding_decision() enforces auth_can_approve_damage(OLD/NEW.estimated_cost)
--      on approval in addition to server-bound approved_by/approved_at and 0057 RLS.
-- 4. RP-02 (FIN-05..08): Daily closing cash accuracy
--    - Branch authorization (FIN-06), non-cash expense exclusion via explicit Method: Cash
--      (FIN-05; notes missing structured expenses.payment_method column), signed net cash
--      without greatest(0, ...) clamping so 20k + 5k - 8k = 17k (FIN-07), and
--      Asia/Kathmandu day boundaries (FIN-08).
-- 5. RP-06 (INV-02): booqable_feed_status() fails safe (MISSING_SYNC_STATE) when sync_state
--    row is missing while external_holds exist.
-- 6. RP-12 (BRG-04): reconcile_booqable_booking_financials() enforces branch scope for
--    non-Owner/Admin callers.
--
-- Revert: supabase/rollbacks/0388_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

-- =============================================================================
-- 1. UAT23-03: Close legacy 4-arg online refund overload + RLS defense-in-depth
-- =============================================================================

do $$
begin
  if to_regprocedure('public.record_online_payment_refund(uuid,text,text,text)') is not null then
    revoke all on function public.record_online_payment_refund(uuid, text, text, text) from public, anon, authenticated;
  end if;
end $$;
revoke all on function public.refund_security_deposit(uuid, uuid, numeric, text, uuid, text, boolean, text) from public, anon, authenticated;

drop policy if exists payment_reversals_insert on public.payment_reversals;
create policy payment_reversals_insert on public.payment_reversals
  for insert
  with check (false);

drop policy if exists deposit_movements_insert on public.deposit_movements;
create policy deposit_movements_insert on public.deposit_movements
  for insert
  with check (
    movement_type <> 'Released'
    and auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
  );

-- =============================================================================
-- 2. UAT23-04 + UAT23-05: Stricter branch scope (B-1) + replay binding
--    (Preserves Phase D 0384 app.financial_approval_verified GUC)
-- =============================================================================

drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts', 'Coordinator')
    and auth_can_view_money()
    and (
      auth_user_role() in ('Owner', 'Admin')
      or branch_id = public.auth_user_branch_id()
    )
  );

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
  v_ref         text := nullif(btrim(coalesce(p_transaction_ref, '')), '');
  v_existing    public.financial_approval_requests%rowtype;
  v_payment     public.payments%rowtype;
  v_deposit     public.security_deposits%rowtype;
  v_booking_id  uuid;
  v_branch_id   uuid;
  v_avail_paisa bigint;
  v_reversed    numeric(14,2);
  v_req         public.financial_approval_requests%rowtype;
  v_req_pay_id  uuid;
  v_req_dep_id  uuid;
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

  v_req_pay_id := case when p_request_type = 'payment_reversal' then p_target_id else null end;
  v_req_dep_id := case when p_request_type = 'deposit_release' then p_target_id else null end;

  select * into v_existing from public.financial_approval_requests where client_uuid = p_client_uuid;
  if found then
    if v_role not in ('Owner'::system_role, 'Admin'::system_role)
       and v_existing.branch_id is distinct from public.auth_user_branch_id() then
      raise exception 'GATE:gate.financial.branch_denied|You do not have access to this branch financial request.'
        using errcode = '42501';
    end if;

    if v_existing.requester_id is distinct from v_actor
       or v_existing.request_type is distinct from p_request_type
       or v_existing.payment_id is distinct from v_req_pay_id
       or v_existing.security_deposit_id is distinct from v_req_dep_id
       or v_existing.amount_paisa is distinct from p_amount_paisa
       or v_existing.reason is distinct from v_reason
       or v_existing.refund_method is distinct from v_method
       or v_existing.bank_account_id is distinct from p_bank_account_id
       or v_existing.transaction_ref is distinct from v_ref then
      raise exception 'GATE:gate.financial.idempotency_conflict|Client UUID already belongs to a different financial approval request.'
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
    if v_role not in ('Owner'::system_role, 'Admin'::system_role)
       and v_payment.branch_id is distinct from public.auth_user_branch_id() then
      raise exception 'GATE:gate.financial.branch_denied|You cannot request a reversal for another branch.'
        using errcode = '42501';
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
    if v_role not in ('Owner'::system_role, 'Admin'::system_role)
       and v_deposit.branch_id is distinct from public.auth_user_branch_id() then
      raise exception 'GATE:gate.financial.branch_denied|You cannot request a deposit release for another branch.'
        using errcode = '42501';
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
    v_req_pay_id, v_req_dep_id,
    v_booking_id, v_branch_id,
    p_amount_paisa, v_reason, v_method, p_bank_account_id, v_ref,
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

  if v_role not in ('Owner'::system_role, 'Admin'::system_role)
     and v_req.branch_id is distinct from public.auth_user_branch_id() then
    raise exception 'GATE:gate.financial.branch_denied|You cannot access or decide a financial request for another branch.'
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

-- =============================================================================
-- 3. 0381 defense-in-depth: damage_findings decision trigger checks approval rank
-- =============================================================================

create or replace function public.guard_damage_finding_decision()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
  v_deciding boolean;
begin
  if not public.is_direct_browser_write() then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.approval_state <> 'Pending Approval' or NEW.approved_by is not null
       or NEW.approved_at is not null or NEW.voided_at is not null then
      raise exception 'GATE:gate.damage.starts_pending|A new damage charge waits for approval; it cannot arrive already decided. Nothing was saved.'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  if NEW.voided_at is distinct from OLD.voided_at
     and not coalesce(public.auth_can_approve_damage(OLD.estimated_cost), false) then
    raise exception 'GATE:gate.damage.void_rank|Only someone who may approve this damage charge can withdraw it. Nothing was saved.'
      using errcode = '42501';
  end if;

  v_actor := public.auth_user_id();
  v_deciding := NEW.approval_state = 'Approved'
    and NEW.approval_state is distinct from OLD.approval_state;

  if v_deciding then
    if v_actor is null then
      raise exception 'GATE:gate.damage.no_actor|Authenticated staff session required to decide a damage charge.'
        using errcode = '42501';
    end if;
    if not coalesce(public.auth_can_approve_damage(OLD.estimated_cost), false)
       or not coalesce(public.auth_can_approve_damage(NEW.estimated_cost), false) then
      raise exception 'GATE:gate.damage.approval_rank|Your role cannot approve a damage charge of this amount. Nothing was saved.'
        using errcode = '42501';
    end if;
    if NEW.approved_by is not null and NEW.approved_by is distinct from v_actor then
      raise exception 'GATE:gate.damage.spoofed_approver|Approver identity must match the signed-in user.'
        using errcode = '42501';
    end if;
    NEW.approved_by := v_actor;
    NEW.approved_at := now();
  elsif NEW.approval_state = 'Pending Approval' and OLD.approval_state = 'Approved' then
    NEW.approved_by := null;
    NEW.approved_at := null;
  elsif NEW.approved_by is distinct from OLD.approved_by or NEW.approved_at is distinct from OLD.approved_at then
    raise exception 'GATE:gate.damage.spoofed_approver|Approver identity and timestamp are server-managed.'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke all on function public.guard_damage_finding_decision() from public, anon, authenticated;

-- =============================================================================
-- 4. RP-02 (FIN-05..08): Daily closing cash accuracy
-- =============================================================================

create or replace function public.compute_daily_closing_expected_cash(
  p_branch_id                  uuid,
  p_business_date              date,
  p_opening_cash_paisa         bigint default 0,
  p_other_cash_movements_paisa bigint default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role             system_role := public.auth_user_role();
  v_opening          bigint := coalesce(p_opening_cash_paisa, 0);
  v_other            bigint := coalesce(p_other_cash_movements_paisa, 0);
  v_cash_payments    bigint := 0;
  v_cash_reversals   bigint := 0;
  v_cash_refunds     bigint := 0;
  v_cash_dep_in      bigint := 0;
  v_cash_dep_out     bigint := 0;
  v_cash_expenses    bigint := 0;
  v_net_rental_cash  bigint := 0;
  v_raw_expected     bigint := 0;
begin
  if not coalesce(public.auth_is_staff(), false) or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.closing.role_denied|Your role cannot compute daily closing cash.'
      using errcode = '42501';
  end if;

  if v_role not in ('Owner'::system_role, 'Admin'::system_role)
     and p_branch_id is distinct from public.auth_user_branch_id() then
    raise exception 'GATE:gate.closing.branch_denied|You cannot compute daily closing cash for another branch.'
      using errcode = '42501';
  end if;

  select coalesce(sum(round(p.amount * 100)::bigint), 0)
    into v_cash_payments
    from public.payments p
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and p.status = 'Received'
     and p.payment_type <> 'Security Deposit'
     and p.payment_type <> 'Refund'
     and (p.payment_date at time zone 'Asia/Kathmandu')::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (p.bank_account_id is null and coalesce(p.notes, '') ilike '%Method: Cash%')
     );

  select coalesce(sum(round(r.amount * 100)::bigint), 0)
    into v_cash_reversals
    from public.payment_reversals r
    join public.payments p on p.id = r.original_payment_id
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and (r.reversed_at at time zone 'Asia/Kathmandu')::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (p.bank_account_id is null and coalesce(p.notes, '') ilike '%Method: Cash%')
     );

  select coalesce(sum(round(p.amount * 100)::bigint), 0)
    into v_cash_refunds
    from public.payments p
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and p.status = 'Received'
     and p.payment_type = 'Refund'
     and (p.payment_date at time zone 'Asia/Kathmandu')::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (p.bank_account_id is null and coalesce(p.notes, '') ilike '%Method: Cash%')
     );

  select coalesce(sum(round(dm.amount * 100)::bigint), 0)
    into v_cash_dep_in
    from public.deposit_movements dm
    join public.security_deposits sd on sd.id = dm.security_deposit_id
    left join public.bank_accounts ba on ba.id = dm.bank_account_id
   where sd.branch_id = p_branch_id
     and dm.movement_type = 'Received'
     and (dm.created_at at time zone 'Asia/Kathmandu')::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (dm.bank_account_id is null and coalesce(dm.notes, '') ilike '%Method: Cash%')
     );

  select coalesce(sum(round(dm.amount * 100)::bigint), 0)
    into v_cash_dep_out
    from public.deposit_movements dm
    join public.security_deposits sd on sd.id = dm.security_deposit_id
    left join public.bank_accounts ba on ba.id = dm.bank_account_id
   where sd.branch_id = p_branch_id
     and dm.movement_type = 'Released'
     and (dm.created_at at time zone 'Asia/Kathmandu')::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (dm.bank_account_id is null and coalesce(dm.notes, '') ilike '%Method: Cash%')
     );

  select coalesce(sum(round(e.amount * 100)::bigint), 0)
    into v_cash_expenses
    from public.expenses e
   where e.branch_id = p_branch_id
     and e.status = 'Paid'
     and e.expense_date = p_business_date
     and coalesce(e.description, '') ilike '%Method: Cash%';

  v_net_rental_cash := v_cash_payments - v_cash_reversals;
  v_raw_expected := v_opening + v_net_rental_cash - v_cash_refunds + v_cash_dep_in - v_cash_dep_out - v_cash_expenses + v_other;

  return jsonb_build_object(
    'branch_id', p_branch_id,
    'business_date', p_business_date,
    'opening_cash_paisa', v_opening,
    'cash_rental_payments_paisa', v_net_rental_cash,
    'cash_rental_refunds_paisa', v_cash_refunds,
    'cash_deposits_received_paisa', v_cash_dep_in,
    'cash_deposit_refunds_paisa', v_cash_dep_out,
    'cash_expenses_paisa', v_cash_expenses,
    'other_cash_movements_paisa', v_other,
    'raw_expected_cash_paisa', v_raw_expected,
    'expected_cash_paisa', v_raw_expected
  );
end;
$$;

revoke all on function public.compute_daily_closing_expected_cash(uuid, date, bigint, bigint) from public, anon;
grant execute on function public.compute_daily_closing_expected_cash(uuid, date, bigint, bigint) to authenticated;

-- =============================================================================
-- 5. RP-06 (INV-02): Missing sync_state fail-safe when external_holds exist
-- =============================================================================

create or replace function public.booqable_feed_status(
  p_max_age_minutes int default 360
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_row        public.sync_state%rowtype;
  v_age_min    numeric;
  v_is_stale   boolean := false;
  v_status     text := 'INACTIVE';
  v_has_holds  boolean := false;
begin
  if auth_user_id() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_max_age_minutes is null or p_max_age_minutes <= 0 then
    p_max_age_minutes := 360;
  end if;

  select * into v_row
    from public.sync_state
   where entity = 'booqable_holds';

  if not found then
    select exists (select 1 from public.external_holds limit 1) into v_has_holds;
    if v_has_holds then
      return jsonb_build_object(
        'parallel_run_active', true,
        'is_stale', true,
        'status', 'MISSING_SYNC_STATE',
        'last_sync_at', null,
        'age_minutes', null,
        'max_age_minutes', p_max_age_minutes,
        'last_error', 'sync_state row for booqable_holds is missing while external_holds exist'
      );
    end if;

    return jsonb_build_object(
      'parallel_run_active', false,
      'is_stale', false,
      'status', 'INACTIVE',
      'last_sync_at', null,
      'age_minutes', null,
      'max_age_minutes', p_max_age_minutes,
      'last_error', null
    );
  end if;

  if v_row.last_full_sync_at is not null then
    v_age_min := round((extract(epoch from (now() - v_row.last_full_sync_at)) / 60.0)::numeric, 2);
  end if;

  if v_row.last_error is not null and btrim(v_row.last_error) <> '' then
    v_is_stale := true;
    v_status := 'ERROR';
  elsif v_row.last_full_sync_at is null or v_age_min > p_max_age_minutes then
    v_is_stale := true;
    v_status := 'STALE';
  else
    v_is_stale := false;
    v_status := 'FRESH';
  end if;

  return jsonb_build_object(
    'parallel_run_active', true,
    'is_stale', v_is_stale,
    'status', v_status,
    'last_sync_at', v_row.last_full_sync_at,
    'age_minutes', v_age_min,
    'max_age_minutes', p_max_age_minutes,
    'last_error', v_row.last_error
  );
end;
$$;

revoke all on function public.booqable_feed_status(int) from public, anon;
grant execute on function public.booqable_feed_status(int) to authenticated, service_role;

-- =============================================================================
-- 6. RP-12 (BRG-04): Enforce branch scope in reconcile_booqable_booking_financials
-- =============================================================================

do $$
declare
  v_def text;
  v_anchor text := $a$if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then$a$;
  v_patch text := $p$if v_role is null or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'Only Owner, Admin, Manager, or Accounts may run Booqable financial reconciliation'
      using errcode = '42501';
  end if;

  if v_role not in ('Owner', 'Admin') and not exists (
    select 1 from public.bookings b
     where b.id = p_booking_id
       and b.branch_id = public.auth_user_branch_id()
  ) then
    raise exception 'GATE:gate.bridge.branch_denied|You cannot reconcile a booking from another branch.'
      using errcode = '42501';
  end if;

  -- Original guard kept below for anchor stability
  if false then$p$;
begin
  v_def := pg_get_functiondef('public.reconcile_booqable_booking_financials(uuid,jsonb)'::regprocedure);
  if position('GATE:gate.bridge.branch_denied' in v_def) = 0 then
    if position(v_anchor in v_def) = 0 then
      raise exception '0388 patch anchor missing in reconcile_booqable_booking_financials';
    end if;
    execute replace(v_def, v_anchor, v_patch);
  end if;
end $$;

commit;

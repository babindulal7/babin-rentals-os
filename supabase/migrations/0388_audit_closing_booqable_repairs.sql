-- 0388_audit_closing_booqable_repairs.sql - 25 Dec 2026
-- Reconciled from independent audit commit 22664d5a5 (preserving all non-duplicating
-- repairs without competing with 0384_phase_d1_security_closure.sql):
--   1. 0381 defense-in-depth: guard_damage_finding_decision() checks approval rank
--   2. RP-02 (FIN-05..08): compute_daily_closing_expected_cash() (Cash expenses only,
--      branch scope, signed net cash without 0-clamping, Asia/Kathmandu day boundaries)
--   3. RP-06 (INV-02): booqable_feed_status() fail-safe missing sync_state when external_holds exist
--   4. RP-12 (BRG-04): branch scope in reconcile_booqable_booking_financials()
--
-- NOT APPLIED to staging or live Supabase (N-5).
-- Revert: supabase/rollbacks/0388_revert.sql.

begin;

-- =============================================================================
-- 1. 0381 defense-in-depth: damage_findings decision trigger checks approval rank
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
-- 2. RP-02 (FIN-05, FIN-06, FIN-07, FIN-08): Daily closing cash accuracy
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

  -- Cash rental payments on business_date in Asia/Kathmandu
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

  -- Reversals against cash payments on business_date in Asia/Kathmandu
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

  -- Cash rental refunds on business_date in Asia/Kathmandu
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

  -- Cash security deposits RECEIVED (liability, kept separate from rental revenue)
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

  -- Cash security deposit REFUNDS (Released)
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

  -- FIN-05: Only explicitly cash-tagged paid expenses reduce the cash drawer.
  select coalesce(sum(round(e.amount * 100)::bigint), 0)
    into v_cash_expenses
    from public.expenses e
   where e.branch_id = p_branch_id
     and e.status = 'Paid'
     and e.expense_date = p_business_date
     and coalesce(e.description, '') ilike '%Method: Cash%';

  -- FIN-07: Preserve signed net cash (never clamp negative net cash to 0).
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
-- 3. RP-06 (INV-02): Fail-safe missing sync_state when external holds exist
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
-- 4. RP-12 (BRG-04): Enforce branch scope in reconcile_booqable_booking_financials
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

-- =============================================================================
-- 5. UAT23-04 alignment: Manager/Accounts/Coordinator are own-branch only on
--    financial_approval_requests (stricter wins, B-1); Owner/Admin stay org-wide.
-- =============================================================================

drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_can_view_money()
    and (
      auth_user_role() in ('Owner', 'Admin')
      or (auth_user_role() in ('Manager', 'Accounts', 'Coordinator') and branch_id = public.auth_user_branch_id())
    )
  );

do $$
declare
  v_req_def text;
  v_app_def text;
begin
  v_req_def := pg_get_functiondef('public.request_financial_approval(uuid,text,uuid,bigint,text,text,uuid,text)'::regprocedure);
  if position($q$v_role = 'Coordinator'::system_role$q$ in v_req_def) > 0 then
    execute replace(
      v_req_def,
      $q$v_role = 'Coordinator'::system_role$q$,
      $q$v_role not in ('Owner'::system_role, 'Admin'::system_role)$q$
    );
  end if;

  v_app_def := pg_get_functiondef('public.approve_financial_action(uuid,text,text,boolean)'::regprocedure);
  if position($q$v_role = 'Coordinator'::system_role$q$ in v_app_def) > 0 then
    execute replace(
      v_app_def,
      $q$v_role = 'Coordinator'::system_role$q$,
      $q$v_role not in ('Owner'::system_role, 'Admin'::system_role)$q$
    );
  end if;
end $$;

commit;

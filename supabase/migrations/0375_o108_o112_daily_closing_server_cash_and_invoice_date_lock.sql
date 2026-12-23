-- 0375_o108_o112_daily_closing_server_cash_and_invoice_date_lock.sql - 24 Dec 2026
-- RULING 2026-12-24 (RC-23, O-108 & O-112):
--   O-108: Complete Daily Closing server-side cash reconciliation accounting for:
--     - Opening cash
--     - Cash rental payments (net of reversals; counted with or without a Cash bank account)
--     - Cash rental refunds (subtracted)
--     - Cash security deposits received (in drawer, kept SEPARATE from rental revenue)
--     - Cash security deposit refunds (subtracted)
--     - Paid cash expenses (subtracted)
--     - Other authorized cash movements
--   O-112:
--     - Server-computed Daily Closing expected cash (approve_daily_closing_server RPC)
--     - Immutable 'money movement' audit event on every daily_closings insert
--     - Invoice issue_date locking on issued/finalized invoices (and browser-typed date lock)
--
-- WRITTEN, NOT APPLIED (N-5). Revert: supabase/rollbacks/0375_revert.sql.

begin;

-- 1. Breakdown columns on daily_closings (all integer paisa, default 0 for existing rows)
alter table public.daily_closings
  add column if not exists opening_cash_paisa           bigint not null default 0,
  add column if not exists cash_rental_payments_paisa   bigint not null default 0,
  add column if not exists cash_rental_refunds_paisa    bigint not null default 0,
  add column if not exists cash_deposits_received_paisa bigint not null default 0,
  add column if not exists cash_deposit_refunds_paisa   bigint not null default 0,
  add column if not exists cash_expenses_paisa          bigint not null default 0,
  add column if not exists other_cash_movements_paisa   bigint not null default 0;

-- 2. Server-side expected cash calculator (O-108 + O-112)
create or replace function public.compute_daily_closing_expected_cash(
  p_branch_id                uuid,
  p_business_date            date,
  p_opening_cash_paisa       bigint default 0,
  p_other_cash_movements_paisa bigint default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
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
  v_expected         bigint := 0;
begin
  if not coalesce(public.auth_is_staff(), false) or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.closing.role_denied|Your role cannot compute daily closing cash.'
      using errcode = '42501';
  end if;

  -- Cash rental payments on business_date (counts BOTH Cash-channel bank accounts AND untagged Method: Cash)
  select coalesce(sum(round(p.amount * 100)::bigint), 0)
    into v_cash_payments
    from public.payments p
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and p.status = 'Received'
     and p.payment_type <> 'Security Deposit'
     and p.payment_type <> 'Refund'
     and p.payment_date::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (p.bank_account_id is null and coalesce(p.notes, '') ilike '%Method: Cash%')
     );

  -- Reversals against cash payments on business_date
  select coalesce(sum(round(r.amount * 100)::bigint), 0)
    into v_cash_reversals
    from public.payment_reversals r
    join public.payments p on p.id = r.original_payment_id
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and r.reversed_at::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (p.bank_account_id is null and coalesce(p.notes, '') ilike '%Method: Cash%')
     );

  -- Cash rental refunds on business_date
  select coalesce(sum(round(p.amount * 100)::bigint), 0)
    into v_cash_refunds
    from public.payments p
    left join public.bank_accounts ba on ba.id = p.bank_account_id
   where p.branch_id = p_branch_id
     and p.status = 'Received'
     and p.payment_type = 'Refund'
     and p.payment_date::date = p_business_date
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
     and dm.created_at::date = p_business_date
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
     and dm.created_at::date = p_business_date
     and (
       ba.channel_group = 'Cash'
       or (dm.bank_account_id is null and coalesce(dm.notes, '') ilike '%Method: Cash%')
     );

  -- Paid expenses on business_date for branch
  select coalesce(sum(round(e.amount * 100)::bigint), 0)
    into v_cash_expenses
    from public.expenses e
   where e.branch_id = p_branch_id
     and e.status = 'Paid'
     and e.expense_date = p_business_date;

  v_net_rental_cash := greatest(0, v_cash_payments - v_cash_reversals);
  v_raw_expected := v_opening + v_net_rental_cash - v_cash_refunds + v_cash_dep_in - v_cash_dep_out - v_cash_expenses + v_other;
  v_expected := greatest(0, v_raw_expected);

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
    'expected_cash_paisa', v_expected
  );
end;
$$;
revoke all on function public.compute_daily_closing_expected_cash(uuid, date, bigint, bigint) from public, anon;
grant execute on function public.compute_daily_closing_expected_cash(uuid, date, bigint, bigint) to authenticated;

-- 3. Server-computed Daily Closing approval RPC (O-108 + O-112)
create or replace function public.approve_daily_closing_server(
  p_client_uuid                uuid,
  p_branch_id                  uuid,
  p_business_date              date,
  p_counted_cash_paisa         bigint,
  p_opening_cash_paisa         bigint default 0,
  p_other_cash_movements_paisa bigint default 0,
  p_variance_reason            text default null,
  p_pickups_count              integer default 0,
  p_returns_count              integer default 0,
  p_new_count                  integer default 0,
  p_collected_bank_paisa       bigint default 0,
  p_collected_card_paisa       bigint default 0,
  p_collected_other_paisa      bigint default 0,
  p_receivables_paisa          bigint default 0,
  p_deposits_held_paisa        bigint default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor      uuid := public.auth_user_id();
  v_role       system_role := public.auth_user_role();
  v_calc       jsonb;
  v_expected   bigint;
  v_variance   bigint;
  v_existing   public.daily_closings%rowtype;
  v_row        public.daily_closings%rowtype;
begin
  -- Owner, Admin, Manager, Accounts only (Coordinator excluded per RULINGS-2026-10-18 #1)
  if v_actor is null or coalesce(v_role::text, '') not in ('Owner', 'Admin', 'Manager', 'Accounts') or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.closing.approve_role|Your role cannot approve a Daily Closing. Nothing was saved.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:gate.closing.client_uuid|A retry key (client_uuid) is required (Law 8).'
      using errcode = '22023';
  end if;

  if p_counted_cash_paisa is null or p_counted_cash_paisa < 0 then
    raise exception 'GATE:gate.closing.counted_cash|Counted cash must be zero or positive.'
      using errcode = '22023';
  end if;

  -- Idempotency replay
  select * into v_existing from public.daily_closings where client_uuid = p_client_uuid;
  if found then
    return jsonb_build_object(
      'id', v_existing.id,
      'business_date', v_existing.business_date,
      'counted_cash', v_existing.counted_cash,
      'expected_cash', v_existing.expected_cash,
      'variance', v_existing.variance,
      'cash_rental_payments_paisa', v_existing.cash_rental_payments_paisa,
      'cash_deposits_received_paisa', v_existing.cash_deposits_received_paisa,
      'cash_deposit_refunds_paisa', v_existing.cash_deposit_refunds_paisa,
      'cash_expenses_paisa', v_existing.cash_expenses_paisa,
      'already_recorded', true
    );
  end if;

  v_calc := public.compute_daily_closing_expected_cash(
    p_branch_id, p_business_date, p_opening_cash_paisa, p_other_cash_movements_paisa
  );
  v_expected := (v_calc->>'expected_cash_paisa')::bigint;
  v_variance := p_counted_cash_paisa - v_expected;

  insert into public.daily_closings (
    client_uuid, branch_id, business_date,
    counted_cash, expected_cash, variance, variance_reason,
    pickups_count, returns_count, new_count,
    collected_cash, collected_bank, collected_card, collected_other,
    receivables, deposits_held, approved_by,
    opening_cash_paisa, cash_rental_payments_paisa, cash_rental_refunds_paisa,
    cash_deposits_received_paisa, cash_deposit_refunds_paisa,
    cash_expenses_paisa, other_cash_movements_paisa
  ) values (
    p_client_uuid, p_branch_id, p_business_date,
    p_counted_cash_paisa, v_expected, v_variance, nullif(btrim(coalesce(p_variance_reason, '')), ''),
    greatest(0, coalesce(p_pickups_count, 0)),
    greatest(0, coalesce(p_returns_count, 0)),
    greatest(0, coalesce(p_new_count, 0)),
    -- collected_cash tracks rental cash revenue ONLY; deposits remain separate in cash_deposits_received_paisa
    (v_calc->>'cash_rental_payments_paisa')::bigint,
    greatest(0, coalesce(p_collected_bank_paisa, 0)),
    greatest(0, coalesce(p_collected_card_paisa, 0)),
    greatest(0, coalesce(p_collected_other_paisa, 0)),
    coalesce(p_receivables_paisa, 0),
    greatest(0, coalesce(p_deposits_held_paisa, 0)),
    v_actor,
    (v_calc->>'opening_cash_paisa')::bigint,
    (v_calc->>'cash_rental_payments_paisa')::bigint,
    (v_calc->>'cash_rental_refunds_paisa')::bigint,
    (v_calc->>'cash_deposits_received_paisa')::bigint,
    (v_calc->>'cash_deposit_refunds_paisa')::bigint,
    (v_calc->>'cash_expenses_paisa')::bigint,
    (v_calc->>'other_cash_movements_paisa')::bigint
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'business_date', v_row.business_date,
    'counted_cash', v_row.counted_cash,
    'expected_cash', v_row.expected_cash,
    'variance', v_row.variance,
    'collected_cash', v_row.collected_cash,
    'cash_rental_payments_paisa', v_row.cash_rental_payments_paisa,
    'cash_rental_refunds_paisa', v_row.cash_rental_refunds_paisa,
    'cash_deposits_received_paisa', v_row.cash_deposits_received_paisa,
    'cash_deposit_refunds_paisa', v_row.cash_deposit_refunds_paisa,
    'cash_expenses_paisa', v_row.cash_expenses_paisa,
    'opening_cash_paisa', v_row.opening_cash_paisa,
    'other_cash_movements_paisa', v_row.other_cash_movements_paisa,
    'already_recorded', false
  );
end;
$$;
revoke all on function public.approve_daily_closing_server(uuid, uuid, date, bigint, bigint, bigint, text, integer, integer, integer, bigint, bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.approve_daily_closing_server(uuid, uuid, date, bigint, bigint, bigint, text, integer, integer, integer, bigint, bigint, bigint, bigint, bigint) to authenticated;

-- 4. Immutable audit row on every daily_closings insert (O-112)
create or replace function public.audit_daily_closing_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
  ) values (
    gen_random_uuid(),
    'money movement',
    'Finance',
    'Finance',
    'Approve',
    case when NEW.variance <> 0 then 'Medium'::audit_severity else 'Informational'::audit_severity end,
    'Success',
    'daily_closings',
    NEW.id,
    NEW.approved_by,
    coalesce(public.auth_user_role(), 'Owner'::system_role),
    NEW.branch_id,
    NEW.variance_reason,
    jsonb_build_object(
      'business_date', NEW.business_date,
      'counted_cash', NEW.counted_cash,
      'expected_cash', NEW.expected_cash,
      'variance', NEW.variance,
      'cash_rental_payments_paisa', NEW.cash_rental_payments_paisa,
      'cash_deposits_received_paisa', NEW.cash_deposits_received_paisa,
      'cash_deposit_refunds_paisa', NEW.cash_deposit_refunds_paisa,
      'cash_expenses_paisa', NEW.cash_expenses_paisa
    )
  );
  return null;
end;
$$;
revoke all on function public.audit_daily_closing_insert() from public, anon, authenticated;

drop trigger if exists trg_audit_daily_closing on public.daily_closings;
create trigger trg_audit_daily_closing
  after insert on public.daily_closings
  for each row
  execute function public.audit_daily_closing_insert();

-- 5. Invoice issue_date locking (O-112):
--    Once an invoice is issued (status <> 'Draft'), issue_date is strictly immutable.
--    Browser sessions also cannot backdate/forward-date an issued invoice on insert or transition.
create or replace function public.guard_invoice_issue_date_lock()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if TG_OP = 'UPDATE' then
    if OLD.status <> 'Draft'::invoice_status and NEW.issue_date is distinct from OLD.issue_date then
      raise exception 'GATE:gate.invoice.date_locked|The issue date of an issued invoice is locked and cannot be changed.'
        using errcode = '42501';
    end if;
    if OLD.status = 'Draft'::invoice_status and NEW.status <> 'Draft'::invoice_status
       and public.is_direct_browser_write()
       and NEW.issue_date is distinct from current_date then
      raise exception 'GATE:gate.invoice.date_locked|Issued invoice date must match the current server date.'
        using errcode = '42501';
    end if;
  elsif TG_OP = 'INSERT' then
    if NEW.status <> 'Draft'::invoice_status
       and public.is_direct_browser_write()
       and NEW.issue_date is distinct from current_date then
      raise exception 'GATE:gate.invoice.date_locked|Issued invoice date must match the current server date.'
        using errcode = '42501';
    end if;
  end if;
  return NEW;
end;
$$;
revoke all on function public.guard_invoice_issue_date_lock() from public, anon, authenticated;

drop trigger if exists a03_lock_invoice_issue_date on public.invoices;
create trigger a03_lock_invoice_issue_date
  before insert or update on public.invoices
  for each row
  execute function public.guard_invoice_issue_date_lock();

commit;

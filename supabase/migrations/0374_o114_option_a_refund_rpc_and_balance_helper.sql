-- 0374_o114_option_a_refund_rpc_and_balance_helper.sql - 24 Dec 2026
-- RC-23 unified post-708: adds O-114 Option A Owner override RPC (refund_security_deposit + request_deposit_refund_exception)
-- complementing PR #708's 0364_deposit_refund_waits_for_dues.sql trigger, plus recalculate_booking_outstanding_balance()
-- used by O-109 7-field reconciliation (0376).
-- Revert: supabase/rollbacks/0374_revert.sql

-- 0369_o114_deposit_refund_unresolved_dues_guard.sql - 24 Dec 2026
-- RULING 2026-12-24 (RC-23, O-114 Option A):
--   1. Default behavior blocks deposit refunds (movement_type = 'Released') while
--      unresolved rental dues remain on the booking (outstanding_amount > 0 on any
--      non-Void invoice).
--   2. Owner-only override via refund_security_deposit():
--      - override_unresolved_dues = true
--      - mandatory reason >= 10 chars (Law 4)
--      - server-side Owner authorization + auth_can_view_money()
--      - transactional row locks (bookings + security_deposits FOR UPDATE)
--      - idempotency via client_uuid (replay returns first answer; changed retry refused)
--      - immutable High-severity 'money movement' audit event capturing deposit held,
--        refund amount, outstanding rental dues, and override reason.
--   3. Admin and Manager may request an exception via request_deposit_refund_exception()
--      with mandatory reason >= 10 chars (writes 'money movement' audit event + notifies
--      active Owners via create_notification), but cannot execute the refund.
--   4. No separate Owner self-approval record is required.
--
-- WRITTEN, NOT APPLIED (N-5). Revert: supabase/rollbacks/0369_revert.sql.

begin;

-- Helper: total unresolved rental dues on a booking (non-Void invoices).
create or replace function public.booking_unresolved_rental_dues(p_booking_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(sum(i.outstanding_amount), 0)::numeric(14,2)
    from public.invoices i
   where i.booking_id = p_booking_id
     and i.status <> 'Void'::invoice_status;
$$;
revoke all on function public.booking_unresolved_rental_dues(uuid) from public, anon, authenticated;

-- 1. Trigger guard: block Released deposit movements while unresolved rental dues remain,
--    unless explicitly verified by refund_security_deposit() with override_unresolved_dues = true.
-- PR #708 0364 already enforces deposit refund dues trigger (a00_z_deposit_refund_dues).
create or replace function public.refund_security_deposit(
  p_booking_id               uuid,
  p_client_uuid              uuid,
  p_amount                   numeric,
  p_method                   text default 'Cash',
  p_bank_account_id          uuid default null,
  p_transaction_ref          text default null,
  p_override_unresolved_dues boolean default false,
  p_reason                   text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor      uuid := public.auth_user_id();
  v_role       system_role := public.auth_user_role();
  v_method     text := nullif(btrim(coalesce(p_method, '')), '');
  v_ref        text := nullif(btrim(coalesce(p_transaction_ref, '')), '');
  v_reason     text := nullif(btrim(coalesce(p_reason, '')), '');
  v_booking    record;
  v_deposit    public.security_deposits%rowtype;
  v_prior      public.deposit_movements%rowtype;
  v_move       public.deposit_movements%rowtype;
  v_held       numeric(14,2);
  v_dues       numeric(14,2);
  v_override   boolean := coalesce(p_override_unresolved_dues, false);
  v_audit_id   uuid;
begin
  -- Server-side Owner-only authorization (O-114 / R-1220.5)
  if v_actor is null or v_role is distinct from 'Owner'::system_role or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.deposit.refund_owner_only|Only Owner can authorize and execute a deposit refund. Nothing was saved.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:gate.deposit.client_uuid|This deposit refund carries no idempotency key (Law 8). Nothing was saved.'
      using errcode = '22023';
  end if;

  if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'GATE:gate.deposit.amount|Enter a deposit refund amount above zero, in whole paisa. Nothing was saved.'
      using errcode = '22023';
  end if;

  if v_method is null or v_method not in ('Bank Transfer', 'Cash', 'Fonepay', 'eSewa', 'Khalti', 'Card', 'Cheque') then
    raise exception 'GATE:gate.deposit.method|Choose how the deposit refund was paid. Nothing was saved.'
      using errcode = '22023';
  end if;

  -- Lock booking and deposit row for concurrency protection
  select id, booking_no, client_id, branch_id, stage
    into v_booking
    from public.bookings
   where id = p_booking_id
   for update;

  if not found then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  select *
    into v_deposit
    from public.security_deposits
   where booking_id = p_booking_id
   for update;

  if not found then
    raise exception 'GATE:gate.deposit.not_found|No security deposit exists for this booking.'
      using errcode = '23514';
  end if;

  -- Idempotency replay check (Law 8)
  select *
    into v_prior
    from public.deposit_movements
   where client_uuid = p_client_uuid;

  if found then
    if v_prior.security_deposit_id is distinct from v_deposit.id
       or v_prior.movement_type <> 'Released'
       or v_prior.amount <> p_amount
       or v_prior.bank_account_id is distinct from p_bank_account_id
       or v_prior.transaction_ref is distinct from v_ref then
      raise exception 'GATE:gate.deposit.changed_retry|This deposit refund was already recorded with different details. Close this form and check the deposit.'
        using errcode = '23505';
    end if;

    v_dues := public.booking_unresolved_rental_dues(p_booking_id);
    v_held := v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount;
    return jsonb_build_object(
      'movement_id', v_prior.id,
      'movement_no', v_prior.movement_no,
      'deposit_id', v_deposit.id,
      'booking_no', v_booking.booking_no,
      'refund_amount', v_prior.amount,
      'deposit_held_before', v_held + v_prior.amount,
      'remaining_held', v_held,
      'outstanding_dues', v_dues,
      'override_unresolved_dues', v_override,
      'already_recorded', true
    );
  end if;

  if p_bank_account_id is not null and not exists (select 1 from public.bank_accounts where id = p_bank_account_id and is_active) then
    raise exception 'GATE:gate.deposit.account|That account is not available. Nothing was saved.'
      using errcode = '23514';
  end if;

  -- Transactional balance validation
  v_held := v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount;
  if p_amount > v_held then
    raise exception 'GATE:gate.deposit.over_release|Refund amount (Rs %) exceeds held deposit (Rs %). Nothing was saved.', p_amount, v_held
      using errcode = '23514';
  end if;

  v_dues := public.booking_unresolved_rental_dues(p_booking_id);
  if v_dues > 0 then
    if not v_override then
      raise exception 'GATE:gate.deposit.unresolved_dues|Deposit cannot be refunded while Rs % in rental dues remain. Owner must set override_unresolved_dues = true with a reason (>= 10 characters).', v_dues
        using errcode = '23514';
    end if;
    if v_reason is null or char_length(v_reason) < 10 then
      raise exception 'GATE:gate.deposit.override_reason_short|Owner override for unresolved rental dues requires a reason of at least 10 characters (Law 4).'
        using errcode = '22023';
    end if;
    perform set_config('app.deposit_refund_override_verified', 'true', true);
  end if;

  insert into public.deposit_movements (
    client_uuid, movement_no, security_deposit_id, movement_type, amount,
    bank_account_id, transaction_ref, applied_reason, notes, handled_by
  )
  values (
    p_client_uuid,
    (select v_deposit.deposit_no || '-M' || min(n)
       from generate_series((select count(*) + 1 from public.deposit_movements where security_deposit_id = v_deposit.id),
                            (select 2 * count(*) + 1 from public.deposit_movements where security_deposit_id = v_deposit.id)) n
      where not exists (select 1 from public.deposit_movements where movement_no = v_deposit.deposit_no || '-M' || n)),
    v_deposit.id,
    'Released',
    p_amount,
    p_bank_account_id,
    v_ref,
    v_reason,
    'Method: ' || v_method || case when v_dues > 0 and v_override then ' [O-114 Owner override]' else '' end,
    v_actor
  )
  returning * into v_move;

  if v_dues > 0 and v_override then
    perform set_config('app.deposit_refund_override_verified', '', true);
    -- Immutable High-severity financial audit event for the Owner override
    insert into public.audit_events (
      client_uuid, event_class, module, category, action, severity, status,
      table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
    ) values (
      gen_random_uuid(),
      'money movement',
      'Finance',
      'Finance',
      'Refund',
      'High',
      'Success',
      'deposit_movements',
      v_move.id,
      v_actor,
      v_role,
      v_booking.branch_id,
      v_reason,
      jsonb_build_object(
        'override_type', 'deposit_refund_unresolved_dues',
        'booking_id', v_booking.id,
        'booking_no', v_booking.booking_no,
        'deposit_id', v_deposit.id,
        'deposit_no', v_deposit.deposit_no,
        'movement_id', v_move.id,
        'movement_no', v_move.movement_no,
        'deposit_held_before', v_held,
        'refund_amount', p_amount,
        'remaining_held', v_held - p_amount,
        'outstanding_dues', v_dues,
        'override_unresolved_dues', true
      )
    ) returning id into v_audit_id;
  end if;

  select * into v_deposit from public.security_deposits where id = v_deposit.id;

  return jsonb_build_object(
    'movement_id', v_move.id,
    'movement_no', v_move.movement_no,
    'deposit_id', v_deposit.id,
    'booking_no', v_booking.booking_no,
    'refund_amount', v_move.amount,
    'deposit_held_before', v_held,
    'remaining_held', v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount,
    'outstanding_dues', v_dues,
    'override_unresolved_dues', (v_dues > 0 and v_override),
    'override_audit_event_id', v_audit_id,
    'already_recorded', false
  );
end;
$$;
revoke all on function public.refund_security_deposit(uuid, uuid, numeric, text, uuid, text, boolean, text) from public, anon;
grant execute on function public.refund_security_deposit(uuid, uuid, numeric, text, uuid, text, boolean, text) to authenticated;

-- 3. Admin / Manager / Owner exception request RPC (cannot execute refund; notifies Owners).
create or replace function public.request_deposit_refund_exception(
  p_client_uuid uuid,
  p_booking_id  uuid,
  p_amount      numeric,
  p_reason      text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role       text := public.auth_user_role()::text;
  v_actor      uuid := public.auth_user_id();
  v_reason     text := btrim(coalesce(p_reason, ''));
  v_booking    record;
  v_deposit    public.security_deposits%rowtype;
  v_held       numeric(14,2);
  v_dues       numeric(14,2);
  v_existing   uuid;
  v_owner      record;
  v_notified   integer := 0;
begin
  if v_actor is null or v_role not in ('Owner', 'Admin', 'Manager') or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.deposit.exception_role_denied|Only Owner, Admin, or Manager can request a deposit refund exception.'
      using errcode = '42501';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:gate.deposit.client_uuid|A retry key (client_uuid) is required (Law 8).'
      using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'GATE:gate.deposit.override_reason_short|Deposit refund exception reason must be at least 10 characters (Law 4).'
      using errcode = '22023';
  end if;

  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'GATE:gate.deposit.amount|Requested refund amount must be above zero in whole paisa.'
      using errcode = '22023';
  end if;

  select id, booking_no, branch_id into v_booking from public.bookings where id = p_booking_id;
  if not found then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  select * into v_deposit from public.security_deposits where booking_id = p_booking_id;
  if not found then
    raise exception 'GATE:gate.deposit.not_found|No security deposit exists for this booking.'
      using errcode = '23514';
  end if;

  v_held := v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount;
  if p_amount > v_held then
    raise exception 'GATE:gate.deposit.over_release|Requested refund exceeds held deposit.'
      using errcode = '23514';
  end if;

  v_dues := public.booking_unresolved_rental_dues(p_booking_id);

  select ae.id
    into v_existing
    from public.audit_events ae
   where ae.client_uuid = p_client_uuid
     and ae.table_name = 'security_deposits'
     and ae.record_id = v_deposit.id
   limit 1;

  if v_existing is not null then
    return jsonb_build_object(
      'status', 'replayed',
      'audit_event_id', v_existing,
      'deposit_id', v_deposit.id,
      'booking_no', v_booking.booking_no,
      'requested_amount', p_amount,
      'deposit_held', v_held,
      'outstanding_dues', v_dues
    );
  end if;

  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, reason, new_values
  ) values (
    p_client_uuid, 'money movement', 'Finance', 'Finance', 'Update', 'Medium', 'Success',
    'security_deposits', v_deposit.id, v_actor, v_role::system_role, v_booking.branch_id,
    v_reason,
    jsonb_build_object(
      'request_type', 'deposit_refund_exception_request',
      'booking_id', v_booking.id,
      'booking_no', v_booking.booking_no,
      'deposit_id', v_deposit.id,
      'deposit_held', v_held,
      'requested_refund', p_amount,
      'outstanding_dues', v_dues
    )
  ) returning id into v_existing;

  for v_owner in
    select u.id from public.users u where u.primary_role = 'Owner' and u.is_active = true
  loop
    perform public.create_notification(
      gen_random_uuid(),
      v_owner.id,
      'approval_needed',
      'Deposit refund exception requested: ' || v_booking.booking_no,
      v_role || ' requested deposit refund of Rs ' || p_amount::text || ' while Rs ' || v_dues::text || ' in rental dues remain — ' || v_reason,
      'booking',
      v_booking.id::text,
      '/rentals/' || v_booking.booking_no,
      'Warning'::alert_severity
    );
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object(
    'status', 'requested',
    'audit_event_id', v_existing,
    'deposit_id', v_deposit.id,
    'booking_no', v_booking.booking_no,
    'requested_amount', p_amount,
    'deposit_held', v_held,
    'outstanding_dues', v_dues,
    'owners_notified', v_notified
  );
end;
$$;
revoke all on function public.request_deposit_refund_exception(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.request_deposit_refund_exception(uuid, uuid, numeric, text) to authenticated;

-- Server-side booking outstanding balance breakdown (O-110 / O-109)
create or replace function public.recalculate_booking_outstanding_balance(
  p_booking_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor             uuid := auth.uid();
  v_role              text;
  v_user_branch       uuid;
  v_booking           record;
  v_active_subtotal   numeric(14,2) := 0;
  v_invoiced_subtotal numeric(14,2) := 0;
  v_invoiced_discount numeric(14,2) := 0;
  v_invoiced_taxable  numeric(14,2) := 0;
  v_invoiced_vat      numeric(14,2) := 0;
  v_invoiced_total    numeric(14,2) := 0;
  v_net_payments      numeric(14,2) := 0;
  v_unbilled_subtotal numeric(14,2) := 0;
  v_unbilled_vat      numeric(14,2) := 0;
  v_unbilled_total    numeric(14,2) := 0;
  v_vat_rate          numeric(5,4)  := 0.1300;
  v_outstanding       numeric(14,2) := 0;
begin
  if v_actor is null then
    raise exception 'recalculate_booking_outstanding_balance: authenticated staff user required.'
      using errcode = '42501';
  end if;

  select primary_role, branch_id into v_role, v_user_branch
    from public.users where id = v_actor;

  select id, booking_no, branch_id, client_id
    into v_booking
    from public.bookings
   where id = p_booking_id;

  if not found then
    raise exception 'recalculate_booking_outstanding_balance: booking % not found.', p_booking_id
      using errcode = 'P0002';
  end if;

  if coalesce(v_role, '') not in ('Owner', 'Admin', 'Accounts') and v_user_branch is distinct from v_booking.branch_id then
    raise exception 'recalculate_booking_outstanding_balance: booking belongs to another branch.'
      using errcode = '42501';
  end if;

  -- Active booking lines subtotal (prefers stored line_total per 0168/0356).
  select coalesce(sum(
           coalesce(
             bl.line_total,
             greatest(0, greatest(1, coalesce(bl.qty, 1)) * greatest(1, coalesce(bl.days, 1)) * coalesce(bl.rate, 0) - coalesce(bl.discount_amount, 0))
           )
         ), 0)
    into v_active_subtotal
    from public.booking_lines bl
   where bl.booking_id = p_booking_id
     and bl.voided_at is null
     and bl.parent_line_id is null;

  -- Non-voided invoices (including any supplementary invoices).
  select coalesce(sum(i.subtotal), 0),
         coalesce(sum(i.discount_amount), 0),
         coalesce(sum(greatest(0, i.subtotal - i.discount_amount)), 0),
         coalesce(sum(i.vat_amount), 0),
         coalesce(sum(i.total_amount), 0),
         coalesce(max(i.vat_rate), 0.1300)
    into v_invoiced_subtotal,
         v_invoiced_discount,
         v_invoiced_taxable,
         v_invoiced_vat,
         v_invoiced_total,
         v_vat_rate
    from public.invoices i
   where i.booking_id = p_booking_id
     and i.status <> 'Void'
     and i.voided_at is null;

  -- Net non-deposit rental payments (excluding reversed/voided entries and Security Deposits).
  select coalesce(sum(
           case
             when p.payment_type = 'Refund' then -abs(p.amount)
             else p.amount
           end
         ), 0)
    into v_net_payments
    from public.payments p
   where p.booking_id = p_booking_id
     and p.payment_type <> 'Security Deposit'
     and not exists (
       select 1 from public.payment_reversals rev where rev.original_payment_id = p.id
     );

  v_unbilled_subtotal := greatest(0, round(v_active_subtotal - v_invoiced_subtotal, 2));
  v_unbilled_vat := round(v_unbilled_subtotal * v_vat_rate, 2);
  v_unbilled_total := round(v_unbilled_subtotal + v_unbilled_vat, 2);
  v_outstanding := greatest(0, round((v_invoiced_total + v_unbilled_total) - v_net_payments, 2));

  return jsonb_build_object(
    'booking_id', p_booking_id,
    'active_booking_subtotal', v_active_subtotal,
    'invoiced_subtotal', v_invoiced_subtotal,
    'invoiced_discount', v_invoiced_discount,
    'invoiced_taxable_after_discount', v_invoiced_taxable,
    'invoiced_vat', v_invoiced_vat,
    'invoiced_total', v_invoiced_total,
    'net_rental_payments', v_net_payments,
    'unbilled_subtotal', v_unbilled_subtotal,
    'unbilled_vat', v_unbilled_vat,
    'unbilled_total', v_unbilled_total,
    'outstanding_balance', v_outstanding
  );
end;
$$;

revoke all on function public.recalculate_booking_outstanding_balance(uuid) from public, anon;
grant execute on function public.recalculate_booking_outstanding_balance(uuid) to authenticated;

commit;

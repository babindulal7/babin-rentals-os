-- Migration 0363 (renumbered from RC-21 0362 after PR #706 0362_record_security_deposit) (was 0330 on integrate/release-rc-20261221, finalized RC-21 2026-12-23):
-- Enforce R-1220.5 (O-86 / ADM-5 / OS-035) Owner-only financial authority for:
--   1. deposit_movements_insert: movement_type = 'Released' is Owner-only.
--      Non-release movements ('Received', 'Applied') keep existing roles:
--      Owner, Admin, Manager, Coordinator, Accounts.
--   2. payment_reversals_insert: Owner-only execution.
--      Preserves 0349 server-bound actor identity (trg_payment_reversal_actor_is_session)
--      and money-movement audit classification (trg_audit_payment_reversals).
--   3. request_payment_reversal RPC: allows Owner, Admin, or Manager to submit a
--      reasoned reversal request (>= 10 chars, Law 4) using existing notification
--      and audit_events infrastructure without writing to payment_reversals.
--   4. record_online_payment_refund: already Owner-only via 0353 (RC19-6) with
--      0349 (AGB-13) actor-identity fix preserved intact.
--
-- NOT APPLIED to staging or live Supabase (N-5). Verify with check:pglite + check:security + check:lifecycle.

-- 1. deposit_movements_insert: Owner-only for 'Released'
drop policy if exists deposit_movements_insert on public.deposit_movements;
create policy deposit_movements_insert on public.deposit_movements
  for insert
  with check (
    (
      movement_type = 'Released'
      and auth_user_role() = 'Owner'
    )
    or (
      movement_type <> 'Released'
      and auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
    )
  );

-- 2. payment_reversals_insert: Owner-only execution
drop policy if exists payment_reversals_insert on public.payment_reversals;
create policy payment_reversals_insert on public.payment_reversals
  for insert
  with check (
    auth_user_role() = 'Owner'
  );

-- 3. Manager/Admin/Owner reversal request RPC (reuses create_notification + audit_events)
create or replace function public.request_payment_reversal(
  p_client_uuid uuid,
  p_payment_id uuid,
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_actor uuid;
  v_reason text;
  v_payment record;
  v_reversed numeric := 0;
  v_remaining numeric := 0;
  v_owner record;
  v_notified integer := 0;
  v_existing_audit uuid;
begin
  v_role := public.auth_user_role();
  if v_role is null or v_role not in ('Owner', 'Admin', 'Manager') or not public.auth_can_view_money() then
    raise exception 'GATE:payment.reversal_request.role_denied|Only Owner, Admin, or Manager can request a payment reversal.';
  end if;

  v_actor := public.auth_user_id();
  if v_actor is null then
    raise exception 'GATE:payment.reversal_request.no_actor|Authenticated staff session required.';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:payment.reversal_request.client_uuid|A retry key (client_uuid) is required (Law 8).';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if char_length(v_reason) < 10 then
    raise exception 'GATE:payment.reversal_request.reason_short|Reversal request reason must be at least 10 characters (Law 4).';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'GATE:payment.reversal_request.amount_invalid|Reversal request amount must be greater than 0.';
  end if;

  select p.id, p.payment_no, p.amount, p.branch_id, p.booking_id
    into v_payment
    from public.payments p
   where p.id = p_payment_id;

  if not found then
    raise exception 'GATE:payment.reversal_request.not_found|Original payment not found.';
  end if;

  select coalesce(sum(r.amount), 0)
    into v_reversed
    from public.payment_reversals r
   where r.original_payment_id = v_payment.id;

  v_remaining := v_payment.amount - v_reversed;
  if p_amount > v_remaining then
    raise exception 'GATE:payment.reversal_request.exceeds_remaining|Requested reversal exceeds remaining reversible amount.';
  end if;

  -- Idempotency replay check (Law 8)
  select ae.id
    into v_existing_audit
    from public.audit_events ae
   where ae.client_uuid = p_client_uuid
     and ae.table_name = 'payments'
     and ae.record_id = v_payment.id
   limit 1;

  if v_existing_audit is not null then
    return jsonb_build_object(
      'status', 'replayed',
      'audit_event_id', v_existing_audit,
      'payment_id', v_payment.id,
      'requested_amount', p_amount,
      'requested_by', v_actor
    );
  end if;

  insert into public.audit_events (
    client_uuid, event_class, module, category, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, old_values, new_values, reason
  ) values (
    p_client_uuid, 'money movement', 'Finance', 'Finance', 'Update', 'Informational', 'Success',
    'payments', v_payment.id, v_actor, v_role::system_role, v_payment.branch_id,
    null,
    jsonb_build_object(
      'request_type', 'payment_reversal_request',
      'payment_id', v_payment.id,
      'payment_no', v_payment.payment_no,
      'booking_id', v_payment.booking_id,
      'requested_amount', p_amount,
      'remaining_reversible', v_remaining
    ),
    v_reason
  ) returning id into v_existing_audit;

  for v_owner in
    select u.id
      from public.users u
     where u.primary_role = 'Owner'
       and u.is_active = true
  loop
    perform public.create_notification(
      gen_random_uuid(),
      v_owner.id,
      'approval_needed',
      'Payment reversal requested: ' || v_payment.payment_no,
      v_role || ' requested reversal of ' || p_amount::text || ' on ' || v_payment.payment_no || ' — ' || v_reason,
      'payment',
      v_payment.id::text,
      '/finance/payments',
      'Warning'::alert_severity
    );
    v_notified := v_notified + 1;
  end loop;

  return jsonb_build_object(
    'status', 'requested',
    'audit_event_id', v_existing_audit,
    'payment_id', v_payment.id,
    'requested_amount', p_amount,
    'requested_by', v_actor,
    'owners_notified', v_notified
  );
end;
$$;

revoke all on function public.request_payment_reversal(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.request_payment_reversal(uuid, uuid, numeric, text) to authenticated;

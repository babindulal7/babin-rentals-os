-- Migration 0330: Enforce R-1220.5 (O-86 / ADM-5 / OS-035) Owner-only fallback
-- for unconfigured deposit release, payment reversals, and online payment refunds.
--
-- Authority: RULINGS-2026-12-20.md (R-1220.5 / O-86):
--   "An approval type with no approved figure is Owner-only until the owner sets one.
--    This covers credit limit, refund amount, late fee waiver, damage charge waiver,
--    deposit release and booking cancellation override."
--
-- Changes:
-- 1. deposit_movements_insert: movement_type = 'Released' is Owner-only.
--    Non-release movements ('Received', 'Applied') keep existing roles:
--    Owner, Admin, Manager, Coordinator, Accounts.
-- 2. payment_reversals_insert: Owner-only.
-- 3. public.record_online_payment_refund(uuid, text, text, text): Owner-only.
--
-- NOT APPLIED to live Supabase (N-5). Verify with check:pglite + check:lifecycle first.

-- 1. deposit_movements_insert: narrow 'Released' to Owner-only (R-1220.5 / OS-035)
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

-- 2. payment_reversals_insert: narrow to Owner-only (R-1220.5 / OS-035)
drop policy if exists payment_reversals_insert on public.payment_reversals;
create policy payment_reversals_insert on public.payment_reversals
  for insert
  with check (
    auth_user_role() = 'Owner'
  );

-- 3. record_online_payment_refund: narrow to Owner-only (R-1220.5 / OS-035)
create or replace function public.record_online_payment_refund(
  p_intent_id uuid,
  p_refund_type text default 'wallet_refund',
  p_refund_ref text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_user_id uuid;
  v_intent record;
  v_payment record;
  v_reversal_id uuid;
  v_reversal_no text;
  v_reason text;
  v_client_id uuid;
  v_amount_numeric numeric(14,2);
begin
  -- Role check: Owner-only until approval limits are configured (R-1220.5 / OS-035)
  v_role := auth_user_role();
  if not auth_can_view_money() or v_role is distinct from 'Owner' then
    raise exception 'GATE:OWNER_APPROVAL_REQUIRED (R-1220.5: online payment refund is Owner-only until approval limits are configured; attempted by %)', coalesce(v_role, 'anon');
  end if;

  v_user_id := auth.uid();
  if v_user_id is null then
    -- Fallback to system actor if executing within lifecycle/tests
    select id into v_user_id from public.users where role = 'Owner' limit 1;
  end if;

  select * into v_intent
  from public.payment_intents
  where id = p_intent_id
  for update;

  if not found then
    raise exception 'Payment intent not found: %', p_intent_id;
  end if;

  -- Idempotency: if already refunded, return success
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

  -- Determine client ID
  v_client_id := v_intent.client_id;
  if v_client_id is null and v_intent.booking_id is not null then
    select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
  end if;
  if v_client_id is null and v_intent.booking_request_id is not null then
    select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
  end if;

  -- Case A: Intent was allocated to a physical payments row -> MUST mint an immutable payment_reversals row (Law 4)
  if v_intent.payment_id is not null then
    select * into v_payment from public.payments where id = v_intent.payment_id;

    if found then
      -- Generate reversal document number
      begin
        v_reversal_no := public.next_document_number('reversal');
      exception when others then
        v_reversal_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 6);
      end;

      insert into public.payment_reversals (
        client_uuid,
        reversal_no,
        original_payment_id,
        amount,
        reason,
        reversed_by,
        approved_by,
        reversed_at
      ) values (
        gen_random_uuid(),
        v_reversal_no,
        v_payment.id,
        v_amount_numeric,
        v_reason,
        v_user_id,
        v_user_id,
        now()
      )
      returning id into v_reversal_id;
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

  -- Update payment intent status to refunded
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

revoke all on function public.record_online_payment_refund(uuid, text, text, text) from public, anon;
grant execute on function public.record_online_payment_refund(uuid, text, text, text) to authenticated;

-- REVERT BEGIN
-- drop policy if exists deposit_movements_insert on public.deposit_movements;
-- create policy deposit_movements_insert on public.deposit_movements
--   for insert
--   with check (
--     auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
--   );
--
-- drop policy if exists payment_reversals_insert on public.payment_reversals;
-- create policy payment_reversals_insert on public.payment_reversals
--   for insert
--   with check (
--     auth_user_role() in ('Owner', 'Admin', 'Manager')
--   );
--
-- create or replace function public.record_online_payment_refund(
--   p_intent_id uuid,
--   p_refund_type text default 'wallet_refund',
--   p_refund_ref text default null,
--   p_reason text default null
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, pg_temp
-- as $$
-- declare
--   v_role text;
--   v_user_id uuid;
--   v_intent record;
--   v_payment record;
--   v_reversal_id uuid;
--   v_reversal_no text;
--   v_reason text;
--   v_client_id uuid;
--   v_amount_numeric numeric(14,2);
-- begin
--   -- Role check: money-viewing management/finance roles only
--   v_role := auth_user_role();
--   if not auth_can_view_money() or v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
--     raise exception 'GATE:MONEY_ROLE_REQUIRED (attempted by %)', coalesce(v_role, 'anon');
--   end if;
--
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     -- Fallback to system actor if executing within lifecycle/tests
--     select id into v_user_id from public.users where role in ('Owner', 'Admin') limit 1;
--   end if;
--
--   select * into v_intent
--   from public.payment_intents
--   where id = p_intent_id
--   for update;
--
--   if not found then
--     raise exception 'Payment intent not found: %', p_intent_id;
--   end if;
--
--   -- Idempotency: if already refunded, return success
--   if v_intent.status = 'refunded' then
--     return jsonb_build_object(
--       'success', true,
--       'intent_id', v_intent.id,
--       'status', 'refunded',
--       'already_refunded', true,
--       'amount_paisa', v_intent.amount_paisa
--     );
--   end if;
--
--   if v_intent.status not in ('paid', 'allocated') then
--     raise exception 'Cannot refund payment intent with status % (must be paid or allocated)', v_intent.status;
--   end if;
--
--   v_reason := coalesce(nullif(trim(p_reason), ''), 'Online payment refund: ' || coalesce(p_refund_ref, 'Staff processed'));
--   if length(v_reason) < 10 then
--     v_reason := v_reason || ' (processed by staff)';
--   end if;
--
--   v_amount_numeric := round(v_intent.amount_paisa::numeric / 100.0, 2);
--
--   -- Determine client ID
--   v_client_id := v_intent.client_id;
--   if v_client_id is null and v_intent.booking_id is not null then
--     select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
--   end if;
--   if v_client_id is null and v_intent.booking_request_id is not null then
--     select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
--   end if;
--
--   -- Case A: Intent was allocated to a physical payments row -> MUST mint an immutable payment_reversals row (Law 4)
--   if v_intent.payment_id is not null then
--     select * into v_payment from public.payments where id = v_intent.payment_id;
--
--     if found then
--       -- Generate reversal document number
--       begin
--         v_reversal_no := public.next_document_number('reversal');
--       exception when others then
--         v_reversal_no := 'REV-' || to_char(now(), 'YYYYMMDD') || '-' || substring(gen_random_uuid()::text, 1, 6);
--       end;
--
--       insert into public.payment_reversals (
--         client_uuid,
--         reversal_no,
--         original_payment_id,
--         amount,
--         reason,
--         reversed_by,
--         approved_by,
--         reversed_at
--       ) values (
--         gen_random_uuid(),
--         v_reversal_no,
--         v_payment.id,
--         v_amount_numeric,
--         v_reason,
--         v_user_id,
--         v_user_id,
--         now()
--       )
--       returning id into v_reversal_id;
--     end if;
--   end if;
--
--   -- Case B: Client chose account credit (B39, O-2) -> Record client account credit
--   if p_refund_type = 'account_credit' and v_client_id is not null then
--     insert into public.client_account_credits (
--       client_uuid,
--       client_id,
--       booking_id,
--       amount,
--       amount_paisa,
--       reason,
--       created_by
--     ) values (
--       gen_random_uuid(),
--       v_client_id,
--       v_intent.booking_id,
--       v_amount_numeric,
--       v_intent.amount_paisa,
--       v_reason,
--       v_user_id
--     );
--
--     update public.clients
--     set account_credit = account_credit + v_amount_numeric,
--         account_credit_paisa = account_credit_paisa + v_intent.amount_paisa,
--         updated_at = now()
--     where id = v_client_id;
--   end if;
--
--   -- Update payment intent status to refunded
--   update public.payment_intents
--   set status = 'refunded',
--       refunded_at = now(),
--       refund_ref = coalesce(p_refund_ref, 'MERCHANT-REFUND'),
--       refund_reason = v_reason,
--       refund_type = coalesce(p_refund_type, 'wallet_refund'),
--       refunded_by = v_user_id,
--       updated_at = now()
--   where id = v_intent.id;
--
--   return jsonb_build_object(
--     'success', true,
--     'intent_id', v_intent.id,
--     'status', 'refunded',
--     'refund_type', coalesce(p_refund_type, 'wallet_refund'),
--     'amount_paisa', v_intent.amount_paisa,
--     'reversal_id', v_reversal_id
--   );
-- end;
-- $$;
--
-- revoke all on function public.record_online_payment_refund(uuid, text, text, text) from public, anon;
-- grant execute on function public.record_online_payment_refund(uuid, text, text, text) to authenticated;
-- REVERT END

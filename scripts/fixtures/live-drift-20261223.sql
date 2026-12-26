-- What the live database held on 23 Dec 2026 that this folder does not build. Structure only, read from its
-- catalogue; line breaks inside the functions were lost in the read. Used by scripts/test-server-drift-repair.mjs.
-- Never run this on a hosted database.

create or replace function public.validate_booking_gates() returns trigger
  language plpgsql volatile set search_path = public, pg_temp as $live$
declare v_deposit_pending numeric(14,2) := 0; v_rental_outstanding numeric(14,2) := 0; v_reason text; v_actor uuid; v_branch uuid; begin if NEW.stage = 'On Rent' and (OLD.stage is null or OLD.stage < 'On Rent') then select coalesce(pending_amount, 0) into v_deposit_pending from security_deposits where booking_id = NEW.id; select coalesce(sum(outstanding_amount), 0) into v_rental_outstanding from invoices where booking_id = NEW.id and status not in ('Void'); /* * `select … into` leaves the variable NULL when NO ROW matches — the * `coalesce` inside the query only covers a row that exists with a null * column. A booking with no `security_deposits` row therefore arrived here * as NULL, which printed "pending deposit of Rs. <NULL>" in the refusal and * made the test below three-valued. Observed 6 Sep on booking 864. */ v_deposit_pending := coalesce(v_deposit_pending, 0); v_rental_outstanding := coalesce(v_rental_outstanding, 0); if v_deposit_pending > 0 or v_rental_outstanding > 0 then v_reason := nullif(btrim(coalesce(current_setting('app.stage_override_reason', true), '')), ''); if v_reason is null then raise exception 'Gate Check Failure: handover of this booking carries an outstanding rental balance of Rs. % and a '
'pending deposit of Rs. %. R-06 allows it to proceed with a named override reason, which is recorded '
'against the person who gave it. Supply booking_stage_transitions.reason and try again.', v_rental_outstanding, v_deposit_pending; end if; v_actor := nullif(btrim(coalesce(current_setting('app.stage_actor_id', true), '')), '')::uuid; v_branch := nullif(btrim(coalesce(current_setting('app.stage_branch_id', true), '')), '')::uuid; /* * R-06: "recorded in audit_events with the amounts AS THEY STOOD". They are * captured here, inside the same transaction as the stage move, so the row * cannot describe a balance that a later payment has already changed. */ insert into audit_events ( client_uuid, table_name, record_id, action, actor_id, branch_id, reason, new_values ) values ( gen_random_uuid(), 'bookings', NEW.id, 'Approve', v_actor, v_branch, v_reason, jsonb_build_object( 'gate', 'handover_money', 'ruling', 'R-06', 'rental_outstanding', v_rental_outstanding, 'deposit_pending', v_deposit_pending, 'from_stage', OLD.stage, 'to_stage', NEW.stage ) ); end if; end if; if NEW.stage = 'Closed' and (OLD.stage is null or OLD.stage < 'Closed') then select coalesce(sum(outstanding_amount), 0) into v_rental_outstanding from invoices where booking_id = NEW.id and status not in ('Void'); v_rental_outstanding := coalesce(v_rental_outstanding, 0); if v_rental_outstanding > 0 then raise exception 'Gate Check Failure: Cannot Close booking with unsettled invoices.'; end if; select coalesce(pending_amount, 0) into v_deposit_pending from security_deposits where booking_id = NEW.id; v_deposit_pending := coalesce(v_deposit_pending, 0); if v_deposit_pending > 0 then raise exception 'Gate Check Failure: Cannot Close booking with unsettled security deposit.'; end if; end if; return NEW; end;
$live$;

create or replace function public.create_or_extend_hold(p_booking_id uuid, p_booking_line_id uuid, p_asset_id uuid DEFAULT NULL::uuid, p_product_id uuid DEFAULT NULL::uuid, p_qty integer DEFAULT 1, p_period tstzrange DEFAULT NULL::tstzrange, p_duration_minutes integer DEFAULT 240, p_client_uuid uuid DEFAULT gen_random_uuid(), p_actor_id uuid DEFAULT NULL::uuid) returns jsonb
  language plpgsql volatile security definer set search_path = public, pg_temp as $live$
declare v_role text; v_expires_at timestamptz; v_period tstzrange; v_hold_id uuid; v_actor_id uuid; v_booking record; v_line record; v_existing inventory_reservations%rowtype; begin v_role := auth_user_role(); if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator') then raise exception 'Permission denied: role % cannot place inventory holds.', v_role using errcode = '42501'; end if; v_actor_id := auth_user_id(); if v_actor_id is null or (p_actor_id is not null and p_actor_id is distinct from v_actor_id) then raise exception 'Permission denied: hold actor must match the signed-in staff session.' using errcode = '42501'; end if; if p_client_uuid is null then raise exception 'Hold idempotency key is required.'; end if; if p_duration_minutes is not null and p_duration_minutes < 1 then raise exception 'Hold duration must be positive.'; end if; if p_qty is null or p_qty < 1 then raise exception 'Hold quantity must be positive.'; end if; if (p_asset_id is null) = (p_product_id is null) then raise exception 'Hold must reference exactly one asset or product.'; end if; select b.branch_id, b.stage, b.pickup_at, b.return_at into v_booking from bookings b where b.id = p_booking_id for update; if not found then raise exception 'Cannot hold equipment for a missing booking.'; end if; if v_booking.stage <> 'Quote' then raise exception 'Temporary inventory holds may only be created for a Quote.'; end if; if v_role = 'Coordinator' and not exists ( select 1 from users u where u.id = v_actor_id and u.branch_id is not distinct from v_booking.branch_id ) then raise exception 'Permission denied: booking belongs to another branch.' using errcode = '42501'; end if; select bl.product_id, bl.qty into v_line from booking_lines bl where bl.id = p_booking_line_id and bl.booking_id = p_booking_id and bl.voided_at is null; if not found or v_line.product_id is null then raise exception 'Hold line is not an active equipment line on this booking.'; end if; if p_qty > v_line.qty then raise exception 'Hold quantity exceeds the booking line quantity.'; end if; if p_asset_id is not null and p_qty <> 1 then raise exception 'A single serialized asset hold must have quantity one.'; end if; if p_product_id is not null and p_product_id is distinct from v_line.product_id then raise exception 'Hold product does not match its booking line.'; end if; if p_asset_id is not null and not exists ( select 1 from product_units pu where pu.id = p_asset_id and pu.product_id = v_line.product_id ) then raise exception 'Hold asset does not belong to its booking line product.'; end if; if v_booking.pickup_at is null or v_booking.return_at is null or v_booking.return_at <= v_booking.pickup_at then raise exception 'Cannot create hold: booking rental period is incomplete.'; end if; v_period := tstzrange(v_booking.pickup_at, v_booking.return_at, '[)'); if p_period is not null and p_period <> v_period then raise exception 'Hold period must exactly match the booking rental period.'; end if; v_expires_at := now() + (coalesce(p_duration_minutes, 240) || ' minutes')::interval; select * into v_existing from inventory_reservations where client_uuid = p_client_uuid for update; if found then if v_existing.created_by is distinct from v_actor_id or v_existing.booking_id is distinct from p_booking_id or v_existing.booking_line_id is distinct from p_booking_line_id or v_existing.asset_id is distinct from p_asset_id or v_existing.product_id is distinct from p_product_id or v_existing.qty is distinct from p_qty or v_existing.period is distinct from v_period then raise exception 'Hold idempotency key belongs to a different request.' using errcode = '23505'; end if; if v_existing.hold_state <> 'active_hold' or v_existing.released_at is not null or v_existing.expires_at is null or v_existing.expires_at <= now() then raise exception 'Hold idempotency key was already consumed; start a new hold request.' using errcode = '23505'; end if; return jsonb_build_object( 'success', true, 'reservation_id', v_existing.id, 'hold_state', 'active_hold', 'expires_at', v_existing.expires_at, 'qty', v_existing.qty, 'already_held', true ); end if; if p_asset_id is not null then update inventory_reservations set hold_state = 'expired_hold', released_at = now(), released_reason = 'Hold expired automatically' where asset_id = p_asset_id and hold_state = 'active_hold' and expires_at <= now() and released_at is null; elsif p_product_id is not null then update inventory_reservations set hold_state = 'expired_hold', released_at = now(), released_reason = 'Hold expired automatically' where product_id = p_product_id and hold_state = 'active_hold' and expires_at <= now() and released_at is null; end if; insert into inventory_reservations ( client_uuid, booking_id, booking_line_id, asset_id, product_id, qty, period, state, hold_state, expires_at, created_by ) values ( p_client_uuid, p_booking_id, p_booking_line_id, p_asset_id, p_product_id, coalesce(p_qty, 1), v_period, 'Reserved', 'active_hold', v_expires_at, v_actor_id ) returning id into v_hold_id; return jsonb_build_object( 'success', true, 'reservation_id', v_hold_id, 'hold_state', 'active_hold', 'expires_at', v_expires_at, 'qty', coalesce(p_qty, 1) ); end;
$live$;

create or replace function public.auth_can_view_money() returns boolean
  language plpgsql stable security definer set search_path = public, pg_temp as $live$
declare v_role text; v_user_id uuid; v_aal text; v_jwt jsonb; v_mfa_required boolean := false; v_setting_val text; begin v_role := public.auth_user_role(); if v_role is null then return false; end if; if v_role in ('Warehouse', 'Technician', 'Driver', 'Client') then return false; end if; if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts') then return false; end if; select value #>> '{}' into v_setting_val from public.settings where key = 'twoStepAuthRequired' and scope = 'org'; if v_setting_val is not null and lower(v_setting_val) in ('true', '1', 'yes', 'on') then v_mfa_required := true; end if; if not v_mfa_required then return true; end if; begin v_jwt := nullif(current_setting('request.jwt.claims', true), '')::jsonb; v_aal := coalesce(v_jwt->>'aal', 'aal1'); exception when others then v_aal := 'aal1'; end; if v_aal = 'aal2' then return true; end if; return false; end;
$live$;

create or replace function public.set_two_step_auth_enforcement(p_enabled boolean) returns jsonb
  language plpgsql volatile security definer set search_path = public, pg_temp as $live$
declare v_actor_role text; v_actor_id uuid; begin v_actor_role := public.auth_user_role(); v_actor_id := public.auth_user_id(); if v_actor_role != 'Owner' then raise exception 'GATE:gate.settings.owner_only|Only Owner can toggle two-step authentication enforcement.' using errcode = '42501'; end if; insert into public.settings (key, value, scope, is_money, updated_by, updated_at) values ('twoStepAuthRequired', to_jsonb(p_enabled), 'org', false, v_actor_id, now()) on conflict (key, scope, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid)) do update set value = excluded.value, updated_by = v_actor_id, updated_at = now(); insert into public.staff_mfa_audit (user_id, action, actor_id, actor_role, metadata) values ( v_actor_id, 'enforcement_toggled', v_actor_id, v_actor_role, jsonb_build_object('twoStepAuthRequired', p_enabled) ); return jsonb_build_object( 'success', true, 'is_enforced', p_enabled ); end;
$live$;

revoke execute on function public.auth_can_view_money() from anon, public;

CREATE OR REPLACE FUNCTION public.record_online_payment_refund(p_intent_id uuid, p_refund_type text, p_refund_ref text, p_reason text, p_credit_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_role system_role;
  v_actor uuid;
  v_intent public.payment_intents%rowtype;
  v_client_id uuid;
  v_refund_amount numeric(14,2);
  v_reversal_payment_id uuid;
  v_credit_id uuid;
  v_new_balance numeric(14,2);
  v_new_balance_paisa bigint;
begin
  -- RBAC: only Owner, Admin, Manager or Accounts may issue refunds
  v_role := public.auth_user_role();
  if v_role not in ('Owner', 'Admin', 'Manager', 'Accounts') then
    raise exception 'record_online_payment_refund: permission denied for role %', v_role
      using errcode = '42501';
  end if;

  v_actor := auth.uid();

  -- Validate refund type
  if p_refund_type not in ('wallet_refund', 'account_credit') then
    raise exception 'record_online_payment_refund: invalid refund_type "%". Must be "wallet_refund" or "account_credit".', p_refund_type
      using errcode = '22023';
  end if;

  -- Validate reason length (minimum 5 chars)
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'record_online_payment_refund: reason must be at least 5 characters.'
      using errcode = '22023';
  end if;

  -- Lock and fetch intent
  select * into v_intent
  from public.payment_intents
  where id = p_intent_id
  for update;

  if not found then
    raise exception 'record_online_payment_refund: payment intent % not found.', p_intent_id
      using errcode = 'P0002';
  end if;

  -- Intent must be in 'paid' status to be refunded
  if v_intent.status <> 'paid' then
    raise exception 'record_online_payment_refund: intent status is "%", only "paid" intents can be refunded.', v_intent.status
      using errcode = '22023';
  end if;

  -- If wallet_refund, require external provider reference
  if p_refund_type = 'wallet_refund' and char_length(btrim(coalesce(p_refund_ref, ''))) < 3 then
    raise exception 'record_online_payment_refund: external refund reference required for wallet refunds.'
      using errcode = '22023';
  end if;

  v_refund_amount := round((v_intent.amount_paisa::numeric / 100.0), 2);

  -- Resolve client_id: check intent, then booking, then booking_request
  v_client_id := v_intent.client_id;
  if v_client_id is null and v_intent.booking_id is not null then
    select client_id into v_client_id from public.bookings where id = v_intent.booking_id;
  end if;
  if v_client_id is null and v_intent.booking_request_id is not null then
    select client_id into v_client_id from public.booking_requests where id = v_intent.booking_request_id;
  end if;

  if p_refund_type = 'wallet_refund' then
    -- Record reversal payment row if linked to a booking (Law 4: immutable rows, never edit payments)
    if v_intent.booking_id is not null then
      insert into public.payments (
        client_uuid,
        booking_id,
        amount,
        amount_paisa,
        method,
        reference,
        notes,
        recorded_by,
        received_at
      ) values (
        gen_random_uuid(),
        v_intent.booking_id,
        -v_refund_amount,
        -v_intent.amount_paisa,
        v_intent.provider::payment_method,
        coalesce(p_refund_ref, 'ONLINE-REFUND-' || v_intent.id),
        'Online refund via ' || v_intent.provider || ': ' || p_reason,
        v_actor,
        now()
      ) returning id into v_reversal_payment_id;
    end if;

  elsif p_refund_type = 'account_credit' then
    -- Issue client account credit (T1-06 / 0241)
    if v_client_id is null then
      raise exception 'record_online_payment_refund: client_id cannot be resolved for account credit.'
        using errcode = '22023';
    end if;

    -- Update client balance
    update public.clients
    set account_credit = account_credit + v_refund_amount,
        account_credit_paisa = account_credit_paisa + v_intent.amount_paisa,
        updated_at = now()
    where id = v_client_id
    returning account_credit, account_credit_paisa
    into v_new_balance, v_new_balance_paisa;

    -- Record credit ledger entry
    insert into public.client_account_credits (
      client_uuid,
      client_id,
      amount,
      amount_paisa,
      reason,
      notes,
      issued_by,
      created_at
    ) values (
      gen_random_uuid(),
      v_client_id,
      v_refund_amount,
      v_intent.amount_paisa,
      'online_payment_refund',
      'Refund for online intent ' || v_intent.id || ': ' || coalesce(p_credit_notes, p_reason),
      v_actor,
      now()
    ) returning id into v_credit_id;
  end if;

  -- Update intent status to 'refunded'
  update public.payment_intents
  set status = 'refunded',
      refunded_at = now(),
      refund_ref = p_refund_ref,
      refund_reason = p_reason,
      refund_type = p_refund_type,
      refunded_by = v_actor,
      updated_at = now()
  where id = p_intent_id;

  return jsonb_build_object(
    'ok', true,
    'intent_id', p_intent_id,
    'refund_type', p_refund_type,
    'amount_paisa', v_intent.amount_paisa,
    'reversal_payment_id', v_reversal_payment_id,
    'credit_id', v_credit_id,
    'new_account_credit', v_new_balance
  );
end;
$function$;
revoke all on function public.record_online_payment_refund(uuid, text, text, text, text) from public, anon;
grant execute on function public.record_online_payment_refund(uuid, text, text, text, text) to authenticated, service_role;

alter view public.external_holds_v rename column start_date_utc to start_at;
alter view public.external_holds_v rename column end_date_utc to end_at;

drop policy external_holds_staff_select on public.external_holds;
drop policy external_holds_staff_write on public.external_holds;
create policy external_holds_staff_insert on public.external_holds for insert to authenticated
  with check (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role]));
create policy external_holds_staff_update on public.external_holds for update to authenticated
  using (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role]))
  with check (auth_user_role() = any (array['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role]));
create policy external_holds_staff_select on public.external_holds for select to authenticated
  using ((select u.primary_role::text from users u where u.id = auth.uid() and u.is_active) = any (array['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician']));
create policy external_holds_staff_write on public.external_holds for all to authenticated
  using ((select u.primary_role::text from users u where u.id = (select auth.uid()) and u.is_active) = any (array['Owner', 'Admin', 'Manager', 'Coordinator']))
  with check ((select u.primary_role::text from users u where u.id = (select auth.uid()) and u.is_active) = any (array['Owner', 'Admin', 'Manager', 'Coordinator']));

grant select on public.stock_adjustments to anon;
grant insert, update on public.stock_adjustments to authenticated;

update pg_constraint set convalidated = false
 where conrelid = 'public.booking_lines'::regclass and conname in ('booking_lines_discount_within_line', 'booking_lines_money_non_negative');

drop function public.write_reservations_on_stage_transition();

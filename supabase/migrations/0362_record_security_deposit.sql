-- 0362_record_security_deposit.sql - 23 Dec 2026
-- RULING 2026-12-23 (R-1223.2, O-107): staff record a cash deposit from the booking page, with financial controls.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-record-deposit.mjs.
-- Revert: supabase/rollbacks/0362_revert.sql.
--
-- Why. The app had no way to write a 'Received' deposit movement, yet a rental that needs a deposit cannot close
-- without one (PAY-2). A deposit movement also left no money entry in the audit trail (PAY-10, R-3.1).
--
-- What.
--   1. deposit_movements.notes holds the method the money came by, as payments.notes does ("Method: Cash").
--   2. record_security_deposit() is the only way a signed-in person records a received deposit. It locks the booking,
--      so two people cannot both take the last part; the same client_uuid returns the first answer; a changed retry is refused.
--   3. Every deposit movement (Received, Released, Applied) writes one 'money movement' audit row (R-3.1).
--   4. A changed requirement on the booking reaches the deposit at once, so Handover and Close read what is really pending.
--   5. A Coordinator's branch limit cannot be stepped around by moving the rental to their own branch, by using a deposit of
--      another branch, or by a deposit row that names another client or branch.
--
-- Not changed: who may record money (the five roles of 0018), release stays Owner-only (0333), nothing more than is held
-- leaves (0361), and a deposit never touches an invoice, a payment, Rental Total or Outstanding (Law 5).

begin;

alter table public.deposit_movements add column if not exists notes text;
comment on column public.deposit_movements.notes is
  'How a received deposit was paid, as "Method: Cash", and any remark. Same convention as payments.notes (0362).';

-- 1. A received deposit is recorded by its own action, which holds the checks below.
create or replace function public.guard_deposit_receipt_path()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if NEW.movement_type = 'Received' and public.is_direct_browser_write() then
    raise exception 'GATE:gate.deposit.record_direct|A deposit is recorded with Record Deposit on the booking. Nothing was saved.'
      using errcode = '42501';
  end if;
  if public.is_direct_browser_write() and public.auth_user_role() = 'Coordinator'
     and (select branch_id from security_deposits where id = NEW.security_deposit_id) is distinct from public.auth_user_branch_id() then
    raise exception 'GATE:gate.deposit.other_branch|This deposit belongs to another branch. Nothing was saved.' using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_deposit_receipt_path() from public, anon, authenticated;
create trigger a00_deposit_receipt_path before insert on public.deposit_movements
  for each row execute function public.guard_deposit_receipt_path();

-- 2. Record Deposit.
create or replace function public.record_security_deposit(
  p_booking_id      uuid,
  p_client_uuid     uuid,
  p_amount          numeric,
  p_method          text,
  p_bank_account_id uuid default null,
  p_transaction_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor   uuid := public.auth_user_id();
  v_role    system_role := public.auth_user_role();
  v_method  text := nullif(btrim(coalesce(p_method, '')), '');
  v_ref     text := nullif(btrim(coalesce(p_transaction_ref, '')), '');
  v_booking record;
  v_deposit security_deposits%rowtype;
  v_prior   deposit_movements%rowtype;
  v_move    deposit_movements%rowtype;
  v_counted numeric(14,2);
  v_due     numeric(14,2);
begin
  -- auth_can_view_money() is the money-role list plus the two-step check when that is switched on.
  if v_actor is null or not coalesce(public.auth_is_staff(), false) or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.deposit.record_role|Your role cannot record a deposit. Nothing was saved.' using errcode = '42501';
  end if;
  if public.is_action_switched_off('payment.record') then
    raise exception 'This action is switched off for you: payment.record' using errcode = '42501';
  end if;
  if p_client_uuid is null then
    raise exception 'This deposit carries no idempotency key, so a retry could record it twice. Nothing was saved.' using errcode = '22023';
  end if;
  if p_amount is null or p_amount = 'NaN'::numeric or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'GATE:gate.deposit.amount|Enter a deposit amount above zero, in whole paisa. Nothing was saved.' using errcode = '22023';
  end if;
  -- The seven labels of PAYMENT_METHOD_LABELS (src/lib/queries/finance.ts).
  if v_method is null or v_method not in ('Bank Transfer', 'Cash', 'Fonepay', 'eSewa', 'Khalti', 'Card', 'Cheque') then
    raise exception 'GATE:gate.deposit.method|Choose how the deposit was paid. Nothing was saved.' using errcode = '22023';
  end if;

  select id, booking_no, client_id, branch_id, stage, cancelled_at, coalesce(deposit_required, 0) as required
    into v_booking from bookings where id = p_booking_id for update;
  -- The branch limit a Coordinator already has when cancelling (0233).
  if not found or (v_role = 'Coordinator' and v_booking.branch_id is distinct from public.auth_user_branch_id()) then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  select * into v_deposit from security_deposits where booking_id = p_booking_id for update;

  -- A retry: the same request gets the first answer, a changed one is refused.
  select * into v_prior from deposit_movements where client_uuid = p_client_uuid;
  if found then
    if v_prior.security_deposit_id is distinct from v_deposit.id or v_prior.movement_type <> 'Received'
       or v_prior.amount <> p_amount or v_prior.bank_account_id is distinct from p_bank_account_id
       or v_prior.transaction_ref is distinct from v_ref or v_prior.notes is distinct from 'Method: ' || v_method then
      raise exception 'GATE:gate.deposit.changed_retry|This deposit was already recorded with different details. Close this form and check the deposit before recording more.'
        using errcode = '23505';
    end if;
    v_move := v_prior;
  else
    if v_booking.cancelled_at is not null or v_booking.stage in ('Quote', 'Closed') then
      raise exception 'GATE:gate.deposit.record_stage|A deposit is recorded on a confirmed rental that is not cancelled or closed. Nothing was saved.'
        using errcode = '23514';
    end if;
    if p_bank_account_id is not null and not exists (select 1 from bank_accounts where id = p_bank_account_id and is_active) then
      raise exception 'GATE:gate.deposit.account|That account is not available. Nothing was saved.' using errcode = '23514';
    end if;

    -- Money given back before the return can be taken again; after the return a refund is the end of the deposit.
    v_counted := coalesce(v_deposit.received_amount, 0)
      - case when v_booking.stage = 'Returned' then 0 else coalesce(v_deposit.refunded_amount, 0) end;
    v_due := greatest(0, v_booking.required - v_counted);
    if p_amount > v_due then
      raise exception 'GATE:gate.deposit.over_required|This is more than the deposit still due on this rental (Rs %). Nothing was saved.', v_due
        using errcode = '23514';
    end if;

    if v_deposit.id is null then
      insert into security_deposits (client_uuid, deposit_no, booking_id, client_id, branch_id, required_amount, pending_amount, created_by, updated_by)
      values (gen_random_uuid(), next_document_number('deposit'), v_booking.id, v_booking.client_id, v_booking.branch_id,
              v_booking.required, v_booking.required, v_actor, v_actor)
      returning * into v_deposit;
    elsif v_deposit.required_amount is distinct from v_booking.required then
      -- The booking's requirement changed since the first part was taken.
      update security_deposits
         set required_amount = v_booking.required, pending_amount = greatest(0, v_booking.required - received_amount), updated_by = v_actor
       where id = v_deposit.id;
    end if;

    insert into deposit_movements (client_uuid, movement_no, security_deposit_id, movement_type, amount, bank_account_id, transaction_ref, notes, handled_by)
    values (p_client_uuid,
            -- The next number, passing over any already used.
            (select v_deposit.deposit_no || '-M' || min(n)
               from generate_series((select count(*) + 1 from deposit_movements where security_deposit_id = v_deposit.id),
                                    (select 2 * count(*) + 1 from deposit_movements where security_deposit_id = v_deposit.id)) n
              where not exists (select 1 from deposit_movements where movement_no = v_deposit.deposit_no || '-M' || n)),
            v_deposit.id, 'Received', p_amount, p_bank_account_id, v_ref, 'Method: ' || v_method, v_actor)
    returning * into v_move;
  end if;

  select * into v_deposit from security_deposits where id = v_move.security_deposit_id;
  return jsonb_build_object(
    'movement_id', v_move.id, 'movement_no', v_move.movement_no, 'deposit_id', v_deposit.id, 'booking_no', v_booking.booking_no,
    'amount', v_move.amount, 'created_at', v_move.created_at,
    'required', v_deposit.required_amount,
    'held', v_deposit.received_amount - v_deposit.refunded_amount - v_deposit.applied_amount,
    'already_recorded', v_prior.id is not null);
end $$;
revoke all on function public.record_security_deposit(uuid, uuid, numeric, text, uuid, text) from public, anon;
grant execute on function public.record_security_deposit(uuid, uuid, numeric, text, uuid, text) to authenticated;

-- 3. The audit row for every deposit movement. audit_events is read by Owner, Admin and Manager only.
create or replace function public.audit_deposit_movement()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  insert into audit_events (client_uuid, event_class, category, module, action, severity, table_name, record_id,
                            actor_id, actor_role, branch_id, reason, new_values)
  select gen_random_uuid(), 'money movement', 'Finance', 'Finance',
         (case NEW.movement_type when 'Received' then 'Payment' when 'Released' then 'Refund' else 'Update' end)::audit_action,
         'Informational', 'deposit_movements', NEW.id, NEW.handled_by, public.auth_user_role(), d.branch_id, NEW.applied_reason,
         to_jsonb(NEW) || jsonb_build_object('booking_id', d.booking_id, 'deposit_no', d.deposit_no)
    from security_deposits d where d.id = NEW.security_deposit_id;
  return null;
end $$;
revoke execute on function public.audit_deposit_movement() from public, anon, authenticated;
create trigger trg_audit_deposit_movement after insert on public.deposit_movements
  for each row execute function public.audit_deposit_movement();

-- 4. The requirement lives on the booking; the deposit follows it.
create or replace function public.deposit_follows_booking_requirement()
 returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp'
as $$
begin
  update security_deposits
     set required_amount = coalesce(NEW.deposit_required, 0),
         pending_amount  = greatest(0, coalesce(NEW.deposit_required, 0) - received_amount),
         updated_by      = coalesce(public.auth_user_id(), updated_by)
   where booking_id = NEW.id and required_amount is distinct from coalesce(NEW.deposit_required, 0);
  return null;
end $$;
revoke execute on function public.deposit_follows_booking_requirement() from public, anon, authenticated;
create trigger trg_deposit_follows_booking_requirement after update of deposit_required on public.bookings
  for each row when (OLD.deposit_required is distinct from NEW.deposit_required)
  execute function public.deposit_follows_booking_requirement();

-- 5. The branch limit.
create or replace function public.guard_booking_branch_move()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() and public.auth_user_role() = 'Coordinator'
     and OLD.branch_id is distinct from public.auth_user_branch_id() then
    raise exception 'GATE:gate.booking.other_branch|This rental belongs to another branch. Nothing was saved.' using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_booking_branch_move() from public, anon, authenticated;
create trigger trg_guard_booking_branch_move before update of branch_id on public.bookings
  for each row when (OLD.branch_id is distinct from NEW.branch_id) execute function public.guard_booking_branch_move();

CREATE OR REPLACE FUNCTION public.security_deposit_balance_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- Browser sessions only: migrations, seeds and the service role pass.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    -- FIX 2026-12-22 (AGB-01): a new deposit holds nothing until a Received movement is recorded.
    -- 0362: it belongs to the booking's own client and branch, whatever the request said.
    select client_id, branch_id into NEW.client_id, NEW.branch_id from bookings where id = NEW.booking_id;
    NEW.received_amount := 0;
    NEW.refunded_amount := 0;
    NEW.applied_amount  := 0;
    NEW.pending_amount  := greatest(0, coalesce(NEW.required_amount, 0));
    return NEW;
  end if;

  -- sync_deposit_balances (0010) is an AFTER INSERT trigger on deposit_movements; its UPDATE of this
  -- table arrives here nested (depth > 1) with values summed from the movements.
  if pg_trigger_depth() > 1 then
    return NEW;
  end if;

  -- FIX 2026-12-22 (AGB-01): no direct write of a balance column or of the booking it belongs to.
  if NEW.received_amount is distinct from OLD.received_amount
     or NEW.refunded_amount is distinct from OLD.refunded_amount
     or NEW.applied_amount  is distinct from OLD.applied_amount
     or NEW.pending_amount  is distinct from OLD.pending_amount
     or NEW.booking_id      is distinct from OLD.booking_id then
    raise exception 'GATE:gate.deposit.balance_direct_write|A deposit balance changes only through a deposit movement (Received, Released, Applied). Release is Owner-only (0333, 0346).'
      using errcode = '42501';
  end if;

  -- 0362: a merge may move the deposit to the client the booking already has; nothing else re-homes it.
  if NEW.branch_id is distinct from OLD.branch_id
     or (NEW.client_id is distinct from OLD.client_id
         and NEW.client_id is distinct from (select client_id from bookings where id = NEW.booking_id)) then
    raise exception 'GATE:gate.deposit.owner_direct_write|A deposit keeps the client and branch of its booking. Nothing was saved.'
      using errcode = '42501';
  end if;

  if NEW.required_amount is distinct from OLD.required_amount then
    NEW.pending_amount := greatest(0, coalesce(NEW.required_amount, 0) - coalesce(OLD.received_amount, 0));
  end if;

  return NEW;
end;
$function$;

commit;

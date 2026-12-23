-- Reverts 0362 (R-1223.2): Record Deposit stops working and deposit movements leave no audit row of their own.
-- No recorded deposit is removed. deposit_movements.notes stays, because it says how recorded money was paid.

begin;

drop trigger trg_audit_deposit_movement on public.deposit_movements;
drop function public.audit_deposit_movement();
drop trigger a00_deposit_receipt_path on public.deposit_movements;
drop function public.guard_deposit_receipt_path();
drop function public.record_security_deposit(uuid, uuid, numeric, text, uuid, text);
drop trigger trg_deposit_follows_booking_requirement on public.bookings;
drop function public.deposit_follows_booking_requirement();
drop trigger trg_guard_booking_branch_move on public.bookings;
drop function public.guard_booking_branch_move();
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

  if NEW.required_amount is distinct from OLD.required_amount then
    NEW.pending_amount := greatest(0, coalesce(NEW.required_amount, 0) - coalesce(OLD.received_amount, 0));
  end if;

  return NEW;
end;
$function$;

commit;

begin;

-- =============================================================================
-- 0346_deposit_balance_and_expense_authority.sql - 22 Dec 2026
-- Independent audit 2026-12-21 (Agent B), findings AGB-01 and AGB-02: two bypasses of RC-19.5 (0333).
--
-- WRITTEN, NOT APPLIED. Tested locally under PGlite (check:pglite, check:lifecycle L170-L171).
-- N-5: Babin applies after the backup step. Revert: supabase/rollbacks/0346_revert.sql.
--
-- Why.
--   AGB-01. 0333 made a 'Released' deposit movement Owner-only, but security_deposits itself stayed
--   writable: the 0018 UPDATE policy admits Owner, Admin, Manager, Coordinator and Accounts on every
--   column. Any of them could run `update security_deposits set refunded_amount = received_amount`
--   and take the held balance to zero with no movement row, which the close gate and the liquidity
--   report then trusted.
--   AGB-02. 0333's self-approval guard fired only on UPDATE OF status. An expense could be INSERTed
--   already Approved or Paid, created_by / approved_by / approved_at were caller-supplied, and
--   Pending Approval -> Paid skipped the approval altogether.
--
-- What.
--   1. security_deposits balance columns (received_amount, refunded_amount, applied_amount,
--      pending_amount) and booking_id change only through the deposit_movements sync path
--      (sync_deposit_balances, 0010, which runs as a nested trigger). For browser sessions
--      (authenticated, anon) a direct UPDATE of any of them is refused; an INSERT starts at zero held
--      (pending = required). A change of required_amount is still allowed and pending_amount is
--      re-derived from it, so the stored pending can never disagree with required - received.
--      Migrations, seeds and the service role are unchanged (0321 / 0334 browser-session pattern).
--   2. expenses, for browser sessions:
--      - INSERT: refused at Approved or Paid; created_by is set to the acting user; approved_by and
--        approved_at start empty.
--      - UPDATE: created_by never changes; approved_by / approved_at change only in the write that
--        moves the row into Approved, where 0333 sets them to the acting user; Paid is reachable only
--        from Approved.
--   Who may approve, the self-approval rule and the amount rules are unchanged (OD-4 is open).
--
-- Not changed: security_deposits.client_id (repointed by a client merge), the 0018 policies, and
-- the deposit_movements rules (0333).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. AGB-01: deposit balances are derived from movements only.
-- ---------------------------------------------------------------------------
-- Not SECURITY DEFINER: under a definer current_user is the function owner, and the browser-session
-- test would pass every write (0334, 0328 note). A trigger fires without an EXECUTE check.
create or replace function public.security_deposit_balance_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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
$$;

comment on function public.security_deposit_balance_guard() is
  'AGB-01 (0346): security_deposits balance columns and booking_id change only through the '
  'deposit_movements sync path (sync_deposit_balances). Browser sessions only.';

revoke all on function public.security_deposit_balance_guard() from public, anon, authenticated;

drop trigger if exists security_deposits_balance_guard on public.security_deposits;
create trigger security_deposits_balance_guard
  before insert or update on public.security_deposits
  for each row execute function public.security_deposit_balance_guard();

-- ---------------------------------------------------------------------------
-- 2. AGB-02: expense approval cannot be skipped, forged or self-granted on any path.
-- ---------------------------------------------------------------------------
-- Fires after 0333's expenses_approval_guard (BEFORE triggers run in name order), so on the move
-- into Approved approved_by / approved_at are already the acting user's.
create or replace function public.expense_write_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    -- FIX 2026-12-22 (AGB-02): an expense is never born approved or paid.
    if NEW.status in ('Approved', 'Paid') then
      raise exception 'GATE:gate.expense.insert_decided|An expense is recorded as Draft or Pending Approval; approval is a separate step by another person (0346).'
        using errcode = '42501';
    end if;
    if v_actor is null then
      raise exception 'authentication required to record an expense' using errcode = '42501';
    end if;
    -- FIX 2026-12-22 (AGB-02): who recorded it is the session, not a value the caller sends.
    NEW.created_by  := v_actor;
    NEW.approved_by := null;
    NEW.approved_at := null;
    return NEW;
  end if;

  -- FIX 2026-12-22 (AGB-02): the recorder of an expense never changes (it is what self-approval is measured against).
  if NEW.created_by is distinct from OLD.created_by then
    raise exception 'GATE:gate.expense.created_by_fixed|Who recorded an expense cannot be changed (0346).'
      using errcode = '42501';
  end if;

  -- FIX 2026-12-22 (AGB-02): Paid only after Approved.
  if NEW.status = 'Paid' and OLD.status is distinct from 'Paid' and OLD.status is distinct from 'Approved' then
    raise exception 'GATE:gate.expense.paid_needs_approval|An expense must be approved before it is marked Paid (0346).'
      using errcode = '42501';
  end if;

  -- FIX 2026-12-22 (AGB-02): the approver is recorded by the approval itself (0333) and by nothing else.
  if NEW.approved_by is distinct from OLD.approved_by or NEW.approved_at is distinct from OLD.approved_at then
    if not (NEW.status = 'Approved' and OLD.status is distinct from 'Approved'
            and NEW.approved_by is not distinct from v_actor) then
      raise exception 'GATE:gate.expense.approver_fixed|The approver of an expense is recorded by the approval and cannot be set directly (0346).'
        using errcode = '42501';
    end if;
  end if;

  return NEW;
end;
$$;

comment on function public.expense_write_guard() is
  'AGB-02 (0346): expenses cannot be inserted Approved/Paid, created_by is the session and fixed, '
  'approved_by/approved_at come only from the approval (0333), Paid needs Approved. Browser sessions only.';

revoke all on function public.expense_write_guard() from public, anon, authenticated;

drop trigger if exists expenses_write_guard on public.expenses;
create trigger expenses_write_guard
  before insert or update on public.expenses
  for each row execute function public.expense_write_guard();

-- Post-conditions.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'security_deposits_balance_guard'
                  and tgrelid = 'public.security_deposits'::regclass and tgenabled = 'O') then
    raise exception '0346: security_deposits_balance_guard is missing or disabled';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'expenses_write_guard'
                  and tgrelid = 'public.expenses'::regclass and tgenabled = 'O') then
    raise exception '0346: expenses_write_guard is missing or disabled';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.security_deposit_balance_guard()'::regprocedure)
     or (select prosecdef from pg_proc where oid = 'public.expense_write_guard()'::regprocedure) then
    raise exception '0346: a guard is SECURITY DEFINER and would pass every write';
  end if;
  -- The 0333 approval guard must sort (and so fire) before the 0346 write guard.
  if 'expenses_approval_guard' >= 'expenses_write_guard' then
    raise exception '0346: trigger order assumption broken';
  end if;
end $$;

commit;

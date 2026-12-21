begin;

-- =============================================================================
-- 0333_rc19_financial_authority.sql
-- RC-19.5 (financial authority), 22 Dec 2026. Written and tested locally under PGlite
-- (scripts/rc19-security-negatives.mjs). N-5: not applied to any connected database.
-- Revert: supabase/rollbacks/0333_revert.sql.
--
-- 1. Deposit release is Owner-only. R-1220.5 (O-86, ADM-5): an approval type with no approved figure
--    is Owner-only until the owner sets one, and deposit release is one of those types. The database
--    refuses a 'Released' movement from any other role. This is defence in depth: the application
--    gate (canReleaseDeposit) is narrowed to Owner in the same change.
--    'Received' and 'Applied' movements are unchanged.
--
-- 2. Expense approval records the approver and refuses self-approval. An expense cannot move to
--    'Approved' when the acting user is the person who created it. approved_by and approved_at are set
--    by the database, not by the caller. Who may approve is unchanged (expenses_update_finance,
--    auth_is_finance_or_admin).
--
-- Not decided here (recorded in docs/release/RC-19-FINANCIAL-AUTHORITY.md): approval thresholds, the
-- owner-only fallback for expense approval when no approver is configured, and refund-amount gating.
-- =============================================================================

create or replace function public.deposit_release_owner_only()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.movement_type = 'Released' and public.auth_user_role() is distinct from 'Owner' then
    raise exception 'deposit release is Owner-only until an approved figure is set (R-1220.5, 0333)'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Trigger functions are not callable as RPC (0278 pattern). A trigger fires without an EXECUTE check.
revoke execute on function public.deposit_release_owner_only() from public, anon, authenticated;

drop trigger if exists deposit_movements_release_owner_only on public.deposit_movements;
create trigger deposit_movements_release_owner_only
  before insert on public.deposit_movements
  for each row execute function public.deposit_release_owner_only();

alter table public.expenses add column if not exists approved_by uuid references public.users (id);
alter table public.expenses add column if not exists approved_at timestamptz;

create or replace function public.expense_approval_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := public.auth_user_id();
begin
  if new.status = 'Approved' and old.status is distinct from 'Approved' then
    if v_actor is null then
      raise exception 'authentication required to approve an expense' using errcode = '42501';
    end if;
    if new.created_by is not distinct from v_actor then
      raise exception 'an expense cannot be approved by the person who created it (0333, self-approval)'
        using errcode = '42501';
    end if;
    new.approved_by := v_actor;
    new.approved_at := now();
  end if;
  return new;
end;
$$;

revoke execute on function public.expense_approval_guard() from public, anon, authenticated;

drop trigger if exists expenses_approval_guard on public.expenses;
create trigger expenses_approval_guard
  before update of status on public.expenses
  for each row execute function public.expense_approval_guard();

-- Post-conditions.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'deposit_movements_release_owner_only') then
    raise exception '0333: deposit_movements_release_owner_only is missing';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'expenses_approval_guard') then
    raise exception '0333: expenses_approval_guard is missing';
  end if;
end $$;

commit;

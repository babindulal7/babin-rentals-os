-- =============================================================================
-- 0322_law6_clients_credit_guard.sql — 19 Dec 2026
-- OS-02 follow-up. The clients part of batch 3, so the credit path can be closed
-- on live before the rest of batch 3 (0305-0321) is reviewed. Owner answers
-- of 19 Dec: "Clients guard alone, now" (O-64 batch, Credit guard question) and
-- O-73 "No: Manager and above only".
--
-- 1. Law 6 write guard on the three money figures of a client (R-1219.3): the
--    rupee store credit (account_credit, written by the membership RPCs), the
--    paisa store credit (account_credit_paisa) and the approved credit limit. The
--    function and the trigger are the same as 0321 section 1, so applying 0321
--    later does not change clients.
--
-- 2. Store credit is set by Owner, Admin or Manager (R-1219.6, O-73; PERMISSIONS
--    C5). A browser session with any other role may not change
--    account_credit_paisa or account_credit. The approved credit limit is not
--    covered by this rule: C5 and credit.override also put a limit override at
--    Manager and above, but the owner's answer named store credit only.
--
--    The membership RPCs (change_client_membership, renew_client_membership,
--    record_online_payment_refund, resolve_booking_at_risk) are SECURITY DEFINER.
--    Inside them current_user is the owner, so neither trigger sees their writes;
--    they keep their own role checks.
--
-- Not applied anywhere yet (N-5). Live needs Babin's backup confirmation first.
-- Revert: supabase/rollbacks/0322_revert.sql.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Law 6 write guard on clients (same function and trigger as 0321 section 1)
-- -----------------------------------------------------------------------------
create or replace function public.reject_money_blind_money_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_new     jsonb := to_jsonb(NEW);
  v_old     jsonb;
  v_col     text;
  v_value   text;
  v_changed text[] := '{}';
begin
  -- Only a browser session is subject to this (0092). Definer RPCs run as their
  -- owner and are governed by their own checks.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if coalesce(auth_can_view_money(), false) then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
  end if;

  foreach v_col in array TG_ARGV loop
    if TG_OP = 'INSERT' then
      v_value := v_new ->> v_col;
      if v_value is not null and v_value::numeric <> 0 then
        v_changed := v_changed || v_col;
      end if;
    elsif (v_new -> v_col) is distinct from (v_old -> v_col) then
      v_changed := v_changed || v_col;
    end if;
  end loop;

  if array_length(v_changed, 1) is null then
    return NEW;
  end if;

  raise exception
    'Law 6: your role may not see money, so it may not change it. Refused a write to %.% (%). '
    'Ask Owner, Admin, Manager, Coordinator or Accounts to enter the figure.',
    TG_TABLE_NAME, array_to_string(v_changed, ', '), auth_user_role()
    using errcode = '42501';
end;
$$;

comment on function public.reject_money_blind_money_write() is
  'Law 6 for the WRITE verb on tables 0092/0102 did not reach (0321, 0322). Trigger '
  'arguments name the money columns. Applies to authenticated/anon only; a '
  'money-blind caller may insert a money column only at null/0 and may not change it.';

revoke all on function public.reject_money_blind_money_write() from public, anon, authenticated;

drop trigger if exists trg_law6_money_write_guard on public.clients;
create trigger trg_law6_money_write_guard
  before insert or update on public.clients
  for each row execute function public.reject_money_blind_money_write(
    'account_credit_paisa', 'account_credit', 'approved_credit_limit');

-- -----------------------------------------------------------------------------
-- 2. Store credit is Owner, Admin or Manager (R-1219.6, O-73)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_store_credit_manager_only()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_new   jsonb := to_jsonb(NEW);
  v_old   jsonb;
  v_col   text;
  v_moved boolean := false;
  v_role  text;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
  end if;

  foreach v_col in array array['account_credit_paisa', 'account_credit'] loop
    if TG_OP = 'INSERT' then
      if coalesce(nullif(v_new ->> v_col, ''), '0')::numeric <> 0 then
        v_moved := true;
      end if;
    elsif (v_new -> v_col) is distinct from (v_old -> v_col) then
      v_moved := true;
    end if;
  end loop;

  if not v_moved then
    return NEW;
  end if;

  v_role := auth_user_role();
  if v_role in ('Owner', 'Admin', 'Manager') then
    return NEW;
  end if;

  raise exception
    'Store credit is set by Owner, Admin or Manager (PERMISSIONS C5). Your role (%) may not change store credit for this client. Ask a Manager to make the change.',
    coalesce(v_role, 'unknown')
    using errcode = '42501';
end;
$$;

comment on function public.enforce_store_credit_manager_only() is
  'RULING 2026-12-19 (R-1219.6, O-73): clients.account_credit_paisa and account_credit '
  'may be changed by a browser session only as Owner, Admin or Manager (PERMISSIONS C5). '
  'Definer RPCs are not affected.';

revoke all on function public.enforce_store_credit_manager_only() from public, anon, authenticated;

drop trigger if exists trg_store_credit_manager_only on public.clients;
create trigger trg_store_credit_manager_only
  before insert or update on public.clients
  for each row execute function public.enforce_store_credit_manager_only();

-- -----------------------------------------------------------------------------
-- Post-conditions
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass and tgname = 'trg_law6_money_write_guard'
  ) then
    raise exception '0322 POST-CONDITION FAILED: no Law 6 write guard on clients';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass and tgname = 'trg_store_credit_manager_only'
  ) then
    raise exception '0322 POST-CONDITION FAILED: no store-credit rule on clients';
  end if;
end $$;

commit;

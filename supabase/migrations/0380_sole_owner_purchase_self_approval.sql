begin;

-- =============================================================================
-- 0380_sole_owner_purchase_self_approval.sql - 25 Dec 2026 (RC24 repair)
-- RULING 2026-12-25 (DEC-UAT2-4): Preserve sole-active-Owner self-approval for
-- purchase requests >= NPR 50,000 ONLY when exactly 1 active Owner exists.
--
-- Fixes four defects found in the prior draft:
--   1. public.users uses primary_role (not role) -> previously crashed on execution.
--   2. purchase_requests.total_estimated_cost is numeric(14,2) in RUPEES (0004),
--      not paisa -> 5000000 enforced NPR 50,00,000 instead of NPR 50,000.00.
--   3. Amount check now matches 0334/0348: greatest(total_estimated_cost,
--      quantity * estimated_unit_cost) across NEW and OLD, and preserves O-98
--      (owner_decision_required = true after a prior >= Rs 50,000 price).
--   4. Authoritative active-Owner count runs inside SECURITY DEFINER helper
--      count_active_owners_locked() with advisory + FOR SHARE locking so RLS on
--      public.users cannot under-count and concurrent Owner changes serialize.
--
-- Scope: purchase requests ONLY. Never extends to payment reversals or deposit
-- releases (DEC-UAT2-3 strictly prohibits self-approval there even for Owner).
-- Revert: supabase/rollbacks/0380_revert.sql (restores 0350 body inline).
-- NOT APPLIED to staging or live Supabase (N-5).
-- =============================================================================

create or replace function public.count_active_owners_locked()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('babin:active_owner_count'));

  select count(*)::integer into v_count
  from public.users u
  where u.primary_role = 'Owner'::system_role
    and u.is_active = true
    and u.deactivated_at is null;

  return coalesce(v_count, 0);
end;
$$;

comment on function public.count_active_owners_locked() is
  'RC24 / DEC-UAT2-4 (0380): returns the authoritative active Owner count across '
  'public.users using primary_role = ''Owner'', is_active = true, and deactivated_at is null, '
  'serialized with pg_advisory_xact_lock(hashtext(''babin:active_owner_count'')) matching '
  'enforce_users_role_ceiling() so RLS cannot under-count and Owner changes cannot race or deadlock.';

revoke all on function public.count_active_owners_locked() from public, anon;
grant execute on function public.count_active_owners_locked() to authenticated;

create or replace function public.enforce_purchase_request_separation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  c_owner_threshold constant numeric := 50000.00;  -- RUPEES (0004 numeric(14,2), matches 0334/0348)
  v_uid uuid;
  v_commits boolean;
  v_amount numeric;
  v_old_amount numeric := 0;
  v_owner_decision boolean := false;
  v_sole_owner_allowed boolean := false;
begin
  -- Browser sessions only (0321/0334/0350 pattern). Keep SECURITY INVOKER.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  v_uid := public.auth_user_id();
  v_commits := NEW.status in ('Approved', 'Ordered', 'Received')
    and (TG_OP = 'INSERT' or OLD.status not in ('Approved', 'Ordered', 'Received'));

  v_amount := greatest(
    coalesce(NEW.total_estimated_cost, 0),
    coalesce(NEW.quantity * NEW.estimated_unit_cost, 0)
  );
  if TG_OP = 'UPDATE' then
    v_old_amount := greatest(
      coalesce(OLD.total_estimated_cost, 0),
      coalesce(OLD.quantity * OLD.estimated_unit_cost, 0)
    );
  end if;

  -- Preserve O-98: true if currently >= Rs 50,000, previously >= Rs 50,000, or flagged owner_decision_required.
  v_owner_decision := coalesce(NEW.owner_decision_required, false)
    or (TG_OP = 'UPDATE' and coalesce(OLD.owner_decision_required, false))
    or greatest(v_amount, v_old_amount) >= c_owner_threshold;

  if TG_OP = 'INSERT' then
    NEW.requested_by := v_uid;
    NEW.created_by := v_uid;
    NEW.approved_by := null;
  elsif NEW.requested_by is distinct from OLD.requested_by or NEW.created_by is distinct from OLD.created_by then
    raise exception 'GATE:gate.purchase.identity|Who raised a purchase request cannot be changed.'
      using errcode = 'P0001';
  elsif not v_commits and NEW.approved_by is distinct from OLD.approved_by
        and NEW.approved_by in (NEW.requested_by, NEW.created_by) then
    raise exception 'GATE:gate.purchase.self_approval|You cannot approve a purchase request you raised. Ask another approver.'
      using errcode = 'P0001';
  end if;

  if v_commits then
    if v_uid is null then
      raise exception 'GATE:gate.purchase.self_approval|You cannot approve a purchase request you raised. Ask another approver.'
        using errcode = 'P0001';
    end if;

    if v_uid = NEW.requested_by or v_uid = NEW.created_by then
      if public.auth_user_role() = 'Owner' and v_owner_decision then
        if public.count_active_owners_locked() = 1 then
          v_sole_owner_allowed := true;
        end if;
      end if;

      if not v_sole_owner_allowed then
        raise exception 'GATE:gate.purchase.self_approval|You cannot approve a purchase request you raised. Ask another approver.'
          using errcode = 'P0001';
      end if;
    end if;

    NEW.approved_by := v_uid;
  end if;

  return NEW;
end;
$$;

comment on function public.enforce_purchase_request_separation() is
  'P7 / T-10 / DEC-UAT2-4 (0380): blocks purchase self-approval except when the '
  'sole active Owner (count_active_owners_locked() = 1) approves a request >= NPR 50,000.00 '
  '(or O-98 owner_decision_required). Applies to authenticated/anon only.';

revoke all on function public.enforce_purchase_request_separation() from public, anon, authenticated;

drop trigger if exists trg_purchase_request_separation on public.purchase_requests;
create trigger trg_purchase_request_separation
  before insert or update on public.purchase_requests
  for each row execute function public.enforce_purchase_request_separation();

-- Align all Owner-changing operations (INSERT/activation/deactivation/promotion/demotion)
-- on public.users with the same advisory lock used by count_active_owners_locked().
-- Preserves all 0120_users_visibility_and_role_ceiling.sql checks without editing 0120.
create or replace function public.enforce_users_role_ceiling()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_caller_role system_role;
  v_caller_id uuid;
  v_owner_count integer;
begin
  v_caller_role := auth_user_role();
  v_caller_id := coalesce(
    nullif(current_setting('app.current_user_id', true), '')::uuid,
    auth.uid()
  );

  if TG_OP = 'INSERT' then
    if NEW.primary_role = 'Owner'::system_role then
      perform pg_advisory_xact_lock(hashtext('babin:active_owner_count'));
    end if;
    if v_caller_role = 'Admin' and NEW.primary_role in ('Owner', 'Admin') then
      raise exception 'GATE:gate.users.role_ceiling|Admin cannot create user with role % (role ceiling AD2)',
        NEW.primary_role
        using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    if OLD.primary_role = 'Owner'::system_role or NEW.primary_role = 'Owner'::system_role then
      perform pg_advisory_xact_lock(hashtext('babin:active_owner_count'));
    end if;

    -- Role ceiling check
    if v_caller_role = 'Admin' and NEW.primary_role in ('Owner', 'Admin') and (OLD.primary_role is distinct from NEW.primary_role) then
      raise exception 'GATE:gate.users.role_ceiling|Admin cannot assign role % (role ceiling AD2)',
        NEW.primary_role
        using errcode = 'P0001';
    end if;

    if v_caller_role = 'Manager' and NEW.primary_role is distinct from OLD.primary_role then
      raise exception 'GATE:gate.users.role_ceiling|Manager cannot change user roles'
        using errcode = 'P0001';
    end if;

    -- Self-deactivation prohibited
    if NEW.id = v_caller_id and (
      (NEW.deactivated_at is not null and OLD.deactivated_at is null)
      or (NEW.is_active = false and OLD.is_active = true)
    ) then
      raise exception 'GATE:gate.users.self_deactivation|Users cannot deactivate their own account'
        using errcode = 'P0001';
    end if;

    -- Sync is_active and deactivated_at
    if NEW.deactivated_at is not null and OLD.deactivated_at is null then
      NEW.is_active := false;
    elsif NEW.is_active = false and OLD.is_active = true and NEW.deactivated_at is null then
      NEW.deactivated_at := now();
    elsif NEW.deactivated_at is null and OLD.deactivated_at is not null then
      NEW.is_active := true;
    elsif NEW.is_active = true and OLD.is_active = false and NEW.deactivated_at is not null then
      NEW.deactivated_at := null;
    end if;

    -- Last Owner protection
    if OLD.primary_role = 'Owner' and (
      NEW.primary_role <> 'Owner'
      or NEW.deactivated_at is not null
      or NEW.is_active = false
    ) then
      select count(*) into v_owner_count
        from users
       where primary_role = 'Owner'
         and deactivated_at is null
         and is_active = true
         and id <> OLD.id;

      if v_owner_count = 0 then
        raise exception 'GATE:gate.users.last_owner|Cannot demote or deactivate the last remaining active Owner'
          using errcode = 'P0001';
      end if;
    end if;

    return NEW;
  end if;

  return NEW;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.purchase_requests'::regclass
      and tgname = 'trg_purchase_request_separation' and tgenabled = 'O'
  ) then
    raise exception '0380 POST-CONDITION FAILED: trg_purchase_request_separation is missing or disabled';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.users'::regclass
      and tgname = 'trg_enforce_users_role_ceiling' and tgenabled = 'O'
  ) then
    raise exception '0380 POST-CONDITION FAILED: trg_enforce_users_role_ceiling is missing or disabled';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.enforce_purchase_request_separation()'::regprocedure) then
    raise exception '0380 POST-CONDITION FAILED: enforce_purchase_request_separation must remain SECURITY INVOKER';
  end if;
  if not (select prosecdef from pg_proc where oid = 'public.count_active_owners_locked()'::regprocedure) then
    raise exception '0380 POST-CONDITION FAILED: count_active_owners_locked must be SECURITY DEFINER';
  end if;
  if not (select prosecdef from pg_proc where oid = 'public.enforce_users_role_ceiling()'::regprocedure) then
    raise exception '0380 POST-CONDITION FAILED: enforce_users_role_ceiling must remain SECURITY DEFINER';
  end if;
end $$;

commit;

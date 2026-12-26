begin;

-- Inline revert for 0380_sole_owner_purchase_self_approval.sql
-- Restores the exact strict 0350_purchase_request_no_self_approval.sql body
-- and removes public.count_active_owners_locked() (no psql \i dependency).

create or replace function public.enforce_purchase_request_separation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_commits boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  v_uid := public.auth_user_id();
  v_commits := NEW.status in ('Approved', 'Ordered', 'Received')
    and (TG_OP = 'INSERT' or OLD.status not in ('Approved', 'Ordered', 'Received'));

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
    if v_uid is null or v_uid = NEW.requested_by or v_uid = NEW.created_by then
      raise exception 'GATE:gate.purchase.self_approval|You cannot approve a purchase request you raised. Ask another approver.'
        using errcode = 'P0001';
    end if;
    NEW.approved_by := v_uid;
  end if;

  return NEW;
end;
$$;

comment on function public.enforce_purchase_request_separation() is
  'P7 / T-10 (0350): nobody approves their own purchase request. Applies to authenticated/anon only.';

revoke all on function public.enforce_purchase_request_separation() from public, anon, authenticated;

-- Restore exact 0120_users_visibility_and_role_ceiling.sql enforce_users_role_ceiling() body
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
    if v_caller_role = 'Admin' and NEW.primary_role in ('Owner', 'Admin') then
      raise exception 'GATE:gate.users.role_ceiling|Admin cannot create user with role % (role ceiling AD2)',
        NEW.primary_role
        using errcode = 'P0001';
    end if;
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    if v_caller_role = 'Admin' and NEW.primary_role in ('Owner', 'Admin') and (OLD.primary_role is distinct from NEW.primary_role) then
      raise exception 'GATE:gate.users.role_ceiling|Admin cannot assign role % (role ceiling AD2)',
        NEW.primary_role
        using errcode = 'P0001';
    end if;

    if v_caller_role = 'Manager' and NEW.primary_role is distinct from OLD.primary_role then
      raise exception 'GATE:gate.users.role_ceiling|Manager cannot change user roles'
        using errcode = 'P0001';
    end if;

    if NEW.id = v_caller_id and (
      (NEW.deactivated_at is not null and OLD.deactivated_at is null)
      or (NEW.is_active = false and OLD.is_active = true)
    ) then
      raise exception 'GATE:gate.users.self_deactivation|Users cannot deactivate their own account'
        using errcode = 'P0001';
    end if;

    if NEW.deactivated_at is not null and OLD.deactivated_at is null then
      NEW.is_active := false;
    elsif NEW.is_active = false and OLD.is_active = true and NEW.deactivated_at is null then
      NEW.deactivated_at := now();
    elsif NEW.deactivated_at is null and OLD.deactivated_at is not null then
      NEW.is_active := true;
    end if;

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

drop function if exists public.count_active_owners_locked();

commit;

begin;

-- =============================================================================
-- 0380_sole_owner_purchase_self_approval.sql - 25 Dec 2026
-- RULING 2026-12-25: Allow sole-Owner self-approval for purchase requests
-- >= NPR 50,000 (5,000,000 paisa) ONLY when exactly 1 active Owner exists.
-- =============================================================================

create or replace function public.enforce_purchase_request_separation()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_commits boolean;
  v_active_owner_count integer;
  v_sole_owner_allowed boolean := false;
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
    if v_uid is null then
      raise exception 'GATE:gate.purchase.self_approval|You cannot approve a purchase request you raised. Ask another approver.'
        using errcode = 'P0001';
    end if;

    if v_uid = NEW.requested_by or v_uid = NEW.created_by then
      if public.auth_user_role() = 'Owner'
         and coalesce(NEW.total_estimated_cost, 0) >= 5000000 then
        select count(*)::integer into v_active_owner_count
        from public.users
        where role = 'Owner' and is_active = true;

        if v_active_owner_count = 1 then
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

revoke all on function public.enforce_purchase_request_separation() from public, anon, authenticated;

commit;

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

drop function if exists public.count_active_owners_locked();

commit;

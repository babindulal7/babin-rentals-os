begin;

-- =============================================================================
-- 0350_purchase_request_no_self_approval.sql - 22 Dec 2026
-- PERMISSIONS P7 and T-10: nobody approves their own submission, at any role.
--
-- WRITTEN, NOT APPLIED (N-5). Revert: supabase/rollbacks/0350_revert.sql.
--
-- For browser sessions (0321 pattern; migrations, seeds and service-role work pass):
--   1. requested_by and created_by are the session on insert and never change afterwards.
--   2. Moving a request into Approved, Ordered or Received is refused for the person who raised it.
--      approved_by is then the session, whatever was sent.
--   3. A change to approved content never records the requester as its approver. Every other rule on
--      approved_by is 0348's (it runs first: triggers fire in name order).
-- Rejecting or cancelling one's own request stays allowed: it commits no money.
-- No exception or override exists. Two approvals at once serialise on the row lock, and the second
-- one sees the first.
-- =============================================================================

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
  -- 0348 owns approved_by on the trial line: it refuses a sent value, clears it when an approval is
  -- taken back, and re-records it when approved content changes. Only the last can name the requester.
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

drop trigger if exists trg_purchase_request_separation on public.purchase_requests;
create trigger trg_purchase_request_separation
  before insert or update on public.purchase_requests
  for each row execute function public.enforce_purchase_request_separation();

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.purchase_requests'::regclass
      and tgname = 'trg_purchase_request_separation' and tgenabled = 'O'
  ) then
    raise exception '0350 POST-CONDITION FAILED: trg_purchase_request_separation is missing or disabled';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.enforce_purchase_request_separation()'::regprocedure) then
    raise exception '0350 POST-CONDITION FAILED: the guard is SECURITY DEFINER and would pass every write';
  end if;
end $$;

commit;

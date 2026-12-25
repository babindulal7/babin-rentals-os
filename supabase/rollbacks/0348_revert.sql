begin;

-- Revert for 0348_purchase_request_decision_integrity.sql (AGB-05, AGB-06, AGB-07).
-- Restores the 0334 body of enforce_purchase_request_authority() exactly. After this, an approved
-- request's product, supplier and quantity can again change without a new decision, approved_by is
-- again caller-supplied, and Approved/Ordered -> Submitted/Draft is again open to any role the 0069
-- policy allows. No data is changed.

CREATE OR REPLACE FUNCTION public.enforce_purchase_request_authority()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c_owner_threshold constant numeric := 50000;  -- RULING 2026-12-20: R-1220.4, provisional
  v_role text := public.auth_user_role()::text;
  v_amount numeric := greatest(coalesce(NEW.total_estimated_cost, 0),
                               coalesce(NEW.quantity * NEW.estimated_unit_cost, 0));
  v_old_amount numeric := 0;
  v_committed boolean := NEW.status in ('Approved', 'Ordered', 'Received');
  v_was_committed boolean := false;
  v_was_rejected boolean := false;
  v_was_flagged boolean := false;
begin
  if TG_OP = 'UPDATE' then
    v_old_amount := greatest(coalesce(OLD.total_estimated_cost, 0),
                             coalesce(OLD.quantity * OLD.estimated_unit_cost, 0));
    v_was_committed := OLD.status in ('Approved', 'Ordered', 'Received');
    v_was_rejected := OLD.status = 'Rejected';
    v_was_flagged := OLD.owner_decision_required;
  end if;

  -- O-98: remembered for every writer. A browser session's own value is ignored.
  if current_user in ('authenticated', 'anon') then
    NEW.owner_decision_required := false;
  end if;
  NEW.owner_decision_required := coalesce(NEW.owner_decision_required, false)
    or v_was_flagged
    or greatest(v_amount, v_old_amount) >= c_owner_threshold;

  -- Browser sessions only (0321 pattern): migrations, seeds and service-role work pass.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if (v_committed and not v_was_committed) or (NEW.status = 'Rejected' and not v_was_rejected) then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can approve or reject a purchase request, and it must be approved before it is ordered.'
        using errcode = 'P0001';
    end if;
    if NEW.owner_decision_required and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|A request priced at Rs 50,000 or more, now or earlier, is decided by the Owner.'
        using errcode = 'P0001';
    end if;
  elsif v_committed and v_amount > v_old_amount
        and v_amount >= c_owner_threshold and v_role is distinct from 'Owner' then
    raise exception 'GATE:gate.purchase.owner_threshold|This request is already approved. Only the Owner can raise it to Rs 50,000 or more.'
      using errcode = 'P0001';
  end if;

  return NEW;
end;
$function$;

revoke all on function public.enforce_purchase_request_authority() from public, anon, authenticated;

drop trigger if exists trg_purchase_request_authority on public.purchase_requests;
create trigger trg_purchase_request_authority
  before insert or update on public.purchase_requests
  for each row execute function public.enforce_purchase_request_authority();

drop function if exists public.purchase_request_approver_is_owner(uuid);

commit;

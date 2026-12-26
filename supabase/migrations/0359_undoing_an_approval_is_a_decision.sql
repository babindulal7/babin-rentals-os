-- 0359_undoing_an_approval_is_a_decision.sql
-- AUD-005 (independent audit, 23 Dec 2026). Written and tested locally; NOT applied anywhere (N-5).
--
-- 0348 made taking back a purchase approval a decision (AGB-07), but only for Submitted and Draft. On PostgreSQL 17 a
-- Driver could still cancel a Rs 60,000 request the Owner had approved, or that was already ordered, and could put an
-- approved Rs 30,000 damage charge or late fee back to Pending Approval. The approval policies check only the move
-- INTO Approved.
--
-- 1. Purchase requests: leaving Approved, Ordered or Received needs the Owner or a Manager, and the Owner where the
--    Owner decided. A request nobody has decided is still cancelled by any staff role, as before.
-- 2. Damage and late-fee charges: leaving Approved needs someone who may approve that charge, so it follows the
--    approval routing chosen in Settings.
--
-- Who may approve, the thresholds, the amounts and the stored data do not change.
-- Revert: supabase/rollbacks/0359_revert.sql.

begin;

CREATE OR REPLACE FUNCTION public.enforce_purchase_request_authority()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c_owner_threshold constant numeric := 50000;  -- RULING 2026-12-20: R-1220.4, provisional
  v_role text := public.auth_user_role()::text;
  v_actor uuid := public.auth_user_id();
  v_amount numeric := greatest(coalesce(NEW.total_estimated_cost, 0),
                               coalesce(NEW.quantity * NEW.estimated_unit_cost, 0));
  v_old_amount numeric := 0;
  v_committed boolean := NEW.status in ('Approved', 'Ordered', 'Received');
  v_was_committed boolean := false;
  v_was_rejected boolean := false;
  v_was_flagged boolean := false;
  v_owner_decided boolean := false;
  v_decision boolean;
  v_undecide boolean := false;
  v_content_changed boolean := false;
  v_cost_raised boolean := false;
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

  if TG_OP = 'UPDATE' then
    v_owner_decided := OLD.owner_decision_required
      or public.purchase_request_approver_is_owner(OLD.approved_by);
    -- FIX 2026-12-22 (AGB-07): undoing an approval is a decision too. AUD-005: cancelling one undoes it as well.
    v_undecide := v_was_committed and not v_committed and NEW.status <> 'Rejected';
  end if;

  v_decision := (v_committed and not v_was_committed) or (NEW.status = 'Rejected' and not v_was_rejected);

  if v_decision then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can approve or reject a purchase request, and it must be approved before it is ordered.'
        using errcode = 'P0001';
    end if;
    -- Rejecting an approved request undoes it too: what the Owner decided, only the Owner rejects.
    if (NEW.owner_decision_required or (v_was_committed and coalesce(v_owner_decided, false))) and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|A request priced at Rs 50,000 or more, now or earlier, is decided by the Owner.'
        using errcode = 'P0001';
    end if;
  elsif v_undecide then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can take back or cancel an approved purchase request (0348, 0359).'
        using errcode = 'P0001';
    end if;
    if (v_owner_decided or NEW.owner_decision_required) and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|Only the Owner can take back or cancel a request the Owner decided (0348, 0359).'
        using errcode = 'P0001';
    end if;
  elsif v_committed and v_amount > v_old_amount
        and v_amount >= c_owner_threshold and v_role is distinct from 'Owner' then
    raise exception 'GATE:gate.purchase.owner_threshold|This request is already approved. Only the Owner can raise it to Rs 50,000 or more.'
      using errcode = 'P0001';
  end if;

  -- FIX 2026-12-22 (AGB-05): what was approved does not change without a new decision.
  if TG_OP = 'UPDATE' and v_was_committed and v_committed then
    v_content_changed := NEW.product_id is distinct from OLD.product_id
      or NEW.supplier_id is distinct from OLD.supplier_id
      or NEW.quantity is distinct from OLD.quantity;
    v_cost_raised := coalesce(NEW.estimated_unit_cost, 0) > coalesce(OLD.estimated_unit_cost, 0)
      or coalesce(NEW.total_estimated_cost, 0) > coalesce(OLD.total_estimated_cost, 0)
      or v_amount > v_old_amount;

    if v_content_changed then
      if not coalesce(public.auth_can_approve_purchase(), false) then
        raise exception 'GATE:gate.purchase.approved_content|The product, supplier and quantity of an approved request are changed only by the Owner or a Manager, as a new decision (0348).'
          using errcode = 'P0001';
      end if;
      if (v_owner_decided or NEW.owner_decision_required) and v_role is distinct from 'Owner' then
        raise exception 'GATE:gate.purchase.owner_threshold|The Owner decided this request. Only the Owner can change its product, supplier or quantity (0348).'
          using errcode = 'P0001';
      end if;
    end if;

    if v_cost_raised and v_owner_decided and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|The Owner decided this request. Only the Owner can raise its cost (0348).'
        using errcode = 'P0001';
    end if;
  end if;

  -- FIX 2026-12-22 (AGB-06): approved_by is the real decider, set here and nowhere else.
  if v_decision and v_committed then
    if v_actor is null then
      raise exception 'authentication required to decide a purchase request' using errcode = '42501';
    end if;
    NEW.approved_by := v_actor;
  elsif v_decision or v_undecide then
    NEW.approved_by := null;
  elsif v_content_changed then
    NEW.approved_by := v_actor;
  elsif TG_OP = 'INSERT' then
    if NEW.approved_by is not null then
      raise exception 'GATE:gate.purchase.approver_fixed|A purchase request records its approver when it is approved, not before (0348).'
        using errcode = 'P0001';
    end if;
  elsif NEW.approved_by is distinct from OLD.approved_by then
    raise exception 'GATE:gate.purchase.approver_fixed|The approver of a purchase request is recorded by the approval and cannot be set directly (0348).'
      using errcode = 'P0001';
  end if;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_approver_is_actor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth_user_id();
  v_may_decide boolean;
begin
  -- AUD-005: taking an approval back is a decision too, so it needs someone who may make that decision.
  if old.approval_state = 'Approved'::damage_approval_state
     and new.approval_state is distinct from 'Approved'::damage_approval_state then
    if tg_table_name = 'damage_findings' then
      v_may_decide := auth_can_approve_damage(old.estimated_cost);
    else
      v_may_decide := auth_can_approve_late_fee_waiver();
    end if;
    if not coalesce(v_may_decide, false) then
      raise exception 'GATE:gate.approval.undo_rank|This charge is already approved. Only someone who may approve it can take the approval back (0359).'
        using errcode = '42501';
    end if;
  end if;

  -- The moment of approval.
  if new.approval_state = 'Approved'::damage_approval_state
     and old.approval_state is distinct from 'Approved'::damage_approval_state then

    if v_actor is null then
      raise exception
        'An approval must be attributable, and this session resolves to no user. Nothing was approved.'
        using errcode = 'check_violation';
    end if;

    if new.approved_by is distinct from v_actor then
      raise exception
        'approved_by must be the session performing the approval. Recording somebody else as the approver is not an approval, it is an assertion about them.'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end $function$;

commit;

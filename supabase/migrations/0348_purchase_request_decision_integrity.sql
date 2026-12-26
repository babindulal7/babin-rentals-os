begin;

-- =============================================================================
-- 0348_purchase_request_decision_integrity.sql - 22 Dec 2026
-- Independent audit 2026-12-21 (Agent B), findings AGB-05, AGB-06 and AGB-07, on 0334 (PR #688).
--
-- WRITTEN, NOT APPLIED. Tested locally under PGlite (check:pglite, check:lifecycle L174-L176).
-- N-5: Babin applies after the backup step. Revert: supabase/rollbacks/0348_revert.sql (restores the
-- 0334 body of enforce_purchase_request_authority).
--
-- Why.
--   AGB-05. 0334 compared amounts only. After the Owner approved a request, a Manager (at Approved)
--   or any staff role (at Ordered or Received, which 0069 does not gate) could swap the product, the
--   supplier or the quantity of what was approved.
--   AGB-06. approved_by was caller-supplied: a Manager could approve and record the Owner as the
--   approver, or insert a request already Approved naming the Owner.
--   AGB-07. Moving an approved request back to Submitted or Draft was not a decision, so a floor role
--   could undo an Owner decision (and, with the O-98 flag set, a Manager could not re-approve it).
--
-- What. enforce_purchase_request_authority() keeps every 0334 rule and adds, for browser sessions:
--   1. AGB-07: Approved, Ordered or Received -> Submitted or Draft is a decision. It needs Owner or
--      Manager (auth_can_approve_purchase), and the Owner when the request is Owner-decided. It clears
--      approved_by.
--   2. AGB-05: on a request that stays Approved, Ordered or Received, a change of product_id,
--      supplier_id or quantity is a new decision: Owner when the request is Owner-decided, otherwise
--      Owner or Manager. That approver becomes approved_by. On an Owner-decided request only the
--      Owner may raise the unit cost or the total; a decrease stays open.
--      "Owner-decided" = owner_decision_required (O-98, 0334) or the recorded approver is an Owner.
--   3. AGB-06: approved_by is set by the database. Into Approved, Ordered or Received from an
--      uncommitted status (a decision, 0334 rule 1) it is the acting user; into Rejected it is
--      cleared (the app never records an approver on Reject); otherwise a caller cannot change it.
--
-- Not decided here (owner questions, not built): whether a price rise below Rs 50,000 on a request a
-- Manager approved needs a new decision (OD-3), and whether a Manager may approve their own request
-- (OD-2). Cancelling a request is unchanged.
--
-- Not SECURITY DEFINER, as in 0334: the browser-session test reads current_user.
-- =============================================================================

-- Owner check for the recorded approver. Security definer so it does not depend on which users rows
-- the caller can read; the trigger runs as the caller, so authenticated keeps EXECUTE.
create or replace function public.purchase_request_approver_is_owner(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select u.primary_role = 'Owner' from public.users u where u.id = p_user), false);
$$;

comment on function public.purchase_request_approver_is_owner(uuid) is
  'AGB-05/07 (0348): true when the given user (a purchase request approver) is an Owner.';

revoke all on function public.purchase_request_approver_is_owner(uuid) from public, anon;
grant execute on function public.purchase_request_approver_is_owner(uuid) to authenticated;

create or replace function public.enforce_purchase_request_authority()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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
    -- FIX 2026-12-22 (AGB-07): undoing an approval is a decision too.
    v_undecide := v_was_committed and NEW.status in ('Submitted', 'Draft');
  end if;

  v_decision := (v_committed and not v_was_committed) or (NEW.status = 'Rejected' and not v_was_rejected);

  if v_decision then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can approve or reject a purchase request, and it must be approved before it is ordered.'
        using errcode = 'P0001';
    end if;
    if NEW.owner_decision_required and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|A request priced at Rs 50,000 or more, now or earlier, is decided by the Owner.'
        using errcode = 'P0001';
    end if;
  elsif v_undecide then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can take back the approval of a purchase request (0348).'
        using errcode = 'P0001';
    end if;
    if (v_owner_decided or NEW.owner_decision_required) and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|Only the Owner can take back an approval the Owner decided (0348).'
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
$$;

comment on function public.enforce_purchase_request_authority() is
  'R-1220.4 / PERMISSIONS F-d (0334) plus AGB-05..07 (0348): purchase requests are decided by Owner or '
  'Manager, and by the Owner at Rs 50,000 or more or when the Owner decided them; approved content does '
  'not change without a new decision; approved_by is set by the database. Applies to authenticated/anon only.';

revoke all on function public.enforce_purchase_request_authority() from public, anon, authenticated;

-- The 0334 trigger keeps calling this function; it is re-created only to be explicit.
drop trigger if exists trg_purchase_request_authority on public.purchase_requests;
create trigger trg_purchase_request_authority
  before insert or update on public.purchase_requests
  for each row execute function public.enforce_purchase_request_authority();

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.purchase_requests'::regclass
      and tgname = 'trg_purchase_request_authority' and tgenabled = 'O'
  ) then
    raise exception '0348 POST-CONDITION FAILED: trg_purchase_request_authority is missing or disabled';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.enforce_purchase_request_authority()'::regprocedure) then
    raise exception '0348 POST-CONDITION FAILED: the guard is SECURITY DEFINER and would pass every write';
  end if;
  if has_function_privilege('anon', 'public.purchase_request_approver_is_owner(uuid)', 'EXECUTE') then
    raise exception '0348 POST-CONDITION FAILED: anon can execute purchase_request_approver_is_owner';
  end if;
end $$;

commit;

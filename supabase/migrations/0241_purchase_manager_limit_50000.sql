-- =============================================================================
-- 0241 — Purchase decisions: Manager up to Rs 50,000; above that, Owner only.
--
-- RULING 2026-11-09 (R-9.10, owner: Babin). Written and tested locally only.
-- NOT APPLIED to the live project (N-5). Babin applies after the backup step.
--
-- WHY A TRIGGER AND NOT A POLICY. 0069 gates Approved/Rejected on
-- auth_can_approve_purchase() (Owner + Manager). The amount rule needs the
-- request's OLD total, and a policy USING/WITH CHECK only sees the new row, so
-- a Manager could lower total_estimated_cost in the same UPDATE that approves
-- it and slip past the limit. A BEFORE UPDATE trigger sees both rows, so it
-- can refuse that. 0069 is left exactly as it was.
--
-- THE RULE, per decision (a change of status to Approved or Rejected):
--   · Owner                     → any total, any change.
--   · Manager                   → only if OLD total is known, is >= 0 and is
--                                 <= 50,000, AND the total is not changed in the
--                                 same update (the decision is made on the amount
--                                 the approver saw).
--   · anyone else              → refused (0069 already refuses; this is a
--                                 belt for the trigger's own reading).
-- Fail-closed: a NULL total is treated as over the limit for Manager.
-- Ordered and non-deciding edits are untouched.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The guard
-- -----------------------------------------------------------------------------
create or replace function purchase_requests_decision_amount_guard()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_role text := auth_user_role();
  v_limit constant numeric(14,2) := 50000;  -- RULING 2026-11-09 R-9.10
begin
  -- Only a change INTO Approved or Rejected is a spend decision.
  if new.status not in ('Approved'::purchase_request_status,
                        'Rejected'::purchase_request_status) then
    return new;
  end if;
  if old.status = new.status then
    return new;
  end if;

  if v_role = 'Owner' then
    return new;
  end if;

  if v_role is distinct from 'Manager' then
    raise exception
      'purchase decision refused: only Owner or Manager may approve or reject (0069)'
      using errcode = '42501';
  end if;

  if old.total_estimated_cost is null
     or old.total_estimated_cost < 0
     or old.total_estimated_cost > v_limit then
    raise exception
      'purchase decision refused: Manager may decide up to Rs 50,000 only; above that, Owner decides (R-9.10)'
      using errcode = '42501';
  end if;

  if new.total_estimated_cost is distinct from old.total_estimated_cost then
    raise exception
      'purchase decision refused: the estimated total cannot change in the same update as the decision (R-9.10)'
      using errcode = '42501';
  end if;

  return new;
end
$$;

comment on function purchase_requests_decision_amount_guard() is
  'RULING 2026-11-09 (R-9.10): a Manager may land a purchase request on Approved or '
  'Rejected only while its stored estimated total is <= Rs 50,000, and may not change '
  'that total in the same update. Owner is unrestricted. Fail-closed on NULL. '
  'Companion to purchase_requests_approval_rank (0069).';

revoke all on function purchase_requests_decision_amount_guard() from public;


-- -----------------------------------------------------------------------------
-- 2. Attach it
-- -----------------------------------------------------------------------------
drop trigger if exists purchase_requests_decision_amount_guard on purchase_requests;

create trigger purchase_requests_decision_amount_guard
  before update on purchase_requests
  for each row
  execute function purchase_requests_decision_amount_guard();


-- -----------------------------------------------------------------------------
-- 3. Post-conditions — fail the apply rather than leave a false gate behind
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    where c.relname = 'purchase_requests'
      and t.tgname = 'purchase_requests_decision_amount_guard'
      and not t.tgisinternal
  ) then
    raise exception
      '0241 post-condition failed: purchase_requests_decision_amount_guard is not attached';
  end if;

  if not exists (
    select 1 from pg_policy p
    join pg_class c on c.oid = p.polrelid
    where c.relname = 'purchase_requests'
      and p.polname = 'purchase_requests_approval_rank'
      and p.polpermissive = false
  ) then
    raise exception
      '0241 post-condition failed: 0069 purchase_requests_approval_rank is missing or PERMISSIVE';
  end if;
end
$$;

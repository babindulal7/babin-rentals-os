begin;

-- =============================================================================
-- 0334_purchase_request_owner_threshold.sql - 22 Dec 2026
-- OS-047 (P0): the Rs 50,000 purchase boundary, enforced by the database.
--
-- WRITTEN, NOT APPLIED. Babin applies after backup and staging rehearsal (N-5).
-- Revert: supabase/rollbacks/0334_revert.sql.
--
-- RULING 2026-12-20 (R-1220.4, O-85): purchase request Rs 50,000 (provisional), as PERMISSIONS
-- F-d writes it: a Manager decides below it, the Owner at or above it. The Approvals inbox already
-- shows this; the database checked only the role (0069), so a Manager could approve any amount
-- outside the inbox. 0069 also covers UPDATE to Approved or Rejected only, so an insert at Approved
-- and a jump from Submitted to Ordered or Received needed no approval at all.
--
-- The rule, on every insert and update:
--   1. Moving a request into Approved, Ordered or Received from a status that is none of those, or
--      into Rejected, is a decision. It needs Owner or Manager (auth_can_approve_purchase, 0069).
--   2. A decision at Rs 50,000 or more needs the Owner. The amount is the higher of the written total
--      and quantity x unit cost, before and after the write, so it cannot be understated or lowered
--      in the same write.
--   3. Raising a request that is already approved to Rs 50,000 or more, or further above it, needs
--      the Owner.
--
-- RULING 2026-12-22 (O-98): once a request has been priced at Rs 50,000 or more, only the Owner
-- decides it, even after the price is lowered. owner_decision_required records that. It is set on
-- every write, service role included, and a browser session cannot clear it. Existing rows are
-- marked from their current price only: an earlier, higher price is in the audit log, not here.
--
-- Unchanged: drafting, pricing and cancelling, and ordering and receiving an approved request.
--
-- Not SECURITY DEFINER, as in 0328: under a definer current_user is the function owner, and the
-- browser-session test below would pass every write through. No RPC writes purchase_requests.
-- =============================================================================

alter table public.purchase_requests
  add column if not exists owner_decision_required boolean not null default false;

comment on column public.purchase_requests.owner_decision_required is
  'O-98 (0334): true once the request has been priced at Rs 50,000 or more. Only the Owner decides it.';

update public.purchase_requests
   set owner_decision_required = true
 where not owner_decision_required
   and greatest(coalesce(total_estimated_cost, 0), coalesce(quantity * estimated_unit_cost, 0)) >= 50000;

create or replace view public.purchase_requests_v as
 select id, client_uuid, pr_no, product_id, supplier_id, quantity,
        case when auth_can_view_money() then estimated_unit_cost else null::numeric end as estimated_unit_cost,
        case when auth_can_view_money() then total_estimated_cost else null::numeric end as total_estimated_cost,
        reason_type, urgency, status, requested_by, approved_by, rejection_reason,
        created_at, created_by, updated_at, updated_by,
        owner_decision_required
   from public.purchase_requests
  where auth_is_staff();

create or replace function public.enforce_purchase_request_authority()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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
$$;

comment on function public.enforce_purchase_request_authority() is
  'R-1220.4 / PERMISSIONS F-d (0334): purchase requests are decided by Owner or Manager, and by the '
  'Owner at Rs 50,000 or more, on every insert and update. Applies to authenticated/anon only.';

revoke all on function public.enforce_purchase_request_authority() from public, anon, authenticated;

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
    raise exception '0334 POST-CONDITION FAILED: trg_purchase_request_authority is missing or disabled';
  end if;
  if (select prosecdef from pg_proc where oid = 'public.enforce_purchase_request_authority()'::regprocedure) then
    raise exception '0334 POST-CONDITION FAILED: the guard is SECURITY DEFINER and would pass every write';
  end if;
end $$;

commit;

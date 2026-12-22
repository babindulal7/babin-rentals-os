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
-- Unchanged: drafting, pricing and cancelling, and ordering and receiving an approved request.
--
-- Not SECURITY DEFINER, as in 0328: under a definer current_user is the function owner, and the
-- browser-session test below would pass every write through. No RPC writes purchase_requests.
--
-- Not decided here: lowering an open request below Rs 50,000 in one write and approving it in the
-- next. A Manager may price an open request, and trg_audit_purchase_requests (0157) records both.
-- =============================================================================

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
begin
  -- Browser sessions only (0321 pattern): migrations, seeds and service-role work pass.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    v_old_amount := greatest(coalesce(OLD.total_estimated_cost, 0),
                             coalesce(OLD.quantity * OLD.estimated_unit_cost, 0));
    v_was_committed := OLD.status in ('Approved', 'Ordered', 'Received');
    v_was_rejected := OLD.status = 'Rejected';
  end if;

  if (v_committed and not v_was_committed) or (NEW.status = 'Rejected' and not v_was_rejected) then
    if not coalesce(public.auth_can_approve_purchase(), false) then
      raise exception 'GATE:gate.purchase.approval_rank|Only the Owner or a Manager can approve or reject a purchase request, and it must be approved before it is ordered.'
        using errcode = 'P0001';
    end if;
    if greatest(v_amount, v_old_amount) >= c_owner_threshold and v_role is distinct from 'Owner' then
      raise exception 'GATE:gate.purchase.owner_threshold|Purchase requests of Rs 50,000 or more are decided by the Owner.'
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

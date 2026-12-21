-- =============================================================================
-- 0328_law6_floor_cost_and_id_write_guards.sql — 20 Dec 2026
-- Owner decisions O-71 (a) and O-72 (a), RULINGS-2026-12-20.md (Completion Plan
-- Part 3). Ledger number 0328 (docs/plans/MIGRATION_LEDGER.md).
--
-- WRITTEN, NOT APPLIED. Babin applies after backup and staging rehearsal (N-5).
--
-- 1. O-71 (a): floor roles may not write purchase cost estimates.
--
--    purchase_requests.estimated_unit_cost and total_estimated_cost are revoked
--    from SELECT for every role outside the money-visible set (0036, 0130), but
--    purchase_requests_all (0036) lets every staff role (auth_is_staff(), which
--    includes Warehouse and Technician) INSERT and UPDATE the row. A floor session
--    could therefore set a cost it may not read. 0321 left this table out on
--    purpose (its header, section 1). This section closes it. No RPC writes
--    purchase_requests (grep of supabase/migrations for purchase_requests), so the
--    trigger covers every write path, direct PostgREST writes included.
--
--    The guard follows 0321 (the 0092 pattern): it applies only to `authenticated`
--    and `anon`, so migrations, seeds and service-role work pass untouched, and a
--    money-visible role (auth_can_view_money()) passes untouched. For anyone else:
--      INSERT — a cost may be left at its default. Both columns are NOT NULL
--               DEFAULT 0 (0004), so a draft that does not mention a cost arrives
--               as 0. A non-zero cost is refused. This is 0321's insert rule
--               (default, null or 0 allowed); a literal non-null test would
--               refuse every floor draft.
--      UPDATE — either cost may not change (0321's update rule for money columns).
--               Floor drafts that leave the cost alone are unaffected.
--    Left as built: the trigger function is NOT SECURITY DEFINER. Under a definer,
--    current_user would be the function owner and the `authenticated`/`anon` test
--    would pass every write through. The brief asked for definer; 0321's guards
--    are invoker functions for this reason, and this one matches them.
--
-- 2. O-72 (a): only Owner, Admin, Manager and Coordinator write client ID documents.
--
--    0321 removed the Client branch from client_id_documents_insert and _update
--    but kept every staff role except Driver, so Warehouse, Technician and
--    Accounts could still record and change ID documents. 0321 left that staff
--    question open (its header, section 2). O-72 (a) answers it: these four roles
--    and no others. Accounts loses the write path as well. Verifying an ID is a
--    write to this table, so only these four roles can now verify. The verifier
--    trigger enforce_id_document_verifier_is_actor (0321) is unchanged and does
--    not itself restrict roles. The SELECT policies and the masking views (0182)
--    are unchanged.
--
-- RULING 2026-12-20: O-71 (a) floor roles may not write purchase cost estimates; insert refused when non-zero, update refused when either cost changes (money-visible roles unaffected).
-- RULING 2026-12-20: O-72 (a) client_id_documents insert and update limited to Owner, Admin, Manager and Coordinator.
-- Revert: the REVERT block at the end of this file. Nothing created here is kept.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. O-71: purchase cost estimates are not for floor roles
-- -----------------------------------------------------------------------------
create or replace function public.reject_floor_purchase_cost_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- Browser sessions only (0321 pattern). Deliberately not SECURITY DEFINER: see
  -- the header, section 1.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if coalesce(public.auth_can_view_money(), false) then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if coalesce(NEW.estimated_unit_cost, 0) <> 0
       or coalesce(NEW.total_estimated_cost, 0) <> 0 then
      raise exception 'GATE:gate.purchase.cost_not_for_floor|Your role may not see money, so it may not enter a purchase cost estimate. Leave the cost out and ask Owner, Admin, Manager, Coordinator or Accounts to price the request.'
        using errcode = 'P0001';
    end if;
  elsif NEW.estimated_unit_cost is distinct from OLD.estimated_unit_cost
     or NEW.total_estimated_cost is distinct from OLD.total_estimated_cost then
    raise exception 'GATE:gate.purchase.cost_not_for_floor|Your role may not see money, so it may not change a purchase cost estimate. Ask Owner, Admin, Manager, Coordinator or Accounts to change it.'
      using errcode = 'P0001';
  end if;

  return NEW;
end;
$$;

comment on function public.reject_floor_purchase_cost_write() is
  'O-71 (a), 0328: purchase cost estimates are not for floor roles. Trigger on '
  'purchase_requests. Applies to authenticated/anon only; a caller without money '
  'visibility may insert a cost only at 0 and may not change either cost.';

revoke all on function public.reject_floor_purchase_cost_write() from public, anon, authenticated;

drop trigger if exists trg_floor_purchase_cost_write_guard on public.purchase_requests;
create trigger trg_floor_purchase_cost_write_guard
  before insert or update on public.purchase_requests
  for each row execute function public.reject_floor_purchase_cost_write();

-- -----------------------------------------------------------------------------
-- 2. O-72: client_id_documents writes are limited to four roles
-- -----------------------------------------------------------------------------
drop policy if exists client_id_documents_insert on public.client_id_documents;
create policy client_id_documents_insert on public.client_id_documents
  for insert
  with check (
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  );

drop policy if exists client_id_documents_update on public.client_id_documents;
create policy client_id_documents_update on public.client_id_documents
  for update
  using (
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  )
  with check (
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  );

-- -----------------------------------------------------------------------------
-- Post-conditions
-- -----------------------------------------------------------------------------
do $$
declare
  v_policy text;
  v_expr   text;
begin
  if not exists (
    select 1 from pg_trigger g
    where g.tgrelid = 'public.purchase_requests'::regclass
      and g.tgname = 'trg_floor_purchase_cost_write_guard'
      and not g.tgisinternal
  ) then
    raise exception '0328 POST-CONDITION FAILED: no O-71 cost write guard on purchase_requests';
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'reject_floor_purchase_cost_write'
      and p.prosecdef
  ) then
    raise exception '0328 POST-CONDITION FAILED: reject_floor_purchase_cost_write is SECURITY DEFINER, which hides the caller from current_user';
  end if;

  foreach v_policy in array array['client_id_documents_insert', 'client_id_documents_update'] loop
    select coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' '
           || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
      into v_expr
    from pg_policy p
    where p.polrelid = 'public.client_id_documents'::regclass
      and p.polname = v_policy;

    if not found then
      raise exception '0328 POST-CONDITION FAILED: policy % is missing on client_id_documents', v_policy;
    end if;

    if v_expr not like '%Owner%' or v_expr not like '%Admin%'
       or v_expr not like '%Manager%' or v_expr not like '%Coordinator%'
       or v_expr like '%Warehouse%' or v_expr like '%Technician%'
       or v_expr like '%Accounts%' or v_expr like '%Driver%' or v_expr like '%Client%' then
      raise exception '0328 POST-CONDITION FAILED: policy % does not limit writes to Owner, Admin, Manager, Coordinator', v_policy;
    end if;
  end loop;
end $$;

commit;

-- REVERT BEGIN
-- begin;
-- drop trigger if exists trg_floor_purchase_cost_write_guard on public.purchase_requests;
-- drop function if exists public.reject_floor_purchase_cost_write();
-- drop policy if exists client_id_documents_insert on public.client_id_documents;
-- create policy client_id_documents_insert on public.client_id_documents
--   for insert
--   with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));
-- drop policy if exists client_id_documents_update on public.client_id_documents;
-- create policy client_id_documents_update on public.client_id_documents
--   for update
--   using (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'))
--   with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));
-- commit;
-- REVERT END

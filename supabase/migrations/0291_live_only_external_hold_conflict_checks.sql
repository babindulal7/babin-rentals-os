-- =============================================================================
-- 0291_live_only_external_hold_conflict_checks.sql — 13 Dec 2026
-- (Plan Stage 0 step 0.4: bring the live-only functions into the repo)
--
-- ## Why
--
-- Two trigger functions and their triggers exist on the LIVE project but in no
-- migration in this repo. They were added to live by hand during the Booqable
-- bridge (T9-02 period). Until they are in the repo, staging and any fresh
-- database lack them, and `db:plan` against live keeps showing them.
--
-- They block a double booking across the two systems, per serialised asset:
--   1. check_external_hold_asset_conflict(): an active Booqable hold
--      (external_holds) cannot take an asset already reserved by an OS booking
--      (inventory_reservations) for an overlapping period.
--   2. check_reservation_external_hold_conflict(): an OS reservation cannot take
--      an asset held by an active Booqable hold for an overlapping period.
-- Both raise SQLSTATE 23P01 (exclusion_violation).
--
-- 0261 already adds check_external_hold_against_reservations(); these two are
-- the asset-level pair that live also carries. Both stay, as on live.
--
-- ## Source
--
-- Function bodies and trigger definitions exported read-only from live on
-- 12 Dec 2026 (pg_get_functiondef / pg_get_triggerdef), with Babin's approval
-- of the read. Bodies are unchanged. The only additions are the REVOKE lines,
-- matching what 0278 already did on live for every trigger function.
--
-- ## Effect on live
--
-- None: every statement matches what live already has (create or replace,
-- drop trigger if exists, then the same trigger). Staging and fresh databases
-- gain both checks.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert:
--   drop trigger if exists trg_external_hold_asset_conflict on public.external_holds;
--   drop trigger if exists trg_reservation_external_hold_conflict on public.inventory_reservations;
--   drop function if exists public.check_external_hold_asset_conflict();
--   drop function if exists public.check_reservation_external_hold_conflict();
-- =============================================================================

begin;

create or replace function public.check_external_hold_asset_conflict()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_clash_order text;
begin
  if new.asset_id is null or new.status <> 'active' then
    return new;
  end if;

  select ir.booking_id::text into v_clash_order
  from public.inventory_reservations ir
  where ir.asset_id = new.asset_id
    and ir.period && new.period
  limit 1;

  if v_clash_order is not null then
    raise exception 'Asset % is already reserved in OS booking % during requested period',
      new.asset_id, v_clash_order
      using errcode = '23P01';
  end if;

  return new;
end;
$function$;

create or replace function public.check_reservation_external_hold_conflict()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_hold_order text;
begin
  if new.asset_id is null then
    return new;
  end if;

  select eh.booqable_order_number into v_hold_order
  from public.external_holds eh
  where eh.asset_id = new.asset_id
    and eh.status = 'active'
    and eh.period && new.period
  limit 1;

  if v_hold_order is not null then
    raise exception 'Asset % is already held by Booqable order #% during requested period',
      new.asset_id, v_hold_order
      using errcode = '23P01';
  end if;

  return new;
end;
$function$;

revoke execute on function public.check_external_hold_asset_conflict() from public, anon;
revoke execute on function public.check_reservation_external_hold_conflict() from public, anon;

comment on function public.check_external_hold_asset_conflict() is
  'Stage 0.4 (0291): live-only check brought into the repo. Refuses an active Booqable hold on a serialised asset that an OS reservation already holds for an overlapping period (23P01).';
comment on function public.check_reservation_external_hold_conflict() is
  'Stage 0.4 (0291): live-only check brought into the repo. Refuses an OS reservation on a serialised asset that an active Booqable hold already holds for an overlapping period (23P01).';

drop trigger if exists trg_external_hold_asset_conflict on public.external_holds;
create trigger trg_external_hold_asset_conflict
  before insert or update of asset_id, period, status on public.external_holds
  for each row execute function public.check_external_hold_asset_conflict();

drop trigger if exists trg_reservation_external_hold_conflict on public.inventory_reservations;
create trigger trg_reservation_external_hold_conflict
  before insert or update of asset_id, period on public.inventory_reservations
  for each row execute function public.check_reservation_external_hold_conflict();

commit;

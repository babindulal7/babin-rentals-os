-- =============================================================================
-- 0303_external_hold_conflict_ignores_released_reservations.sql — 16 Dec 2026
-- Fixes bug-review 2026-12-15 #25: released OS reservations still block
-- Booqable holds.
--
-- ## Why
--
-- check_external_hold_asset_conflict() (brought into the repo from live by
-- 0291) refuses an active Booqable hold on a serialised asset when ANY
-- inventory_reservations row for that asset overlaps, including a reservation
-- that was released (cancelled booking, returned early) or an expired smart
-- hold. A released reservation holds nothing (0045, 0188), so such a hold was
-- refused for no reason, and the sync batch it was in aborted.
--
-- The fix adds the same liveness test the other checks use:
-- released_at is null and hold_state in ('confirmed', 'active_hold') (0261's
-- check_external_hold_against_reservations, the capacity trigger and the
-- double-booking exclusion). The rest of the 0291 body is unchanged (latest
-- definition), and the trigger is left as 0291 created it.
--
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
--
-- Revert: re-run the 0291 definition of check_external_hold_asset_conflict.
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
    -- 0303 (#25): only a live OS reservation blocks, as in 0261's
    -- check_external_hold_against_reservations().
    and ir.released_at is null
    and ir.hold_state in ('confirmed', 'active_hold')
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

revoke execute on function public.check_external_hold_asset_conflict() from public, anon;

commit;

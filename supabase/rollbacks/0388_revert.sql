-- 0388_revert.sql
begin;

-- Restore reconcile_booqable_booking_financials without 0388 branch-denied patch if present
do $$
declare
  v_def text;
  v_marker text := $m$if v_role not in ('Owner', 'Admin') and not exists (
    select 1 from public.bookings b
     where b.id = p_booking_id
       and b.branch_id = public.auth_user_branch_id()
  ) then
    raise exception 'GATE:gate.bridge.branch_denied|You cannot reconcile a booking from another branch.'
      using errcode = '42501';
  end if;

  -- Original guard kept below for anchor stability
  if false then$m$;
begin
  v_def := pg_get_functiondef('public.reconcile_booqable_booking_financials(uuid,jsonb)'::regprocedure);
  if position('GATE:gate.bridge.branch_denied' in v_def) > 0 then
    execute replace(
      v_def,
      v_marker,
      $r$-- reverted 0388 branch check
  if false then$r$
    );
  end if;
end $$;

commit;

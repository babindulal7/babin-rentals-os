-- Rollback for 0376_o109_booqable_stale_feed_and_reconciliation_guards.sql

begin;

drop function if exists public.reconcile_booqable_booking_financials(uuid, jsonb);
drop function if exists public.booqable_feed_status(int);

-- Remove O-109 stale-feed guard from confirm_booking_atomic
do $$
declare
  v_def text;
  v_block text := $n$

  -- O-109 (R-05.5): Block confirmation when Booqable parallel-run hold feed is stale or errored
  if exists (
    select 1
      from public.sync_state ss
     where ss.entity = 'booqable_holds'
       and (
         (ss.last_error is not null and btrim(ss.last_error) <> '')
         or ss.last_full_sync_at is null
         or now() - ss.last_full_sync_at > interval '6 hours'
       )
  ) then
    raise exception 'GATE:gate.booqable.stale_feed|Booking confirmation blocked: Booqable hold feed is stale or errored (R-05.5). Refresh Booqable sync before confirming.'
      using errcode = 'P0001';
  end if;$n$;
begin
  v_def := pg_get_functiondef('public.confirm_booking_atomic(uuid,uuid,uuid,timestamptz,text)'::regprocedure);
  if position('GATE:gate.booqable.stale_feed' in v_def) > 0 then
    execute replace(v_def, v_block, '');
  end if;
end $$;

commit;

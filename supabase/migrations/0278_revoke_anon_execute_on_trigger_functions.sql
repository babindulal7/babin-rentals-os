-- 0278_revoke_anon_execute_on_trigger_functions.sql
--
-- Stage 0 (finish plan 12 Dec 2026), step 0.7. Supabase security advisor on production
-- (sxguwvgoserhdolewibb, read 12 Dec 2026 08:18 UTC) lists 55 SECURITY DEFINER functions that
-- `anon` can execute through /rest/v1/rpc. 11 are on scripts/allowed-anon-functions.mjs. The other
-- 44 are all trigger functions (enforce_*, guard_*, trg_*, check_*_conflict, validate_unit_reservability ...),
-- including the two production-only functions check_external_hold_asset_conflict and
-- check_reservation_external_hold_conflict.
--
-- PostgreSQL does not check EXECUTE when it fires a trigger, so revoking EXECUTE on a trigger
-- function from anon and PUBLIC changes no trigger behaviour. It only removes the RPC endpoint
-- that the advisor flags. The loop covers every trigger function in `public`, so functions that
-- exist only on production are covered too, and new trigger functions are caught by the
-- check:pglite trigger gate added with this migration.
--
-- `authenticated` and `service_role` keep their grants (the advisor's 238 authenticated warnings
-- are a separate review).
--
-- RULING: none needed; narrows access only (B-1).
-- Revert: grant execute on function <sig> to anon, public; for each function listed by the loop.
-- Do NOT apply to a live project without Babin's approval and a fresh backup (N-5). Staging first.

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from anon, public', r.sig);
  end loop;
end
$$;

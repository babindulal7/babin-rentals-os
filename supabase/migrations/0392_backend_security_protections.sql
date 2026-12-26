-- 0392_backend_security_protections.sql — 26 Dec 2026
-- Number PROPOSED by the integration owner decision (26 Dec 2026). Provisional until the hosted migration
-- histories are read and the allocation is confirmed. Depends on: 0209 (get_calendar_feed), 0330 (no earlier file
-- is changed).
--
-- Replaces the reconciled part of PR #689's 0330_backend_security_hardening.sql. It adds only protections that
-- main's chain does NOT already have, checked by replaying the chain (scripts/test-backend-protections-0392.mjs):
--   1. get_calendar_feed(text) is executable by authenticated on main's chain. The calendar-feed edge function calls it
--      with the service role only. The RPC is revoked from authenticated (anon already has no execute).
--   2. TRUNCATE on public tables is granted to nobody on main's chain, but the hosted production database has it on
--      tables (drift, read-only audit 24 Dec 2026). This revokes TRUNCATE from anon and authenticated on every public
--      table and from the default privileges, so future tables start closed.
--
-- Not included, on purpose (each was checked in PR #689 and rejected):
--   * payment_intents / calendar_feed_tokens direct DML: main's chain already denies it to anon and authenticated;
--     the PR's extra "from anon" is a no-op here, so it is not repeated.
--   * Edits to 0298, 0319, 0327 (applied history; not overwritten).
--   * Removal of 0330_os035 and 0331_manager_approvals (financial protections kept on main).
--   * Password minimum 12 without classes, and the query-string token re-introduced in rider-link and pay-init
--     (both weaker than main; main keeps 8 with four classes and the body-only token).
--
-- FORWARD-ONLY. Privilege changes only. No data is written or moved. NOT applied to any hosted project (N-5).
-- Revert: supabase/rollbacks/0392_revert.sql

begin;

revoke truncate on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;

revoke execute on function public.get_calendar_feed(text) from anon, authenticated;

do $$
declare
  v_bad text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into v_bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and (has_table_privilege('authenticated', c.oid, 'TRUNCATE')
         or has_table_privilege('anon', c.oid, 'TRUNCATE'));
  if v_bad is not null then
    raise exception '0392 POST-CONDITION FAILED: TRUNCATE still granted on %', v_bad;
  end if;

  if has_function_privilege('authenticated', 'public.get_calendar_feed(text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_calendar_feed(text)', 'EXECUTE') then
    raise exception '0392 POST-CONDITION FAILED: get_calendar_feed is executable by a browser role';
  end if;
end $$;

commit;

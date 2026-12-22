-- =============================================================================
-- 0330_backend_security_hardening.sql — 20 Dec 2026
-- Backend security patch: plan fix 1 (TRUNCATE and direct DML) only.
--
-- RULING 2026-12-22: R-1222.4 (see RULINGS-2026-12-22.md): the migration is 0330. Main took 0328 for the floor guards and PR #690 holds 0329.
-- NUMBER. The security patch was first written as 0325. On the PR 669 consolidation line
-- 0325 is the collateral row-scope migration and 0326 and 0327 are taken, so this file is
-- 0330, the next free number after main's 0328 and PR #690's 0329 (docs/plans/MIGRATION_LEDGER.md). Nothing else changes.
--
-- FORWARD-ONLY. Privilege changes only. No data is written or moved. Nothing here is applied
-- to a live project: Babin applies it after a backup and a staging rehearsal (N-5).
-- Every change is reversible with one statement (B-6).
--
-- WHAT IS NOT IN THIS FILE, AND WHY
--   collateral_documents (plan fix 2). Not implemented here. The remote branch
--   origin/security/0322-collateral-row-scope (commit 7e0d29d95, SEC-0322) already
--   implements it, complete, under Babin's 2026-12-19 ruling: floor reads no rows,
--   and floor receive and return go through two id-only RPCs. A second collateral
--   policy here would conflict with that ruling. That branch is not merged into
--   this one. Its migration is numbered 0322 and will need renumbering.
--   credit_notes (plan fix 1, part). Not revoked. 0117's direct INSERT policy for
--   finance and admin is the only way a credit note exists before a paid invoice
--   is voided (gate.invoice.void_paid, 0117:148). No RPC issues one on its own,
--   and lifecycle test L16 relies on the path. Open decision O-80.
--
-- 1. TRUNCATE. TRUNCATE is outside row-level security. Migration 0093 set ALTER
--    DEFAULT PRIVILEGES to grant ALL on tables to authenticated, and 0095 revoked
--    those defaults from anon only, so every table created after 0093 still gives
--    authenticated TRUNCATE. PGlite measured 42 such tables. No code in src/,
--    supabase/functions/ or supabase/migrations/ issues TRUNCATE. service_role
--    keeps it (migrations, seeds, operations).
--    RULING 2026-12-20 (R-1220.6): TRUNCATE is revoked from anon and authenticated.
--
-- 2. Direct DML on payment_intents and calendar_feed_tokens (R-1220.7). The app only
--    reads them (src/booking/account/accountApi.ts, src/lib/queries/reconciliation.ts,
--    src/actions/delivery/calendarFeed.ts). Every writer is a SECURITY DEFINER RPC
--    owned by postgres, which these revokes do not touch.
--
-- POST-CONDITIONS. The DO block at the end fails the migration if any of the above
-- is not true after it runs.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. TRUNCATE is revoked from anon and authenticated, on every existing table
--    and on the default privileges for future tables.
-- -----------------------------------------------------------------------------
revoke truncate on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate on tables from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Direct DML on the RPC-only tables. Reads stay granted where they already are.
-- -----------------------------------------------------------------------------
revoke insert, update, delete, truncate on public.payment_intents from anon, authenticated;
revoke insert, update, delete, truncate on public.calendar_feed_tokens from anon, authenticated;

-- The calendar feed RPC is called by the calendar-feed function with the service role only
-- (supabase/functions/calendar-feed reads SUPABASE_SERVICE_ROLE_KEY), so authenticated has no need of it.
revoke execute on function public.get_calendar_feed(text) from authenticated;

-- -----------------------------------------------------------------------------
-- POST-CONDITIONS. Any failure aborts the whole migration.
-- -----------------------------------------------------------------------------
do $$
declare
  v_bad text;
begin
  -- 1. No public table lets authenticated or anon TRUNCATE.
  select string_agg(c.relname, ', ' order by c.relname) into v_bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and (has_table_privilege('authenticated', c.oid, 'TRUNCATE')
         or has_table_privilege('anon', c.oid, 'TRUNCATE'));
  if v_bad is not null then
    raise exception '0330 POST-CONDITION FAILED: TRUNCATE still granted on %', v_bad;
  end if;

  -- 2. The RPC-only tables take no direct DML from authenticated or anon.
  select string_agg(t || ':' || p, ', ') into v_bad
  from (values ('payment_intents'), ('calendar_feed_tokens')) as tbl(t)
  cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) as priv(p)
  where has_table_privilege('authenticated', 'public.' || t, p)
     or has_table_privilege('anon', 'public.' || t, p);
  if v_bad is not null then
    raise exception '0330 POST-CONDITION FAILED: direct DML still granted on %', v_bad;
  end if;

  -- 4. The calendar feed RPC is not executable by authenticated.
  if has_function_privilege('authenticated', 'public.get_calendar_feed(text)', 'EXECUTE') then
    raise exception '0330 POST-CONDITION FAILED: get_calendar_feed is still executable by authenticated';
  end if;

  -- 3. The app's direct opening-balance write path is kept (src/lib/queries/openingBalances.ts).
  if not has_table_privilege('authenticated', 'public.opening_balances', 'INSERT') then
    raise exception '0330 POST-CONDITION FAILED: opening_balances INSERT for authenticated was removed; the app writes it directly';
  end if;
end
$$;

commit;

-- =============================================================================
-- Recovery for 0315_create_booking_included_parts_unpriced.sql (RC22, non-destructive)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts and the PG17 rehearsal recorded in PROGRESS.
--
-- This replaces the earlier 0315 revert. That revert restored create_booking(jsonb) to the 0243 body.
-- That removes the included-part pricing rule, and because 0316 redefines the same function, it also
-- removes 0316's member-scope logic. The booking RPC then stops pricing included parts. The revert is retired.
--
-- What it does. It changes NO object and NO row. It verifies, and raises if any check fails:
--   1. create_booking(jsonb) exists and its body still carries the 0315 rule (marker below);
--   2. create_booking(jsonb) is executable by authenticated and not by anon or public.
-- Repeatable: yes. Data loss: none. Application impact: none while the checks pass.
--
-- A defect in the rule is fixed by a forward corrective migration: CREATE OR REPLACE of
-- create_booking(jsonb) in a new numbered migration that keeps 0316's member-scope logic.
-- =============================================================================

begin;

do $$
declare
  v_def text;
begin
  if to_regprocedure('public.create_booking(jsonb)') is null then
    raise exception '0315 recovery: public.create_booking(jsonb) does not exist';
  end if;
  v_def := pg_get_functiondef(to_regprocedure('public.create_booking(jsonb)'));
  if position('0315 (bug-review #5)' in v_def) = 0 then
    raise exception '0315 recovery: the included-part pricing rule is absent from create_booking(jsonb)';
  end if;
  if has_function_privilege('anon', 'public.create_booking(jsonb)', 'execute') then
    raise exception '0315 recovery: create_booking(jsonb) is executable by anon';
  end if;
  if exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.oid = to_regprocedure('public.create_booking(jsonb)') and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception '0315 recovery: create_booking(jsonb) is executable by public';
  end if;
  if not has_function_privilege('authenticated', 'public.create_booking(jsonb)', 'execute') then
    raise exception '0315 recovery: create_booking(jsonb) is not executable by authenticated';
  end if;
end $$;

commit;

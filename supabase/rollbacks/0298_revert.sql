-- =============================================================================
-- Recovery for 0298_payment_security_rpc_hardening.sql (RC22, non-destructive)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts.
--
-- This replaces the earlier 0298 revert. That revert restored the 0258 and 0259 payment function
-- bodies, which removes the server-side payment-hold check and the caller-ownership check, and it
-- dropped payment_creation_allowed(). Removing a payment control is not a recovery, so the revert is retired.
--
-- What it does. It changes NO object and NO row. It:
--   1. verifies payment_creation_allowed(), create_payment_intent and create_booking_payment_link exist;
--   2. verifies that none of anon, authenticated or public can execute those functions, and that
--      payment_creation_allowed() is not executable by anon;
--   3. raises if a check fails.
-- The paymentHoldEnabled row is not touched. Repeatable: yes. Data loss: none.
--
-- Turning payments on or off is an owner setting (paymentHoldEnabled via set_setting), not a rollback.
-- =============================================================================

begin;

do $$
declare
  v_missing text := '';
begin
  if to_regprocedure('public.payment_creation_allowed()') is null then
    v_missing := v_missing || ' function payment_creation_allowed';
  end if;
  if to_regprocedure('public.create_payment_intent(jsonb)') is null
     and to_regproc('public.create_payment_intent') is null then
    v_missing := v_missing || ' function create_payment_intent';
  end if;
  if to_regproc('public.create_booking_payment_link') is null then
    v_missing := v_missing || ' function create_booking_payment_link';
  end if;
  if exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
     where p.proname in ('create_payment_intent', 'create_booking_payment_link')
       and p.pronamespace = 'public'::regnamespace
       and a.grantee in (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
       and a.privilege_type = 'EXECUTE'
  ) then
    v_missing := v_missing || ' a payment function is executable by public, anon or authenticated';
  end if;
  if to_regprocedure('public.payment_creation_allowed()') is not null then
    if has_function_privilege('anon', 'public.payment_creation_allowed()', 'execute') then
      v_missing := v_missing || ' payment_creation_allowed executable by anon';
    end if;
  end if;
  if v_missing <> '' then
    raise exception '0298 recovery failed closed; missing or unsafe:%', v_missing;
  end if;
end $$;

commit;

-- 0202_driver_guard_client_views
--
-- RULING 2026-11-01: a Driver reads no client directory row (PERMISSIONS D4 "no
-- directory access"; Driver role row "Nothing else"). Restores what 0170 did.
--
-- WHAT WENT WRONG
-- ---------------
-- 0170 closed the definer masking views to the Driver by wrapping every view that
-- existed at that moment in `where auth_user_role() <> 'Driver'`. That was a
-- one-time loop, so a view REPLACED later loses the wrapper. 0188_staff_renting_gear
-- did exactly that to `clients_v` and `client_directory_v` (it re-emitted both with
-- the plain `where auth_is_staff()` predicate, which is true for a Driver). Since
-- then any Driver session could read every client row — name, phone, email,
-- government ID number, PAN/VAT — through those two views, although the base
-- `clients` table (0170, SEC-05) correctly returns them nothing.
-- `scripts/check-astra-phase0.mjs` (SEC-05) caught it: 40 rows seen, 0 expected.
--
-- WHAT THIS DOES
-- --------------
-- Re-applies the 0170 wrapper to those two views only, taking the deparse of the
-- live definition so no column is retyped (the 0048 rule: a replacement that drops
-- or retypes a column is rejected by Postgres). It is idempotent: a view that
-- already carries the guard is left alone, so a re-run cannot nest wrappers.
-- Grants are untouched. Nothing is dropped, no data changes, no role is widened.
--
-- NOT DONE HERE (needs a decision, see RULINGS-2026-11-01.md row V2): five other
-- views created after 0170 still use bare `auth_is_staff()` and hold no rows in
-- the seed, so the check cannot show a leak: crew_assignments_v, crew_bookings_v,
-- damage_findings_v, maintenance_records_v, shift_handovers_v.
--
-- REVERT: re-create the two views from 0188 section 4 / 5 (drop the wrapper).
-- Not applied to any live project; Babin applies after the backup step (N-5).

do $guard$
declare
  v text;
  definition text;
begin
  foreach v in array array['clients_v', 'client_directory_v'] loop
    select regexp_replace(pg_get_viewdef(format('public.%I', v)::regclass, true), ';[[:space:]]*$', '')
      into definition;

    if definition !~ 'auth_user_role\(\) <> ''Driver''' then
      execute format(
        'create or replace view public.%I as select scoped.* from (%s) scoped where public.auth_user_role() <> ''Driver''',
        v, definition);
    end if;
  end loop;
end
$guard$;

-- Post-condition, so a future re-emit that forgets the guard fails at apply time
-- rather than in a Driver's session.
do $assert$
declare
  v text;
begin
  foreach v in array array['clients_v', 'client_directory_v'] loop
    if pg_get_viewdef(format('public.%I', v)::regclass, true) !~ 'auth_user_role\(\) <> ''Driver''' then
      raise exception '0202: % lost its Driver guard', v;
    end if;
  end loop;
end
$assert$;

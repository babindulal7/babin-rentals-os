-- 0203_driver_guard_remaining_views
--
-- RULING 2026-11-01 (V2, Babin: "No, block Driver"): a Driver reads no row of the crew,
-- damage, maintenance or shift-handover views. PERMISSIONS Driver role row: "Own assigned
-- trips ... Nothing else"; 0170: no definer view may reopen the Driver.
--
-- WHY THESE FIVE
-- --------------
-- 0170 wrapped every view that existed at that moment in `where auth_user_role() <> 'Driver'`.
-- It was a one-time loop, so a view created or replaced afterwards had no wrapper. 0202 restored
-- it for `clients_v` and `client_directory_v`. These five were created after 0170 with a bare
-- `where auth_is_staff()`, which is true for a Driver:
--
--   crew_assignments_v   crew_bookings_v   damage_findings_v
--   maintenance_records_v   shift_handovers_v
--
-- They hold no rows in the seed, so `check:security` could not show the leak; with real data a
-- Driver would read them. `shift_handovers_v` carries the shift cash-count figures, so it was the
-- one that mattered most.
--
-- WHAT THIS DOES
-- --------------
-- Same re-wrap as 0170 and 0202, from the deparse of the live definition so no column is retyped,
-- idempotent (a view that already carries the guard is skipped), with a post-condition. Grants are
-- untouched; nothing is dropped; no role is widened. Writing a shift handover at logout is a
-- separate RPC (`create_shift_handover`) and is not changed: a Driver still hands over, and just
-- does not read other people's handovers back. `rbac.canReadShiftHandovers` is narrowed to match
-- (UI must not be more permissive than the database, P3).
--
-- REVERT: re-create each view without the wrapper. Not applied to any live project (N-5).

do $guard$
declare
  v text;
  definition text;
begin
  foreach v in array array[
    'crew_assignments_v', 'crew_bookings_v', 'damage_findings_v',
    'maintenance_records_v', 'shift_handovers_v'
  ] loop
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

do $assert$
declare
  v text;
begin
  foreach v in array array[
    'crew_assignments_v', 'crew_bookings_v', 'damage_findings_v',
    'maintenance_records_v', 'shift_handovers_v'
  ] loop
    if pg_get_viewdef(format('public.%I', v)::regclass, true) !~ 'auth_user_role\(\) <> ''Driver''' then
      raise exception '0203: % lost its Driver guard', v;
    end if;
  end loop;
end
$assert$;

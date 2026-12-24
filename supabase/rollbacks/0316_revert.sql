-- =============================================================================
-- Recovery for 0316_membership_discount_follows_current_gear.sql (RC22, non-destructive)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks0315to0319.test.ts and the PG17 rehearsal recorded in PROGRESS.
--
-- This replaces the earlier 0316 revert. That revert dropped booking_discounts.member_item_percent and
-- member_bundle_percent, which are the only record of the plan item and bundle percentages, and it
-- dropped the scope constraint, three functions and four triggers. The app's invoice preview and
-- booking creation read and write those columns, so the old revert destroyed data and broke both paths.
-- It is retired.
--
-- What it does. It changes NO object's definition and NO row. It:
--   1. checks that every 0316 object exists, and raises before touching anything if one is missing;
--   2. re-enables any 0316 trigger that is disabled (it never disables one);
--   3. checks the result: booking_discount_percent_of and booking_estimate_total are not executable by
--      anon or authenticated, and the scope columns are still there.
-- Repeatable: yes. Data loss: none.
--
-- A defect in the discount logic is fixed by a forward corrective migration (CREATE OR REPLACE in a
-- new numbered migration), not by dropping the scope columns.
-- =============================================================================

begin;

do $$
declare
  v_missing text := '';
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'booking_discounts' and column_name = 'member_item_percent') then
    v_missing := v_missing || ' column booking_discounts.member_item_percent';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public'
                  and table_name = 'booking_discounts' and column_name = 'member_bundle_percent') then
    v_missing := v_missing || ' column booking_discounts.member_bundle_percent';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'booking_discounts_member_scope') then
    v_missing := v_missing || ' constraint booking_discounts_member_scope';
  end if;
  if (select count(*) from pg_trigger t
       where not t.tgisinternal
         and t.tgname in ('trg_invoice_lines_member_discount_ins', 'trg_invoice_lines_member_discount_upd',
                          'trg_invoice_lines_member_discount_del', 'trg_booking_discounts_scope_follows_edit')) <> 4 then
    v_missing := v_missing || ' one or more 0316 triggers';
  end if;
  if to_regprocedure('public.booking_discount_percent_of(uuid,numeric)') is null then
    v_missing := v_missing || ' function booking_discount_percent_of';
  end if;
  if to_regprocedure('public.sync_invoice_member_discount()') is null then
    v_missing := v_missing || ' function sync_invoice_member_discount';
  end if;
  if to_regprocedure('public.booking_discounts_scope_follows_edit()') is null then
    v_missing := v_missing || ' function booking_discounts_scope_follows_edit';
  end if;
  if v_missing <> '' then
    raise exception '0316 recovery failed closed; missing:%', v_missing;
  end if;
end $$;

-- Re-enable a trigger only if it has been switched off. Enabling is the safe direction.
alter table public.invoice_lines enable trigger trg_invoice_lines_member_discount_ins;
alter table public.invoice_lines enable trigger trg_invoice_lines_member_discount_upd;
alter table public.invoice_lines enable trigger trg_invoice_lines_member_discount_del;
alter table public.booking_discounts enable trigger trg_booking_discounts_scope_follows_edit;

do $$
declare
  v_unsafe text := '';
begin
  if (select count(*) from pg_trigger t
       where not t.tgisinternal and t.tgenabled <> 'D'
         and t.tgname in ('trg_invoice_lines_member_discount_ins', 'trg_invoice_lines_member_discount_upd',
                          'trg_invoice_lines_member_discount_del', 'trg_booking_discounts_scope_follows_edit')) <> 4 then
    v_unsafe := v_unsafe || ' a 0316 trigger is still disabled';
  end if;
  if has_function_privilege('anon', 'public.booking_discount_percent_of(uuid,numeric)', 'execute')
     or has_function_privilege('authenticated', 'public.booking_discount_percent_of(uuid,numeric)', 'execute') then
    v_unsafe := v_unsafe || ' booking_discount_percent_of executable by anon or authenticated';
  end if;
  if has_function_privilege('anon', 'public.booking_estimate_total(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.booking_estimate_total(uuid)', 'execute') then
    v_unsafe := v_unsafe || ' booking_estimate_total executable by anon or authenticated';
  end if;
  if v_unsafe <> '' then
    raise exception '0316 recovery failed closed; unsafe after repair:%', v_unsafe;
  end if;
end $$;

commit;

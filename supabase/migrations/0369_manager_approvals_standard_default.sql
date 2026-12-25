begin;

-- =============================================================================
-- 0331_manager_approvals_standard_default.sql - 23 Dec 2026
-- RULING 2026-12-23 (Babin, "flip the default"): Manager-level approvals use the standard ladder by
-- default. A Manager decides below the threshold, the Owner at or above it. Owner-only stays a choice
-- in Settings (managerApprovalsToOwner = 'true').
--
-- Supersedes the default that 0266 set (R-22.8 / O-33, 22 Nov 2026). Record: RULINGS-2026-12-23-manager-approvals.md.
-- WRITTEN, NOT APPLIED (N-5). Revert: supabase/rollbacks/0331_revert.sql.
--
-- Two changes and nothing else:
--   1. A missing row means standard, and an invalid stored value fails closed to owner-only. 0266 said on. Damage, late-fee waiver and every other reader of
--      auth_manager_approvals_to_owner() follows the new default.
--   2. The untouched 0266 seed (inserted with no updated_by, so no Owner ever saved it) moves to 'false'.
--      A value an Owner has saved stays exactly as saved.
-- =============================================================================

create or replace function public.auth_manager_approvals_to_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select s.value is distinct from 'false'::jsonb
      from settings s
      where s.key = 'managerApprovalsToOwner'
        and s.scope = 'org'
        and s.location_id is null
      limit 1
    ),
    false
  );
$$;

update public.settings
   set value = 'false'::jsonb,
       updated_at = now()
 where key = 'managerApprovalsToOwner'
   and scope = 'org'
   and location_id is null
   and updated_by is null
   and value = 'true'::jsonb;

commit;

-- REVERT BEGIN
-- begin;
-- create or replace function public.auth_manager_approvals_to_owner()
-- returns boolean
-- language sql
-- stable
-- security definer
-- set search_path = public
-- as $$
--   select coalesce(
--     (
--       select s.value = 'true'::jsonb
--       from settings s
--       where s.key = 'managerApprovalsToOwner'
--         and s.scope = 'org'
--         and s.location_id is null
--       limit 1
--     ),
--     true
--   );
-- $$;
-- update public.settings
--    set value = 'true'::jsonb,
--        updated_at = now()
--  where key = 'managerApprovalsToOwner'
--    and scope = 'org'
--    and location_id is null
--    and updated_by is null
--    and value = 'false'::jsonb;
-- commit;
-- REVERT END

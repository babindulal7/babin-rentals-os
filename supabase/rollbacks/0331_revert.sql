begin;

-- Revert for 0331_manager_approvals_standard_default.sql (RULING 2026-12-23).
-- Restores the 0266 body: a missing row means on, and the untouched seed goes back to 'true'.
-- A value an Owner saved is not changed by either direction.

create or replace function public.auth_manager_approvals_to_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select s.value = 'true'::jsonb
      from settings s
      where s.key = 'managerApprovalsToOwner'
        and s.scope = 'org'
        and s.location_id is null
      limit 1
    ),
    true
  );
$$;

update public.settings
   set value = 'true'::jsonb,
       updated_at = now()
 where key = 'managerApprovalsToOwner'
   and scope = 'org'
   and location_id is null
   and updated_by is null
   and value = 'false'::jsonb;

commit;

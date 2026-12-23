-- Revert for 0369_manager_approvals_standard_default.sql (RULING 2026-12-23).
-- Restores the 0266 default (owner-only when no settings row exists) and moves the
-- untouched seed back to 'true'. It changes only the routing function and that one
-- seed row. It grants no privileges. Run only if the standard default must be withdrawn,
-- and record the decision in RULINGS before doing so.
begin;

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

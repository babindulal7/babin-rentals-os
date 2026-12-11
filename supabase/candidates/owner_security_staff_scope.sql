-- SEC-03 candidate only: apply in a fresh disposable schema with coordinated UI changes.
-- Not an active migration. Existing admin mutation RPCs and masks remain unchanged.
begin;
create view public.operational_staff_v with (security_barrier = true) as
select u.id, u.full_name, u.primary_role, u.is_active
from public.users u
where auth.uid() is not null and public.auth_is_staff()
  and u.is_active and u.deactivated_at is null and u.primary_role <> 'Client'
  and (public.auth_user_role() in ('Owner','Admin') or u.branch_id = public.auth_user_branch_id());
revoke all on public.operational_staff_v from public, anon, authenticated;
grant select on public.operational_staff_v to authenticated;
-- Preserve the existing full-view definition and masks; narrow its row predicate only.
do $scope$
declare definition text;
begin
  definition := regexp_replace(pg_get_viewdef('public.staff_directory_v'::regclass, true), ';\\s*$', '');
  if definition is null or length(definition) = 0 then raise exception 'staff directory view definition unavailable'; end if;
  execute 'create or replace view public.staff_directory_v as select scoped.* from (' || definition || ') scoped where auth.uid() is not null and (public.auth_user_role() in (''Owner'',''Admin'') or (public.auth_user_role() = ''Manager'' and scoped.branch_id = public.auth_user_branch_id()))';
end
$scope$;
revoke all on public.staff_directory_v from public, anon;
commit;

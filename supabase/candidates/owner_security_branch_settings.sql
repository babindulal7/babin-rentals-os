-- SEC-01/02 partial backend candidate. Disposable testing only; not an active migration.
-- All existing permissive policies remain; restrictive policies AND their decisions.
begin;
create view public.operational_branches_v with (security_barrier = true) as
select b.id,b.branch_code,b.name,b.is_active
from public.branches b
where auth.uid() is not null and public.auth_is_staff()
  and b.is_active and (public.auth_user_role() <> 'Warehouse' or b.id = public.auth_user_branch_id());
revoke all on public.operational_branches_v from public,anon,authenticated;
grant select on public.operational_branches_v to authenticated;
create policy sec01_warehouse_branch_directory_denial on public.branches as restrictive for select to authenticated
using (public.auth_user_role() <> 'Warehouse');
-- Do not hide operational security switches, rental timing or invoice company fields:
-- these have live consumers. Narrow the owner digest contact to the existing money boundary.
create policy sec02_owner_digest_contact on public.settings as restrictive for select to authenticated
using (key <> 'ownerWhatsappNumber' or (public.auth_is_staff() and public.auth_can_view_money()));
commit;

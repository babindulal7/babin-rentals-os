begin;

-- Revert for 0331_rc19_client_write_and_identity_privacy.sql. 0331 does not drop online_profiles_self (the
-- 2026 migration alters it by name), so the revert restores the write privileges, the Coordinator
-- base-table read, the 0182 client branches on client_collectors insert and update, and the default
-- grants on the three identity tables.

grant insert, update, delete, truncate on public.online_profiles to authenticated;

drop policy if exists online_profiles_staff_select on public.online_profiles;
create policy online_profiles_staff_select on public.online_profiles
  for select to authenticated
  using (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

drop policy if exists client_collectors_insert on public.client_collectors;
create policy client_collectors_insert on public.client_collectors
  for insert
  with check (
    (public.auth_is_staff() and public.auth_user_role() <> 'Driver')
    or (public.auth_user_role() = 'Client' and client_collectors.client_id = public.auth_client_id())
  );

drop policy if exists client_collectors_update on public.client_collectors;
create policy client_collectors_update on public.client_collectors
  for update
  using (
    (public.auth_is_staff() and public.auth_user_role() <> 'Driver')
    or (public.auth_user_role() = 'Client' and client_collectors.client_id = public.auth_client_id())
  )
  with check (
    (public.auth_is_staff() and public.auth_user_role() <> 'Driver')
    or (public.auth_user_role() = 'Client' and client_collectors.client_id = public.auth_client_id())
  );

grant delete, truncate on public.client_collectors to authenticated;
grant delete, truncate on public.client_id_documents to authenticated;

commit;

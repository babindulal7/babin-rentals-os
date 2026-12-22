begin;

-- Revert for 0336_staff_profiles.sql. Restores the 0120 direct write path on users and removes the
-- profile write RPC and view. The staff_profiles table and its rows are kept: nothing is deleted.
drop function if exists public.set_staff_profile(uuid, uuid, text, text, text, text, uuid, text, uuid, smallint[], jsonb);
drop view if exists public.staff_profile_v;

drop policy if exists users_update_admin on users;
create policy users_update_admin on users
  for update
  using (auth_user_role() in ('Owner', 'Admin'))
  with check (auth_user_role() in ('Owner', 'Admin'));

drop policy if exists users_insert_admin on users;
create policy users_insert_admin on users
  for insert
  with check (auth_user_role() in ('Owner', 'Admin'));

grant insert, update on users to authenticated;

commit;

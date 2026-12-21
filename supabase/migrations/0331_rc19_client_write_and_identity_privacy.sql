begin;

-- =============================================================================
-- 0331_rc19_client_write_and_identity_privacy.sql
-- RC-19.2 (client portal write restrictions) and RC-19.3 (identity privacy), 22 Dec 2026.
-- Written and tested locally under PGlite (scripts/rc19-security-negatives.mjs).
-- N-5: not applied to any connected database. Revert: supabase/rollbacks/0331_revert.sql.
--
-- RC-19.2
--   online_profiles: a client reads its own row. Profile writes go only through the security-definer
--   RPC online_profile_save (0257), which does not depend on these grants. Direct INSERT, UPDATE,
--   DELETE and TRUNCATE are revoked from authenticated, so no account removes or rewrites a profile
--   directly (Law 3: nothing is deleted).
--   client_collectors: the client branches of insert and update are removed. A client still reads its
--   own collectors (client_collectors_select, unchanged). Staff writes follow the application's
--   approved set for collector management (canManageClientCollectors in src/lib/rbac.ts: Owner,
--   Admin, Manager, Coordinator, Warehouse, Technician). Accounts and Driver cannot write collectors.
--   DELETE and TRUNCATE are revoked.
--   client_id_documents: DELETE and TRUNCATE are revoked. Writes stay with the O-72 roles set by 0328.
--
-- RC-19.3
--   online_profiles_staff_select: Coordinator loses the base-table read. Coordinator reads profiles
--   through online_profiles_v only, which masks id_doc_number for Coordinator (0295). Owner, Admin and
--   Manager keep the base-table read they already had.
-- =============================================================================

-- RC-19.2: online_profiles. The write privileges are the enforcement: a client keeps the own-row policy
-- online_profiles_self (0257, re-altered by 20261124223115, which names it, so the policy is not dropped
-- here), but holds no INSERT, UPDATE, DELETE or TRUNCATE privilege. Reads of the own row still work.
revoke insert, update, delete, truncate on public.online_profiles from authenticated;

-- RC-19.3: online_profiles base table, staff read without Coordinator.
drop policy if exists online_profiles_staff_select on public.online_profiles;
create policy online_profiles_staff_select on public.online_profiles
  for select to authenticated
  using (public.auth_user_role() in ('Owner', 'Admin', 'Manager'));

-- RC-19.2: client_collectors. Client branches removed; staff writes follow canManageClientCollectors.
drop policy if exists client_collectors_insert on public.client_collectors;
create policy client_collectors_insert on public.client_collectors
  for insert to authenticated
  with check (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'));

drop policy if exists client_collectors_update on public.client_collectors;
create policy client_collectors_update on public.client_collectors
  for update to authenticated
  using (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'))
  with check (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'));

revoke delete, truncate on public.client_collectors from authenticated;
revoke delete, truncate on public.client_id_documents from authenticated;

-- Post-conditions: the migration fails rather than leave a privilege that this header says is gone.
do $$
begin
  if has_table_privilege('authenticated', 'public.online_profiles', 'INSERT')
     or has_table_privilege('authenticated', 'public.online_profiles', 'UPDATE')
     or has_table_privilege('authenticated', 'public.online_profiles', 'DELETE')
     or has_table_privilege('authenticated', 'public.online_profiles', 'TRUNCATE') then
    raise exception '0331: authenticated still holds a write privilege on online_profiles';
  end if;
  if has_table_privilege('authenticated', 'public.client_collectors', 'DELETE')
     or has_table_privilege('authenticated', 'public.client_id_documents', 'DELETE') then
    raise exception '0331: authenticated still holds DELETE on a client identity table';
  end if;
end $$;

commit;

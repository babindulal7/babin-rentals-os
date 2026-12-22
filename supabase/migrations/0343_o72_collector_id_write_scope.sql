-- 0343 — collector ID-number writes (RC-18, 23 Dec 2026). Enforces an existing owner answer; adds no new role.
--   O-72 (owner answer, 20 Dec 2026): ID documents are recorded by the booking desk and Manager and above
--   (Owner, Admin, Manager, Coordinator). 0331 keeps Warehouse and Technician able to write client_collectors
--   rows, and it does not check the ID number. A collector row that carries an ID number therefore needs
--   one of those four roles. Warehouse and Technician may still write collectors without an ID number.
-- Revert: restore the 0331 policies (client_collectors_insert and client_collectors_update).

drop policy if exists client_collectors_insert on public.client_collectors;
create policy client_collectors_insert on public.client_collectors
  for insert to authenticated
  with check (
    public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician')
    and (
      client_collectors.id_number is null
      or public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
    )
  );

drop policy if exists client_collectors_update on public.client_collectors;
create policy client_collectors_update on public.client_collectors
  for update to authenticated
  using (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician'))
  with check (
    public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician')
    and (
      client_collectors.id_number is null
      or public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
    )
  );

-- 0377 — collector ID-number writes (RC-18 local proposal; NUMBER NOT ALLOCATED, pending the owner's release-line decision).
--   O-72 (owner answer, 20 Dec 2026): ID documents are recorded by the booking desk and Manager and above
--   (Owner, Admin, Manager, Coordinator). 0331 lets Warehouse and Technician write client_collectors rows
--   that carry an ID number. A collector row with an ID number therefore needs one of the four roles.
--   Warehouse and Technician may still write collectors without an ID number.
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

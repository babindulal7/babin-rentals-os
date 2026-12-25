-- 0379 — collector ID-number writes (O-72). NUMBER RESERVED for O-72 by the coordinator (MIG-15), conditional on C1–C6.
--   O-72 (owner answer, 20 Dec 2026): ID documents are recorded by the booking desk and Manager and above
--   (Owner, Admin, Manager, Coordinator). Warehouse and Technician may write collectors without an ID number.
--
-- Prerequisites (C4): 0325 and 0331 must be applied BEFORE this file on every environment where they are not applied.
--   If 0331 ran after this file, its policies would replace the ones below. The BEFORE INSERT trigger (section 4)
--   and the BEFORE UPDATE trigger (section 3) survive a policy replacement, but the ordering is still required.
--   Behaviour kept (B-1, stricter wins): Warehouse and Technician cannot edit ANY collector row that holds an ID
--   number, including non-ID fields, because the update with-check requires a null id_number for them. Owner decision pending.
-- Carries one copy only (C3): 0332_client_collectors_write_scope and 0343_o72_collector_id_write_scope are retired.
-- Not applied to any hosted database (C6).
--
-- Revert: restore the 0331 policies (client_collectors_insert and client_collectors_update), then drop
--   trigger client_collectors_id_number_guard and function public.client_collectors_id_number_guard().

-- 1. Insert policy: ID numbers only for the booking desk and Manager and above.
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

-- 2. Update policy: the same row check as before. RLS cannot compare old and new values, so section 3 closes
--    the gap where an unauthorised role clears an existing ID number (C2).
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

-- 3. C2: any change to an existing id_number (set, change or clear) needs the booking desk or Manager and above.
--    Non-ID edits by Warehouse and Technician are unaffected.
create or replace function public.client_collectors_id_number_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if new.id_number is distinct from old.id_number
     and coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'Only the booking desk and Manager and above may change or clear an ID number.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists client_collectors_id_number_guard on public.client_collectors;
create trigger client_collectors_id_number_guard
  before update on public.client_collectors
  for each row execute function public.client_collectors_id_number_guard();

-- 4. C2/C4 insert path: a row that carries an ID number needs the booking desk or Manager and above, whichever
--    policy is in force. This trigger is independent of the insert policy, so it survives a 0331 replacement.
create or replace function public.client_collectors_id_number_insert_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if new.id_number is not null
     and coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'Only the booking desk and Manager and above may record an ID number.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists client_collectors_id_number_insert_guard on public.client_collectors;
create trigger client_collectors_id_number_insert_guard
  before insert on public.client_collectors
  for each row execute function public.client_collectors_id_number_insert_guard();

REVOKE ALL ON FUNCTION public.client_collectors_id_number_guard() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.client_collectors_id_number_insert_guard() FROM PUBLIC, anon;

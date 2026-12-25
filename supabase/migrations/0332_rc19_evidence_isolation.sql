begin;

-- =============================================================================
-- 0332_rc19_evidence_isolation.sql
-- RC-19.4 (evidence isolation and immutability), 22 Dec 2026. Written and tested locally under PGlite
-- (scripts/rc19-security-negatives.mjs). N-5: not applied to any connected database.
-- Revert: supabase/rollbacks/0332_revert.sql.
--
-- 1. Branch-level linking. evidence_references writes by Warehouse and Technician are allowed only
--    for a booking in the caller's own branch. Owner, Admin and Manager keep the all-branch write they
--    had (role-based, unchanged). The branch test runs in a security-definer helper, so it does not
--    depend on which bookings the caller can see through RLS.
--
-- 2. Lock. evidence_files.locked_at is set when the booking reaches Stage 11 Closed (0003). After that
--    the schema rule is: no reference may be added, removed or reassigned, and the file may not change
--    or be removed. The rule was documented as TRIGGER REQUIRED in 0003 and never implemented. The two
--    triggers below implement it for every role, including Owner. Setting locked_at itself (null to a
--    timestamp) stays allowed.
-- =============================================================================

create or replace function public.evidence_booking_in_actor_branch(p_booking uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.bookings b
     where b.id = p_booking
       and b.branch_id = public.auth_user_branch_id()
  );
$$;

revoke all on function public.evidence_booking_in_actor_branch(uuid) from public, anon;
grant execute on function public.evidence_booking_in_actor_branch(uuid) to authenticated;

drop policy if exists evidence_references_all on public.evidence_references;
create policy evidence_references_all on public.evidence_references
  for all
  using (
    public.auth_user_role() in ('Owner', 'Admin', 'Manager')
    or (public.auth_user_role() in ('Warehouse', 'Technician')
        and evidence_references.booking_id is not null
        and public.evidence_booking_in_actor_branch(evidence_references.booking_id))
  )
  with check (
    public.auth_user_role() in ('Owner', 'Admin', 'Manager')
    or (public.auth_user_role() in ('Warehouse', 'Technician')
        and evidence_references.booking_id is not null
        and public.evidence_booking_in_actor_branch(evidence_references.booking_id))
  );

-- Lock guard on references: no add, remove or reassignment once the file is locked.
create or replace function public.evidence_lock_guard_references()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_locked timestamptz;
begin
  if tg_op = 'DELETE' then
    select locked_at into v_locked from public.evidence_files where id = old.evidence_file_id;
    if v_locked is not null then
      raise exception 'evidence is locked (booking Closed): references cannot be removed (0332)' using errcode = '42501';
    end if;
    return old;
  end if;

  select locked_at into v_locked from public.evidence_files where id = new.evidence_file_id;
  if v_locked is not null then
    raise exception 'evidence is locked (booking Closed): references cannot be added or changed (0332)' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and new.evidence_file_id is distinct from old.evidence_file_id then
    select locked_at into v_locked from public.evidence_files where id = old.evidence_file_id;
    if v_locked is not null then
      raise exception 'evidence is locked (booking Closed): references cannot be reassigned (0332)' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Trigger functions are not callable as RPC (0278 pattern). A trigger fires without an EXECUTE check.
revoke execute on function public.evidence_lock_guard_references() from public, anon, authenticated;

drop trigger if exists evidence_references_lock_guard on public.evidence_references;
create trigger evidence_references_lock_guard
  before insert or update or delete on public.evidence_references
  for each row execute function public.evidence_lock_guard_references();

-- Lock guard on files: once locked, no change and no removal. Setting locked_at is allowed.
create or replace function public.evidence_lock_guard_files()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.locked_at is not null then
    raise exception 'evidence file is locked (booking Closed): it cannot be changed or removed (0332)' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function public.evidence_lock_guard_files() from public, anon, authenticated;

drop trigger if exists evidence_files_lock_guard on public.evidence_files;
create trigger evidence_files_lock_guard
  before update or delete on public.evidence_files
  for each row execute function public.evidence_lock_guard_files();

-- Post-conditions.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'evidence_references_lock_guard') then
    raise exception '0332: evidence_references_lock_guard is missing';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'evidence_files_lock_guard') then
    raise exception '0332: evidence_files_lock_guard is missing';
  end if;
  if has_function_privilege('anon', 'public.evidence_booking_in_actor_branch(uuid)', 'EXECUTE') then
    raise exception '0332: anon can execute evidence_booking_in_actor_branch';
  end if;
end $$;

commit;

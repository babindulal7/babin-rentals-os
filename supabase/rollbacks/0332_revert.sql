begin;

-- Revert for 0332_rc19_evidence_isolation.sql. Restores the 0180 evidence_references_all policy
-- (role-based, no branch test) and removes the lock triggers and the branch helper.

drop trigger if exists evidence_files_lock_guard on public.evidence_files;
drop trigger if exists evidence_references_lock_guard on public.evidence_references;
drop function if exists public.evidence_lock_guard_files();
drop function if exists public.evidence_lock_guard_references();

drop policy if exists evidence_references_all on public.evidence_references;
create policy evidence_references_all on public.evidence_references
  for all
  using (
    auth_user_role() = any (array['Owner','Admin','Manager','Warehouse','Technician']::system_role[])
  )
  with check (
    auth_user_role() = any (array['Owner','Admin','Manager','Warehouse','Technician']::system_role[])
  );

drop function if exists public.evidence_booking_in_actor_branch(uuid);

commit;

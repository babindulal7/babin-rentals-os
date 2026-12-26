-- 0388_revert.sql - 25 Dec 2026
-- Rollback for 0388_audit_phase_f_consolidation.sql (restores Phase D 0384 state).

begin;

-- Restore Phase D 0384 select policy (Coordinator branch-scoped; others org-wide)
drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_can_view_money()
    and (
      auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts')
      or (auth_user_role() = 'Coordinator' and branch_id = public.auth_user_branch_id())
    )
  );

-- Restore 0368 insert policies (Phase D 0384 triggers remain active as backstop)
drop policy if exists payment_reversals_insert on public.payment_reversals;
create policy payment_reversals_insert on public.payment_reversals
  for insert
  with check (auth_user_role() = 'Owner');

drop policy if exists deposit_movements_insert on public.deposit_movements;
create policy deposit_movements_insert on public.deposit_movements
  for insert
  with check (
    (movement_type = 'Released' and auth_user_role() = 'Owner')
    or (movement_type <> 'Released' and auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts'))
  );

commit;

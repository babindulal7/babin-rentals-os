-- 0391_revert.sql - 26 Dec 2026
-- Rollback for 0391_manager_accounts_branch_scope.sql.
begin;

drop policy if exists bookings_branch_scope_mgr_acc on public.bookings;
drop policy if exists invoices_branch_scope_mgr_acc on public.invoices;
drop policy if exists payments_branch_scope_mgr_acc on public.payments;
drop policy if exists expenses_branch_scope_mgr_acc on public.expenses;
drop policy if exists daily_closings_branch_scope_mgr_acc on public.daily_closings;

commit;

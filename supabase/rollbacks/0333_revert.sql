begin;

-- Revert for 0333_rc19_financial_authority.sql. Removes the two guards and the approver columns.
-- Columns approved_by and approved_at keep any values already written; drop them only if no approval
-- has been recorded with them.

drop trigger if exists expenses_approval_guard on public.expenses;
drop function if exists public.expense_approval_guard();

drop trigger if exists deposit_movements_release_owner_only on public.deposit_movements;
drop function if exists public.deposit_release_owner_only();

commit;

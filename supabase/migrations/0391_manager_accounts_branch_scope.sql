-- 0391_manager_accounts_branch_scope.sql - 26 Dec 2026
-- Owner policy RBAC (approved 2026-12-26):
--   Manager and Accounts access is limited to assigned branches (auth_user_branch_id()).
--   Preserves approved Owner and Admin org-wide authority and leaves all other roles intact.
--   Implemented as RESTRICTIVE SELECT policies so existing permissive policies cannot widen access.
-- Revert: supabase/rollbacks/0391_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

drop policy if exists bookings_branch_scope_mgr_acc on public.bookings;
create policy bookings_branch_scope_mgr_acc on public.bookings
  as restrictive
  for select
  using (
    public.auth_user_role() not in ('Manager'::system_role, 'Accounts'::system_role)
    or branch_id = public.auth_user_branch_id()
  );

drop policy if exists invoices_branch_scope_mgr_acc on public.invoices;
create policy invoices_branch_scope_mgr_acc on public.invoices
  as restrictive
  for select
  using (
    public.auth_user_role() not in ('Manager'::system_role, 'Accounts'::system_role)
    or branch_id = public.auth_user_branch_id()
  );

drop policy if exists payments_branch_scope_mgr_acc on public.payments;
create policy payments_branch_scope_mgr_acc on public.payments
  as restrictive
  for select
  using (
    public.auth_user_role() not in ('Manager'::system_role, 'Accounts'::system_role)
    or branch_id = public.auth_user_branch_id()
  );

drop policy if exists expenses_branch_scope_mgr_acc on public.expenses;
create policy expenses_branch_scope_mgr_acc on public.expenses
  as restrictive
  for select
  using (
    public.auth_user_role() not in ('Manager'::system_role, 'Accounts'::system_role)
    or branch_id = public.auth_user_branch_id()
  );

drop policy if exists daily_closings_branch_scope_mgr_acc on public.daily_closings;
create policy daily_closings_branch_scope_mgr_acc on public.daily_closings
  as restrictive
  for select
  using (
    public.auth_user_role() not in ('Manager'::system_role, 'Accounts'::system_role)
    or branch_id = public.auth_user_branch_id()
  );

commit;

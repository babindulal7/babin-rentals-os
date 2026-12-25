-- 0384_revert.sql
-- Reverts 0384_phase_d1_security_closure.sql.

begin;

drop trigger if exists a00_payment_reversal_two_party on public.payment_reversals;
drop trigger if exists z00_payment_reversal_two_party on public.payment_reversals;
drop function if exists public.enforce_payment_reversal_two_party();
drop trigger if exists a00_deposit_release_two_party on public.deposit_movements;
drop function if exists public.enforce_deposit_release_two_party();

drop policy if exists financial_approval_requests_select on public.financial_approval_requests;
create policy financial_approval_requests_select on public.financial_approval_requests
  for select
  using (
    auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts', 'Coordinator')
    and auth_can_view_money()
  );

grant execute on function public.refund_security_deposit(uuid, uuid, numeric, text, uuid, text, boolean, text) to authenticated;

commit;

begin;

-- Revert for 0346_deposit_balance_and_expense_authority.sql (AGB-01, AGB-02).
-- After this, browser sessions can again write security_deposits balance columns directly, and the
-- expense self-approval guard is bypassable again (INSERT as Approved/Paid, forged created_by /
-- approved_by, Pending Approval -> Paid). No data is changed: rows written while 0346 was in force
-- keep their values.

drop trigger if exists security_deposits_balance_guard on public.security_deposits;
drop function if exists public.security_deposit_balance_guard();

drop trigger if exists expenses_write_guard on public.expenses;
drop function if exists public.expense_write_guard();

commit;

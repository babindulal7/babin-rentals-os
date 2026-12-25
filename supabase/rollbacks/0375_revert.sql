-- Revert 0375_o108_o112_daily_closing_server_cash_and_invoice_date_lock.sql
begin;
drop trigger if exists a03_lock_invoice_issue_date on public.invoices;
drop function if exists public.guard_invoice_issue_date_lock();
drop trigger if exists trg_audit_daily_closing on public.daily_closings;
drop function if exists public.audit_daily_closing_insert();
drop function if exists public.approve_daily_closing_server(uuid, uuid, date, bigint, bigint, bigint, text, integer, integer, integer, bigint, bigint, bigint, bigint, bigint);
drop function if exists public.compute_daily_closing_expected_cash(uuid, date, bigint, bigint);
alter table public.daily_closings
  drop column if exists opening_cash_paisa,
  drop column if exists cash_rental_payments_paisa,
  drop column if exists cash_rental_refunds_paisa,
  drop column if exists cash_deposits_received_paisa,
  drop column if exists cash_deposit_refunds_paisa,
  drop column if exists cash_expenses_paisa,
  drop column if exists other_cash_movements_paisa;
commit;

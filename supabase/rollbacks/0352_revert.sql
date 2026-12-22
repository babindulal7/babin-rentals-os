-- Revert for 0352_payment_reversal_audit.sql (22 Dec 2026). Removes only the audit trigger.
begin;
drop trigger if exists trg_audit_payment_reversals on public.payment_reversals;
commit;

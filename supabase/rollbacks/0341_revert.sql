-- Revert for 0341_payment_reversal_audit.sql.
drop trigger if exists trg_audit_payment_reversals on public.payment_reversals;

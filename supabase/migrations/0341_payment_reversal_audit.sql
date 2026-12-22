-- 0341 — audit on payment reversals (RC-18, 22 Dec 2026). Enforces existing rule P6 (PERMISSIONS.md):
-- every reversal writes audit with actor, role, reason and the record. payment_reversals is append-only
-- (0046) but had no audit trigger, while payments has one (0010, trg_audit_payments). Same pattern here.
-- No new policy. Revert: drop trigger trg_audit_payment_reversals on public.payment_reversals.

-- Ported from 5e4abcf94 (its 0352).

drop trigger if exists trg_audit_payment_reversals on public.payment_reversals;
create trigger trg_audit_payment_reversals
  after insert on public.payment_reversals
  for each row execute function public.log_audit_event();

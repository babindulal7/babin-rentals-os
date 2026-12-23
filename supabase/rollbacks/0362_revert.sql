-- Reverts 0362 (R-1223.2): Record Deposit stops working and deposit movements leave no audit row of their own.
-- No recorded deposit is removed. deposit_movements.notes stays, because it says how recorded money was paid.

begin;

drop trigger trg_audit_deposit_movement on public.deposit_movements;
drop function public.audit_deposit_movement();
drop trigger a00_deposit_receipt_path on public.deposit_movements;
drop function public.guard_deposit_receipt_path();
drop function public.record_security_deposit(uuid, uuid, numeric, text, uuid, text);

commit;

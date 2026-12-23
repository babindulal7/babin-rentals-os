begin;

-- Revert for 0350. Self-approval is then stopped only by the Approvals inbox. No data changes.
drop trigger if exists trg_purchase_request_separation on public.purchase_requests;
drop function if exists public.enforce_purchase_request_separation();

commit;

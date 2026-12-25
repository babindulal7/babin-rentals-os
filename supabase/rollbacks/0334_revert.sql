begin;

-- Revert for 0334_purchase_request_owner_threshold.sql. The 0069 role policy stays in force.
-- After this, a Manager can again approve a purchase request of any amount. owner_decision_required and its view
-- column stay, unused: no data is changed.

drop trigger if exists trg_purchase_request_authority on public.purchase_requests;
drop function if exists public.enforce_purchase_request_authority();

commit;

-- Non-destructive recovery for 0380_sole_owner_purchase_self_approval.sql
-- Restores strict 0350_purchase_request_no_self_approval.sql behavior.
\i supabase/migrations/0350_purchase_request_no_self_approval.sql

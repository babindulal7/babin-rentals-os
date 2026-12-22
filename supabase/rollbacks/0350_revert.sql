-- Revert for 0350_client_finalized_invoices_view.sql (22 Dec 2026).
-- Removes the client invoice view. The base invoices table was never changed.
begin;
drop view if exists public.client_invoices_client_v;
commit;

-- =============================================================================
-- 0339 — A client reads its own finalized invoices (OD-RC17-01, 22 Dec 2026)
-- Written as 0331 (commit f021e4770); renumbered 0339 because 0331 was already taken.
-- =============================================================================
-- RULING 2026-12-22 (OD-RC17-01, owner decision): a Client may view its own
-- finalized invoices. It does NOT authorise: other clients' invoices, internal
-- financial reports, equipment acquisition costs, profit margins, internal
-- accounting notes, staff financial information, or unapproved drafts.
--
-- Reconciled with the existing rules (RULINGS-2026-12-22.md):
--   * O-69 / R-1221.1 already lets a Client read amounts on its own reminder and
--     charge rows through definer views. This extends the same pattern to its
--     own finalized invoices. It is not a new principle.
--   * PERMISSIONS P4 and N-1 keep Client money-blind as a role. This is an
--     explicit, owner-recorded exception to P4, limited to the view below. The
--     base `invoices` table stays closed to Client (its RLS filters on
--     auth_can_view_money(), which is false for Client).
--
-- Enforcement is in the database, not the UI. The view is a definer view, so it
-- bypasses the base-table RLS; its WHERE clause is therefore the ownership gate:
-- the caller's own client (auth_client_id(), which needs an Active portal row,
-- 0330) AND the Client role AND a status other than Draft.
--
-- "Finalized" = any status other than Draft (Sent, Partially Paid, Paid, Overdue,
-- Void). A voided invoice stays visible as Void, because the client was sent it.
--
-- Not exposed: notes, discount_reason, discount_approved_by, voided_by, void_reason,
-- created_by, updated_by, branch_id, pdf_url, client_uuid. Download is not part of
-- this change; the client portal opens 18 Feb 2027 (R-08.4).
--
-- NOT applied to any live project (N-5). Written and tested locally only.
-- =============================================================================

begin;

create or replace view public.client_invoices_client_v as
select
  i.id,
  i.invoice_no,
  i.booking_id,
  i.client_id,
  i.status,
  i.issue_date,
  i.due_date,
  i.currency,
  i.subtotal,
  i.discount_amount,
  i.discount_percent,
  i.taxable_amount,
  i.vat_rate,
  i.vat_amount,
  i.total_amount,
  i.paid_amount,
  i.outstanding_amount,
  i.voided_at,
  i.credit_note_no,
  i.created_at,
  i.updated_at
from public.invoices i
where i.client_id = (select public.auth_client_id())
  and (select public.auth_user_role()) = 'Client'
  and i.status <> 'Draft';

comment on view public.client_invoices_client_v is
  'OD-RC17-01 (0339): a Client''s own finalized invoices. Ownership gate: auth_client_id(), Client role, status <> Draft. No internal, staff or cost fields.';

-- A new view takes default write grants. Revoke them from every API role, then grant read only.
revoke all on public.client_invoices_client_v from public, anon, authenticated;
grant select on public.client_invoices_client_v to authenticated;

commit;

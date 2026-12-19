-- =============================================================================
-- 0323_os02_purchase_cost_id_recording_invoice_numbering.sql — 19 Dec 2026
-- OS-02 security audit, batch 2.
--
-- 1. O-71 (Babin, 18 Dec: "Yes to both"): Warehouse and Technician draft a
--    purchase request without a cost; a manager fills it in. The 0321 Law 6
--    write guard now covers purchase_requests.estimated_unit_cost and
--    total_estimated_cost: a money-blind caller may leave them at 0 and may not
--    change them. The draft form hides the field for those roles.
--
-- 2. O-72 (same answer): only Owner, Admin, Manager and Coordinator record a
--    client's ID document. client_id_documents INSERT and UPDATE policies narrow
--    from "staff except Driver" to those four. Reading is unchanged (masked
--    number for everyone but Owner, Admin, Manager and the client itself).
--
-- 3. Invoice numbering and status belong to the server. invoices_insert and
--    invoices_update admit Owner, Admin, Manager and Accounts, and every column
--    was writable, so a direct API call could insert an invoice with its own
--    number and a Sent or Paid status, or move a Draft to Sent with a
--    hand-typed number, skipping issue_invoice (which mints the number from
--    next_document_number) and leaving a gap or a forged number in the IRD
--    sequence. New trigger, browser sessions only (definer RPCs pass):
--      INSERT — status must be Draft; invoice_no, credit_note_no and issue_date
--               must be empty; paid_amount must be 0.
--      UPDATE — invoice_no, credit_note_no, issue_date and paid_amount may not
--               change; status may
--               change only to Void (the existing void gate still checks role
--               and reason). Issuing goes through issue_invoice; payment state
--               through the payment RPCs. outstanding_amount and credit_amount
--               are left out: recalculate_invoice_totals (SECURITY INVOKER, on
--               invoice_lines) derives them from total and paid as the caller.
--
-- RULING 2026-12-19: O-71 and O-72 (Babin: "Yes to both"); invoice number and status are server-assigned (OS-02, B-1 stricter wins).
-- Not applied anywhere (N-5). Apply after 0321 (uses reject_money_blind_money_write()).
-- Revert: drop trg_law6_money_write_guard on purchase_requests and
-- trg_invoices_server_owned_fields with its function; re-create the two
-- client_id_documents write policies from 0321 section 2.
-- =============================================================================

begin;

-- 1. O-71
drop trigger if exists trg_law6_money_write_guard on public.purchase_requests;
create trigger trg_law6_money_write_guard
  before insert or update on public.purchase_requests
  for each row execute function public.reject_money_blind_money_write(
    'estimated_unit_cost', 'total_estimated_cost');

-- 2. O-72
drop policy if exists client_id_documents_insert on public.client_id_documents;
create policy client_id_documents_insert on public.client_id_documents
  for insert
  with check (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

drop policy if exists client_id_documents_update on public.client_id_documents;
create policy client_id_documents_update on public.client_id_documents
  for update
  using (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'))
  with check (public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

-- 3. Invoice numbering
create or replace function public.reject_client_written_invoice_server_fields()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_bad text[] := '{}';
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.status is distinct from 'Draft'::invoice_status then v_bad := v_bad || 'status'::text; end if;
    if NEW.invoice_no is not null then v_bad := v_bad || 'invoice_no'::text; end if;
    if NEW.credit_note_no is not null then v_bad := v_bad || 'credit_note_no'::text; end if;
    if NEW.issue_date is not null then v_bad := v_bad || 'issue_date'::text; end if;
    if coalesce(NEW.paid_amount, 0) <> 0 then v_bad := v_bad || 'paid_amount'::text; end if;
    if array_length(v_bad, 1) is not null then
      raise exception
        'GATE:gate.invoice.server_numbered|A new invoice starts as a Draft with no number; % are set by the server when it is issued or paid.',
        array_to_string(v_bad, ', ')
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  if NEW.invoice_no is distinct from OLD.invoice_no then v_bad := v_bad || 'invoice_no'::text; end if;
  -- The void gate (trg_invoices_immutable_once_issued, which fires first) copies
  -- the credit note's number onto the invoice as it is voided.
  if NEW.credit_note_no is distinct from OLD.credit_note_no
     and not (NEW.status = 'Void'::invoice_status and OLD.status <> 'Void'::invoice_status) then
    v_bad := v_bad || 'credit_note_no'::text;
  end if;
  if NEW.issue_date is distinct from OLD.issue_date then v_bad := v_bad || 'issue_date'::text; end if;
  if NEW.paid_amount is distinct from OLD.paid_amount then v_bad := v_bad || 'paid_amount'::text; end if;
  if NEW.status is distinct from OLD.status and NEW.status <> 'Void'::invoice_status then
    v_bad := v_bad || 'status'::text;
  end if;

  if array_length(v_bad, 1) is not null then
    raise exception
      'GATE:gate.invoice.server_numbered|% can only be changed by issuing, paying or voiding the invoice, not by editing it.',
      array_to_string(v_bad, ', ')
      using errcode = '42501';
  end if;
  return NEW;
end;
$$;

comment on function public.reject_client_written_invoice_server_fields() is
  'OS-02 (0323): invoice number, issue date, status (except Void) and payment '
  'state are written only by definer RPCs (issue_invoice, void_invoice, payment '
  'recompute). Browser sessions only.';

revoke all on function public.reject_client_written_invoice_server_fields() from public, anon, authenticated;

drop trigger if exists trg_invoices_server_owned_fields on public.invoices;
create trigger trg_invoices_server_owned_fields
  before insert or update on public.invoices
  for each row execute function public.reject_client_written_invoice_server_fields();

-- Post-conditions
do $$
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.purchase_requests'::regclass
                 and tgname = 'trg_law6_money_write_guard') then
    raise exception '0323 POST-CONDITION FAILED: no Law 6 write guard on purchase_requests';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.invoices'::regclass
                 and tgname = 'trg_invoices_server_owned_fields') then
    raise exception '0323 POST-CONDITION FAILED: no server-owned field guard on invoices';
  end if;
  if exists (select 1 from pg_policy where polrelid = 'public.client_id_documents'::regclass
             and polcmd in ('a', 'w')
             and coalesce(pg_get_expr(polwithcheck, polrelid), pg_get_expr(polqual, polrelid)) !~ 'Coordinator') then
    raise exception '0323 POST-CONDITION FAILED: client_id_documents write policies not narrowed';
  end if;
end $$;

commit;

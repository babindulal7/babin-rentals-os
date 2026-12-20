-- =============================================================================
-- 0323_os02_invoice_numbering_server_owned.sql — 19 Dec 2026 (renumbered 20 Dec)
-- OS-02 security audit, batch 2. Written as 0322 on #669; renumbered to 0323 when
-- #668 (whose 0322_law6_clients_credit_guard is already applied to staging) and
-- #674 were consolidated into one chain. O-71 and O-72, which the first draft of
-- this file also carried, are implemented once, in 0321 (#668, R-1219.10, R-1219.11).
--
-- Invoice numbering and status belong to the server. invoices_insert and
-- invoices_update admit Owner, Admin, Manager and Accounts, and every column
-- was writable, so a direct API call could insert an invoice with its own
-- number and a Sent or Paid status, or move a Draft to Sent with a hand-typed
-- number, skipping issue_invoice (which mints the number from
-- next_document_number) and leaving a gap or a forged number in the IRD
-- sequence; or mark an invoice Paid by editing it with no payment row.
-- New trigger, browser sessions only (definer RPCs pass):
--   INSERT — status must be Draft; invoice_no, credit_note_no and issue_date
--            must be empty; paid_amount must be 0.
--   UPDATE — invoice_no, credit_note_no (except as the void gate stamps it),
--            issue_date and paid_amount may not change; status may change only
--            to Void (the existing void gate still checks role and reason).
--            outstanding_amount and credit_amount are left out:
--            recalculate_invoice_totals (SECURITY INVOKER, on invoice_lines)
--            derives them from total and paid as the caller.
--
-- RULING 2026-12-19: invoice number, issue date, status and paid amount are server-assigned (OS-02, B-1 stricter wins, R-1219.15).
-- Not applied anywhere (N-5). Apply after 0322.
-- Revert: drop trg_invoices_server_owned_fields and its function.
-- =============================================================================

begin;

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
  if not exists (select 1 from pg_trigger where tgrelid = 'public.invoices'::regclass
                 and tgname = 'trg_invoices_server_owned_fields') then
    raise exception '0323 POST-CONDITION FAILED: no server-owned field guard on invoices';
  end if;
end $$;

commit;

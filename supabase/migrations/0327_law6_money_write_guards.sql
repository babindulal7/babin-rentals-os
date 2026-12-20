-- =============================================================================
-- 0327_law6_money_write_guards.sql: the Law 6 write guards and the ID-document
-- verifier, re-landed.
--
-- Migration 0321 (PR 666, Law 6 write guard and ID verification, extended by PR 668)
-- was removed from main by the revert of PR 666 (ddadbde3a, PR 670). The owner ruled
-- on 20 Dec 2026 to re-land the guards as a NEW migration. This file is that
-- re-landing, cut from the 0321 version on the PR 669 branch (the PR 668 edits).
-- 0321 itself is not restored, and its number is not reused.
--
-- What this file creates, and what already exists:
--   1. trg_law6_money_write_guard on ten tables (below). A browser session whose role
--      may not see money cannot change a money figure on them (Law 6, P4). The guard
--      function, reject_money_blind_money_write(), is defined in 0322. The clients
--      guard is in 0322, so clients is not repeated here.
--   2. client_id_documents: the insert and update policies (Owner, Admin, Manager and
--      Coordinator record an ID; O-72, R-1219.11) and the verifier trigger, which makes
--      verified_by the signed-in staff member and stamps verified_at on the server.
--
-- Not applied anywhere (N-5). Revert: drop the triggers, the policies and the verifier
-- function created here. No data is changed (Law 3).
-- =============================================================================

begin;

-- 1. Law 6 write guard on the ten money tables.
drop trigger if exists trg_law6_money_write_guard on public.damage_findings;
create trigger trg_law6_money_write_guard
  before insert or update on public.damage_findings
  for each row execute function public.reject_money_blind_money_write('estimated_cost');

drop trigger if exists trg_law6_money_write_guard on public.cases;
create trigger trg_law6_money_write_guard
  before insert or update on public.cases
  for each row execute function public.reject_money_blind_money_write(
    'assessed_amount', 'absorbed_amount', 'charged_to_client_amount',
    'deposit_applied_amount', 'deposit_held_amount', 'insurance_claimed_amount',
    'recovered_from_partner_amount', 'warranty_covered_amount');

drop trigger if exists trg_law6_money_write_guard on public.late_fee_findings;
create trigger trg_law6_money_write_guard
  before insert or update on public.late_fee_findings
  for each row execute function public.reject_money_blind_money_write(
    'day_rate_amount', 'fee_amount', 'full_days_charged');

drop trigger if exists trg_law6_money_write_guard on public.booking_crew_lines;
create trigger trg_law6_money_write_guard
  before insert or update on public.booking_crew_lines
  for each row execute function public.reject_money_blind_money_write(
    'day_rate', 'overtime', 'accommodation', 'meals');

drop trigger if exists trg_law6_money_write_guard on public.crew_assignments;
create trigger trg_law6_money_write_guard
  before insert or update on public.crew_assignments
  for each row execute function public.reject_money_blind_money_write(
    'daily_rate', 'line_total', 'net_payout', 'tds_amount', 'tds_rate_percent');

drop trigger if exists trg_law6_money_write_guard on public.crew_bookings;
create trigger trg_law6_money_write_guard
  before insert or update on public.crew_bookings
  for each row execute function public.reject_money_blind_money_write(
    'day_rate', 'net_payout', 'tds_amount', 'tds_rate_percent');

drop trigger if exists trg_law6_money_write_guard on public.accessories;
create trigger trg_law6_money_write_guard
  before insert or update on public.accessories
  for each row execute function public.reject_money_blind_money_write('replacement_cost');

drop trigger if exists trg_law6_money_write_guard on public.return_accessory_checks;
create trigger trg_law6_money_write_guard
  before insert or update on public.return_accessory_checks
  for each row execute function public.reject_money_blind_money_write('replacement_cost');

drop trigger if exists trg_law6_money_write_guard on public.maintenance_records;
create trigger trg_law6_money_write_guard
  before insert or update on public.maintenance_records
  for each row execute function public.reject_money_blind_money_write('cost');

drop trigger if exists trg_law6_money_write_guard on public.purchase_requests;
create trigger trg_law6_money_write_guard
  before insert or update on public.purchase_requests
  for each row execute function public.reject_money_blind_money_write(
    'estimated_unit_cost', 'total_estimated_cost');

-- 2. client_id_documents: write policies and the verifier.
drop policy if exists client_id_documents_insert on public.client_id_documents;
create policy client_id_documents_insert on public.client_id_documents
  for insert
  with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

drop policy if exists client_id_documents_update on public.client_id_documents;
create policy client_id_documents_update on public.client_id_documents
  for update
  using (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'))
  with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

create or replace function public.enforce_id_document_verifier_is_actor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  v_actor := auth_user_id();

  if TG_OP = 'INSERT' or NEW.verified_by is distinct from OLD.verified_by then
    if NEW.verified_by is not null and NEW.verified_by is distinct from v_actor then
      raise exception
        'An ID document can be marked verified only by the person verifying it. '
        'Recording somebody else as the verifier is not a verification.'
        using errcode = 'check_violation';
    end if;
    NEW.verified_at := now();
  elsif NEW.verified_at is distinct from OLD.verified_at then
    raise exception
      'verified_at is stamped when the document is verified and cannot be edited.'
      using errcode = 'check_violation';
  end if;

  return NEW;
end;
$$;

comment on function public.enforce_id_document_verifier_is_actor() is
  'client_id_documents (0321): verified_by must be the signed-in user when set or '
  'changed; verified_at is stamped by the server then and is otherwise read-only.';

revoke all on function public.enforce_id_document_verifier_is_actor() from public, anon, authenticated;

drop trigger if exists trg_id_document_verifier_is_actor on public.client_id_documents;
create trigger trg_id_document_verifier_is_actor
  before insert or update on public.client_id_documents
  for each row execute function public.enforce_id_document_verifier_is_actor();


-- Post-conditions: every trigger this file creates exists, so a partial apply fails here.
do $$
declare
  v_table text;
begin
  foreach v_table in array array['damage_findings', 'cases', 'late_fee_findings', 'booking_crew_lines',
                                 'crew_assignments', 'crew_bookings', 'accessories',
                                 'return_accessory_checks', 'maintenance_records', 'purchase_requests'] loop
    if not exists (
      select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where c.relname = v_table and t.tgname = 'trg_law6_money_write_guard' and not t.tgisinternal
    ) then
      raise exception '0327 POST-CONDITION FAILED: no trg_law6_money_write_guard on %', v_table;
    end if;
  end loop;
  if not exists (
    select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relname = 'client_id_documents' and t.tgname = 'trg_id_document_verifier_is_actor' and not t.tgisinternal
  ) then
    raise exception '0327 POST-CONDITION FAILED: no trg_id_document_verifier_is_actor on client_id_documents';
  end if;
end
$$;

commit;

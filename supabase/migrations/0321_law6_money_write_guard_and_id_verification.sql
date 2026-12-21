-- =============================================================================
-- 0321_law6_money_write_guard_and_id_verification.sql — 18 Dec 2026
-- OS-02 security audit, batch 1 (integration PR #666).
--
-- 1. Law 6 for the WRITE verb, on the tables 0092/0102 never reached.
--
--    0077/0130 mask these money columns from SELECT for Warehouse, Technician,
--    Driver and Client, but row security still admits those roles to INSERT and
--    UPDATE the rows, and the column grants (one `authenticated` role for every
--    app role) cannot tell them apart. Measured on a database built from every
--    migration (PGlite, 18 Dec 2026): a Warehouse session could set
--    `damage_findings.estimated_cost`, every amount on `cases`, crew day rates
--    and payouts, `clients.account_credit_paisa` and the rest below — figures
--    it is forbidden to read. PERMISSIONS.md W3 ("no cost field"), W10 ("credit
--    Rs 0") and `case.resolve` (M+) all say it may not.
--
--    The guard follows 0092 exactly: it applies only to `authenticated` and
--    `anon`, so migrations, seeds, service-role integrations and every
--    SECURITY DEFINER RPC (create_damage_case, close_maintenance_job's
--    Technician cost, record_crew_payout, ...) pass untouched. A money-visible
--    role (auth_can_view_money()) passes untouched. For anyone else:
--      INSERT — a money column may be left at its default, null or 0;
--      UPDATE — a money column may not change.
--    Floor flows were read before writing this: floorVerb's damage findings,
--    createCase (assessed 0), createMaintenanceJob (cost only for money roles,
--    LogMaintenanceModal) and the walk-in client form send no money figure.
--
--    booking_crew_lines is guarded inside create_booking too. create_booking is
--    SECURITY INVOKER and copies a crew line's day_rate, overtime,
--    accommodation and meals straight from the payload, unlike equipment lines,
--    which it re-prices server-side for a money-blind caller. The app already
--    offers priced crew only to Owner, Admin and Manager (canAssignPricedCrew).
--
--    purchase_requests (RULING 2026-12-19, R-1219.10, O-71): the floor drafts a
--    request without a cost; a money role enters the estimate. Both estimate
--    columns are guarded; the column default 0 is allowed on insert.
--    Left out on purpose: vehicle_fuel_logs (E2, submit-only own claims).
--
-- 2. client_id_documents: verification belongs to the person who verifies.
--    Row security admitted the Client portal account to INSERT and UPDATE its
--    own ID documents, and every column was writable, so a client could mark
--    its own ID verified and staff could record somebody else as the verifier.
--    No app path writes this table as a Client (recordIdDocument is staff only),
--    and PERMISSIONS D-5 / N-7 keep portal writes off until D-5 passes. Now:
--      - the Client branch is removed from the INSERT and UPDATE policies (the
--        Client keeps SELECT of its own documents);
--      - a trigger requires verified_by to be the signed-in user whenever it is
--        set or changed, stamps verified_at with the server clock at that
--        moment, and refuses any other change to verified_at.
--    Who may record an ID is the booking desk and Manager and above (RULING
--    2026-12-19, R-1219.11, O-72), and who may read one is Owner, Admin,
--    Manager, Coordinator and Accounts (R-1219.16, O-75). Section 2 below sets
--    the policies, the masking view and client_id_on_file().
--
-- RULING 2026-12-18: OS-02 — money-blind roles may not set money figures on any guarded table; ID verification is the verifier's own act (B-1 stricter wins, N-7).
-- Not applied anywhere (N-5).
-- Revert: drop the triggers and the two functions below, and re-create
-- client_id_documents_insert / _update from 0182 section 3.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Law 6 write guard
-- -----------------------------------------------------------------------------
create or replace function public.reject_money_blind_money_write()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_new     jsonb := to_jsonb(NEW);
  v_old     jsonb;
  v_col     text;
  v_value   text;
  v_changed text[] := '{}';
begin
  -- Only a browser session is subject to this (0092). Definer RPCs run as their
  -- owner and are governed by their own checks.
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if coalesce(auth_can_view_money(), false) then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' then
    v_old := to_jsonb(OLD);
  end if;

  foreach v_col in array TG_ARGV loop
    if TG_OP = 'INSERT' then
      v_value := v_new ->> v_col;
      if v_value is not null and v_value::numeric <> 0 then
        v_changed := v_changed || v_col;
      end if;
    elsif (v_new -> v_col) is distinct from (v_old -> v_col) then
      v_changed := v_changed || v_col;
    end if;
  end loop;

  if array_length(v_changed, 1) is null then
    return NEW;
  end if;

  raise exception
    'Law 6: your role may not see money, so it may not change it. Refused a write to %.% (%). '
    'Ask Owner, Admin, Manager, Coordinator or Accounts to enter the figure.',
    TG_TABLE_NAME, array_to_string(v_changed, ', '), auth_user_role()
    using errcode = '42501';
end;
$$;

comment on function public.reject_money_blind_money_write() is
  'Law 6 for the WRITE verb on tables 0092/0102 did not reach (0321). Trigger '
  'arguments name the money columns. Applies to authenticated/anon only; a '
  'money-blind caller may insert a money column only at null/0 and may not change it.';

revoke all on function public.reject_money_blind_money_write() from public, anon, authenticated;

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

-- RULING 2026-12-19: the rupee store credit (account_credit, written by the membership RPCs) and
-- the approved credit limit are money figures too. The first draft guarded the paisa column only,
-- so a raw UPDATE by Warehouse set the rupee balance. Stricter wins (B-1); lifecycle L145 pins it.
drop trigger if exists trg_law6_money_write_guard on public.clients;
create trigger trg_law6_money_write_guard
  before insert or update on public.clients
  for each row execute function public.reject_money_blind_money_write(
    'account_credit_paisa', 'account_credit', 'approved_credit_limit');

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

-- RULING 2026-12-19 (R-1219.10, O-71): the floor drafts without a cost; a money role enters the estimate.
drop trigger if exists trg_law6_money_write_guard on public.purchase_requests;
create trigger trg_law6_money_write_guard
  before insert or update on public.purchase_requests
  for each row execute function public.reject_money_blind_money_write(
    'estimated_unit_cost', 'total_estimated_cost');

-- -----------------------------------------------------------------------------
-- 2. client_id_documents
-- -----------------------------------------------------------------------------
-- RULING 2026-12-19 (R-1219.11, O-72): recording an ID document is the booking desk and Manager and above.
drop policy if exists client_id_documents_insert on public.client_id_documents;
create policy client_id_documents_insert on public.client_id_documents
  for insert
  with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

drop policy if exists client_id_documents_update on public.client_id_documents;
create policy client_id_documents_update on public.client_id_documents
  for update
  using (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'))
  with check (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator'));

-- RULING 2026-12-19 (R-1219.16, O-75): who may read a client's ID document is Owner, Admin, Manager, Coordinator
-- and Accounts (PERMISSIONS §10 keeps identity documents from the floor and drivers). The base-table policy, the
-- masking view (0182) and the Driver read for open bookings are all narrowed. Warehouse, Technician and Driver
-- read no row. A floor session still learns whether an ID is on file, through client_id_on_file() below, which
-- returns a boolean and nothing else.
drop policy if exists client_id_documents_select on public.client_id_documents;
create policy client_id_documents_select on public.client_id_documents
  for select
  using (
    (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts'))
    or (public.auth_user_role() = 'Client' and client_id_documents.client_id = public.auth_client_id())
  );

create or replace view public.client_id_documents_v as
select
  cid.id,
  cid.client_uuid,
  cid.client_id,
  cid.id_type,
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager')
      or (public.auth_user_role() = 'Client' and cid.client_id = public.auth_client_id())
    then cid.id_number
    else '••••-••••-' || right(cid.id_number, 4)
  end as id_number,
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager')
      or (public.auth_user_role() = 'Client' and cid.client_id = public.auth_client_id())
    then cid.evidence_file_id
    else null
  end as evidence_file_id,
  cid.expiry_date,
  cid.verified_at,
  cid.verified_by,
  cid.notes,
  cid.created_at,
  cid.created_by,
  cid.updated_at,
  cid.updated_by
from public.client_id_documents cid
where (
  (public.auth_is_staff() and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts'))
  or (public.auth_user_role() = 'Client' and cid.client_id = public.auth_client_id())
);

create or replace function public.client_id_on_file(p_client uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not (
    (public.auth_is_staff() and public.auth_user_role() <> 'Driver')
    or (public.auth_user_role() = 'Client' and p_client = public.auth_client_id())
  ) then
    raise exception 'Only signed-in staff who are not drivers, or the client itself, may ask whether an ID is on file.'
      using errcode = '42501';
  end if;
  return exists (select 1 from public.client_id_documents cid where cid.client_id = p_client);
end;
$$;

comment on function public.client_id_on_file(uuid) is
  'RULING 2026-12-19 (R-1219.16, O-75): whether a client has an ID document on file, and nothing else. Floor roles use it for the handover gate; they cannot read the document.';

revoke all on function public.client_id_on_file(uuid) from public, anon;
grant execute on function public.client_id_on_file(uuid) to authenticated;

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

-- -----------------------------------------------------------------------------
-- Post-conditions
-- -----------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(t, ', ') into v_missing
  from unnest(array['damage_findings', 'cases', 'late_fee_findings', 'booking_crew_lines',
                    'crew_assignments', 'crew_bookings', 'clients', 'accessories',
                    'return_accessory_checks', 'maintenance_records', 'purchase_requests']) t
  where not exists (
    select 1 from pg_trigger g
    where g.tgrelid = ('public.' || t)::regclass and g.tgname = 'trg_law6_money_write_guard'
  );
  if v_missing is not null then
    raise exception '0321 POST-CONDITION FAILED: no Law 6 write guard on %', v_missing;
  end if;

  if exists (
    select 1 from pg_policy
    where polrelid = 'public.client_id_documents'::regclass
      and polcmd in ('a', 'w')
      and (pg_get_expr(polqual, polrelid) ilike '%Client%' or pg_get_expr(polwithcheck, polrelid) ilike '%Client%')
  ) then
    raise exception '0321 POST-CONDITION FAILED: a Client write path is still open on client_id_documents';
  end if;
end $$;

commit;

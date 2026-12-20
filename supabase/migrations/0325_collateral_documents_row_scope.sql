-- =============================================================================
-- 0325_collateral_documents_row_scope.sql (written as 0322 on #674; renumbered 20 Dec in the #668/#669/#674 consolidation, because 0322 is the clients credit guard already applied to staging)
-- SEC-0322 (PERMISSIONS §10, D1, T2-03): identity-document collateral rows are
-- visible only to Owner, Admin, Manager, Coordinator and Accounts. Floor
-- (Warehouse, Technician) and Driver read no rows; every floor write goes
-- through a narrow SECURITY DEFINER RPC that returns an id and nothing else.
--
-- RULING 2026-12-19: Babin's owner answer — Floor keeps ID-collateral receive
-- and return through two RPCs that return only an id (no identity data).
-- Revert = drop the two RPCs and restore the 0181 policies (not recommended:
-- it re-opens the row-scope gap).
--
-- Changes:
--   1. Base table: no table privilege at all for authenticated (SELECT,
--      INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER), checked by a
--      post-condition. Reads go through the view. Anon has no privileges.
--      The SELECT policy is narrowed to Owner/Admin/Manager/Coordinator/
--      Accounts, branch-scoped, for any future grant.
--   2. collateral_documents_v (masking view): same role list; masked
--      document_number for Coordinator/Accounts; read-only for authenticated.
--   3. receive_collateral_document / return_collateral_document: the floor's
--      writes. Role gate mirrors canManageCollateral (Owner, Admin, Manager,
--      Coordinator, Warehouse, Technician). Branch-scoped.
--   4. collateral_held_for_booking: boolean only, for the close pre-check.
--
-- Not changed here: evidence_files (0003, 0049, 0180) and the storage policies
-- for documents, evidence, request-ids and problem-reports (0133, 0152, 0170,
-- 0210, 0257) are defined in earlier migrations and are NOT narrowed by this
-- file. SEC-0322-04 stays open; see RULINGS-2026-12-19.md.
--
-- N-5: written and numbered, not applied to live. Babin applies after backup.
-- =============================================================================

begin;

-- 1. Base table ---------------------------------------------------------------
revoke all on public.collateral_documents from anon, public;
-- Every table privilege, not only DML: TRUNCATE ignores RLS, and the Supabase
-- default ACL grants ALL on new tables to authenticated (0093). Review fix
-- 2026-12-19: TRUNCATE, REFERENCES and TRIGGER were previously left in place.
revoke all on public.collateral_documents from authenticated;

-- Post-condition, mirroring 0292: fail the migration if any API role still holds
-- any table privilege on the base table.
do $$
declare
  bad text;
begin
  select string_agg(r.role || ':' || p.priv, ', ' order by r.role, p.priv)
    into bad
  from (values ('anon'), ('authenticated')) r(role)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                     ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) p(priv)
  where has_table_privilege(r.role, 'public.collateral_documents'::regclass, p.priv);
  if bad is not null then
    raise exception '0325: collateral_documents still granted to an API role: %', bad;
  end if;
end
$$;

drop policy if exists collateral_documents_select on public.collateral_documents;
create policy collateral_documents_select on public.collateral_documents
  for select
  using (
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
    and exists (
      select 1 from public.bookings b
      where b.id = collateral_documents.booking_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    )
  );

-- No direct write policies remain: writes are RPC-only (SEC-0322-02).
drop policy if exists collateral_documents_insert on public.collateral_documents;
drop policy if exists collateral_documents_update on public.collateral_documents;

-- 2. Masking view -------------------------------------------------------------
create or replace view public.collateral_documents_v as
select
  cd.id,
  cd.client_uuid,
  cd.booking_id,
  cd.collateral_type,
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.document_number
    else '••••-••••-' || right(cd.document_number, 4)
  end as document_number,
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.evidence_file_id
    else null
  end as evidence_file_id,
  -- Free text can carry an identity number typed by an operator, so it is
  -- shown to the same roles that see the unmasked number (review fix 2026-12-19).
  case
    when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.notes
    else null
  end as notes,
  cd.held_at,
  cd.held_by,
  cd.returned_at,
  cd.returned_by,
  cd.created_at,
  cd.created_by,
  cd.updated_at,
  cd.updated_by
from public.collateral_documents cd
where public.auth_is_staff()
  and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
  and exists (
    select 1 from public.bookings b
    where b.id = cd.booking_id
      and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
  );

revoke all on public.collateral_documents_v from anon, public;
revoke insert, update, delete on public.collateral_documents_v from authenticated;
grant select on public.collateral_documents_v to authenticated;

-- 3. Floor RPCs ----------------------------------------------------------------
-- RULING 2026-12-19: receive/return gate = canManageCollateral (rbac.ts).
create or replace function public.receive_collateral_document(
  p_booking_id       uuid,
  p_client_uuid      uuid,
  p_collateral_type  public.collateral_type,
  p_document_number  text,
  p_evidence_file_id uuid default null,
  p_notes            text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role   text := public.auth_user_role();
  v_doc    text := btrim(coalesce(p_document_number, ''));
  v_branch uuid;
  v_id     uuid;
begin
  if auth.uid() is null or not public.auth_is_staff() then
    raise exception 'An active authenticated session is required.' using errcode = '42501';
  end if;
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician') then
    raise exception 'Role % is not permitted to receive collateral documents.', v_role using errcode = '42501';
  end if;
  if p_booking_id is null then
    raise exception 'A booking ID is required to record collateral.';
  end if;
  if v_doc = '' then
    raise exception 'A document number is required.';
  end if;

  select b.branch_id into v_branch from public.bookings b where b.id = p_booking_id;
  if v_branch is null or (public.auth_user_branch_id() is distinct from v_branch and v_role not in ('Owner', 'Admin')) then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  -- Review fix 2026-12-19: an evidence id is accepted only when it is linked to
  -- this same booking (directly, or through its operation session). Without this,
  -- a caller could attach another branch's or client's evidence id, and
  -- collateral_documents_v would show it to that branch's managers.
  if p_evidence_file_id is not null and not exists (
    select 1
    from public.evidence_references er
    left join public.operation_sessions os on os.id = er.session_id
    where er.evidence_file_id = p_evidence_file_id
      and coalesce(er.booking_id, os.booking_id) = p_booking_id
  ) then
    raise exception 'The evidence file is not linked to this booking.' using errcode = '42501';
  end if;

  insert into public.collateral_documents (
    client_uuid, booking_id, collateral_type, document_number,
    evidence_file_id, notes, held_by, created_by
  ) values (
    p_client_uuid, p_booking_id, p_collateral_type, v_doc,
    p_evidence_file_id, nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(), auth.uid()
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- RULING 2026-12-19: returns the collateral id and the database return time only; the document never leaves the table.
-- The return type changes from uuid, so the function is dropped and recreated (this migration has not been applied anywhere).
drop function if exists public.return_collateral_document(uuid, uuid, text);
create function public.return_collateral_document(
  p_booking_id    uuid,
  p_collateral_id uuid default null,
  p_notes         text default null
)
returns table (collateral_id uuid, returned_at_utc timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role   text := public.auth_user_role();
  v_branch uuid;
  v_id     uuid;
  v_at     timestamptz;
begin
  if auth.uid() is null or not public.auth_is_staff() then
    raise exception 'An active authenticated session is required.' using errcode = '42501';
  end if;
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician') then
    raise exception 'Role % is not permitted to return collateral documents.', v_role using errcode = '42501';
  end if;
  if p_booking_id is null then
    raise exception 'A booking ID is required to return collateral.';
  end if;

  select b.branch_id into v_branch from public.bookings b where b.id = p_booking_id;
  if v_branch is null or (public.auth_user_branch_id() is distinct from v_branch and v_role not in ('Owner', 'Admin')) then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;

  select cd.id into v_id
  from public.collateral_documents cd
  where cd.booking_id = p_booking_id
    and cd.returned_at is null
    and (p_collateral_id is null or cd.id = p_collateral_id)
  order by cd.held_at
  limit 1
  for update;

  if v_id is null then
    raise exception 'No active held collateral document found for this booking.';
  end if;

  update public.collateral_documents cd
     set returned_at = now(),
         returned_by = auth.uid(),
         notes       = case
                         when nullif(btrim(coalesce(p_notes, '')), '') is null then cd.notes
                         when nullif(btrim(coalesce(cd.notes, '')), '') is null then btrim(p_notes)
                         else cd.notes || E'\n' || btrim(p_notes)
                       end,
         updated_at  = now(),
         updated_by  = auth.uid()
   where cd.id = v_id
  returning cd.returned_at into v_at;

  return query select v_id, v_at;
end;
$$;

-- 4. Close pre-check (boolean only) -------------------------------------------
-- RULING 2026-12-19: closeRental Gate 5 reads this instead of the base table,
-- so a floor user's close pre-check is not silently answered "not held".
create or replace function public.collateral_held_for_booking(p_booking_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_role   text := public.auth_user_role();
  v_branch uuid;
begin
  if auth.uid() is null or not public.auth_is_staff() then
    raise exception 'An active authenticated session is required.' using errcode = '42501';
  end if;
  -- Review fix 2026-12-19: a yes/no answer is still information about identity
  -- collateral, so only the custody roles may ask. Driver and Accounts may not.
  if v_role not in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician') then
    raise exception 'Role % is not permitted to check collateral.', v_role using errcode = '42501';
  end if;
  select b.branch_id into v_branch from public.bookings b where b.id = p_booking_id;
  if v_branch is null or (public.auth_user_branch_id() is distinct from v_branch and public.auth_user_role() not in ('Owner', 'Admin')) then
    raise exception 'Booking not found.' using errcode = '42501';
  end if;
  return exists (
    select 1 from public.collateral_documents cd
    where cd.booking_id = p_booking_id and cd.returned_at is null
  );
end;
$$;

revoke all on function public.receive_collateral_document(uuid, uuid, public.collateral_type, text, uuid, text) from public, anon;
revoke all on function public.return_collateral_document(uuid, uuid, text) from public, anon;
revoke all on function public.collateral_held_for_booking(uuid) from public, anon;
grant execute on function public.receive_collateral_document(uuid, uuid, public.collateral_type, text, uuid, text) to authenticated;
grant execute on function public.return_collateral_document(uuid, uuid, text) to authenticated;
grant execute on function public.collateral_held_for_booking(uuid) to authenticated;

commit;

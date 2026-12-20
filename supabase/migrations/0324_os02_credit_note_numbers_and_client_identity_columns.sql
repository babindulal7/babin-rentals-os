-- =============================================================================
-- 0324_os02_credit_note_numbers_and_client_identity_columns.sql — 19 Dec 2026 (written as 0323; renumbered 20 Dec in the #668/#669/#674 consolidation)
-- OS-02 security audit, batch 3 (close-out).
--
-- 1. Credit notes. credit_notes_insert admitted Owner, Admin, Manager and
--    Accounts, and authenticated held INSERT and UPDATE on every column, so a
--    direct API call could insert a credit note with a hand-typed number and any
--    amount against any invoice. The app never writes this table: void_invoice
--    (SECURITY DEFINER) mints the number from next_document_number('credit_note')
--    and inserts the row. Now authenticated and anon hold no INSERT, UPDATE,
--    DELETE or TRUNCATE on credit_notes, and the insert policy is dropped.
--    Reading is unchanged (credit_notes_select, finance roles).
--
-- 2. Client identity columns. clients.government_id_number and clients.pan_vat
--    were readable in full by Warehouse and Technician, from the base table,
--    clients_v and client_directory_v. PERMISSIONS W10 says Warehouse sees no
--    PAN or ID documents, and `client.view_pii` is Coordinator and above plus
--    Accounts. Now:
--      - authenticated and anon lose SELECT on those two base columns (the
--        0130 pattern already used for the client money columns);
--      - clients_v shows government_id_number in full to Owner, Admin and
--        Manager and masked to the last 4 for everyone else (the same rule as
--        client_id_documents_v), and pan_vat only to money-visible roles
--        (Owner, Admin, Manager, Coordinator, Accounts; PAN prints on invoices).
--    client_directory_v reads clients_v, so it inherits both. Writes are
--    unchanged. generateProForma now reads pan_vat from clients_v.
--
-- RULING 2026-12-19: OS-02 close-out — credit note numbers are server-minted; client ID number and PAN follow W10 and client.view_pii (B-1 stricter wins, R-1219.16).
-- Not applied anywhere (N-5). Apply after 0323.
-- Revert: grant insert, update on public.credit_notes to authenticated and
-- re-create credit_notes_insert (auth_is_finance_or_admin()); grant select
-- (government_id_number, pan_vat) on public.clients to authenticated; re-create
-- clients_v with the two plain columns.
-- =============================================================================

begin;

-- 1. Credit notes
drop policy if exists credit_notes_insert on public.credit_notes;
revoke insert, update, delete, truncate on public.credit_notes from authenticated, anon;

-- 2. Client identity columns
revoke select (government_id_number, pan_vat) on public.clients from authenticated, anon;

create or replace view public.clients_v as
SELECT id,
    client_uuid,
    client_code,
    type_parent,
    org_subtype,
    name,
    phone,
    email,
        CASE
            WHEN auth_can_view_money() THEN pan_vat
            ELSE NULL::text
        END AS pan_vat,
    business_registration,
    website,
    government_id_kind,
        CASE
            WHEN government_id_number IS NULL THEN NULL::text
            WHEN auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]) THEN government_id_number
            ELSE ('••••-••••-'::text || "right"(government_id_number, 4))
        END AS government_id_number,
    address_line,
    city,
    district,
    postal_code,
    country,
    billing_address,
        CASE
            WHEN auth_can_view_money() THEN approved_credit_limit
            ELSE NULL::numeric
        END AS approved_credit_limit,
        CASE
            WHEN auth_can_view_money() THEN payment_terms
            ELSE NULL::payment_terms
        END AS payment_terms,
    client_since,
    professions,
    segments,
    source,
    referred_by_client_id,
    tags,
    preferred_contact_channels,
    marketing_photo_consent,
    notes,
    assigned_staff_id,
    status,
    deactivated_at,
    deactivated_by,
    deactivation_reason,
    merged_into_client_id,
    portal_default_language,
    created_at,
    created_by,
    updated_at,
    is_staff,
    staff_user_id,
        CASE
            WHEN auth_can_view_money() THEN account_credit
            ELSE NULL::numeric
        END AS account_credit,
    reminders_paused,
    reminders_paused_reason,
    reminders_paused_by,
    reminders_paused_at
   FROM clients
  WHERE auth_is_staff() AND auth_user_role() <> 'Driver'::system_role;

-- Post-conditions
do $$
begin
  if has_table_privilege('authenticated', 'public.credit_notes', 'INSERT')
     or has_table_privilege('authenticated', 'public.credit_notes', 'UPDATE') then
    raise exception '0324 POST-CONDITION FAILED: authenticated can still write credit_notes';
  end if;
  if has_column_privilege('authenticated', 'public.clients', 'government_id_number', 'SELECT')
     or has_column_privilege('authenticated', 'public.clients', 'pan_vat', 'SELECT') then
    raise exception '0324 POST-CONDITION FAILED: authenticated can still read clients.government_id_number or pan_vat';
  end if;
  if pg_get_viewdef('public.clients_v'::regclass) !~ 'END AS government_id_number' then
    raise exception '0324 POST-CONDITION FAILED: clients_v does not mask government_id_number';
  end if;
end $$;

commit;

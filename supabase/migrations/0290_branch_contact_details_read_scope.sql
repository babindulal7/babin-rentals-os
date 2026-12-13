-- =============================================================================
-- 0287_branch_contact_details_read_scope.sql — 12 Dec 2026
-- (Stage 2 step 2.2, rulings R-1212.10 and R-1212.11 (c), PERMISSIONS.md §3
-- "Branches" row)
--
-- ## Why
--
-- R-1212.10 closes the branch directory (Settings ▸ Branches) to everyone but
-- Owner, Admin and Manager. R-1212.11 says the database must agree.
--
-- branches_select (0022) is auth_is_staff(), and 0093 granted SELECT on every
-- column to authenticated (and anon). Every staff role can read each branch's
-- address, phone, email and PAN/VAT number over /rest/v1.
--
-- Rows are not the secret: floor screens need branch id and name (stock checks,
-- expense filters, the staff directory). The contact columns are.
--
-- ## The fix
--
-- 1. Column privileges: SELECT on address, phone, email and pan_vat_no is
--    revoked from authenticated and anon. Every other column stays readable by
--    staff under branches_select. Postgres column privileges belong to the DB
--    role, and every signed-in user is `authenticated`, so the directory and
--    the invoice header read these columns through two SECURITY DEFINER
--    functions instead:
-- 2. get_branch_directory(): the full directory, Owner / Admin / Manager only.
-- 3. get_branch_invoice_contact(p_branch_id): address, phone and email of one
--    branch, for roles that can view money (auth_can_view_money()),
--    because invoices and pro formas print them.
--
-- branches_manage (Owner/Admin/Manager, FOR ALL) and the INSERT/UPDATE column
-- grants are unchanged. No screen writes branches with a returning select.
-- SECURITY DEFINER readers (create_counter_sale, get_day_route,
-- get_rider_job_by_token) run as the owner and are unaffected.
--
-- Revert = grant select (address, phone, email, pan_vat_no) on public.branches
-- to authenticated; drop the two functions.
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1 · Contact columns leave the browser roles.
-- -----------------------------------------------------------------------------
revoke select (address, phone, email, pan_vat_no) on public.branches from anon, authenticated;
-- A table-level SELECT would re-open every column; make sure none is left.
revoke select on public.branches from anon, authenticated;
grant select (
  id, client_uuid, branch_code, name, is_headquarters, is_active,
  created_at, created_by, updated_at, updated_by
) on public.branches to authenticated;

-- -----------------------------------------------------------------------------
-- 2 · The directory, for the Branches row of §3.
-- -----------------------------------------------------------------------------
create or replace function public.get_branch_directory()
returns table (
  id uuid,
  branch_code text,
  name text,
  address text,
  phone text,
  email text,
  pan_vat_no text,
  is_headquarters boolean,
  is_active boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(public.auth_user_role()::text, '') not in ('Owner', 'Admin', 'Manager') then
    raise exception 'GATE:gate.branches.role|Only Owner, Admin and Manager can open the branch directory.'
      using errcode = '42501';
  end if;

  return query
    select b.id, b.branch_code::text, b.name::text, b.address::text, b.phone::text,
           b.email::text, b.pan_vat_no::text, b.is_headquarters, b.is_active
      from public.branches b
     order by b.branch_code;
end;
$$;

revoke all on function public.get_branch_directory() from public, anon;
grant execute on function public.get_branch_directory() to authenticated, service_role;

comment on function public.get_branch_directory() is
  'R-1212.10/11: the branch directory with contact details, Owner/Admin/Manager only.';

-- -----------------------------------------------------------------------------
-- 3 · One branch's invoice header, for money roles.
-- -----------------------------------------------------------------------------
create or replace function public.get_branch_invoice_contact(p_branch_id uuid)
returns table (address text, phone text, email text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not coalesce(public.auth_is_staff(), false) or not coalesce(public.auth_can_view_money(), false) then
    raise exception 'GATE:gate.branches.invoice_contact|Only roles that see money can load invoice branch details.'
      using errcode = '42501';
  end if;

  return query
    select b.address::text, b.phone::text, b.email::text
      from public.branches b
     where b.id = p_branch_id;
end;
$$;

revoke all on function public.get_branch_invoice_contact(uuid) from public, anon;
grant execute on function public.get_branch_invoice_contact(uuid) to authenticated, service_role;

comment on function public.get_branch_invoice_contact(uuid) is
  'R-1212.11: address, phone and email of one branch for the invoice and pro forma header. Money roles only.';

-- -----------------------------------------------------------------------------
-- 4 · Post-conditions.
-- -----------------------------------------------------------------------------
do $$
declare
  v_col text;
begin
  foreach v_col in array array['address', 'phone', 'email', 'pan_vat_no'] loop
    if has_column_privilege('authenticated', 'public.branches', v_col, 'SELECT')
       or has_column_privilege('anon', 'public.branches', v_col, 'SELECT') then
      raise exception '0290: branches.% is still readable by a browser role', v_col;
    end if;
  end loop;
  if not has_column_privilege('authenticated', 'public.branches', 'name', 'SELECT') then
    raise exception '0290: branches.name is no longer readable by staff';
  end if;
end;
$$;

commit;

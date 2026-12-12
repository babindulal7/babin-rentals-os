-- =============================================================================
-- 0285_numbering_registry_least_privilege.sql — 12 Dec 2026
-- (Stage 2 step 2.2, ruling R-1212.11 (b), PERMISSIONS.md §3 "Numbering" row)
--
-- ## Why
--
-- R-1212.9 hides the Numbering screen from Coordinator, Warehouse, Technician
-- and Driver. R-1212.11 says the database must agree, not only the menu. Today:
--
--   * number_sequences_select  = auth_is_staff()       -> every staff role reads
--   * number_sequences_all     = auth_is_staff(), FOR ALL -> every staff role can
--     INSERT / UPDATE / DELETE the counters straight over /rest/v1. A changed
--     current_value re-issues invoice or booking numbers that already exist.
--   * anon holds a SELECT grant (RLS hides the rows, the grant is still noise).
--
-- No screen writes number_sequences. lib/queries/numbering.ts is read-only and
-- says so; the only writer is next_document_number().
--
-- ## The catch
--
-- next_document_number() is SECURITY INVOKER (0089). It reads the row FOR UPDATE
-- and advances it as the caller. create_booking is also INVOKER, and
-- createStockTransfer (Warehouse) and saveDraft call the RPC straight. Narrowing
-- the table alone would break every booking and transfer made by a floor role.
--
-- ## The fix
--
-- 1. next_document_number() becomes SECURITY DEFINER with the same body and a
--    pinned search_path, so it advances the counter for any staff caller without
--    that caller holding rights on the table. A signed-in caller who is not
--    active staff (a portal client, a deactivated user) is refused, exactly as
--    RLS refused them before. Calls with no signed-in user (service_role
--    webhooks, the migration owner) keep working, as they do today through the
--    SECURITY DEFINER callers.
-- 2. number_sequences_all is dropped. Nobody but the function writes.
-- 3. number_sequences_select is narrowed to the roles the Numbering row of
--    PERMISSIONS.md §3 shows: Owner, Admin, Manager, Accounts.
-- 4. Table privileges: anon loses everything; authenticated keeps SELECT only.
--
-- Revert = re-run 0089 §1 (INVOKER body) and 0033's two policies, and
-- `grant insert, update on public.number_sequences to authenticated`.
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1 · The minting function runs as its owner.
-- -----------------------------------------------------------------------------
create or replace function public.next_document_number(p_sequence_key text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rec record;
  v_year integer := extract(year from current_date);
  v_next_val bigint;
  v_formatted text;
  v_width integer;
begin
  -- R-1212.11: a signed-in caller must be active staff. RLS used to give this
  -- refusal (the row was invisible); as a definer the function must say it.
  if auth.uid() is not null and not coalesce(public.auth_is_staff(), false) then
    raise exception 'next_document_number: only staff can mint document numbers'
      using errcode = '42501';
  end if;

  select * into v_rec from number_sequences where sequence_key = p_sequence_key for update;

  if not found then
    raise exception 'Number sequence % does not exist', p_sequence_key;
  end if;

  -- A year-less sequence must never reset on a year change: it would re-issue
  -- a number it has already handed out.
  if v_rec.include_year and v_rec.current_year <> v_year then
    v_next_val := 1;
    update number_sequences
    set current_year = v_year, current_value = 1, updated_at = now()
    where sequence_key = p_sequence_key;
  else
    v_next_val := v_rec.current_value + 1;
    update number_sequences
    set current_value = v_next_val, current_year = v_year, updated_at = now()
    where sequence_key = p_sequence_key;
  end if;

  -- Never narrower than the number itself (0089).
  v_width := greatest(v_rec.padding, length(v_next_val::text));

  if v_rec.include_year then
    v_formatted := v_rec.prefix || v_year::text || '-' || lpad(v_next_val::text, v_width, '0');
  else
    v_formatted := v_rec.prefix || lpad(v_next_val::text, v_width, '0');
  end if;

  return v_formatted;
end;
$$;

revoke execute on function public.next_document_number(text) from public, anon;
grant execute on function public.next_document_number(text) to authenticated, service_role;

comment on function public.next_document_number(text) is
  'Mints the next number of a sequence. SECURITY DEFINER since 0285 (R-1212.11): '
  'staff callers need no rights on number_sequences. A signed-in non-staff caller is refused.';

-- -----------------------------------------------------------------------------
-- 2 · Policies: read for the Numbering roles, no direct writes.
-- -----------------------------------------------------------------------------
drop policy if exists number_sequences_all on public.number_sequences;

drop policy if exists number_sequences_select on public.number_sequences;
create policy number_sequences_select on public.number_sequences
  for select
  to authenticated
  using ((select public.auth_user_role()) in ('Owner', 'Admin', 'Manager', 'Accounts'));

comment on policy number_sequences_select on public.number_sequences is
  'R-1212.11: the Numbering row of PERMISSIONS.md §3 (Owner, Admin, Manager, Accounts). '
  'Counters move only through next_document_number().';

-- -----------------------------------------------------------------------------
-- 3 · Table privileges.
-- -----------------------------------------------------------------------------
revoke all on public.number_sequences from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.number_sequences from authenticated;

-- -----------------------------------------------------------------------------
-- 4 · Post-conditions.
-- -----------------------------------------------------------------------------
do $$
begin
  if not (select prosecdef from pg_proc where oid = 'public.next_document_number(text)'::regprocedure) then
    raise exception '0285: next_document_number is not SECURITY DEFINER';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
              and tablename = 'number_sequences' and policyname = 'number_sequences_all') then
    raise exception '0285: number_sequences_all still exists';
  end if;
  if has_table_privilege('authenticated', 'public.number_sequences', 'UPDATE')
     or has_table_privilege('authenticated', 'public.number_sequences', 'INSERT')
     or has_table_privilege('anon', 'public.number_sequences', 'SELECT') then
    raise exception '0285: number_sequences still grants writes or anon reads';
  end if;
end;
$$;

commit;

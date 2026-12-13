-- =============================================================================
-- 0286_settings_business_details_read_scope.sql — 12 Dec 2026
-- (Stage 2 step 2.2, ruling R-1212.11 (a), PERMISSIONS.md §3 "General" row)
--
-- ## Why
--
-- R-1212.9 hides Settings ▸ Business (the General row) from Warehouse,
-- Technician and Driver. R-1212.11 says the database must agree.
--
-- settings_select (0158) is `auth_is_staff() and (not is_money or
-- auth_can_view_money())`, so every staff role reads every non-money key.
--
-- ## Design (chosen 12 Dec 2026, see RULINGS-2026-12-12.md R-1212.11)
--
-- Two General keys stay readable by all staff, because floor roles send them to
-- clients every day: organisationName and businessPhone fill the WhatsApp and
-- document-share templates (BookingDetail, WhatsAppShareButton, whatsappActions,
-- DocumentShareModal).
--
-- Three General keys become General-roles-only:
--   * vatNumber            (invoices, pro forma: money documents)
--   * ownerWhatsappNumber  (Daily Closing report to the owner)
--   * businessDescription  (invoice header)
-- Readers: Owner, Admin, Manager, Coordinator, Accounts. Every screen that uses
-- them is already closed to Warehouse, Technician and Driver (Law 6 money
-- gates), and settingsSync falls back to the default for a row it cannot read.
--
-- Like settings_is_money_key(), the list is code: adding a key is a migration.
-- settings_history_select is already Owner/Admin/Manager, all General roles, so
-- it needs no change.
--
-- Revert = drop the function and re-create settings_select as in 0158.
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).
-- =============================================================================

begin;

create or replace function public.settings_is_general_only_key(p_key text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select p_key in ('vatNumber', 'ownerWhatsappNumber', 'businessDescription');
$$;

revoke all on function public.settings_is_general_only_key(text) from public, anon;
grant execute on function public.settings_is_general_only_key(text) to authenticated, service_role;

comment on function public.settings_is_general_only_key(text) is
  'R-1212.11: General settings keys only the General roles (Owner, Admin, Manager, Coordinator, Accounts) may read.';

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select
  to authenticated
  using (
    auth_is_staff()
    and (not is_money or auth_can_view_money())
    and (
      not public.settings_is_general_only_key(key)
      or auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
    )
  );

comment on policy settings_select on public.settings is
  'Staff read settings. Money keys need money view (Law 6). VAT number, owner WhatsApp and '
  'business description need a General role (R-1212.11).';

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                   and tablename = 'settings' and policyname = 'settings_select'
                   and qual like '%settings_is_general_only_key%') then
    raise exception '0287: settings_select does not apply the General-only key list';
  end if;
end;
$$;

commit;

-- 0381_settings_and_audit_hardening.sql - 25 Dec 2026
-- UAT-02 Phase C (WP-P0-3 / DEC-UAT2-5 & WP-P0-4 / DEC-UAT2-6).
--
-- 1. DEC-UAT2-5: Per-key set_setting() authorization.
--    - Admin may write ONLY explicitly approved operational keys:
--      'operationalDayStart' (B26) and 'rentalIntelligenceEnabled' (R-1219.5).
--    - All other keys (including managerApprovalsToOwner, paymentHoldEnabled,
--      money keys, security keys, and any unknown/unclassified key) fail closed
--      to Owner-only.
-- 2. DEC-UAT2-6: Audit configuration & approver identity.
--    - Narrow audit_settings_update RLS to Owner-only (Admin & Manager denied;
--      audit_settings_select & audit_events_select stay Owner/Admin/Manager).
--    - Enforce authenticated actor identity (approved_by = auth_user_id()) and
--      server-stamped approved_at on damage_findings decisions, rejecting
--      spoofed approved_by values.
--
-- Revert: supabase/rollbacks/0381_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

-- =============================================================================
-- 1. WP-P0-3 (DEC-UAT2-5): Per-key set_setting() authorization
-- =============================================================================

create or replace function public.settings_admin_writable_key(p_key text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select p_key in ('operationalDayStart', 'rentalIntelligenceEnabled');
$$;

comment on function public.settings_admin_writable_key(text) is
  'DEC-UAT2-5 (0381): explicit operational keys Admin may write via set_setting(). All other keys fail closed to Owner-only.';

revoke all on function public.settings_admin_writable_key(text) from public, anon;
grant execute on function public.settings_admin_writable_key(text) to authenticated;

create or replace function public.set_setting(
  p_client_uuid uuid,
  p_key text,
  p_value jsonb,
  p_scope text default 'org',
  p_location_id uuid default null,
  p_expected_revision bigint default null,
  p_reason text default null
) returns table (setting_id uuid, value jsonb, setting_revision bigint)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_hist settings_history%rowtype;
  v_row settings%rowtype;
  v_scope text := coalesce(p_scope, 'org');
  v_val_text text;
  v_problem text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_current_revision bigint;
  v_changed_by text;
  v_role text := public.auth_user_role()::text;
begin
  -- B26 + DEC-UAT2-5: Only Owner and Admin may enter; Admin is restricted to explicit operational keys.
  if v_role is null or v_role not in ('Owner', 'Admin') then
    raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
  end if;

  if p_client_uuid is null then
    raise exception 'GATE:gate.settings.idempotency|A settings change requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z][A-Za-z0-9]{0,63}$' then
    raise exception 'GATE:gate.settings.key|Not a valid setting key.' using errcode = 'P0001';
  end if;

  -- Fail closed: Admin can only write explicitly allow-listed operational keys.
  if v_role = 'Admin' and not coalesce(public.settings_admin_writable_key(p_key), false) then
    raise exception 'GATE:gate.settings.owner_only|Only the Owner can change %.', p_key using errcode = 'P0001';
  end if;

  if p_value is null or jsonb_typeof(p_value) not in ('string', 'number', 'boolean') then
    raise exception 'GATE:gate.settings.value|A setting is a single text, number or yes/no value.' using errcode = 'P0001';
  end if;
  if v_scope not in ('org', 'location') then
    raise exception 'GATE:gate.settings.scope|Scope must be org or location.' using errcode = 'P0001';
  end if;
  if v_scope = 'location' and (p_location_id is null or not settings_location_overridable(p_key)) then
    raise exception 'GATE:gate.settings.not_overridable|This setting applies to the whole business and has no per-location override.' using errcode = 'P0001';
  end if;
  if v_scope = 'org' and p_location_id is not null then
    raise exception 'GATE:gate.settings.scope|An org setting carries no location.' using errcode = 'P0001';
  end if;

  -- Validate operationalDayStart: quarter-hour increments in HH:mm (0238, unchanged error code)
  if p_key = 'operationalDayStart' then
    v_val_text := p_value #>> '{}';
    if v_val_text is null or v_val_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception 'GATE:gate.settings.operational_day_start|Rental day start must be in HH:mm format at 15-minute increments.' using errcode = '22026';
    end if;
  end if;

  -- RULING 2026-12-12 (CFG-01 F-1): only registry keys, only within the registry bounds.
  if not settings_registry_key(p_key) then
    raise exception 'GATE:gate.settings.unknown_key|% is not a setting this build knows.', p_key using errcode = 'P0001';
  end if;
  v_problem := settings_value_problem(p_key, p_value);
  if v_problem is not null then
    raise exception 'GATE:gate.settings.value|% %.', p_key, v_problem using errcode = 'P0001';
  end if;

  if v_reason is not null and length(v_reason) > 500 then
    raise exception 'GATE:gate.settings.reason|A reason is at most 500 characters.' using errcode = 'P0001';
  end if;

  select * into v_existing_hist from settings_history h where h.client_uuid = p_client_uuid;
  if found then
    if v_existing_hist.key <> p_key or v_existing_hist.new_value <> p_value
       or v_existing_hist.scope <> v_scope or v_existing_hist.location_id is distinct from p_location_id then
      raise exception 'GATE:gate.settings.idempotency_conflict|Client UUID already belongs to a different change.' using errcode = 'P0001';
    end if;
    return query select v_existing_hist.setting_id, v_existing_hist.new_value, v_existing_hist.revision;
    return;
  end if;

  select * into v_row from settings s
   where s.key = p_key and s.scope = v_scope
     and coalesce(s.location_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(p_location_id, '00000000-0000-0000-0000-000000000000'::uuid)
   for update;

  v_current_revision := case when found then v_row.revision else 0 end;
  if p_expected_revision is not null and p_expected_revision <> v_current_revision then
    select coalesce(nullif(u.full_name, ''), 'another user') into v_changed_by from users u where u.id = v_row.updated_by;
    raise exception 'GATE:gate.settings.stale|This setting was changed by % at % (Kathmandu time) after you opened it. Their value is shown; keep it or save yours.',
      coalesce(v_changed_by, 'another user'),
      to_char(coalesce(v_row.updated_at, now()) at time zone 'Asia/Kathmandu', 'DD Mon HH24:MI')
      using errcode = 'P0001';
  end if;

  if v_current_revision > 0 then
    if v_row.value = p_value then
      return query select v_row.id, v_row.value, v_row.revision;
      return;
    end if;
    update settings s
       set value = p_value, last_client_uuid = p_client_uuid, updated_by = auth_user_id(), updated_at = now(),
           revision = s.revision + 1, last_reason = v_reason
     where s.id = v_row.id;
    return query select v_row.id, p_value, v_row.revision + 1;
  else
    insert into settings (key, value, scope, location_id, is_money, last_client_uuid, updated_by, revision, last_reason)
    values (p_key, p_value, v_scope, p_location_id, settings_is_money_key(p_key), p_client_uuid, auth_user_id(), 1, v_reason)
    returning id into v_row.id;
    return query select v_row.id, p_value, 1::bigint;
  end if;
end;
$$;

revoke all on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) from public, anon;
grant execute on function public.set_setting(uuid, text, jsonb, text, uuid, bigint, text) to authenticated;

-- =============================================================================
-- 2. WP-P0-4 (DEC-UAT2-6): Audit configuration Owner-only + damage approver ID
-- =============================================================================

drop policy if exists audit_settings_update on public.audit_settings;
create policy audit_settings_update on public.audit_settings
  for update
  using (
    auth_user_role() = 'Owner'
  )
  with check (
    auth_user_role() = 'Owner'
  );

create or replace function public.guard_damage_finding_decision()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
  v_deciding boolean;
begin
  if not public.is_direct_browser_write() then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    if NEW.approval_state <> 'Pending Approval' or NEW.approved_by is not null
       or NEW.approved_at is not null or NEW.voided_at is not null then
      raise exception 'GATE:gate.damage.starts_pending|A new damage charge waits for approval; it cannot arrive already decided. Nothing was saved.'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  if NEW.voided_at is distinct from OLD.voided_at
     and not coalesce(public.auth_can_approve_damage(OLD.estimated_cost), false) then
    raise exception 'GATE:gate.damage.void_rank|Only someone who may approve this damage charge can withdraw it. Nothing was saved.'
      using errcode = '42501';
  end if;

  v_actor := public.auth_user_id();
  v_deciding := NEW.approval_state = 'Approved'
    and NEW.approval_state is distinct from OLD.approval_state;

  if v_deciding then
    if v_actor is null then
      raise exception 'GATE:gate.damage.no_actor|Authenticated staff session required to decide a damage charge.'
        using errcode = '42501';
    end if;
    if NEW.approved_by is not null and NEW.approved_by is distinct from v_actor then
      raise exception 'GATE:gate.damage.spoofed_approver|Approver identity must match the signed-in user.'
        using errcode = '42501';
    end if;
    NEW.approved_by := v_actor;
    NEW.approved_at := now();
  elsif NEW.approval_state = 'Pending Approval' and OLD.approval_state = 'Approved' then
    -- Undoing an approval clears the recorded approver.
    NEW.approved_by := null;
    NEW.approved_at := null;
  elsif NEW.approved_by is distinct from OLD.approved_by or NEW.approved_at is distinct from OLD.approved_at then
    raise exception 'GATE:gate.damage.spoofed_approver|Approver identity and timestamp are server-managed.'
      using errcode = '42501';
  end if;

  return NEW;
end;
$$;

revoke all on function public.guard_damage_finding_decision() from public, anon, authenticated;

do $$
begin
  if not public.settings_admin_writable_key('operationalDayStart')
     or not public.settings_admin_writable_key('rentalIntelligenceEnabled')
     or public.settings_admin_writable_key('managerApprovalsToOwner')
     or public.settings_admin_writable_key('paymentHoldEnabled') then
    raise exception '0381 POST-CONDITION FAILED: settings_admin_writable_key allow-list mismatch';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.damage_findings'::regclass
      and tgname = 'a00_damage_finding_decision' and tgenabled = 'O'
  ) then
    raise exception '0381 POST-CONDITION FAILED: a00_damage_finding_decision is missing or disabled';
  end if;
end $$;

commit;

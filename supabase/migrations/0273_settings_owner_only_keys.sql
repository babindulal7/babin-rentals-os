-- ============================================================================
-- 0273_settings_owner_only_keys.sql — written 08 Dec 2026. NOT APPLIED to live (N-5).
--
-- WHY
-- ---
-- set_setting() (0238) lets Admin write any settings key (B26 gives Admin the rental day start, and no other).
-- That lets an Admin switch off the two-step sign-in requirement (twoStepAuthRequired, read by
-- auth_can_view_money() in 0267), change approval routing (managerApprovalsToOwner, managerApprovalRouting),
-- or change which settings the other staff roles see (hiddenFrom*, R-12-04-C). Those are Owner decisions:
-- set_two_step_auth_enforcement() (0267) is Owner only, and the approval routing card is Owner only.
-- B-1: where two sources disagree, the stricter one wins.
--
-- WHAT
-- ----
-- set_setting() is replaced with the same body as 0238, plus one refusal: an Admin may write only the
-- operations-rule settings listed in the guard. The Owner may write every key, as before.
--
-- O-34 (answered 8 Dec 2026): Admin may change only the operations-rule settings; money is the Owner's.
--
-- REVERT: re-create set_setting() as in 0238 (drop the added IF block).
-- RULING 2026-12-04: R-12-04-C follow-up (owner 8 Dec 2026, review of the staff settings change).
-- ============================================================================

begin;

create or replace function public.set_setting(
  p_client_uuid uuid,
  p_key text,
  p_value jsonb,
  p_scope text default 'org',
  p_location_id uuid default null
) returns table (setting_id uuid, value jsonb)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_hist settings_history%rowtype;
  v_row settings%rowtype;
  v_scope text := coalesce(p_scope, 'org');
  v_val_text text;
begin
  -- B26: Owner and Admin change operational settings; Manager is refused
  if auth_user_role() not in ('Owner', 'Admin') then
    raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
  end if;
  if p_client_uuid is null then
    raise exception 'GATE:gate.settings.idempotency|A settings change requires a client UUID.' using errcode = 'P0001';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z][A-Za-z0-9]{0,63}$' then
    raise exception 'GATE:gate.settings.key|Not a valid setting key.' using errcode = 'P0001';
  end if;
  -- O-34 (answered 8 Dec 2026): Admin may write the operations-rule settings (Settings > System > Operations rules,
  -- settings.operations_rules, canManageOperationsRules) and nothing else. Money, approval, MFA and visibility
  -- settings are the Owner's (B-1: stricter wins).
  if auth_user_role() = 'Admin' and p_key not in (
       'operationalDayStart',
       'unitAvailabilityRule', 'timeBetweenRentals', 'rentalTurnaround', 'packingTreeGrouping',
       'packingPhotosRequired', 'evidenceRetentionDays', 'resetNeededNextHours')
  then
    raise exception 'GATE:gate.settings.role|Only the Owner may change this setting.' using errcode = 'P0001';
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

  -- Validate operationalDayStart: quarter-hour increments in HH:mm
  if p_key = 'operationalDayStart' then
    v_val_text := p_value #>> '{}';
    if v_val_text is null or v_val_text !~ '^([01][0-9]|2[0-3]):(00|15|30|45)$' then
      raise exception 'GATE:gate.settings.operational_day_start|Rental day start must be in HH:mm format at 15-minute increments.' using errcode = '22026';
    end if;
  end if;

  select * into v_existing_hist from settings_history h where h.client_uuid = p_client_uuid;
  if found then
    if v_existing_hist.key <> p_key or v_existing_hist.new_value <> p_value
       or v_existing_hist.scope <> v_scope or v_existing_hist.location_id is distinct from p_location_id then
      raise exception 'GATE:gate.settings.idempotency_conflict|Client UUID already belongs to a different change.' using errcode = 'P0001';
    end if;
    return query select v_existing_hist.setting_id, v_existing_hist.new_value;
    return;
  end if;

  select * into v_row from settings s
   where s.key = p_key and s.scope = v_scope
     and coalesce(s.location_id, '00000000-0000-0000-0000-000000000000'::uuid)
       = coalesce(p_location_id, '00000000-0000-0000-0000-000000000000'::uuid)
   for update;

  if found then
    if v_row.value = p_value then
      return query select v_row.id, v_row.value;   -- no change, no history row
      return;
    end if;
    update settings
       set value = p_value, last_client_uuid = p_client_uuid, updated_by = auth_user_id(), updated_at = now()
     where id = v_row.id;
    return query select v_row.id, p_value;
  else
    insert into settings (key, value, scope, location_id, is_money, last_client_uuid, updated_by)
    values (p_key, p_value, v_scope, p_location_id, settings_is_money_key(p_key), p_client_uuid, auth_user_id())
    returning id into v_row.id;
    return query select v_row.id, p_value;
  end if;
end;
$$;

commit;

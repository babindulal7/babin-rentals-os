-- =============================================================================
-- 0303_damage_finding_decline.sql — T12-07 (reopens T5-10)
--
-- WHY
-- ---
-- The Approvals inbox offers Approve and Decline on a damage finding, but a
-- decline had nowhere to be saved: damage_approval_state holds only
-- 'Pending Approval' and 'Approved'.
--
-- RULING 2026-12-16 (R-1216.1): a decline SENDS THE FINDING BACK. The decline
-- and its reason are saved; the finding stays 'Pending Approval', so the booking
-- still cannot close (0131 gate) until a corrected charge is approved.
--
-- WHAT
-- ----
--   1. damage_findings gains decline_reason, declined_at, declined_by.
--      No enum value is added, so every gate that reads 'Pending Approval'
--      keeps holding.
--   2. A trigger owns the three columns. The app writes decline_reason only;
--      the time and the person are stamped here from the session (as 0058 does
--      for approved_by). Rank is auth_can_approve_damage(), the same rule as an
--      approval, so a NULL cost needs the Owner and R-22.8 routing applies.
--   3. Approving the finding, or changing its cost, ends the decline: the three
--      columns clear and the finding is live again. The audit row keeps it.
--   4. Every approval and decline writes one audit row (0157's function).
--   5. damage_findings_v shows the new columns. decline_reason is masked for
--      money-blind roles: it is written about a charge and can name a figure
--      (Law 6). It is not granted on the base table.
--
-- NOT APPLIED to staging or live (N-5). Apply before the app that reads these
-- columns is deployed.
-- REVERT: drop the two triggers and enforce_damage_decline(); restore the 0184
--         view. Leave the columns: nothing is deleted (Law 3).
-- =============================================================================

begin;

alter table public.damage_findings
  add column if not exists decline_reason text,
  add column if not exists declined_at timestamptz,
  add column if not exists declined_by uuid references public.users (id);

alter table public.damage_findings
  add constraint damage_findings_decline_is_whole check (
    (decline_reason is null and declined_at is null and declined_by is null)
    or (char_length(btrim(decline_reason)) >= 10
        and declined_at is not null and declined_by is not null
        and approval_state = 'Pending Approval')
  );

comment on column public.damage_findings.decline_reason is
  'R-1216.1: why the charge was sent back. The finding stays Pending Approval until a corrected charge is approved. Masked for money-blind roles in damage_findings_v.';

-- decline_reason is deliberately not granted here; read it through the view.
grant select (declined_at, declined_by) on public.damage_findings to authenticated;

create or replace function public.enforce_damage_decline()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid;
begin
  if tg_op = 'INSERT' then
    if num_nonnulls(new.decline_reason, new.declined_at, new.declined_by) > 0 then
      raise exception 'GATE:gate.damage.decline A new damage finding cannot arrive already declined.'
        using errcode = 'check_violation';
    end if;
    return new;
  end if;

  if new.decline_reason is distinct from old.decline_reason and new.decline_reason is not null then
    v_actor := auth_user_id();
    if v_actor is null then
      raise exception 'GATE:gate.damage.decline A decline must be made by a signed-in person. Nothing was saved.'
        using errcode = 'check_violation';
    end if;
    if char_length(btrim(new.decline_reason)) < 10 then
      raise exception 'GATE:gate.damage.decline_reason Give a reason of at least 10 characters.'
        using errcode = 'check_violation';
    end if;
    if old.approval_state = 'Approved' or new.approval_state = 'Approved' then
      raise exception 'GATE:gate.damage.decline This charge is already approved, so it cannot be declined.'
        using errcode = 'check_violation';
    end if;
    if old.voided_at is not null then
      raise exception 'GATE:gate.damage.decline This damage finding is voided.'
        using errcode = 'check_violation';
    end if;
    -- Otherwise a lower figure sent in the same write would lower the rank needed.
    if new.estimated_cost is distinct from old.estimated_cost then
      raise exception 'GATE:gate.damage.decline Decline the charge or change it, not both at once.'
        using errcode = 'check_violation';
    end if;
    if not auth_can_approve_damage(old.estimated_cost) then
      raise exception 'GATE:gate.damage.decline_rank Your role cannot decide this damage charge.'
        using errcode = 'insufficient_privilege';
    end if;
    new.declined_at := now();
    new.declined_by := v_actor;
    return new;
  end if;

  -- A corrected charge, or an approval, ends the decline.
  if old.decline_reason is not null
     and (new.approval_state = 'Approved' or new.estimated_cost is distinct from old.estimated_cost) then
    new.decline_reason := null;
    new.declined_at := null;
    new.declined_by := null;
    return new;
  end if;

  if (new.decline_reason, new.declined_at, new.declined_by)
     is distinct from (old.decline_reason, old.declined_at, old.declined_by) then
    raise exception 'GATE:gate.damage.decline The decline record is written by the database, not by hand.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_damage_decline() from public, anon, authenticated;

drop trigger if exists trg_damage_decline on public.damage_findings;
create trigger trg_damage_decline
  before insert or update on public.damage_findings
  for each row execute function public.enforce_damage_decline();

drop trigger if exists trg_audit_damage_decision on public.damage_findings;
create trigger trg_audit_damage_decision
  after update on public.damage_findings
  for each row
  when (old.approval_state is distinct from new.approval_state
        or old.decline_reason is distinct from new.decline_reason)
  execute function log_audit_event_actor();

create or replace view public.damage_findings_v as
select
  id,
  client_uuid,
  source,
  return_line_id,
  cleaning_queue_entry_id,
  unit_id,
  damage_type,
  description,
  severity,
  case
    when auth_can_view_money() then estimated_cost
    else null::numeric
  end as estimated_cost,
  approval_state,
  approved_by,
  approved_at,
  disposition,
  case_id,
  charge_id,
  voided_at,
  created_at,
  created_by,
  updated_at,
  repaired_at,
  repaired_by,
  repair_maintenance_id,
  repair_notes,
  declined_at,
  declined_by,
  case when auth_can_view_money() then decline_reason else null::text end as decline_reason
from public.damage_findings
where auth_is_staff();

revoke all on public.damage_findings_v from anon, public;
revoke insert, update, delete, truncate on public.damage_findings_v from authenticated;
grant select on public.damage_findings_v to authenticated;

do $$
begin
  if (select count(*) from pg_trigger
        where tgrelid = 'public.damage_findings'::regclass
          and tgname in ('trg_damage_decline', 'trg_audit_damage_decision')) <> 2 then
    raise exception '0303 post-condition failed: both decline triggers must exist.';
  end if;
  if has_column_privilege('authenticated', 'public.damage_findings', 'decline_reason', 'select') then
    raise exception '0303 post-condition failed: decline_reason is readable on the base table (Law 6).';
  end if;
end
$$;

commit;

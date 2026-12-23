-- 0365_daily_closing_counts_deposits.sql - 23 Dec 2026
-- RULING 2026-12-23 (R-1223.5, O-108): Daily Closing counts cash deposits and refunds, apart from rental revenue.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-daily-closing-deposits.mjs.
-- Revert: supabase/rollbacks/0365_revert.sql.
--
-- Expected drawer cash = cash rental payments + cash deposits received - cash deposits refunded - cash payments refunded.
-- Each is stored on its own, so collected_cash stays rental money only (Law 5).
-- expected_cash may now be below zero: a refund can be paid from cash that was in the drawer before today.

begin;

alter table public.daily_closings
  add column if not exists deposit_cash_in  bigint not null default 0,
  add column if not exists deposit_cash_out bigint not null default 0,
  add column if not exists refund_cash_out  bigint not null default 0;
comment on column public.daily_closings.deposit_cash_in  is 'Cash deposits received that day, in paisa. A liability, never revenue (0365).';
comment on column public.daily_closings.deposit_cash_out is 'Cash deposits refunded that day, in paisa (0365).';
comment on column public.daily_closings.refund_cash_out  is 'Cash rental payments refunded or corrected that day, in paisa (0365).';

alter table public.daily_closings drop constraint daily_closings_counts_sane;
alter table public.daily_closings add constraint daily_closings_counts_sane check (
  counted_cash >= 0 and pickups_count >= 0 and returns_count >= 0 and new_count >= 0
  and collected_cash >= 0 and collected_bank >= 0 and collected_card >= 0 and collected_other >= 0 and deposits_held >= 0
  and deposit_cash_in >= 0 and deposit_cash_out >= 0 and refund_cash_out >= 0);

-- The freeze listed every column by hand, so any new column would have made a void impossible.
create or replace function public.reject_update_daily_closing()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if OLD.voided_at is null and NEW.voided_at is not null then
    if to_jsonb(NEW) - array['voided_at', 'voided_by', 'void_reason'] is distinct from
       to_jsonb(OLD) - array['voided_at', 'voided_by', 'void_reason'] then
      raise exception
        'A closing may only be VOIDED, not edited: the void may set voided_at/voided_by/void_reason and nothing else. Void this one and approve a corrected closing.';
    end if;
    return NEW;
  end if;
  raise exception
    'Closing % (branch %, %) is a signed record and is immutable. Void it and approve a corrected closing instead.',
    OLD.id, OLD.branch_id, OLD.business_date;
end $$;

create or replace view public.daily_closings_v as
select
  id, client_uuid, branch_id, business_date,
  case when auth_can_view_money() then counted_cash    else null end as counted_cash,
  case when auth_can_view_money() then expected_cash   else null end as expected_cash,
  case when auth_can_view_money() then variance        else null end as variance,
  case when auth_can_view_money() then variance_reason else null end as variance_reason,
  pickups_count, returns_count, new_count,
  case when auth_can_view_money() then collected_cash  else null end as collected_cash,
  case when auth_can_view_money() then collected_bank  else null end as collected_bank,
  case when auth_can_view_money() then collected_card  else null end as collected_card,
  case when auth_can_view_money() then collected_other else null end as collected_other,
  case when auth_can_view_money() then receivables     else null end as receivables,
  case when auth_can_view_money() then deposits_held   else null end as deposits_held,
  approved_at, approved_by, created_at, voided_at, voided_by, void_reason,
  case when auth_can_view_money() then deposit_cash_in  else null end as deposit_cash_in,
  case when auth_can_view_money() then deposit_cash_out else null end as deposit_cash_out,
  case when auth_can_view_money() then refund_cash_out  else null end as refund_cash_out
from daily_closings
where auth_is_staff();

do $$ begin
  if has_column_privilege('authenticated', 'public.daily_closings', 'deposit_cash_in', 'SELECT')
     or has_column_privilege('authenticated', 'public.daily_closings', 'deposit_cash_out', 'SELECT')
     or has_column_privilege('authenticated', 'public.daily_closings', 'refund_cash_out', 'SELECT') then
    raise exception '0365: the new closing amounts are readable without the money mask.';
  end if;
end $$;

commit;

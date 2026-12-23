-- 0367_bills_are_written_by_the_system.sql - 23 Dec 2026
-- R-1223.7: closes the gaps the independent review of PR #704 left for a later branch. No rule changes; the same rules, no way around them.
--
-- WRITTEN, NOT APPLIED (N-5). Tested locally: check:pglite, check:lifecycle, scripts/test-direct-writes-and-retries.mjs.
-- Revert: supabase/rollbacks/0367_revert.sql.
--
--  1. A bill and its lines are made by the rental's own functions. A direct API call could add a bill for another client
--     to a rental, and rewrite a Draft's lines, discount or VAT rate. The app does none of these.
--  2. A damage charge of Rs 25,000 or more could be lowered first and then decided by a Manager. Lowering it is a decision
--     on the charge as it stood.
--  3. A case could arrive with, or be given, a held-deposit amount nobody holds. The app always writes 0.

-- The triggers sort last (zz_), so the older, more exact refusals still answer first.
begin;

create or replace function public.guard_bill_written_directly()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() then
    if TG_TABLE_NAME = 'invoices' and TG_OP = 'UPDATE' then
      if OLD.status <> 'Draft' or (NEW.discount_percent, NEW.vat_rate) is not distinct from (OLD.discount_percent, OLD.vat_rate) then
        return NEW;
      end if;
    end if;
    raise exception 'GATE:gate.invoice.direct_write|A bill follows its rental and is not written by hand. Change the rental instead. Nothing was saved.'
      using errcode = '42501';
  end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end $$;
revoke execute on function public.guard_bill_written_directly() from public, anon, authenticated;
create trigger zz_bill_written_directly before insert or update on public.invoices
  for each row execute function public.guard_bill_written_directly();
create trigger zz_bill_line_written_directly before insert or update or delete on public.invoice_lines
  for each row execute function public.guard_bill_written_directly();

create or replace function public.guard_damage_cost_lowered()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write() and coalesce(NEW.estimated_cost, 0) < coalesce(OLD.estimated_cost, 0)
     and not coalesce(public.auth_can_approve_damage(OLD.estimated_cost), false) then
    raise exception 'GATE:gate.damage.lower_rank|Only someone who may approve this damage charge can lower it. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_damage_cost_lowered() from public, anon, authenticated;
create trigger zz_damage_cost_lowered before update of estimated_cost on public.damage_findings
  for each row execute function public.guard_damage_cost_lowered();

create or replace function public.guard_case_held_amount()
 returns trigger language plpgsql set search_path to 'public', 'pg_temp'
as $$
begin
  if public.is_direct_browser_write()
     and NEW.deposit_held_amount is distinct from (case when TG_OP = 'INSERT' then 0 else OLD.deposit_held_amount end) then
    raise exception 'GATE:gate.case.held_amount|The deposit held comes from the deposit record, not from the case. Nothing was saved.'
      using errcode = '42501';
  end if;
  return NEW;
end $$;
revoke execute on function public.guard_case_held_amount() from public, anon, authenticated;
create trigger zz_case_held_amount before insert or update on public.cases
  for each row execute function public.guard_case_held_amount();

commit;

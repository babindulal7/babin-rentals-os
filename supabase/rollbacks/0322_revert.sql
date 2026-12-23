-- =============================================================================
-- Recovery for 0322_law6_clients_credit_guard.sql (RC22, non-destructive)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
--
-- This replaces the earlier 0322 revert. That revert dropped trg_law6_money_write_guard on clients,
-- which is the Law 6 guard that stops a money-blind caller from writing account_credit_paisa,
-- account_credit and approved_credit_limit. Removing a security control is not a recovery, so the
-- revert is retired.
--
-- What it does. It changes NO object and NO row. It:
--   1. checks that reject_money_blind_money_write() and the two clients guard triggers exist, and
--      raises before touching anything if one is missing;
--   2. re-enables trg_law6_money_write_guard and trg_store_credit_manager_only if either is disabled
--      (enabling is the safe direction; it never disables a guard);
--   3. checks the result, and raises if a guard is still disabled.
-- Repeatable: yes. Data loss: none.
-- =============================================================================

begin;

do $$
declare
  v_missing text := '';
begin
  if to_regprocedure('public.reject_money_blind_money_write()') is null then
    v_missing := v_missing || ' function reject_money_blind_money_write';
  end if;
  if (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where c.relname = 'clients' and not t.tgisinternal
         and t.tgname in ('trg_law6_money_write_guard', 'trg_store_credit_manager_only')) <> 2 then
    v_missing := v_missing || ' one or both clients guard triggers';
  end if;
  if v_missing <> '' then
    raise exception '0322 recovery failed closed; missing:%', v_missing;
  end if;
end $$;

alter table public.clients enable trigger trg_law6_money_write_guard;
alter table public.clients enable trigger trg_store_credit_manager_only;

do $$
begin
  if (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where c.relname = 'clients' and not t.tgisinternal and t.tgenabled <> 'D'
         and t.tgname in ('trg_law6_money_write_guard', 'trg_store_credit_manager_only')) <> 2 then
    raise exception '0322 recovery failed closed; a clients guard trigger is still disabled';
  end if;
end $$;

commit;

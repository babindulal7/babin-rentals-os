-- =============================================================================
-- Revert for 0322_law6_clients_credit_guard.sql (19 Dec 2026, R-1219.9).
--
-- Removes the two clients triggers that 0322 adds, and the store-credit
-- function. After this, clients has no Law 6 write guard and no Manager-and-above
-- rule for store credit (the state before 0322). Data is kept (Law 3): no row,
-- balance or limit is changed.
--
-- Does NOT drop reject_money_blind_money_write(): 0321 uses it on ten tables.
--
-- Use this only before 0321 is applied. Once 0321 is applied its clients guard is
-- 0321's, and dropping trg_law6_money_write_guard here would open the credit gap
-- again (R-1219.3). Not applied anywhere (N-5).
-- =============================================================================

begin;

drop trigger if exists trg_store_credit_manager_only on public.clients;
drop function if exists public.enforce_store_credit_manager_only();

drop trigger if exists trg_law6_money_write_guard on public.clients;

commit;

-- Reverts 0365 (R-1223.5). The three columns, the view and the void check stay: they hold signed figures, and the older
-- app ignores them. The rule that expected cash is never below zero comes
-- back, except where cash was given back, so a closing signed under 0365 can still be voided.

begin;

alter table public.daily_closings drop constraint daily_closings_counts_sane;
alter table public.daily_closings add constraint daily_closings_counts_sane check (
  counted_cash >= 0 and (expected_cash >= 0 or deposit_cash_out > 0 or refund_cash_out > 0) and pickups_count >= 0 and returns_count >= 0 and new_count >= 0
  and collected_cash >= 0 and collected_bank >= 0 and collected_card >= 0 and collected_other >= 0 and deposits_held >= 0) not valid;

commit;

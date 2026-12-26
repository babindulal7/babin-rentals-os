-- 0389_revert.sql - 26 Dec 2026
-- Rollback for 0389_expenses_payment_method.sql.
begin;

do $$
declare
  v_def text;
  v_new text := $b$and (
       e.payment_method = 'Cash'
       or (e.payment_method is null and coalesce(e.description, '') ilike '%Method: Cash%')
     );$b$;
  v_old text := $a$and coalesce(e.description, '') ilike '%Method: Cash%';$a$;
begin
  v_def := pg_get_functiondef('public.compute_daily_closing_expected_cash(uuid,date,bigint,bigint)'::regprocedure);
  if position(v_new in v_def) > 0 then
    execute replace(v_def, v_new, v_old);
  end if;
end $$;

alter table public.expenses drop constraint if exists expenses_payment_method_valid;
alter table public.expenses drop column if exists bank_account_id;
alter table public.expenses drop column if exists payment_method;

commit;

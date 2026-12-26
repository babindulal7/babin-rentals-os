-- 0389_expenses_payment_method.sql - 26 Dec 2026
-- Owner policy EXP (approved 2026-12-26): structured expense payment method.
--   - Adds nullable payment_method (historical rows remain NULL; never invented).
--   - Adds optional nullable bank_account_id (NOT mandatory).
--   - Updates compute_daily_closing_expected_cash() to use structured payment_method = 'Cash',
--     falling back to explicit 'Method: Cash' text ONLY when payment_method is NULL (legacy rows).
-- Revert: supabase/rollbacks/0389_revert.sql.
-- NOT APPLIED to staging or live Supabase (N-5).

begin;

alter table public.expenses
  add column if not exists payment_method text,
  add column if not exists bank_account_id uuid references public.bank_accounts(id);

alter table public.expenses drop constraint if exists expenses_payment_method_valid;
alter table public.expenses
  add constraint expenses_payment_method_valid
  check (
    payment_method is null
    or payment_method in ('Cash', 'Bank Transfer', 'Fonepay', 'eSewa', 'Khalti', 'Card', 'Cheque', 'Unspecified')
  );

comment on column public.expenses.payment_method is
  'EXP (2026-12-26): structured payment method. NULL for historical rows whose method is unknown (never invented).';
comment on column public.expenses.bank_account_id is
  'EXP (2026-12-26): optional bank/wallet account reference; nullable so cash/legacy expenses remain valid.';

do $$
declare
  v_def text;
  v_old text := $a$and coalesce(e.description, '') ilike '%Method: Cash%';$a$;
  v_new text := $b$and (
       e.payment_method = 'Cash'
       or (e.payment_method is null and coalesce(e.description, '') ilike '%Method: Cash%')
     );$b$;
begin
  v_def := pg_get_functiondef('public.compute_daily_closing_expected_cash(uuid,date,bigint,bigint)'::regprocedure);
  if position('e.payment_method = ''Cash''' in v_def) = 0 then
    if position(v_old in v_def) = 0 then
      raise exception '0389 patch anchor missing in compute_daily_closing_expected_cash';
    end if;
    execute replace(v_def, v_old, v_new);
  end if;
end $$;

commit;

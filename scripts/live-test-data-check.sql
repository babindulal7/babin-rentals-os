-- scripts/live-test-data-check.sql — plan step 3.4 (FINISH_PLAN_2026-12-12.md)
--
-- READ-ONLY. Counts practice, seed and test records left on a database before
-- go-live. It changes nothing: every statement is a SELECT. It prints counts and
-- codes only, never client names, phones or emails, so its output can be pasted
-- into a PR or a chat.
--
-- Run it in the Supabase SQL editor of the project to check (live:
-- sxguwvgoserhdolewibb), or with psql. Step 3.4 is done when every "*_suspect"
-- row reads 0 and each "*_total" row matches what Babin expects.
--
-- What counts as suspect:
--   * the 0082 seed corpus (booking numbers B-900 .. B-945)
--   * names or project names that read like test typing (test, demo, sample,
--     mock, dummy, training, fake, lorem) or are 1-4 letters with no space
--   * example/test email domains
--   * unit serials that are not a real serial (letters only, no digit)
--   * invoices with no invoice number (drafts never issued)

with checks(k, v) as (
  select 'bookings_total', count(*)::text from public.bookings
  union all select 'bookings_seed_0082_suspect', count(*)::text from public.bookings
    where booking_no ~ '^B-9[0-4][0-9]$'
  union all select 'bookings_testlike_project_suspect', count(*)::text from public.bookings
    where coalesce(project_name, project, '') ~* '(test|demo|sample|mock|dummy|training|fake|lorem)'
       or coalesce(project_name, project, '') ~ '^[A-Za-z]{1,4}$'
  union all select 'bookings_open_before_2026-12-01', count(*)::text from public.bookings
    where created_at < '2026-12-01' and cancelled_at is null and closed_at is null
  union all select 'clients_total', count(*)::text from public.clients
  union all select 'clients_testlike_name_suspect', count(*)::text from public.clients
    where name ~* '(test|demo|sample|mock|dummy|training|fake|example|lorem)'
  union all select 'clients_example_email_suspect', count(*)::text from public.clients
    where email ~* '@(example\.(com|org|net)|test\.|mailinator)'
  union all select 'products_total', count(*)::text from public.products
  union all select 'products_testlike_name_suspect', count(*)::text from public.products
    where name ~* '(test|demo|sample|mock|dummy|training|fake|lorem)'
  union all select 'product_units_total', count(*)::text from public.product_units
  union all select 'product_units_junk_serial_suspect', count(*)::text from public.product_units
    where serial_no is not null and serial_no !~ '[0-9]'
  union all select 'invoices_total', count(*)::text from public.invoices
  union all select 'invoices_never_numbered_suspect', count(*)::text from public.invoices
    where invoice_no is null
  union all select 'payments_total', count(*)::text from public.payments
  union all select 'payments_before_2026-12-01', count(*)::text from public.payments
    where created_at < '2026-12-01'
  union all select 'users_active_total', count(*)::text from public.users where is_active
  union all select 'users_example_email_suspect', count(*)::text from public.users
    where email ~* '@(example\.|test\.)'
  union all select 'branches_active', string_agg(branch_code, ' ' order by branch_code)
    from public.branches where is_active
  union all select 'bank_accounts_active_total', count(*)::text from public.bank_accounts where is_active
)
select k as check_name, coalesce(v, '0') as result from checks;

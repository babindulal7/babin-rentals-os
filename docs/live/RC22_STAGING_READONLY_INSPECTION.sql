-- RC22: read-only staging inspection. SELECT statements only. Run ONLY after the owner has explicitly
-- authorised read-only staging inspection, against the staging project (never production).
-- Purpose: settle the 0295 and external_holds conflicts and capture the baseline the upgrade rehearsal needs.
-- Record the output, not credentials. Do not run any statement that writes, alters or grants.

-- 1. Migration history: every recorded version and name, in order.
select version, name
  from supabase_migrations.schema_migrations
 order by version;

-- 2. The specific rows in question: 0260, 0261, 0271, 0295, 0322, and any unnumbered 2026 row.
select version, name
  from supabase_migrations.schema_migrations
 where name ilike any (array['%0260%', '%0261%', '%0271%', '%0295%', '%0322%'])
    or version like '202612%'
 order by version;

-- 3. external_holds: table, view, policies, triggers and the sync function definition.
select n.nspname, c.relname, c.relkind
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relname in ('external_holds', 'external_holds_v')
 order by 1, 2;

select polname, polcmd, pg_get_expr(polqual, polrelid) as using_expr
  from pg_policy where polrelid = 'public.external_holds'::regclass
 order by polname;

select tgname, tgenabled, pg_get_triggerdef(oid) as definition
  from pg_trigger
 where tgrelid = 'public.external_holds'::regclass and not tgisinternal
 order by tgname;

select pg_get_functiondef('public.sync_external_holds'::regproc) as sync_external_holds_definition;

-- 4. Money views and the 0303 decline column: existence and grants only (no rows).
select table_name, column_name
  from information_schema.columns
 where table_schema = 'public'
   and (table_name, column_name) in (('damage_findings_v', 'declined_at'), ('damage_findings_v', 'decline_reason'))
 order by 1, 2;

select relname, relacl
  from pg_class
 where relnamespace = 'public'::regnamespace
   and relname in ('damage_findings_v', 'purchase_requests_v', 'qr_tokens', 'document_access_tokens')
 order by relname;

-- 5. Trigger state for the 0301 and 0316 guards and the Law 6 guards (enabled or disabled).
select c.relname, t.tgname, t.tgenabled
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where not t.tgisinternal
   and t.tgname in (
     'trg_guard_quantity_pickup_total', 'trg_guard_missing_handover_after_pickup',
     'trg_sync_handover_line_from_pickup', 'trg_bind_handover_transition_session',
     'trg_invoice_lines_member_discount_ins', 'trg_invoice_lines_member_discount_upd',
     'trg_invoice_lines_member_discount_del', 'trg_booking_discounts_scope_follows_edit',
     'trg_law6_money_write_guard', 'trg_store_credit_manager_only')
 order by 1, 2;

-- POST-CHECKS for live batch 2. Prepared 18 Dec 2026 from main 506f49ecd. READ-ONLY: every statement is a single select.
-- Each statement returns rows (check, landed). Run one section after its migration. Expected after apply: every landed is true.
--
-- Baseline measured read-only on 18 Dec 2026 (before any apply):
--   staging klhmsrunqrdxjudyhnkm: 0291 all true; 0293 to 0303 every check false (67 of the 71 checks).
--   live    sxguwvgoserhdolewibb: 0291 all false (the two functions and triggers exist, but without the
--           0291 comments, so the comment-based checks read false); 0293 to 0303 every check false.
-- Both ran without error on PostgreSQL 17.11 (staging) and 17.6 (live).
-- Checks are not a replacement for the role smoke test (docs/live/ROLE_SMOKE_SHEET.md).

-- ======================================================================================
-- 0291: 0291_live_only_external_hold_conflict_checks.sql
-- ======================================================================================
select '1:check_external_hold_asset_conflict() comment and anon revoke'::text as "check",
       case
         when to_regprocedure('public.check_external_hold_asset_conflict()') is null then false
         else position('Stage 0.4 (0291)' in coalesce(obj_description(to_regprocedure('public.check_external_hold_asset_conflict()'), 'pg_proc'), '')) > 0
              and not has_function_privilege('anon', to_regprocedure('public.check_external_hold_asset_conflict()'), 'EXECUTE')
       end as landed
union all
select '2:check_reservation_external_hold_conflict() comment and anon revoke',
       case
         when to_regprocedure('public.check_reservation_external_hold_conflict()') is null then false
         else position('Stage 0.4 (0291)' in coalesce(obj_description(to_regprocedure('public.check_reservation_external_hold_conflict()'), 'pg_proc'), '')) > 0
              and not has_function_privilege('anon', to_regprocedure('public.check_reservation_external_hold_conflict()'), 'EXECUTE')
       end
union all
select '3:trigger trg_external_hold_asset_conflict on external_holds',
       exists (select 1 from pg_trigger t
                where t.tgname = 'trg_external_hold_asset_conflict'
                  and t.tgrelid = to_regclass('public.external_holds')
                  and t.tgfoid = to_regprocedure('public.check_external_hold_asset_conflict()')
                  and not t.tgisinternal
                  and t.tgenabled <> 'D'
                  and position('Stage 0.4 (0291)' in coalesce(obj_description(t.tgfoid, 'pg_proc'), '')) > 0)
union all
select '4:trigger trg_reservation_external_hold_conflict on inventory_reservations',
       exists (select 1 from pg_trigger t
                where t.tgname = 'trg_reservation_external_hold_conflict'
                  and t.tgrelid = to_regclass('public.inventory_reservations')
                  and t.tgfoid = to_regprocedure('public.check_reservation_external_hold_conflict()')
                  and not t.tgisinternal
                  and t.tgenabled <> 'D'
                  and position('Stage 0.4 (0291)' in coalesce(obj_description(t.tgfoid, 'pg_proc'), '')) > 0);

-- ======================================================================================
-- 0293: 0293_settings_server_contract.sql
-- ======================================================================================
select '0293:settings_registry_key exists'::text as "check", to_regprocedure('public.settings_registry_key(text)') is not null as landed
union all
select '0293:settings_value_problem exists', to_regprocedure('public.settings_value_problem(text, jsonb)') is not null
union all
select '0293:set_setting refuses unknown keys and bad values', exists (select 1 from pg_proc p where p.pronamespace = to_regnamespace('public') and case when p.proname = 'set_setting' and p.prokind = 'f' then position('gate.settings.unknown_key' in pg_get_functiondef(p.oid)) > 0 and position('settings_value_problem(p_key, p_value)' in pg_get_functiondef(p.oid)) > 0 else false end)
union all
select '0293:helper grants (anon closed, authenticated open)', case when to_regprocedure('public.settings_registry_key(text)') is not null and to_regprocedure('public.settings_value_problem(text, jsonb)') is not null then not has_function_privilege('anon', to_regprocedure('public.settings_registry_key(text)'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.settings_value_problem(text, jsonb)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.settings_registry_key(text)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.settings_value_problem(text, jsonb)'), 'EXECUTE') else false end;

-- ======================================================================================
-- 0294: 0294_read_booking_for_change_money_and_vat.sql
-- ======================================================================================
select '0294:read_booking_for_change returns vat_rate'::text as "check", exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.read_booking_for_change(text)') and position('''vat_rate'', b.vat_rate' in pg_get_functiondef(p.oid)) > 0) as landed
union all
select '0294:read_booking_for_change refuses Warehouse, grants kept', exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.read_booking_for_change(text)') and position('''Coordinator'')' in pg_get_functiondef(p.oid)) > 0 and position('''Warehouse''' in pg_get_functiondef(p.oid)) = 0 and not has_function_privilege('anon', p.oid, 'EXECUTE') and has_function_privilege('authenticated', p.oid, 'EXECUTE'));

-- ======================================================================================
-- 0296: 0296_booking_rules.sql
-- ======================================================================================
select '0296:rental_days_between exists'::text as "check", to_regprocedure('public.rental_days_between(timestamptz, timestamptz, integer)') is not null as landed
union all
select '0296:booking_rule_number exists', to_regprocedure('public.booking_rule_number(jsonb, numeric)') is not null
union all
select '0296:booking_rules_problem exists', to_regprocedure('public.booking_rules_problem(integer, timestamptz, timestamptz, boolean)') is not null
union all
select '0296:trg_booking_requests_booking_rules function exists', to_regprocedure('public.trg_booking_requests_booking_rules()') is not null
union all
select '0296:trg_bookings_booking_rules function exists', to_regprocedure('public.trg_bookings_booking_rules()') is not null
union all
select '0296:trigger on booking_requests', exists (select 1 from pg_trigger t where t.tgname = 'trg_booking_requests_booking_rules' and t.tgrelid = to_regclass('public.booking_requests') and t.tgfoid = to_regprocedure('public.trg_booking_requests_booking_rules()') and (t.tgtype & 7) = 7 and not t.tgisinternal)
union all
select '0296:trigger on bookings', exists (select 1 from pg_trigger t where t.tgname = 'trg_bookings_booking_rules' and t.tgrelid = to_regclass('public.bookings') and t.tgfoid = to_regprocedure('public.trg_bookings_booking_rules()') and (t.tgtype & 7) = 7 and not t.tgisinternal)
union all
select '0296:function grants (anon closed, authenticated open on two)', case when to_regprocedure('public.rental_days_between(timestamptz, timestamptz, integer)') is not null and to_regprocedure('public.booking_rule_number(jsonb, numeric)') is not null and to_regprocedure('public.booking_rules_problem(integer, timestamptz, timestamptz, boolean)') is not null and to_regprocedure('public.trg_booking_requests_booking_rules()') is not null and to_regprocedure('public.trg_bookings_booking_rules()') is not null then not has_function_privilege('anon', to_regprocedure('public.rental_days_between(timestamptz, timestamptz, integer)'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.booking_rule_number(jsonb, numeric)'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.booking_rules_problem(integer, timestamptz, timestamptz, boolean)'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.trg_booking_requests_booking_rules()'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.trg_bookings_booking_rules()'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.rental_days_between(timestamptz, timestamptz, integer)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.booking_rules_problem(integer, timestamptz, timestamptz, boolean)'), 'EXECUTE') else false end;

-- ======================================================================================
-- 0297: 0297_settings_revisions_and_reasons.sql
-- ======================================================================================
select '1:settings.revision column' as check, exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'settings' and column_name = 'revision') as landed
union all select '2:settings.last_reason column', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'settings' and column_name = 'last_reason')
union all select '3:settings_history.reason column', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'settings_history' and column_name = 'reason')
union all select '4:settings_history.revision column', exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'settings_history' and column_name = 'revision')
union all select '5:settings_write_history() copies last_reason', case when to_regprocedure('public.settings_write_history()') is not null then position('last_reason' in pg_get_functiondef(to_regprocedure('public.settings_write_history()'))) > 0 else false end
union all select '6:set_setting 7-arg carries the stale-revision check', case when to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)') is not null then position('gate.settings.stale' in pg_get_functiondef(to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)'))) > 0 else false end
union all select '7:set_setting 5-arg dropped and 7-arg present', to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid)') is null and to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)') is not null
union all select '8:set_setting 7-arg executable by authenticated, not by anon', case when to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)') is not null then has_function_privilege('authenticated', to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)'), 'EXECUTE') and not has_function_privilege('anon', to_regprocedure('public.set_setting(uuid, text, jsonb, text, uuid, bigint, text)'), 'EXECUTE') else false end;

-- ======================================================================================
-- 0298: 0298_payment_security_rpc_hardening.sql
-- ======================================================================================
select '1:payment_creation_allowed() exists, reads the JWT role, anon and authenticated denied, service_role allowed' as check, case when to_regprocedure('public.payment_creation_allowed()') is not null then position('request.jwt.claim.role' in pg_get_functiondef(to_regprocedure('public.payment_creation_allowed()'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.payment_creation_allowed()'), 'EXECUTE') and not has_function_privilege('authenticated', to_regprocedure('public.payment_creation_allowed()'), 'EXECUTE') and has_function_privilege('service_role', to_regprocedure('public.payment_creation_allowed()'), 'EXECUTE') else false end as landed
union all select '2:create_payment_intent calls payment_creation_allowed(), no EXECUTE for anon, authenticated, service_role', case when to_regprocedure('public.create_payment_intent(text, uuid, uuid, text)') is not null then position('payment_creation_allowed' in pg_get_functiondef(to_regprocedure('public.create_payment_intent(text, uuid, uuid, text)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.create_payment_intent(text, uuid, uuid, text)'), 'EXECUTE') and not has_function_privilege('authenticated', to_regprocedure('public.create_payment_intent(text, uuid, uuid, text)'), 'EXECUTE') and not has_function_privilege('service_role', to_regprocedure('public.create_payment_intent(text, uuid, uuid, text)'), 'EXECUTE') else false end
union all select '3:create_booking_payment_link calls payment_creation_allowed(), no EXECUTE for anon, authenticated, service_role', case when to_regprocedure('public.create_booking_payment_link(text, uuid)') is not null then position('payment_creation_allowed' in pg_get_functiondef(to_regprocedure('public.create_booking_payment_link(text, uuid)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.create_booking_payment_link(text, uuid)'), 'EXECUTE') and not has_function_privilege('authenticated', to_regprocedure('public.create_booking_payment_link(text, uuid)'), 'EXECUTE') and not has_function_privilege('service_role', to_regprocedure('public.create_booking_payment_link(text, uuid)'), 'EXECUTE') else false end;

-- ======================================================================================
-- 0300: 0300_identity_doc_privacy_hardening.sql
-- ======================================================================================
select '1:auth_can_access_doc_in_branch(text, uuid) exists, anon denied, authenticated allowed' as check, case when to_regprocedure('public.auth_can_access_doc_in_branch(text, uuid)') is not null then not has_function_privilege('anon', to_regprocedure('public.auth_can_access_doc_in_branch(text, uuid)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.auth_can_access_doc_in_branch(text, uuid)'), 'EXECUTE') else false end as landed
union all select '2:document_access_tokens exists with row level security on', exists(select 1 from pg_tables where schemaname = 'public' and tablename = 'document_access_tokens' and rowsecurity)
union all select '3:document_access_tokens has its three indexes', (select count(*) from pg_indexes where schemaname = 'public' and tablename = 'document_access_tokens' and indexname in ('idx_document_access_tokens_hash', 'idx_document_access_tokens_doc', 'idx_document_access_tokens_expires')) = 3
union all select '4:authenticated can select id but not token_hash', case when to_regclass('public.document_access_tokens') is not null then has_column_privilege('authenticated', 'public.document_access_tokens', 'id', 'SELECT') and not has_column_privilege('authenticated', 'public.document_access_tokens', 'token_hash', 'SELECT') else false end
union all select '5:authenticated has no direct insert, update or delete and anon has no access', case when to_regclass('public.document_access_tokens') is not null then not has_table_privilege('authenticated', 'public.document_access_tokens', 'INSERT') and not has_table_privilege('authenticated', 'public.document_access_tokens', 'UPDATE') and not has_table_privilege('authenticated', 'public.document_access_tokens', 'DELETE') and not has_any_column_privilege('anon', 'public.document_access_tokens', 'SELECT') else false end
union all select '6:policy document_access_tokens_select exists', exists(select 1 from pg_policies where schemaname = 'public' and tablename = 'document_access_tokens' and policyname = 'document_access_tokens_select')
union all select '7:create_document_access_token(text, uuid, integer, integer) branch-scoped, anon denied, authenticated allowed', case when to_regprocedure('public.create_document_access_token(text, uuid, integer, integer)') is not null then position('auth_can_access_doc_in_branch' in pg_get_functiondef(to_regprocedure('public.create_document_access_token(text, uuid, integer, integer)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.create_document_access_token(text, uuid, integer, integer)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.create_document_access_token(text, uuid, integer, integer)'), 'EXECUTE') else false end
union all select '8:verify_document_access_token(text) redeems atomically, anon denied, authenticated allowed', case when to_regprocedure('public.verify_document_access_token(text)') is not null then position('access_count < max_accesses' in pg_get_functiondef(to_regprocedure('public.verify_document_access_token(text)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.verify_document_access_token(text)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.verify_document_access_token(text)'), 'EXECUTE') else false end
union all select '9:revoke_document_access_token(uuid, text) branch-scoped, anon denied, authenticated allowed', case when to_regprocedure('public.revoke_document_access_token(uuid, text)') is not null then position('auth_can_access_doc_in_branch' in pg_get_functiondef(to_regprocedure('public.revoke_document_access_token(uuid, text)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.revoke_document_access_token(uuid, text)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.revoke_document_access_token(uuid, text)'), 'EXECUTE') else false end
union all select '10:log_collateral_document_access(uuid) branch-scoped, anon denied, authenticated allowed', case when to_regprocedure('public.log_collateral_document_access(uuid)') is not null then position('auth_can_access_doc_in_branch' in pg_get_functiondef(to_regprocedure('public.log_collateral_document_access(uuid)'))) > 0 and not has_function_privilege('anon', to_regprocedure('public.log_collateral_document_access(uuid)'), 'EXECUTE') and has_function_privilege('authenticated', to_regprocedure('public.log_collateral_document_access(uuid)'), 'EXECUTE') else false end;

-- ======================================================================================
-- 0301: 0301_partial_pickup_quantity_guards.sql
-- ======================================================================================
select '1:index idx_session_line_movements_reverses'::text as "check",
       exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'session_line_movements' and indexname = 'idx_session_line_movements_reverses') as landed
union all
select '2:view handover_pickup_totals security_invoker',
       coalesce((select 'security_invoker=true' = any (c.reloptions) from pg_class c where c.oid = to_regclass('public.handover_pickup_totals') and c.relkind = 'v'), false)
union all
select '3:column booking_stage_transitions.handover_session_id',
       exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.booking_stage_transitions') and a.attname = 'handover_session_id' and a.attnum > 0 and not a.attisdropped)
union all
select '4:function bind_handover_transition_session()',
       to_regprocedure('public.bind_handover_transition_session()') is not null
union all
select '5:trigger trg_bind_handover_transition_session',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_bind_handover_transition_session' and t.tgrelid = to_regclass('public.booking_stage_transitions') and not t.tgisinternal)
union all
select '6:view handover_resumable_sessions security_invoker',
       coalesce((select 'security_invoker=true' = any (c.reloptions) from pg_class c where c.oid = to_regclass('public.handover_resumable_sessions') and c.relkind = 'v'), false)
union all
select '7:function guard_quantity_pickup_total()',
       to_regprocedure('public.guard_quantity_pickup_total()') is not null
union all
select '8:trigger trg_guard_quantity_pickup_total',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_guard_quantity_pickup_total' and t.tgrelid = to_regclass('public.session_line_movements') and not t.tgisinternal)
union all
select '9:function guard_missing_handover_after_pickup()',
       to_regprocedure('public.guard_missing_handover_after_pickup()') is not null
union all
select '10:trigger trg_guard_missing_handover_after_pickup',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_guard_missing_handover_after_pickup' and t.tgrelid = to_regclass('public.handover_lines') and not t.tgisinternal)
union all
select '11:function sync_handover_line_from_pickup()',
       to_regprocedure('public.sync_handover_line_from_pickup()') is not null
union all
select '12:trigger trg_sync_handover_line_from_pickup',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_sync_handover_line_from_pickup' and t.tgrelid = to_regclass('public.session_line_movements') and not t.tgisinternal)
union all
select '13:function finish_handover_after_transition(uuid, uuid)',
       to_regprocedure('public.finish_handover_after_transition(uuid, uuid)') is not null
union all
select '14:four trigger functions closed to anon',
       (select count(*)
          from unnest(array[
                 to_regprocedure('public.bind_handover_transition_session()'),
                 to_regprocedure('public.guard_quantity_pickup_total()'),
                 to_regprocedure('public.guard_missing_handover_after_pickup()'),
                 to_regprocedure('public.sync_handover_line_from_pickup()')]) as f(fn)
         where fn is not null
           and not has_function_privilege('anon', fn, 'EXECUTE')) = 4
union all
select '15:finish_handover_after_transition executable by authenticated, not anon',
       case
         when to_regprocedure('public.finish_handover_after_transition(uuid, uuid)') is null then false
         else has_function_privilege('authenticated', to_regprocedure('public.finish_handover_after_transition(uuid, uuid)'), 'EXECUTE')
              and not has_function_privilege('anon', to_regprocedure('public.finish_handover_after_transition(uuid, uuid)'), 'EXECUTE')
       end
union all
select '16:both views give authenticated SELECT only and anon nothing',
       case
         when to_regclass('public.handover_pickup_totals') is null
           or to_regclass('public.handover_resumable_sessions') is null then false
         else (select coalesce(bool_and(has_table_privilege('authenticated', v.rel, 'SELECT')
                                        and not has_table_privilege('authenticated', v.rel, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                                        and not has_table_privilege('anon', v.rel, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')), false)
                 from (values (to_regclass('public.handover_pickup_totals')), (to_regclass('public.handover_resumable_sessions'))) as v(rel))
       end;

-- ======================================================================================
-- 0302: 0302_dual_purpose_qr_tokens.sql
-- ======================================================================================
select '1:table public.qr_tokens'::text as "check",
       to_regclass('public.qr_tokens') is not null as landed
union all
select '2:index qr_tokens_one_active_per_entity_idx',
       exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'qr_tokens' and indexname = 'qr_tokens_one_active_per_entity_idx')
union all
select '3:index qr_tokens_entity_lookup_idx',
       exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'qr_tokens' and indexname = 'qr_tokens_entity_lookup_idx')
union all
select '4:row level security on qr_tokens',
       coalesce((select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.qr_tokens')), false)
union all
select '5:policy qr_tokens_staff_read',
       exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'qr_tokens' and policyname = 'qr_tokens_staff_read')
union all
select '6:function resolve_public_qr_token(text) body reads inventory_categories',
       case
         when to_regprocedure('public.resolve_public_qr_token(text)') is null then false
         else position('inventory_categories' in pg_get_functiondef(to_regprocedure('public.resolve_public_qr_token(text)'))) > 0
       end
union all
select '7:resolve_public_qr_token(text) executable by anon and authenticated',
       case
         when to_regprocedure('public.resolve_public_qr_token(text)') is null then false
         else has_function_privilege('anon', to_regprocedure('public.resolve_public_qr_token(text)'), 'EXECUTE')
              and has_function_privilege('authenticated', to_regprocedure('public.resolve_public_qr_token(text)'), 'EXECUTE')
       end
union all
select '8:qr_tokens anon no privilege, authenticated SELECT',
       case
         when to_regclass('public.qr_tokens') is null then false
         else not has_table_privilege('anon', to_regclass('public.qr_tokens'), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
              and has_table_privilege('authenticated', to_regclass('public.qr_tokens'), 'SELECT')
       end;

-- ======================================================================================
-- 0303: 0303_damage_finding_decline.sql
-- ======================================================================================
select '1:damage_findings columns decline_reason, declined_at, declined_by'::text as "check",
       (select count(*) from pg_attribute a
         where a.attrelid = to_regclass('public.damage_findings')
           and a.attname in ('decline_reason', 'declined_at', 'declined_by')
           and a.attnum > 0 and not a.attisdropped) = 3 as landed
union all
select '2:constraint damage_findings_decline_is_whole',
       exists (select 1 from pg_constraint k where k.conname = 'damage_findings_decline_is_whole' and k.conrelid = to_regclass('public.damage_findings'))
union all
select '3:function enforce_damage_decline()',
       to_regprocedure('public.enforce_damage_decline()') is not null
union all
select '4:trigger trg_damage_decline',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_damage_decline' and t.tgrelid = to_regclass('public.damage_findings') and not t.tgisinternal)
union all
select '5:trigger trg_audit_damage_decision fires on decline_reason',
       exists (select 1 from pg_trigger t where t.tgname = 'trg_audit_damage_decision' and t.tgrelid = to_regclass('public.damage_findings') and not t.tgisinternal and position('decline_reason' in pg_get_triggerdef(t.oid)) > 0)
union all
select '6:damage_findings_v exposes the three decline columns, authenticated SELECT only',
       case
         when (select count(*) from pg_attribute a
                where a.attrelid = to_regclass('public.damage_findings_v')
                  and a.attname in ('decline_reason', 'declined_at', 'declined_by')
                  and a.attnum > 0 and not a.attisdropped) < 3 then false
         else has_table_privilege('authenticated', to_regclass('public.damage_findings_v'), 'SELECT')
              and not has_table_privilege('authenticated', to_regclass('public.damage_findings_v'), 'INSERT, UPDATE, DELETE, TRUNCATE')
              and not has_table_privilege('anon', to_regclass('public.damage_findings_v'), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
       end
union all
select '7:base table decline_reason hidden from authenticated, declined_at and declined_by readable',
       case
         when (select count(*) from pg_attribute a
                where a.attrelid = to_regclass('public.damage_findings')
                  and a.attname in ('decline_reason', 'declined_at', 'declined_by')
                  and a.attnum > 0 and not a.attisdropped) < 3 then false
         else not has_column_privilege('authenticated', to_regclass('public.damage_findings'), 'decline_reason', 'SELECT')
              and has_column_privilege('authenticated', to_regclass('public.damage_findings'), 'declined_at', 'SELECT')
              and has_column_privilege('authenticated', to_regclass('public.damage_findings'), 'declined_by', 'SELECT')
       end
union all
select '8:enforce_damage_decline() closed to anon and authenticated',
       case
         when to_regprocedure('public.enforce_damage_decline()') is null then false
         else not has_function_privilege('anon', to_regprocedure('public.enforce_damage_decline()'), 'EXECUTE')
              and not has_function_privilege('authenticated', to_regprocedure('public.enforce_damage_decline()'), 'EXECUTE')
       end;


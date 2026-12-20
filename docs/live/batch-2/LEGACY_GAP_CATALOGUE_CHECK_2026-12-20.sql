-- LEGACY GAP CATALOGUE CHECK, for O-62 (a). Prepared 20 Dec 2026. READ-ONLY: one select inside a read-only transaction, then rollback.
-- RULING 2026-12-20: O-62 (a), a read-only catalogue check of the six legacy number gaps (0059, 0060, 0069, 0073, 0081, 0082). It applies and repairs nothing.
--
-- Not run. No agent ran this, and no database was read for it. Babin runs it in the SQL editor against each project.
-- Not covered by scripts/catalogue-readonly-analysis.mjs: that script counts sample-catalogue rows and does not check any gap migration.
--
-- One row per effect each gap migration in supabase/migrations/ creates or changes. present = true means the object, grant, policy, row or data shape is in place now.
-- Notes on reading the result:
--   * The two 0081 'data post-condition' rows are the post-conditions the file itself enforces. true means no retired-shape number is left; it does not prove the 0081 rewrite ran.
--   * The 0082 rows find the seed by its project label. Bookings cannot be deleted (Law 3), so a cancelled seed row still reads present.
--   * The 0060 row finds the Owner staff row by the id written in that file.
--   * A gap applied under another number (O-62 (c)) shows true here; a gap never applied shows false.

begin read only;

select '0059'::text as gap, 'policy alter'::text as object_kind,
       'public.users policy users_select_own (reads app.current_user_id, then auth.uid())'::text as object_name,
       exists (select 1 from pg_policies
                where schemaname = 'public' and tablename = 'users' and policyname = 'users_select_own'
                  and qual ilike '%app.current_user_id%' and qual ilike '%auth.uid()%') as present
union all
select '0060', 'row',
       'public.users row for the Owner id 5c72aaa6-d77b-4bc3-a367-bf17c9aa80cb (Owner, active)',
       exists (select 1 from public.users
                where id = '5c72aaa6-d77b-4bc3-a367-bf17c9aa80cb'::uuid and primary_role = 'Owner' and is_active)
union all
select '0069', 'function', 'public.auth_can_approve_purchase()',
       to_regprocedure('public.auth_can_approve_purchase()') is not null
union all
select '0069', 'function comment', 'public.auth_can_approve_purchase()',
       coalesce(obj_description(to_regprocedure('public.auth_can_approve_purchase()'), 'pg_proc') like 'Owner and Manager only%', false)
union all
select '0069', 'grant', 'public.auth_can_approve_purchase() to authenticated',
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.auth_can_approve_purchase()'), 'EXECUTE'), false)
union all
select '0069', 'revoke', 'public.auth_can_approve_purchase() not executable by PUBLIC',
       to_regprocedure('public.auth_can_approve_purchase()') is not null
       and not exists (select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        where p.oid = to_regprocedure('public.auth_can_approve_purchase()')
                          and a.grantee = 0 and a.privilege_type = 'EXECUTE')
union all
select '0069', 'policy', 'public.purchase_requests policy purchase_requests_approval_rank (RESTRICTIVE, UPDATE)',
       exists (select 1 from pg_policies
                where schemaname = 'public' and tablename = 'purchase_requests'
                  and policyname = 'purchase_requests_approval_rank'
                  and permissive = 'RESTRICTIVE' and cmd = 'UPDATE'
                  and with_check ilike '%auth_can_approve_purchase%')
union all
select '0069', 'policy comment', 'public.purchase_requests policy purchase_requests_approval_rank',
       exists (select 1 from pg_policy pol join pg_class c on c.oid = pol.polrelid
                where c.relname = 'purchase_requests' and c.relnamespace = 'public'::regnamespace
                  and pol.polname = 'purchase_requests_approval_rank'
                  and obj_description(pol.oid, 'pg_policy') like 'RESTRICTIVE so it ANDs%')
union all
select '0073', 'function body', 'public.auth_user_role() reads app.current_user_id and auth.uid()',
       coalesce(position('app.current_user_id' in pg_get_functiondef(to_regprocedure('public.auth_user_role()'))) > 0
            and position('auth.uid()' in pg_get_functiondef(to_regprocedure('public.auth_user_role()'))) > 0, false)
union all
select '0073', 'revoke', 'public.auth_user_role() not executable by PUBLIC',
       to_regprocedure('public.auth_user_role()') is not null
       and not exists (select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                        where p.oid = to_regprocedure('public.auth_user_role()')
                          and a.grantee = 0 and a.privilege_type = 'EXECUTE')
union all
select '0073', 'grant', 'public.auth_user_role() to authenticator',
       case when exists (select 1 from pg_roles where rolname = 'authenticator')
            then coalesce(has_function_privilege('authenticator', to_regprocedure('public.auth_user_role()'), 'EXECUTE'), false)
            else false end
union all
select '0073', 'grant', 'public.auth_user_role() to anon',
       coalesce(has_function_privilege('anon', to_regprocedure('public.auth_user_role()'), 'EXECUTE'), false)
union all
select '0073', 'grant', 'public.auth_user_role() to authenticated',
       coalesce(has_function_privilege('authenticated', to_regprocedure('public.auth_user_role()'), 'EXECUTE'), false)
union all
select '0073', 'grant', 'public.auth_user_role() to service_role',
       coalesce(has_function_privilege('service_role', to_regprocedure('public.auth_user_role()'), 'EXECUTE'), false)
union all
select '0081', 'sequence', 'number_sequences membership (prefix M-, ruled shape)',
       exists (select 1 from number_sequences
                where sequence_key = 'membership' and prefix = 'M-' and padding = 1 and include_year = false)
union all
select '0081', 'sequence', 'number_sequences quote (prefix Q-, ruled shape)',
       exists (select 1 from number_sequences
                where sequence_key = 'quote' and prefix = 'Q-' and padding = 1 and include_year = false)
union all
select '0081', 'sequence', 'number_sequences bundle (prefix BND-, ruled shape)',
       exists (select 1 from number_sequences
                where sequence_key = 'bundle' and prefix = 'BND-' and padding = 1 and include_year = false)
union all
select '0081', 'sequence reshape', 'number_sequences deposit (padding 1, no year)',
       exists (select 1 from number_sequences
                where sequence_key = 'deposit' and padding = 1 and include_year = false)
union all
select '0081', 'sequence reshape', 'number_sequences expense (padding 1, no year)',
       exists (select 1 from number_sequences
                where sequence_key = 'expense' and padding = 1 and include_year = false)
union all
select '0081', 'data post-condition', 'security_deposits: no deposit_no outside the DEP-n shape',
       not exists (select 1 from security_deposits where deposit_no !~ '^DEP-[0-9]+$')
union all
select '0081', 'data post-condition', 'expenses: no expense_no in the retired four-segment shape',
       not exists (select 1 from expenses where expense_no ~ '^EXP-[0-9]{4}-[0-9]+$')
union all
select '0082', 'seed rows', 'public.bookings with project = Seed corpus — operational stages (0076)',
       exists (select 1 from bookings where project = 'Seed corpus — operational stages (0076)')
union all
select '0082', 'seed rows', 'public.booking_lines on those seeded bookings',
       exists (select 1 from booking_lines bl join bookings b on b.id = bl.booking_id
                where b.project = 'Seed corpus — operational stages (0076)');

rollback;

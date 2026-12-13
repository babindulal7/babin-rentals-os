-- 0276_rls_initplan_wrap_auth_calls.sql
--
-- Backend audit 2026-12-10, Supabase lint 0003 (auth_rls_initplan): 17 policies
-- call auth.uid() / current_setting() bare, so Postgres re-evaluates them for
-- every row. Wrapping each call as `(select ...)` turns it into an InitPlan,
-- evaluated once per statement. The predicate's truth value is unchanged.
--
-- Generated from the built chain (pg_policies) with one mechanical rewrite;
-- only USING / WITH CHECK change; roles and commands are untouched.
--
-- RULING 2026-12-10: performance only; no access change.
-- Revert = re-run the previous policy definitions (the rewrite is the only diff).
-- Do NOT apply to a live project without Babin's approval and a backup (N-5).

alter policy booking_stage_transitions_insert on public.booking_stage_transitions
  with check (((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role, 'Technician'::system_role])) AND (actor_id = (NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid)));

alter policy calendar_feed_tokens_admin_read on public.calendar_feed_tokens
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND u.is_active AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role]))))));

alter policy delivery_job_events_authenticated_read on public.delivery_job_events
  using ((((select auth.uid()) IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM delivery_jobs j
  WHERE (j.id = delivery_job_events.job_id)))));

alter policy delivery_job_links_staff_read on public.delivery_job_links
  using ((((select auth.uid()) IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM (delivery_jobs j
     JOIN users u ON (((u.id = (select auth.uid())) AND u.is_active)))
  WHERE ((j.id = delivery_job_links.job_id) AND ((u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role])) OR ((u.primary_role = ANY (ARRAY['Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])) AND (u.branch_id = j.branch_id))))))));

alter policy delivery_jobs_authenticated_read on public.delivery_jobs
  using ((((select auth.uid()) IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND u.is_active AND ((u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role])) OR ((u.primary_role = ANY (ARRAY['Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])) AND (u.branch_id = delivery_jobs.branch_id)) OR ((u.primary_role = 'Driver'::system_role) AND (delivery_jobs.assigned_driver_id = u.id))))))));

alter policy delivery_zones_insert_manager_plus on public.delivery_zones
  with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))))));

alter policy delivery_zones_read_staff on public.delivery_zones
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role, 'Technician'::system_role, 'Driver'::system_role, 'Accounts'::system_role]))))));

alter policy delivery_zones_update_manager_plus on public.delivery_zones
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))))))
  with check ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))))));

alter policy external_holds_staff_write on public.external_holds
  using ((EXISTS ( SELECT 1
   FROM users u
  WHERE ((u.id = (select auth.uid())) AND u.is_active AND (u.primary_role = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role]))))));

alter policy portal_sessions_self_read on public.portal_sessions
  using ((portal_user_id IN ( SELECT portal_users.id
   FROM portal_users
  WHERE (portal_users.auth_user_id = (select auth.uid())))));

alter policy rental_drafts_insert on public.rental_drafts
  with check (((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])) AND (branch_id = auth_user_branch_id()) AND (created_by = COALESCE((NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid, (select auth.uid()))) AND (updated_by = COALESCE((NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid, (select auth.uid())))));

alter policy rental_drafts_update on public.rental_drafts
  using ((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])))
  with check (((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])) AND (updated_by = COALESCE((NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid, (select auth.uid())))));

alter policy team_notes_insert_staff on public.team_notes
  with check ((auth_is_staff() AND (author_id = COALESCE((select auth.uid()), auth_user_id()))));

alter policy timesheets_insert on public.timesheets
  with check ((user_id = (NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid));

alter policy timesheets_select on public.timesheets
  using (((user_id = (NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid) OR (auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))));

alter policy timesheets_update on public.timesheets
  using (((user_id = (NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid) OR (auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))))
  with check (((user_id = (NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid) OR (auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role]))));

alter policy users_self_read on public.users
  using ((id = COALESCE((NULLIF((select current_setting('app.current_user_id'::text, true)), ''::text))::uuid, (select auth.uid()))));

do $verify$
declare
  v_bad int;
begin
  -- Strip every wrapped call, then look for any bare call left in the 17 policies
  -- this file rewrites. (Eight client policies are wrapped later by
  -- 20261124223115, which sorts after this file, so they are out of scope here.)
  select count(*) into v_bad
    from (
      select regexp_replace(
               regexp_replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                              'select (auth\.(uid|role|jwt)\(\))', '', 'gi'),
               'select current_setting\([^()]*\)', '', 'gi') as rest
        from pg_policies where schemaname = 'public'
         and (tablename, policyname) in (
          ('booking_stage_transitions','booking_stage_transitions_insert'),
          ('calendar_feed_tokens','calendar_feed_tokens_admin_read'),
          ('delivery_job_events','delivery_job_events_authenticated_read'),
          ('delivery_job_links','delivery_job_links_staff_read'),
          ('delivery_jobs','delivery_jobs_authenticated_read'),
          ('delivery_zones','delivery_zones_insert_manager_plus'),
          ('delivery_zones','delivery_zones_read_staff'),
          ('delivery_zones','delivery_zones_update_manager_plus'),
          ('external_holds','external_holds_staff_write'),
          ('portal_sessions','portal_sessions_self_read'),
          ('rental_drafts','rental_drafts_insert'),
          ('rental_drafts','rental_drafts_update'),
          ('team_notes','team_notes_insert_staff'),
          ('timesheets','timesheets_insert'),
          ('timesheets','timesheets_select'),
          ('timesheets','timesheets_update'),
          ('users','users_self_read'))
    ) x
   where rest ~* '(auth\.(uid|role|jwt)\(\)|current_setting\()';
  if v_bad > 0 then
    raise exception '0276 verify: % of the 17 policies still call auth.*()/current_setting() without a SELECT wrapper', v_bad;
  end if;
end
$verify$;

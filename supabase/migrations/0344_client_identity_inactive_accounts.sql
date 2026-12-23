begin;

-- =============================================================================
-- 0344_client_identity_inactive_accounts.sql
-- N-5: not applied to staging or live. Babin applies after the backup step.
--
-- 0330 lets only the Client role resolve to a client. auth_user_role() returns 'Client' for any
-- deactivated or inactive user, so a deactivated staff account whose email matched a client's email
-- still resolved to that client. A users row that is staff, deactivated or inactive now resolves to
-- no client. An identity with no users row is unchanged.
--
-- Signature and grants are unchanged. Revert: supabase/rollbacks/0344_revert.sql.
-- =============================================================================

create or replace function public.auth_client_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select resolved.client_id
    from (
      select p.client_id, 1 as priority
        from portal_users p
       where (p.auth_user_id = auth_user_id() or p.id = auth_user_id())
         and p.status = 'Active'
         and p.deactivated_at is null
      union all
      select p.client_id, 2
        from portal_users p
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(p.email))
       where p.status = 'Active'
         and p.deactivated_at is null
      union all
      select c.id, 3
        from clients c
        join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(c.email))
       where c.deactivated_at is null
         and not exists (
           select 1
             from portal_users s
            where (s.auth_user_id = auth_user_id()
                   or s.id = auth_user_id()
                   or lower(btrim(s.email)) = lower(btrim(c.email)))
              and (s.status <> 'Active' or s.deactivated_at is not null)
         )
    ) resolved
   where (select public.auth_user_role()) = 'Client'
     /* 22 Dec 2026: an inactive account resolves to no client. auth_user_role() reads
        'Client' for it, so the role test above does not stop deactivated staff. */
     and not exists (
       select 1
         from users x
        where x.id = auth_user_id()
          and (x.primary_role <> 'Client' or x.deactivated_at is not null or x.is_active is not true)
     )
   order by resolved.priority
   limit 1;
$$;

commit;

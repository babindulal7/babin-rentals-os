begin;

-- Revert for 0344: restores the 0330 body. That body lets a deactivated staff account whose email
-- matches a client resolve to that client again.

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
   order by resolved.priority
   limit 1;
$$;

commit;

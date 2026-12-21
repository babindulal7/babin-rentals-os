-- =============================================================================
-- 0330_revert.sql — restores the 0110 body of auth_client_id().
-- Run only if 0330 must be backed out. It reopens the two gaps R-1221.9 closes:
-- a Deactivated portal identity resolving to its client through the email branch,
-- and a staff account resolving to a client by a shared email.
-- =============================================================================

begin;

create or replace function public.auth_client_id()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.client_id
    from portal_users p
   where (p.auth_user_id = auth_user_id() or p.id = auth_user_id())
     and p.status = 'Active'
     and p.deactivated_at is null
  union all
  select p.client_id
    from portal_users p
    join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(p.email))
   where p.status = 'Active'
     and p.deactivated_at is null
  union all
  select c.id
    from clients c
    join users u on u.id = auth_user_id() and lower(btrim(u.email)) = lower(btrim(c.email))
   where c.deactivated_at is null
  limit 1;
$$;

commit;

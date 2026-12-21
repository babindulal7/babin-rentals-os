begin;

-- =============================================================================
-- 0330_client_identity_suspended_and_role_gate.sql
-- RC-16 (21 Dec 2026), R-1221.9. Written, numbered, tested locally under PGlite.
-- N-5: not applied to staging or live. Babin applies after the backup step.
--
-- auth_client_id() resolves the client an authenticated identity may act for. 0110 left two gaps:
--   1. The client-by-email branch (branch 3) checked only clients.deactivated_at. An identity whose
--      portal row had been Deactivated still resolved to the client through that branch.
--   2. Nothing checked the role. A staff account whose users.email matched a client's email resolved
--      to that client, and every policy that compares client_id to auth_client_id() then admitted the
--      staff account to the client's rows, whatever the staff role.
--
-- After this migration:
--   * Only the Client role resolves to a client. Staff never do, whatever their email.
--   * An identity with a portal row that is not Active (Invited or Deactivated), matched by auth user,
--     portal id or email, resolves to no client through any branch.
--   * Branches 1 and 2 resolve as before: an Active, not-deactivated portal row.
--
-- Signature, return type, language, security definer and search_path are unchanged, so every policy
-- and view that calls auth_client_id() keeps its definition. Only the body changes.
--
-- Revert: supabase/rollbacks/0330_revert.sql restores the 0110 body.
-- RULING 2026-12-21 (RC-16): R-1221.9 (see RULINGS-2026-12-21.md).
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
   order by resolved.priority
   limit 1;
$$;

comment on function public.auth_client_id() is
  'Resolves the clients.id uuid for the current auth identity. Only the Client role resolves to a client '
  '(0330, R-1221.9): staff never do, whatever their email. An identity with a portal row that is not Active '
  'resolves to no client through any branch. Returns null for unauthenticated users and unbound identities.';

commit;

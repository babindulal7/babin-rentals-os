-- =============================================================================
-- Recovery for 0300_identity_doc_privacy_hardening.sql (RC22, non-destructive)
-- NOT a migration. check:pglite and the planner never run this file. Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts (rows and grants before and after).
--
-- This replaces the earlier destructive revert, which dropped public.document_access_tokens and
-- every share-token row with it. That revert is retired. This file drops nothing and rewrites no rows.
--
-- What it does (quarantine). Token records stay where they are, hashed, with their audit trail.
-- The file removes every privilege that public, anon and authenticated hold on the token table and
-- on the five 0300 functions, so no share token can be created, verified, revoked or read through
-- the API. RLS stays on. The functions stay in place, so a later re-grant restores the feature
-- without moving any data.
--
-- Order: the object check runs first and raises if anything the quarantine names is missing. Only
-- then are privileges removed, and the privilege check runs last.
-- Data loss: none. Repeatable: yes. Application impact: none. No src/ or supabase/functions/ code
-- calls these functions or reads the table (checked on the RC22 branch).
-- To switch the feature back on: re-run the grant statements in 0300_identity_doc_privacy_hardening.sql.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.document_access_tokens') is null then
    raise exception '0300 recovery failed closed; missing table document_access_tokens';
  end if;
  if to_regprocedure('public.create_document_access_token(text,uuid,integer,integer)') is null
     or to_regprocedure('public.verify_document_access_token(text)') is null
     or to_regprocedure('public.revoke_document_access_token(uuid,text)') is null
     or to_regprocedure('public.log_collateral_document_access(uuid)') is null
     or to_regprocedure('public.auth_can_access_doc_in_branch(text,uuid)') is null then
    raise exception '0300 recovery failed closed; a 0300 function is missing';
  end if;
end $$;

revoke all on public.document_access_tokens from public, anon, authenticated;

revoke all on function public.create_document_access_token(text, uuid, integer, integer) from public, anon, authenticated;
revoke all on function public.verify_document_access_token(text) from public, anon, authenticated;
revoke all on function public.revoke_document_access_token(uuid, text) from public, anon, authenticated;
revoke all on function public.log_collateral_document_access(uuid) from public, anon, authenticated;
revoke all on function public.auth_can_access_doc_in_branch(text, uuid) from public, anon, authenticated;

-- Fail closed: if a non-owner role keeps a privilege, the whole recovery rolls back.
do $$
begin
  if exists (
    select 1
      from pg_class c, aclexplode(c.relacl) a
     where c.oid = 'public.document_access_tokens'::regclass
       and a.grantee in (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
  ) then
    raise exception '0300 recovery: a non-owner role still holds a privilege on document_access_tokens';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.document_access_tokens'::regclass) then
    raise exception '0300 recovery: RLS is off on document_access_tokens';
  end if;
  if has_function_privilege('anon', 'public.verify_document_access_token(text)', 'execute')
     or has_function_privilege('authenticated', 'public.verify_document_access_token(text)', 'execute')
     or has_function_privilege('anon', 'public.create_document_access_token(text, uuid, integer, integer)', 'execute')
     or has_function_privilege('authenticated', 'public.create_document_access_token(text, uuid, integer, integer)', 'execute') then
    raise exception '0300 recovery: a token function is still executable by anon or authenticated';
  end if;
end $$;

commit;

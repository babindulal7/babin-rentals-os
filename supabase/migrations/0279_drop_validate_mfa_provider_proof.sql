-- 0279: remove public.validate_mfa_provider_proof(text, text) (O-34).
-- The function exists only on production; no repository migration creates it and nothing in the app calls it.
-- Its production body returns valid=true for any 6-character code, so it proves nothing about an authenticator.
-- Real proof is Supabase Auth's own challenge and verify, which record_staff_mfa_enrolment checks against auth.mfa_factors (0269).
-- Production revoked EXECUTE from authenticated on 10 Dec 2026 (o34_revoke_validate_mfa_provider_proof_from_authenticated).
-- RULING 2026-12-12: O-34 answered "Do both" (Babin) — drop it so nobody can grant it back by mistake.
-- Revert: the production body is kept in the rollback notes; recreate it with EXECUTE revoked from public, anon and authenticated.

begin;

drop function if exists public.validate_mfa_provider_proof(text, text);

do $verify$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'validate_mfa_provider_proof'
  ) then
    raise exception '0279 verify: public.validate_mfa_provider_proof still exists';
  end if;
end
$verify$;

commit;

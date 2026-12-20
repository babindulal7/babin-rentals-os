-- =============================================================================
-- Revert for 0300_identity_doc_privacy_hardening.sql
-- NOT a migration. check:pglite and the planner never run this file.
-- Babin reviews it before any use (O-61, live batch 2). Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts (catalogue fingerprint before the
-- forward file equals the fingerprint after the revert).
-- Every object 0300 creates is new, so the revert drops them. Nothing it replaces needs restoring.
--
-- Data loss: rows in public.document_access_tokens are discarded with the table. Every share token
-- issued by 0300 stops working once this file runs. Audit rows in public.audit_events written by the
-- 0300 functions are kept, because the audit log is append-only (Law 4).
--
-- This revert does not restore the identity-document read scope. PERMISSIONS §10 ("hidden from Floor
-- and Driver") is still not built after 0300 and after this revert (open build item, PROGRESS 18 Dec 2026, Remaining).
-- =============================================================================

begin;

-- RULING 2026-12-21 (Duet consolidation, review F-05; plan DUET-02 "prefer non-destructive"): this revert
-- drops document_access_tokens. It now refuses to run while that holds data, so a revert can never silently delete it.
-- Babin decides whether a data-holding database is ever reverted this way (D-2 in
-- docs/release/duet/09_OWNER_DECISIONS.md). Revert of this guard = delete this do-block.
do $guard$
begin
  if to_regclass('public.document_access_tokens') is not null and exists (select 1 from public.document_access_tokens) then
    raise exception '0300_revert REFUSED: public.document_access_tokens has rows; reverting would delete it. Use forward recovery, or get Babin''s decision (D-2) first.';
  end if;
end
$guard$;

drop policy if exists document_access_tokens_select on public.document_access_tokens;
drop function if exists public.log_collateral_document_access(uuid);
drop function if exists public.revoke_document_access_token(uuid, text);
drop function if exists public.verify_document_access_token(text);
drop function if exists public.create_document_access_token(text, uuid, integer, integer);
drop function if exists public.auth_can_access_doc_in_branch(text, uuid);
drop table if exists public.document_access_tokens;

commit;

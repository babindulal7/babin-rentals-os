-- 0383_revert.sql
-- Reverts 0383_auth_login_lockout.sql.

begin;

drop function if exists public.record_login_attempt(text, boolean);
drop function if exists public.check_login_lockout(text);
drop function if exists public.normalize_email_hash(text);
drop table if exists public.auth_login_attempts;

commit;

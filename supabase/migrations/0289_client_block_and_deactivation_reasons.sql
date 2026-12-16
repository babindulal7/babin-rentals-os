-- 0289 — A client block and a client deactivation each need a reason (R-1213.1, R-1213.2)
--
-- Why: Babin ruled on 13 Dec 2026 (RULINGS-2026-12-13.md) that blocking a
-- client needs a reason, also in the database, and that deactivating a client
-- needs a reason of 10 characters or more, like blocking. Until now
-- client_flags.reason was nullable (0005 left it open pending this ruling) and
-- clients.deactivation_reason was never checked, so only the app's own forms
-- stood between a staff member and a block or deactivation with no reason.
--
-- What:
--   1. client_flags: a new Blocked flag, or an edit to a Blocked flag's reason
--      or kind, is refused unless reason has at least 10 characters after
--      trimming (GATE:gate.client.block_reason). Lifting a block only writes
--      removed_at / removed_by / removal_reason, so a block that was placed
--      without a reason before this migration can still be lifted.
--      Other flag kinds (VIP, Upgrade Candidate) are unchanged.
--   2. clients: moving a client to Deactivated, or inserting one already
--      Deactivated, is refused unless deactivation_reason has at least 10
--      characters after trimming (GATE:gate.client.deactivate_reason). Merge
--      already writes "Merged into <client code>". Rows that are already
--      Deactivated are not touched or re-checked.
--
-- Triggers, not CHECK constraints, so no existing row is re-validated and an
-- old reasonless block stays liftable.
--
-- Status: WRITTEN. Not applied to staging or live.
-- Revert: drop trigger client_flags_block_reason_required on public.client_flags;
--         drop trigger clients_deactivation_reason_required on public.clients;
--         drop function public.enforce_client_block_reason();
--         drop function public.enforce_client_deactivation_reason();

create or replace function public.enforce_client_block_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.flag_type = 'Blocked'
     and char_length(btrim(coalesce(new.reason, ''))) < 10 then
    raise exception 'GATE:gate.client.block_reason — a client block needs a reason of at least 10 characters.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.enforce_client_block_reason() is
  'R-1213.1 (0289): a Blocked client flag needs a reason of 10+ characters. Fires on insert and on a change of flag_type or reason only, so lifting an older reasonless block still works.';

drop trigger if exists client_flags_block_reason_required on public.client_flags;
create trigger client_flags_block_reason_required
  before insert or update of flag_type, reason on public.client_flags
  for each row execute function public.enforce_client_block_reason();

create or replace function public.enforce_client_deactivation_reason()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'Deactivated'
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and char_length(btrim(coalesce(new.deactivation_reason, ''))) < 10 then
    raise exception 'GATE:gate.client.deactivate_reason — deactivating a client needs a reason of at least 10 characters.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

comment on function public.enforce_client_deactivation_reason() is
  'R-1213.2 (0289): moving a client to Deactivated needs deactivation_reason of 10+ characters. Clients already Deactivated are not re-checked.';

drop trigger if exists clients_deactivation_reason_required on public.clients;
create trigger clients_deactivation_reason_required
  before insert or update of status on public.clients
  for each row execute function public.enforce_client_deactivation_reason();

-- Trigger functions are never called through /rest/v1/rpc (see 0278).
revoke execute on function public.enforce_client_block_reason() from anon, public;
revoke execute on function public.enforce_client_deactivation_reason() from anon, public;

comment on column public.client_flags.reason is
  'Why the flag was set. For a Blocked flag a reason of 10+ characters is required (R-1213.1, 0289); blocks placed before 0289 may have none. Optional for other kinds.';
comment on column public.clients.deactivation_reason is
  'Why the client was deactivated. Required, 10+ characters, from 0289 on (R-1213.2); merge writes "Merged into <client code>".';

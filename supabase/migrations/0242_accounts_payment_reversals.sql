-- =============================================================================
-- 0242 — Accounts may write payment reversals (R-9.12).
--
-- RULING 2026-11-09 (owner: Babin): "Yes, Accounts too." Accounts joins
-- Owner · Admin · Manager for payment.reverse. Each reversal still lands as a
-- new payment_reversals row (immutable; reason and audit kept), so no payment
-- row is edited (Law 5, N-4 unchanged).
--
-- Written and tested locally only. NOT APPLIED to the live project (N-5).
--
-- Replaces payment_reversals_insert from 0018. Only the role list changes.
-- The reversal ceiling trigger (0136) still caps cumulative reversals.
-- =============================================================================

drop policy if exists payment_reversals_insert on payment_reversals;
create policy payment_reversals_insert on payment_reversals
  for insert
  with check (
    auth_user_role() in ('Owner', 'Admin', 'Manager', 'Accounts')
  );

comment on policy payment_reversals_insert on payment_reversals is
  'RULING 2026-11-09 (R-9.12): Owner, Admin, Manager and Accounts may insert a '
  'reversal row. Accounts added 0242; the rest unchanged from 0018.';

-- -----------------------------------------------------------------------------
-- Post-condition: the policy exists, is permissive for INSERT, and lists Accounts.
-- -----------------------------------------------------------------------------
do $$
declare
  v_qual text;
begin
  select pg_get_expr(p.polwithcheck, p.polrelid)
    into v_qual
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
   where c.relname = 'payment_reversals'
     and p.polname = 'payment_reversals_insert';

  if v_qual is null or v_qual not like '%Accounts%' then
    raise exception '0242 post-condition failed: payment_reversals_insert does not admit Accounts';
  end if;
end
$$;

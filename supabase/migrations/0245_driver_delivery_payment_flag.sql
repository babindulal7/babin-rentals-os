-- =============================================================================
-- 0245 — Driver completes a delivery handover on an assigned trip; payment flag
--        with no amount (R-9.8, Law 6 / P4).
--
-- RULING 2026-11-09 (owner: Babin): a Driver may complete a handover on a trip
-- assigned to them, with signature, identity and photo. The payment-outstanding
-- warning reaches the driver with NO amount shown.
--
-- Already true before this migration (verified in 0187 and 0211):
--   · delivery_jobs.assigned_driver_id references users(id), so "assigned" is
--     already a user link. O-32 is therefore not needed for delivery trips.
--   · The transition RPC lets the assigned Driver move In Transit -> Delivered.
--   · delivery proof (signature, identity, photo) is open to Driver (0211).
--
-- New here:
--   delivery_payment_outstanding(job) returns a BOOLEAN only. It is true when
--   the job's booking has an invoice with outstanding_amount > 0. It never
--   returns an amount. Visible to the assigned Driver and to the money roles.
--
-- Written and tested locally only. NOT APPLIED to the live project (N-5).
-- =============================================================================

create or replace function public.delivery_payment_outstanding(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.delivery_jobs j
      join public.invoices i on i.booking_id = j.booking_id
     where j.id = p_job_id
       and i.outstanding_amount > 0
       and (
         auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')
         or (auth_user_role() = 'Driver' and j.assigned_driver_id = auth.uid())
       )
  );
$$;

comment on function public.delivery_payment_outstanding(uuid) is
  'RULING 2026-11-09 (R-9.8, Law 6/P4): boolean only. True when the job booking has an invoice '
  'with outstanding_amount > 0. Assigned Driver and money roles only. Never returns an amount.';

revoke all on function public.delivery_payment_outstanding(uuid) from public, anon;
grant execute on function public.delivery_payment_outstanding(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Post-conditions
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'delivery_payment_outstanding') then
    raise exception '0245 post-condition failed: delivery_payment_outstanding missing';
  end if;
  if (select prorettype::regtype::text from pg_proc where proname = 'delivery_payment_outstanding' limit 1) <> 'boolean' then
    raise exception '0245 post-condition failed: delivery_payment_outstanding must return boolean, never an amount';
  end if;
end
$$;

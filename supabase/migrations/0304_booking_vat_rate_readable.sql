-- =============================================================================
-- 0304_booking_vat_rate_readable.sql — bug-review #17 (15 Dec 2026)
--
-- The Create Invoice preview priced VAT at the Settings rate, while
-- create_invoice (latest: 0230) bills at the booking's own `bookings.vat_rate`
-- whenever it is set. The client could not read that rate: 0062 revoked SELECT
-- on `bookings` and granted a column list, and 0164 later added `vat_rate`
-- without a grant.
--
-- Fix: expose the rate through the existing masked definer view
-- `bookings_deposit_v` (latest definition 0065), nulled for money-blind roles
-- exactly like `deposit_required` (Law 6). The 0065 body is kept identical; one
-- column is appended (CREATE OR REPLACE VIEW may only add trailing columns).
-- Grants and reloptions survive CREATE OR REPLACE; they are restated so the file
-- stands alone (views read-only per 0095/0292; definer rights per 0065).
--
-- Revert: drop view bookings_deposit_v; recreate the 0065 definition and its
-- grant (a column cannot be removed by CREATE OR REPLACE).
-- =============================================================================

begin;

create or replace view public.bookings_deposit_v as
select
  b.id,
  case when auth_can_view_money() then b.deposit_required else null end as deposit_required,
  case when auth_can_view_money() then b.vat_rate else null end as vat_rate
from bookings b
where auth_is_staff();

alter view public.bookings_deposit_v reset (security_invoker);

revoke insert, update, delete, truncate, references, trigger on public.bookings_deposit_v from anon, authenticated, public;
revoke select on public.bookings_deposit_v from anon;
grant select on public.bookings_deposit_v to authenticated;

comment on view public.bookings_deposit_v is
  'Law 6. The masked path to bookings.deposit_required and bookings.vat_rate '
  '(0304, bug-review #17) once 0062 arms the mask. Definer-rights + explicit row '
  'predicate (0065): where auth_is_staff() mirrors the bookings_select policy, '
  'and auth_can_view_money() nulls both figures for money-blind roles. Do NOT set '
  'security_invoker on this view.';

commit;

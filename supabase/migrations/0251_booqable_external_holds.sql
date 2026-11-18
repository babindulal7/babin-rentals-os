begin;

-- External holds share the reservation ledger so serialized exclusion and
-- quantity capacity cover both sources in the same transaction.
alter type public.reservation_kind add value 'external';

alter table public.inventory_reservations
  add column external_hold_key text,
  add column external_order_number text,
  drop constraint inventory_reservations_kind_integrity;

-- Compare the discriminator as text because Postgres does not allow a new
-- enum value to be referenced as an enum constant before this commit.
alter table public.inventory_reservations
  add constraint inventory_reservations_kind_integrity check (
    (kind::text = 'booking' and booking_id is not null and booking_line_id is not null and downtime_reason is null) or
    (kind::text = 'downtime' and booking_id is null and booking_line_id is null and downtime_reason is not null) or
    (kind::text = 'external' and booking_id is null and booking_line_id is null and downtime_reason is null)
  ),
  add constraint inventory_reservations_external_identity_check check (
    case when kind::text = 'external' then
      external_hold_key is not null and length(btrim(external_hold_key)) between 1 and 256 and
      external_order_number is not null and length(btrim(external_order_number)) between 1 and 80 and
      lower_inc(period) and not upper_inc(period) and
      not isempty(period) and not lower_inf(period) and not upper_inf(period) and
      hold_state in ('confirmed', 'released') and
      (released_at is null) = (hold_state = 'confirmed')
    else
      external_hold_key is null and external_order_number is null
    end
  ),
  add constraint inventory_reservations_external_hold_key_unique unique (external_hold_key);

-- Staff can read an external hold through the existing reservation read
-- policy. Only the trusted integration can write it. Keep existing booking
-- and downtime permissions intact and prevent changing a row's kind to bypass
-- the restriction.
create policy inventory_reservations_external_insert_guard
  on public.inventory_reservations as restrictive for insert to authenticated
  with check (kind::text <> 'external');

create policy inventory_reservations_external_update_guard
  on public.inventory_reservations as restrictive for update to authenticated
  using (kind::text <> 'external') with check (kind::text <> 'external');

create policy inventory_reservations_external_delete_guard
  on public.inventory_reservations as restrictive for delete to authenticated
  using (kind::text <> 'external');

create view public.external_holds with (security_invoker = true) as
select id, external_order_number, asset_id, product_id, qty, period, released_at
from public.inventory_reservations
where kind::text = 'external';

revoke all on public.external_holds from public, anon, authenticated;
grant select on public.external_holds to authenticated;

comment on view public.external_holds is
  'Read-only Booqable reservation projection. Released rows remain for history.';

commit;

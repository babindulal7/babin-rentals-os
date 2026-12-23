-- 0356: a booking line's stored amount follows its days, quantity and price.
--
-- create_booking stores booking_lines.line_total (0168) and every invoice prefers it, but
-- change_booking, update_rental_quote and extend_booking changed qty/days/rate without it,
-- so the client was billed the old figure.
--
-- RULING 2026-12-23 (Babin): changed days, quantity or price are worked out again.
-- A priced-structure line (price_breakdown) keeps its snapshot when only the quantity changes
-- (scaled per unit); a change of days, rate or discount reprices it flat and drops the snapshot.
-- Existing rows are not rewritten. Written and tested locally, not applied (N-5).
-- REVERT: drop trigger trg_zz_booking_line_total on booking_lines; drop function booking_line_total_follows_edits().

create or replace function public.booking_line_total_follows_edits()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- A caller that states a new amount is left alone; a line that never had one uses the formula at billing.
  if old.line_total is null or new.line_total is distinct from old.line_total then
    return new;
  end if;
  if new.qty is not distinct from old.qty
     and new.days is not distinct from old.days
     and new.rate is not distinct from old.rate
     and new.discount_amount is not distinct from old.discount_amount then
    return new;
  end if;

  if old.price_breakdown is not null
     and new.days is not distinct from old.days
     and new.rate is not distinct from old.rate
     and new.discount_amount is not distinct from old.discount_amount then
    new.line_total := round(old.line_total * greatest(1, coalesce(new.qty, 1)) / greatest(1, coalesce(old.qty, 1)), 2);
  else
    new.line_total := greatest(0,
      greatest(1, coalesce(new.qty, 1)) * greatest(1, coalesce(new.days, 1)) * coalesce(new.rate, 0)
      - coalesce(new.discount_amount, 0));
    new.price_breakdown := null;
  end if;
  return new;
end;
$$;

revoke all on function public.booking_line_total_follows_edits() from public, anon;

-- zz: after the money-blind guard, which must see only what the caller sent.
drop trigger if exists trg_zz_booking_line_total on public.booking_lines;
create trigger trg_zz_booking_line_total
  before update on public.booking_lines
  for each row execute function public.booking_line_total_follows_edits();

-- 0387_revert.sql
begin;

drop trigger if exists trg_zz_booking_line_o88_authoritative on public.booking_lines;
drop function if exists public.enforce_booking_line_o88_insert();
drop function if exists public.compute_authoritative_line_total(numeric, integer, integer, numeric, boolean, boolean, jsonb);
drop function if exists public.resolve_product_o88_breakdown(uuid, jsonb);

create or replace function public.booking_line_total_follows_edits()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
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

commit;

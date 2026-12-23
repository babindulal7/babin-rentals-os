-- 0357_confirmed_booking_lines_need_the_edit_screen.sql
-- RULING 2026-12-23 (R-1222.22): refuse a direct write that asks a confirmed booking for more gear.
--
-- A signed-in session could raise qty on a Booked, Packed or On Rent line straight through the API.
-- The line then promised more units than the booking held, and another booking could take them.
-- change_booking (Edit booking) moves the lines and the stock holds together and checks stock; it is
-- SECURITY DEFINER, so current_user there is not the signed-in role and this trigger lets it through.
-- Sub-rental lines are sourced outside and hold no stock of ours.
-- Revert: drop trigger trg_confirmed_line_stock on public.booking_lines; drop function
-- public.confirmed_line_needs_edit_screen();

begin;

create or replace function public.confirmed_line_needs_edit_screen()
returns trigger language plpgsql security invoker set search_path = public, pg_temp
as $$
declare v_booking_no text;
begin
  if current_user not in ('authenticated', 'anon')
     or new.product_id is null or new.voided_at is not null or new.line_type = 'Sub-rental' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.qty <= old.qty and new.product_id is not distinct from old.product_id
       and new.booking_id = old.booking_id and new.line_type = old.line_type and old.voided_at is null then
      return new;
    end if;
  end if;
  select booking_no into v_booking_no from bookings
   where id = new.booking_id and stage in ('Booked', 'Packed', 'On Rent') and cancelled_at is null;
  if found then
    raise exception 'Booking % is confirmed: change equipment or quantity from Edit booking, which checks stock.', v_booking_no
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.confirmed_line_needs_edit_screen() from public, anon, authenticated;

create trigger trg_confirmed_line_stock before insert or update on public.booking_lines
  for each row execute function public.confirmed_line_needs_edit_screen();

commit;

-- T9-03 nightly reconcile: the OS side of the 20:00 check (R-25.1, R-25.2, R-25.7).
--
-- Read-only. Run it in the Supabase SQL editor of the LIVE project during the parallel run, after
-- 20:00 Nepal time. Change the date on the `day` line to the day you are checking.
--
-- Two windows, as the app's Daily Closing uses (src/lib/queries/closing.ts):
--   booking events (Created, Picked up, Returned, Cancelled) use the operational day,
--     06:00 that day to 06:00 the next day, Nepal time (AGENTS.md, D4 default 06:00);
--   money (payments, reversals, deposits) uses the calendar day, midnight to midnight,
--     because VAT periods do. A payment taken before 06:00 can sit in a different day
--     from the return it settles.
--
-- It returns one row per event, then a TOTAL row per event at the end:
--   Created        a booking created that day (cancelled ones too, marked in `note`)
--   Picked up      a booking that moved to On Rent that day
--   Returned       a booking that moved to Returned that day
--   Cancelled      a booking cancelled that day
--   Payment        a rental payment received that day (Advance Payment, Received only;
--                  Failed/Cancelled left out). A 'Refund' row is not a payment (FI-03, as the
--                  app's Daily Closing does: src/lib/queries/finance.ts paymentsInPeriod).
--   Refund         a 'Refund' payment row that day: money handed back (negative amount).
--                  RULING 2026-12-22: before this, Refund rows were added to the Payment total
--                  (bridge audit 2026-12-22, RC-2). Revert = drop the Refund union branch and the
--                  payment_type filter on Payment.
--   Reversal       a payment reversed that day (negative amount)
--   Deposit in     a security deposit received that day
--   Deposit out    a security deposit released (refunded) that day (negative amount)
--   Deposit kept   part of a deposit applied to a charge that day (negative amount)
--
-- Deposits are kept apart from rental money (Law 5): compare them with Booqable's deposit lines,
-- not with its payment total. Match each OS row to its Booqable order by client, project and dates
-- before comparing totals, so a missing booking and a duplicate cannot cancel each other out.
--
-- The result holds client names: keep it inside the company. Copy only the TOTAL rows into
-- TRIAL_2027-01-11.md; keep the per-booking rows with the evening's evidence.
with
day as (select date '2027-01-01' as d),
win as (
  select (d::timestamp at time zone 'Asia/Kathmandu')                        as from_utc,     -- calendar day: money
         ((d + 1)::timestamp at time zone 'Asia/Kathmandu')                  as to_utc,
         ((d + time '06:00')::timestamp at time zone 'Asia/Kathmandu')       as op_from_utc,  -- operational day: bookings
         ((d + 1 + time '06:00')::timestamp at time zone 'Asia/Kathmandu')   as op_to_utc
  from day
),
ev as (
  select 'Created'::text as event, b.id as booking_id, b.created_at as at, null::numeric as amount,
         case when b.cancelled_at is not null then 'cancelled later' else '' end as note
  from public.bookings b, win where b.created_at >= win.op_from_utc and b.created_at < win.op_to_utc
  union all
  select 'Picked up', t.booking_id, t.occurred_at, null, case when t.is_reversal then 'stage reversal' else '' end
  from public.booking_stage_transitions t, win
  where t.to_stage = 'On Rent' and t.occurred_at >= win.op_from_utc and t.occurred_at < win.op_to_utc
  union all
  select 'Returned', t.booking_id, t.occurred_at, null, case when t.is_reversal then 'stage reversal' else '' end
  from public.booking_stage_transitions t, win
  where t.to_stage = 'Returned' and t.occurred_at >= win.op_from_utc and t.occurred_at < win.op_to_utc
  union all
  select 'Cancelled', b.id, b.cancelled_at, null, ''
  from public.bookings b, win where b.cancelled_at >= win.op_from_utc and b.cancelled_at < win.op_to_utc
  union all
  select 'Payment', p.booking_id, p.payment_date, p.amount, p.payment_type::text
  from public.payments p, win
  where p.status = 'Received' and p.payment_type = 'Advance Payment'
    and p.payment_date >= win.from_utc and p.payment_date < win.to_utc
  union all
  select 'Refund', p.booking_id, p.payment_date, -p.amount, p.payment_no
  from public.payments p, win
  where p.status = 'Received' and p.payment_type = 'Refund'
    and p.payment_date >= win.from_utc and p.payment_date < win.to_utc
  union all
  select 'Reversal', p.booking_id, r.reversed_at, -r.amount, 'of ' || p.payment_no
  from public.payment_reversals r join public.payments p on p.id = r.original_payment_id, win
  where r.reversed_at >= win.from_utc and r.reversed_at < win.to_utc
  union all
  select case m.movement_type when 'Received' then 'Deposit in' when 'Released' then 'Deposit out' else 'Deposit kept' end,
         s.booking_id, m.created_at,
         case when m.movement_type = 'Received' then m.amount else -m.amount end,
         coalesce(m.charge_type::text, '')
  from public.deposit_movements m join public.security_deposits s on s.id = m.security_deposit_id, win
  where m.created_at >= win.from_utc and m.created_at < win.to_utc
),
detail as (
  select ev.event,
         to_char(ev.at at time zone 'Asia/Kathmandu', 'HH24:MI') as time_npt,
         b.booking_no,
         c.name as client,
         coalesce(b.project, '') as project,
         to_char(b.pickup_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD HH24:MI') as pickup_npt,
         to_char(b.return_at at time zone 'Asia/Kathmandu', 'YYYY-MM-DD HH24:MI') as return_npt,
         ev.amount,
         ev.note
  from ev
  join public.bookings b on b.id = ev.booking_id
  join public.clients c on c.id = b.client_id
)
select event, time_npt, booking_no, client, project, pickup_npt, return_npt, amount, note
from (
  select 0 as part, d.* from detail d
  union all
  select 1, e.event, '', 'TOTAL', count(d.event)::text || ' rows', '', '', '',
         case when e.event in ('Created', 'Picked up', 'Returned', 'Cancelled') then null else coalesce(sum(d.amount), 0) end,
         ''
  from (values ('Created'), ('Picked up'), ('Returned'), ('Cancelled'), ('Payment'), ('Refund'), ('Reversal'),
               ('Deposit in'), ('Deposit out'), ('Deposit kept')) as e(event)
  left join detail d on d.event = e.event
  group by e.event
) x
order by part,
         array_position(array['Created','Picked up','Returned','Cancelled','Payment','Refund','Reversal',
                              'Deposit in','Deposit out','Deposit kept'], event),
         time_npt, booking_no;

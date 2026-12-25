begin;

-- Revert for 0347_evidence_lock_on_close_and_anchor_scope.sql (AGB-03, AGB-04).
-- After this, closing a booking no longer locks its evidence, and evidence_references anchors are no
-- longer checked against booking_id. No data is changed: locked_at values set while 0347 was in force
-- stay set (Law 3: a lock is not undone by a revert).

drop trigger if exists trg_lock_evidence_on_booking_close on public.bookings;
drop function if exists public.lock_evidence_on_booking_close();

drop trigger if exists evidence_references_anchor_guard on public.evidence_references;
drop function if exists public.evidence_reference_anchor_guard();

drop function if exists public.evidence_anchor_booking(text, uuid);

commit;

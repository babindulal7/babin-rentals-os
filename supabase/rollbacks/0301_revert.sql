-- =============================================================================
-- Revert for 0301_partial_pickup_quantity_guards.sql
-- NOT a migration. check:pglite and the planner never run this file.
-- Babin reviews it before any use (O-61, live batch 2). Nothing here is applied.
-- Test: src/lib/__tests__/migrationRollbacks.test.ts (catalogue fingerprint before the
-- forward file equals the fingerprint after the revert).
-- Every object 0301 creates is new, so the revert drops them.
--
-- Safety trade-off (read first): while this file is applied, the pickup quantity guard is GONE.
-- Over-pickup and double unit pickup become possible again until 0301 is re-applied. Prefer forward
-- recovery on any database that already has handover pickups.
--
-- Data loss: booking_stage_transitions.handover_session_id values are discarded with the column.
-- The views and the index are derived data and carry no rows of their own.
-- =============================================================================

begin;

drop view if exists public.handover_resumable_sessions;
drop view if exists public.handover_pickup_totals;

drop trigger if exists trg_sync_handover_line_from_pickup on public.session_line_movements;
drop function if exists public.sync_handover_line_from_pickup();

drop trigger if exists trg_guard_missing_handover_after_pickup on public.handover_lines;
drop function if exists public.guard_missing_handover_after_pickup();

drop trigger if exists trg_guard_quantity_pickup_total on public.session_line_movements;
drop function if exists public.guard_quantity_pickup_total();

drop trigger if exists trg_bind_handover_transition_session on public.booking_stage_transitions;
drop function if exists public.bind_handover_transition_session();

drop function if exists public.finish_handover_after_transition(uuid, uuid);

alter table public.booking_stage_transitions drop column if exists handover_session_id;

drop index if exists public.idx_session_line_movements_reverses;

commit;

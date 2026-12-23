-- Undo 0366. Checks already cleared stay cleared; their audit entries stay.
begin;
drop trigger if exists trg_guard_failed_check_kept on public.cleaning_queue_entries;
drop function if exists public.guard_failed_check_kept();
drop function if exists public.clear_failed_equipment_check(uuid, uuid, text);
commit;

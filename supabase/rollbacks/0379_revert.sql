-- Non-destructive recovery for 0379_o72_collector_id_write_scope.sql
-- Drops the 0379 collector ID guard triggers and functions while preserving all data.

drop trigger if exists client_collectors_id_number_guard on public.client_collectors;
drop trigger if exists client_collectors_id_number_insert_guard on public.client_collectors;
drop function if exists public.client_collectors_id_number_guard();
drop function if exists public.client_collectors_id_number_insert_guard();

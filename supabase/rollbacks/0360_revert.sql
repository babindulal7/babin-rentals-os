-- Reverts 0360 (AUD-008): the API again accepts direct edits of reservations, open balances, damage decisions and typed
-- roles, and Warehouse can read other people's rental drafts. No data is changed. Revert 0361 first.

begin;

drop trigger a00_stage_transition_actor on public.booking_stage_transitions;
drop trigger a00_no_direct_write on public.inventory_reservations;
drop trigger a00_no_direct_write on public.external_holds;
drop trigger trg_h_direct_rental_line_write on public.booking_lines;
drop trigger a00_invoice_ledger_fields on public.invoices;
drop trigger a00_damage_finding_decision on public.damage_findings;
drop trigger a00_case_resolution on public.cases;
drop trigger a00_client_flag_identity on public.client_flags;
drop trigger a00_portal_user_link on public.portal_users;
drop trigger trg_products_deposit_money_guard on public.products;
drop trigger trg_clients_payment_terms_guard on public.clients;
drop trigger a00_session_person on public.bookings;
drop trigger a00_session_person on public.daily_closings;
drop trigger a00_session_person on public.deposit_movements;
drop function public.stamp_stage_transition_actor();
drop function public.refuse_direct_write();
drop function public.guard_direct_rental_line_write();
drop function public.lock_rental_for_line(uuid);
drop function public.guard_invoice_ledger_fields();
drop function public.guard_damage_finding_decision();
drop function public.guard_case_resolution();
drop function public.guard_client_flag_identity();
drop function public.guard_portal_user_link();
drop function public.guard_client_payment_terms();
drop function public.stamp_session_person();
drop function public.is_direct_browser_write();

drop policy rental_drafts_select on public.rental_drafts;
create policy rental_drafts_select on public.rental_drafts for select using ((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])));
alter policy rental_drafts_update on public.rental_drafts using ((auth_user_role() = ANY (ARRAY['Owner'::system_role, 'Admin'::system_role, 'Manager'::system_role, 'Coordinator'::system_role, 'Warehouse'::system_role])));

commit;

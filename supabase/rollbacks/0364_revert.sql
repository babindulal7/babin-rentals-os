-- Reverts 0364 (R-1223.4): a deposit can again be refunded while the rental owes money. No recorded movement changes.

begin;

drop trigger a00_z_deposit_refund_dues on public.deposit_movements;
drop function public.deposit_refund_waits_for_dues();
CREATE OR REPLACE FUNCTION public.audit_deposit_movement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  insert into audit_events (client_uuid, event_class, category, module, action, severity, table_name, record_id,
                            actor_id, actor_role, branch_id, reason, new_values)
  select gen_random_uuid(), 'money movement', 'Finance', 'Finance',
         (case NEW.movement_type when 'Received' then 'Payment' when 'Released' then 'Refund' else 'Update' end)::audit_action,
         'Informational', 'deposit_movements', NEW.id, NEW.handled_by, public.auth_user_role(), d.branch_id, NEW.applied_reason,
         to_jsonb(NEW) || jsonb_build_object('booking_id', d.booking_id, 'deposit_no', d.deposit_no)
    from security_deposits d where d.id = NEW.security_deposit_id;
  return null;
end $function$;
drop function public.rental_amount_owed(uuid);

-- 0366 uses this too, so undo 0366 first.
drop function public.written_length(text);

commit;

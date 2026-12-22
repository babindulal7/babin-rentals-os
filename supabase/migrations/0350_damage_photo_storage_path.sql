-- 0350: damage photos can be saved again.
--
-- Fault: 0170 lets an object into the 'evidence' bucket only under an operation session's folder. A damage photo
-- has no session: Return takes it before the return is recorded, and Reset has no session at all. The app saves it
-- under <booking id>/direct/. Every such upload is refused, for every role including Owner. Return cannot finish
-- with a flagged unit without its photo (0234), so a damaged return cannot be completed.
--
-- Fix: auth_storage_object_allowed() accepts that one folder, for the roles and the branch that may already write
-- the photo's evidence_references row (0332; RC19-4), while the booking is On Rent or Returned.
-- Session folders, the 'documents' bucket, immutability and every policy are unchanged.
-- Coordinator, Accounts, Driver, Client and anon get nothing new.
--
-- Revert: supabase/rollbacks/0350_revert.sql. Not applied anywhere (N-5).

begin;

create or replace function public.auth_storage_object_allowed(p_bucket text, p_name text, p_upload boolean)
returns boolean language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth_user_id();
  v_role system_role := auth_user_role();
  v_active boolean;
  v_category text;
begin
  if v_actor is null then return false; end if;
  select is_active and deactivated_at is null into v_active from users where id = v_actor;
  if v_active is false then return false; end if;
  if p_bucket = 'documents' then
    if p_upload then
      return coalesce(v_active,false) and v_role in ('Owner','Admin','Manager','Coordinator','Accounts')
        and split_part(p_name,'/',1) = 'staff' and split_part(p_name,'/',2) = v_actor::text
        and array_length(string_to_array(p_name,'/'),1) = 3
        and split_part(p_name,'/',3) <> '';
    end if;
    if coalesce(v_active,false) and v_role in ('Owner','Admin','Manager','Coordinator','Accounts')
      and split_part(p_name,'/',1) = 'staff' and split_part(p_name,'/',2) = v_actor::text then
      return true;
    end if;
    if not coalesce(v_active,false) or v_role not in ('Owner','Admin','Manager','Coordinator','Accounts') then
      return false;
    end if;
    return exists (
      select 1 from document_registry d where
        (d.file_url = p_name or split_part(split_part(d.file_url,'/object/sign/documents/',2),'?',1) = p_name)
        -- P4 / N-1: ownership alone cannot authorize an unredacted PDF for a
        -- money-blind role, including Client. Redacted artifacts need their own
        -- verified publication path before any such access can be allowed.
    ) or exists (
      select 1 from public.invoices i where i.pdf_url = p_name
        or split_part(split_part(i.pdf_url,'/object/sign/documents/',2),'?',1) = p_name
    );
  elsif p_bucket = 'evidence' then
    if not coalesce(v_active,false) or v_role not in ('Owner','Admin','Manager','Coordinator','Warehouse','Technician') then
      return false;
    end if;
    -- 0350: a damage photo has no session (Return is not recorded yet; Reset never has one), so the app
    -- saves it as <booking id>/direct/<file id>_<name>. Text comparison only, as below: malformed paths deny.
    if split_part(p_name,'/',2) = 'direct' then
      if v_role not in ('Owner','Admin','Manager','Warehouse','Technician')
        or p_name !~ '^[0-9a-f-]{36}/direct/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_[A-Za-z0-9._-]+$' then
        return false;
      end if;
      select f.category::text into v_category from evidence_files f where f.storage_path = p_name limit 1;
      return exists (
        select 1 from bookings b
        where b.id::text = split_part(p_name,'/',1)
          and (v_role in ('Owner','Admin','Manager') or b.branch_id = auth_user_branch_id())
          and case
            when p_upload then b.stage in ('On Rent','Returned') and b.cancelled_at is null and b.archived_at is null
            -- Manager and above read every session-free file. The floor reads damage photos, and a photo it is
            -- still saving (Storage reads the new object back before the app has recorded it).
            when v_role in ('Owner','Admin','Manager') then true
            when v_category is null then b.stage in ('On Rent','Returned')
            else v_category = 'Damage'
          end
      );
    end if;
    -- Session ID/booking ID comparisons use text: malformed paths deny, never cast.
    return exists (
      select 1 from operation_sessions s join bookings b on b.id = s.booking_id
      where s.id::text = split_part(p_name,'/',2) and b.id::text = split_part(p_name,'/',1)
        and (v_role in ('Owner','Admin','Manager') or s.warehouse_staff_id = v_actor or s.started_by = v_actor)
        and (not p_upload or (s.state <> 'Completed' and s.cancelled_at is null and b.cancelled_at is null and b.archived_at is null))
        and array_length(string_to_array(p_name,'/'),1) = 3
    );
  end if;
  return false;
end $$;

revoke all on function public.auth_storage_object_allowed(text,text,boolean) from public, anon;
grant execute on function public.auth_storage_object_allowed(text,text,boolean) to authenticated;

commit;

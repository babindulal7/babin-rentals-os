-- =============================================================================
-- 0300_identity_doc_privacy_hardening.sql
-- SEC-F03 / #447: Identity Document Privacy Hardening (R-03 repaired)
--
-- Repairs from quarantined phase3-security draft:
--   1. Preserves 0181's column-level masking on collateral_documents and
--      collateral_documents_v. It does NOT narrow who can read the rows: any
--      staff member in the branch, Driver and Technician included, can still
--      read the non-sensitive columns (0181). PERMISSIONS §10 hides identity
--      documents from Floor and Driver; that rule is not built here.
--   2. Prohibits direct INSERT/UPDATE/DELETE and token_hash SELECT on
--      document_access_tokens; mutations occur solely via SECURITY DEFINER RPCs.
--   3. Enforces auth_is_staff() + role + branch scope inside
--      create_document_access_token, verify_document_access_token,
--      revoke_document_access_token, and log_collateral_document_access.
--   4. Makes verify_document_access_token atomic (single UPDATE ... WHERE
--      access_count < max_accesses RETURNING *) to prevent TOCTOU replay.
-- =============================================================================

begin;

-- 1. Branch-scoped helper for document access authority
create or replace function public.auth_can_access_doc_in_branch(p_document_type text, p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
    and (
      (
        p_document_type = 'collateral'
        and exists (
          select 1 from public.collateral_documents cd
          join public.bookings b on b.id = cd.booking_id
          where cd.id = p_document_id
            and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
        )
      )
      or
      (
        p_document_type = 'evidence'
        and exists (
          select 1 from public.evidence_files ef
          join public.evidence_references er on er.evidence_file_id = ef.id
          left join public.operation_sessions os on os.id = er.session_id
          join public.bookings b on b.id = coalesce(er.booking_id, os.booking_id)
          where ef.id = p_document_id
            and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
        )
      )
    );
$$;

revoke all on function public.auth_can_access_doc_in_branch(text, uuid) from public, anon;
grant execute on function public.auth_can_access_doc_in_branch(text, uuid) to authenticated;

-- 2. Expiring document access tokens (RPC-only writes, token_hash hidden)
create table if not exists public.document_access_tokens (
  id uuid not null default gen_random_uuid() primary key,
  client_uuid text not null unique,
  document_type text not null check (document_type in ('collateral', 'evidence')),
  document_id uuid not null,
  token_hash text not null,
  expires_at timestamptz not null,
  created_by uuid not null references public.users(id),
  created_at timestamptz not null default now(),
  accessed_at timestamptz,
  access_count integer not null default 0,
  max_accesses integer not null default 1,
  revoked_at timestamptz,
  revoked_by uuid references public.users(id)
);

create index if not exists idx_document_access_tokens_hash on public.document_access_tokens(token_hash) where revoked_at is null;
create index if not exists idx_document_access_tokens_doc on public.document_access_tokens(document_type, document_id);
create index if not exists idx_document_access_tokens_expires on public.document_access_tokens(expires_at) where revoked_at is null;

alter table public.document_access_tokens enable row level security;

revoke all on public.document_access_tokens from public, anon, authenticated;
grant select (
  id, client_uuid, document_type, document_id,
  expires_at, created_by, created_at,
  accessed_at, access_count, max_accesses,
  revoked_at, revoked_by
) on public.document_access_tokens to authenticated;

drop policy if exists document_access_tokens_select on public.document_access_tokens;
create policy document_access_tokens_select on public.document_access_tokens
  for select
  to authenticated
  using (public.auth_can_access_doc_in_branch(document_type, document_id));

-- 3. RPC: create_document_access_token
create or replace function public.create_document_access_token(
  p_document_type text,
  p_document_id uuid,
  p_expires_in_hours integer default 24,
  p_max_accesses integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_token_id uuid;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.rbac.money_denied|Forbidden: insufficient role to create document access tokens.'
      using errcode = '42501';
  end if;

  if p_document_type not in ('collateral', 'evidence') then
    raise exception 'GATE:gate.doc.invalid_type|Document type must be collateral or evidence.';
  end if;

  if p_document_id is null then
    raise exception 'GATE:gate.doc.missing_id|Document ID is required.';
  end if;

  if p_expires_in_hours < 1 or p_expires_in_hours > 168 then
    raise exception 'GATE:gate.doc.invalid_expiry|Expiry must be between 1 and 168 hours.';
  end if;

  if p_max_accesses < 1 or p_max_accesses > 10 then
    raise exception 'GATE:gate.doc.invalid_max_accesses|Max accesses must be between 1 and 10.';
  end if;

  if not public.auth_can_access_doc_in_branch(p_document_type, p_document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_token_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  v_expires_at := now() + (p_expires_in_hours || ' hours')::interval;

  insert into public.document_access_tokens (
    client_uuid,
    document_type,
    document_id,
    token_hash,
    expires_at,
    created_by,
    max_accesses
  ) values (
    gen_random_uuid()::text,
    p_document_type,
    p_document_id,
    v_token_hash,
    v_expires_at,
    auth.uid(),
    p_max_accesses
  ) returning id into v_token_id;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Create', 'Informational', 'Success',
    'document_access_tokens', v_token_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'create_token', 'document_type', p_document_type, 'document_id', p_document_id, 'expires_at', v_expires_at, 'max_accesses', p_max_accesses)
  );

  return jsonb_build_object(
    'success', true,
    'token_id', v_token_id,
    'token', v_token,
    'expires_at', v_expires_at,
    'max_accesses', p_max_accesses
  );
end;
$$;

revoke all on function public.create_document_access_token(text, uuid, integer, integer) from public, anon;
grant execute on function public.create_document_access_token(text, uuid, integer, integer) to authenticated;

-- 4. RPC: verify_document_access_token (atomic, role + branch scoped)
create or replace function public.verify_document_access_token(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token_hash text;
  v_token_record public.document_access_tokens;
  v_updated public.document_access_tokens;
  v_doc_info jsonb;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.auth.unauthorized|Forbidden: insufficient role to verify document access tokens.'
      using errcode = '42501';
  end if;

  if p_token is null or trim(p_token) = '' then
    return jsonb_build_object('valid', false, 'reason', 'missing_token');
  end if;

  v_token_hash := encode(sha256(convert_to(trim(p_token), 'UTF8')), 'hex');

  select * into v_token_record
    from public.document_access_tokens
   where token_hash = v_token_hash
   limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;

  if not public.auth_can_access_doc_in_branch(v_token_record.document_type, v_token_record.document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  if v_token_record.revoked_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'revoked', 'revoked_at', v_token_record.revoked_at);
  end if;

  if now() > v_token_record.expires_at then
    return jsonb_build_object('valid', false, 'reason', 'expired', 'expires_at', v_token_record.expires_at);
  end if;

  -- Atomic redemption prevents concurrent bypass of max_accesses
  update public.document_access_tokens
     set access_count = access_count + 1,
         accessed_at = coalesce(accessed_at, now())
   where id = v_token_record.id
     and revoked_at is null
     and now() <= expires_at
     and access_count < max_accesses
   returning * into v_updated;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'max_accesses_exceeded');
  end if;

  if v_updated.document_type = 'collateral' then
    select jsonb_build_object(
      'document_id', cd.id,
      'document_type', 'collateral',
      'booking_id', cd.booking_id,
      'collateral_type', cd.collateral_type,
      'document_number_masked', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.document_number else '••••-••••-' || right(cd.document_number, 4) end,
      'evidence_file_id', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.evidence_file_id else null end
    ) into v_doc_info
    from public.collateral_documents cd
    where cd.id = v_updated.document_id;
  else
    select jsonb_build_object(
      'document_id', ef.id,
      'document_type', 'evidence',
      'booking_id', coalesce(er.booking_id, os.booking_id),
      'storage_path', ef.storage_path,
      'format', ef.format,
      'media_type', ef.media_type,
      'captured_at', ef.captured_at
    ) into v_doc_info
    from public.evidence_files ef
    left join public.evidence_references er on er.evidence_file_id = ef.id
    left join public.operation_sessions os on os.id = er.session_id
    where ef.id = v_updated.document_id
    limit 1;
  end if;

  if v_doc_info is null then
    return jsonb_build_object('valid', false, 'reason', 'document_not_found');
  end if;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Download', 'Informational', 'Success',
    'document_access_tokens', v_updated.id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'access_token_used', 'document_type', v_updated.document_type, 'document_id', v_updated.document_id, 'access_count', v_updated.access_count)
  );

  return jsonb_build_object(
    'valid', true,
    'document', v_doc_info,
    'expires_at', v_updated.expires_at,
    'accesses_remaining', v_updated.max_accesses - v_updated.access_count
  );
end;
$$;

revoke all on function public.verify_document_access_token(text) from public, anon;
grant execute on function public.verify_document_access_token(text) to authenticated;

-- 5. RPC: revoke_document_access_token (role + branch scoped)
create or replace function public.revoke_document_access_token(
  p_token_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token public.document_access_tokens;
begin
  if not public.auth_is_staff() or public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.auth.unauthorized|Forbidden: insufficient role to revoke document access tokens.'
      using errcode = '42501';
  end if;

  if p_token_id is null then
    raise exception 'GATE:gate.doc.missing_token_id|Token ID is required.';
  end if;

  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'GATE:gate.doc.revoke_reason|Revocation requires a reason of at least 10 characters.';
  end if;

  select * into v_token
    from public.document_access_tokens
   where id = p_token_id
   limit 1;

  if not found or not public.auth_can_access_doc_in_branch(v_token.document_type, v_token.document_id) then
    raise exception 'GATE:gate.doc.token_not_found|Token not found or access denied.'
      using errcode = '42501';
  end if;

  if v_token.revoked_at is not null then
    return jsonb_build_object('success', true, 'already_revoked', true, 'revoked_at', v_token.revoked_at);
  end if;

  update public.document_access_tokens
     set revoked_at = now(),
         revoked_by = auth.uid()
   where id = p_token_id;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Update', 'Informational', 'Success',
    'document_access_tokens', p_token_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'revoke_token', 'reason', p_reason)
  );

  return jsonb_build_object('success', true, 'revoked_at', now());
end;
$$;

revoke all on function public.revoke_document_access_token(uuid, text) from public, anon;
grant execute on function public.revoke_document_access_token(uuid, text) to authenticated;

-- 6. RPC: log_collateral_document_access (role + branch scoped)
create or replace function public.log_collateral_document_access(
  p_document_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.auth_can_access_doc_in_branch('collateral', p_document_id) then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.'
      using errcode = '42501';
  end if;

  insert into public.audit_events (
    client_uuid, event_class, category, module, action, severity, status,
    table_name, record_id, actor_id, actor_role, branch_id, new_values
  ) values (
    gen_random_uuid(), 'session', 'Administration', 'Rentals', 'Download', 'Informational', 'Success',
    'collateral_documents_v', p_document_id, auth.uid(), public.auth_user_role(), public.auth_user_branch_id(),
    jsonb_build_object('event', 'view_collateral_document', 'document_id', p_document_id)
  );
end;
$$;

revoke all on function public.log_collateral_document_access(uuid) from public, anon;
grant execute on function public.log_collateral_document_access(uuid) to authenticated;

commit;

-- RULING 2026-12-20: REVERT block for 0300 drops the four document-token and collateral-access RPCs, the auth_can_access_doc_in_branch helper and its policy; no earlier migration defines them, so none is restored. document_access_tokens is kept.
-- REVERT BEGIN
-- begin;
-- drop policy if exists document_access_tokens_select on public.document_access_tokens;
-- drop function if exists public.log_collateral_document_access(uuid);
-- drop function if exists public.revoke_document_access_token(uuid, text);
-- drop function if exists public.verify_document_access_token(text);
-- drop function if exists public.create_document_access_token(text, uuid, integer, integer);
-- drop function if exists public.auth_can_access_doc_in_branch(text, uuid);
-- drop index if exists public.idx_document_access_tokens_expires;
-- drop index if exists public.idx_document_access_tokens_doc;
-- drop index if exists public.idx_document_access_tokens_hash;
-- revoke all on public.document_access_tokens from public, anon, authenticated;
-- commit;
-- REVERT KEEPS table public.document_access_tokens
-- REVERT END

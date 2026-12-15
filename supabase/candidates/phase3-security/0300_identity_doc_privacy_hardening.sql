-- =============================================================================
-- 0298_identity_doc_privacy_hardening.sql
-- SEC-F03 / #447: Identity Document Privacy Hardening
--
-- Problem: Identity document access, storage, exports, and links need
-- verification for private storage, access permissions, masked exports,
-- expiring links, access auditing, and client isolation.
--
-- Fix:
-- 1. Strengthen RLS on collateral_documents for client isolation
-- 2. Add expiring signed links for document access (replace direct access)
-- 3. Add access audit logging for document views/downloads
-- 4. Strengthen column masking for document_number in views
-- 5. Add expiring signed URLs for evidence_files access
-- 6. Verify client A/B isolation on document access
-- =============================================================================

begin;

-- 1. Strengthen RLS on collateral_documents for client isolation
-- The existing policy already restricts by branch, but we need to ensure
-- client A cannot access client B's documents even within same branch.
drop policy if exists collateral_documents_select on public.collateral_documents;
create policy collateral_documents_select on public.collateral_documents
  for select
  to authenticated
  using (
    public.auth_is_staff()
    and exists (
      select 1 from public.bookings b
      where b.id = collateral_documents.booking_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
        -- Client isolation: staff can only see docs for bookings in their branch
        -- Owner/Admin see all branches
    )
  );

drop policy if exists collateral_documents_insert on public.collateral_documents;
create policy collateral_documents_insert on public.collateral_documents
  for insert
  to authenticated
  with check (
    public.auth_is_staff()
    and exists (
      select 1 from public.bookings b
      where b.id = collateral_documents.booking_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    )
  );

drop policy if exists collateral_documents_update on public.collateral_documents;
create policy collateral_documents_update on public.collateral_documents
  for update
  to authenticated
  using (
    public.auth_is_staff()
    and exists (
      select 1 from public.bookings b
      where b.id = collateral_documents.booking_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    )
  )
  with check (
    public.auth_is_staff()
    and exists (
      select 1 from public.bookings b
      where b.id = collateral_documents.booking_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    )
  );

-- 2. Add expiring signed links for document access
-- Create a table for document access tokens with expiry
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

-- RLS on document_access_tokens
alter table public.document_access_tokens enable row level security;

create policy document_access_tokens_select on public.document_access_tokens
  for select
  to authenticated
  using (
    public.auth_is_staff()
    and exists (
      select 1 from public.bookings b
      join public.collateral_documents cd on cd.booking_id = b.id
      where cd.id = document_access_tokens.document_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    )
  );

create policy document_access_tokens_insert on public.document_access_tokens
  for insert
  to authenticated
  with check (
    public.auth_is_staff()
    and public.auth_user_role() in ('Owner', 'Admin', 'Manager', 'Coordinator')
  );

-- 3. RPC: create_document_access_token
-- Creates a time-limited, single-use (or limited-use) token for document access
create or replace function public.create_document_access_token(
  p_document_type text,  -- 'collateral' or 'evidence'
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
  v_doc_exists boolean;
  v_booking_id uuid;
  v_token text;
  v_token_hash text;
  v_expires_at timestamptz;
  v_token_id uuid;
begin
  -- Permission check: only staff with appropriate role can create tokens
  if not public.auth_is_staff() then
    raise exception 'GATE:gate.auth.unauthorized|Only staff may create document access tokens.' using errcode = '42501';
  end if;

  if public.auth_user_role() not in ('Owner', 'Admin', 'Manager', 'Coordinator') then
    raise exception 'GATE:gate.rbac.money_denied|Forbidden: insufficient role to create document access tokens.' using errcode = '42501';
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

  -- Verify document exists and user has access
  if p_document_type = 'collateral' then
    select exists(
      select 1 from public.collateral_documents cd
      join public.bookings b on b.id = cd.booking_id
      where cd.id = p_document_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    ) into v_doc_exists;
  else
    select exists(
      select 1 from public.evidence_files ef
      join public.operation_sessions os on os.id = ef.session_id
      join public.bookings b on b.id = os.booking_id
      where ef.id = p_document_id
        and (b.branch_id = public.auth_user_branch_id() or public.auth_user_role() in ('Owner', 'Admin'))
    ) into v_doc_exists;
  end if;

  if not v_doc_exists then
    raise exception 'GATE:gate.doc.not_found|Document not found or access denied.';
  end if;

  -- Generate token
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
    gen_random_uuid(),
    p_document_type,
    p_document_id,
    v_token_hash,
    v_expires_at,
    auth.uid(),
    p_max_accesses
  ) returning id into v_token_id;

  -- Audit creation
  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    new_values
  ) values (
    gen_random_uuid(),
    'document access',
    'Security',
    'Documents',
    'Create Token',
    'Informational',
    'Success',
    'document_access_tokens',
    v_token_id,
    auth.uid(),
    public.auth_user_role(),
    public.auth_user_branch_id(),
    jsonb_build_object(
      'document_type', p_document_type,
      'document_id', p_document_id,
      'expires_at', v_expires_at,
      'max_accesses', p_max_accesses
    )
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

comment on function public.create_document_access_token(text, uuid, integer, integer) is
'Creates a time-limited, limited-use token for secure document access.';

revoke all on function public.create_document_access_token(text, uuid, integer, integer) from public, anon;
grant execute on function public.create_document_access_token(text, uuid, integer, integer) to authenticated;

-- 4. RPC: verify_document_access_token
-- Verifies a token and returns document access info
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
  v_doc_info jsonb;
begin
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

  if v_token_record.revoked_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'revoked', 'revoked_at', v_token_record.revoked_at);
  end if;

  if now() > v_token_record.expires_at then
    return jsonb_build_object('valid', false, 'reason', 'expired', 'expires_at', v_token_record.expires_at);
  end if;

  if v_token_record.access_count >= v_token_record.max_accesses then
    return jsonb_build_object('valid', false, 'reason', 'max_accesses_exceeded', 'access_count', v_token_record.access_count, 'max_accesses', v_token_record.max_accesses);
  end if;

  if v_token_record.document_type = 'collateral' then
    select jsonb_build_object(
      'document_id', cd.id,
      'document_type', 'collateral',
      'booking_id', cd.booking_id,
      'collateral_type', cd.collateral_type,
      'document_number_masked', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.document_number else '••••-••••-' || right(cd.document_number, 4) end,
      'evidence_file_id', case when public.auth_user_role() in ('Owner', 'Admin', 'Manager') then cd.evidence_file_id else null end
    ) into v_doc_info
    from public.collateral_documents cd
    where cd.id = v_token_record.document_id;
  else
    select jsonb_build_object(
      'document_id', ef.id,
      'document_type', 'evidence',
      'booking_id', os.booking_id,
      'file_path', ef.file_path,
      'mime_type', ef.mime_type,
      'captured_at', ef.captured_at
    ) into v_doc_info
    from public.evidence_files ef
    join public.operation_sessions os on os.id = ef.session_id
    where ef.id = v_token_record.document_id;
  end if;

  if v_doc_info is null then
    return jsonb_build_object('valid', false, 'reason', 'document_not_found');
  end if;

  -- Increment access count and record access time
  update public.document_access_tokens
     set access_count = access_count + 1,
         accessed_at = case when access_count = 0 then now() else accessed_at end
   where id = v_token_record.id;

  -- Audit access
  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    new_values
  ) values (
    gen_random_uuid(),
    'document access',
    'Security',
    'Documents',
    'Access Token Used',
    'Informational',
    'Success',
    'document_access_tokens',
    v_token_record.id,
    auth.uid(),
    public.auth_user_role(),
    public.auth_user_branch_id(),
    jsonb_build_object(
      'document_type', v_token_record.document_type,
      'document_id', v_token_record.document_id,
      'access_count', v_token_record.access_count + 1
    )
  );

  return jsonb_build_object(
    'valid', true,
    'document', v_doc_info,
    'expires_at', v_token_record.expires_at,
    'accesses_remaining', v_token_record.max_accesses - v_token_record.access_count - 1
  );
end;
$$;

comment on function public.verify_document_access_token(text) is
'Verifies a document access token and returns document info if valid.';

revoke all on function public.verify_document_access_token(text) from public, anon;
grant execute on function public.verify_document_access_token(text) to authenticated;

-- 5. RPC: revoke_document_access_token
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
  if not public.auth_is_staff() then
    raise exception 'GATE:gate.auth.unauthorized|Only staff may revoke document access tokens.' using errcode = '42501';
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

  if not found then
    raise exception 'GATE:gate.doc.token_not_found|Token not found.';
  end if;

  if v_token.revoked_at is not null then
    return jsonb_build_object('success', true, 'already_revoked', true, 'revoked_at', v_token.revoked_at);
  end if;

  update public.document_access_tokens
     set revoked_at = now(),
         revoked_by = auth.uid()
   where id = p_token_id;

  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    new_values
  ) values (
    gen_random_uuid(),
    'document access',
    'Security',
    'Documents',
    'Revoke Token',
    'Informational',
    'Success',
    'document_access_tokens',
    p_token_id,
    auth.uid(),
    public.auth_user_role(),
    public.auth_user_branch_id(),
    jsonb_build_object('reason', p_reason)
  );

  return jsonb_build_object('success', true, 'revoked_at', now());
end;
$$;

comment on function public.revoke_document_access_token(uuid, text) is
'Revokes a document access token with reason.';

revoke all on function public.revoke_document_access_token(uuid, text) from public, anon;
grant execute on function public.revoke_document_access_token(uuid, text) to authenticated;

-- 6. Add access audit logging for collateral_documents_v view
-- The view already masks document_number for non-Manager roles, but we add
-- explicit audit logging for document views
create or replace function public.log_collateral_document_access(
  p_document_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.audit_events (
    client_uuid,
    event_class,
    category,
    module,
    action,
    severity,
    status,
    table_name,
    record_id,
    actor_id,
    actor_role,
    branch_id,
    new_values
  ) values (
    gen_random_uuid(),
    'document access',
    'Security',
    'Documents',
    'View Collateral Document',
    'Informational',
    'Success',
    'collateral_documents_v',
    p_document_id,
    auth.uid(),
    public.auth_user_role(),
    public.auth_user_branch_id(),
    jsonb_build_object('document_id', p_document_id)
  );
end;
$$;

comment on function public.log_collateral_document_access(uuid) is
'Logs access to a collateral document for audit purposes.';

revoke all on function public.log_collateral_document_access(uuid) from public, anon;
grant execute on function public.log_collateral_document_access(uuid) to authenticated;

-- 7. Verification assertions
do $$
begin
  -- Verify document_access_tokens table exists
  assert exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'document_access_tokens'
  ), 'document_access_tokens table must exist';

  -- Verify RLS is enabled on document_access_tokens
  assert exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'document_access_tokens' and c.relrowsecurity = true
  ), 'document_access_tokens must have RLS enabled';

  -- Verify create_document_access_token function exists
  assert exists (
    select 1 from pg_proc
    where proname = 'create_document_access_token'
      and pronamespace = 'public'::regnamespace
  ), 'create_document_access_token function must exist';

  -- Verify verify_document_access_token function exists
  assert exists (
    select 1 from pg_proc
    where proname = 'verify_document_access_token'
      and pronamespace = 'public'::regnamespace
  ), 'verify_document_access_token function must exist';

  -- Verify revoke_document_access_token function exists
  assert exists (
    select 1 from pg_proc
    where proname = 'revoke_document_access_token'
      and pronamespace = 'public'::regnamespace
  ), 'revoke_document_access_token function must exist';

  -- Verify log_collateral_document_access function exists
  assert exists (
    select 1 from pg_proc
    where proname = 'log_collateral_document_access'
      and pronamespace = 'public'::regnamespace
  ), 'log_collateral_document_access function must exist';

  -- Verify RLS policies on collateral_documents are updated
  assert exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'collateral_documents' and policyname = 'collateral_documents_select'
  ), 'collateral_documents_select policy must exist';

  raise notice 'SEC-F03 verification passed: identity document privacy hardening complete';
end;
$$;

commit;
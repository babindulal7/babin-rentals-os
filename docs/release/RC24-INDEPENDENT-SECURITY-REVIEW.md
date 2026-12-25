# RC24 — Independent Security Review (`FIX-08`, Gate `DB-10`)

- **Date:** 2026-12-25
- **Reviewer:** Fresh isolated `research` subagent (Conversation `13433260-4c23-4615-8bbc-6f461bc9e570`)
- **Target Branch:** `rc24/post-verification-repair` (`C:/Users/use/worktrees/rc24-integration`)
- **Verdict:** **APPROVED WITH CONDITIONS** (Migrations `0379`/`0380` clear; backup script conditions documented below)

## 1. Migration `0379_o72_collector_id_write_scope.sql` & `0379_revert.sql`

- **NULL-role guards — PASS:** Both trigger functions (`client_collectors_id_number_guard` L53, `client_collectors_id_number_insert_guard` L78) wrap `public.auth_user_role()::text` in `coalesce(..., '')` before `not in (...)`, preventing SQL three-valued `NULL` bypass. RLS policies (L18–25, L30–39) use `in (...)`, failing closed on `NULL`.
- **INSERT & UPDATE authorization — PASS:** Both RLS policies and `BEFORE INSERT` / `BEFORE UPDATE` triggers restrict `id_number` writes/clears to `('Owner', 'Admin', 'Manager', 'Coordinator')`, use `security invoker`, pin `set search_path = public, pg_temp`, raise `42501`, and `REVOKE ALL ... FROM PUBLIC, anon` (L93–94).
- **Non-destructive recovery safety — LOW:** `0379_revert.sql` (L4–7) safely drops triggers/functions without data loss, though it leaves the stricter `0379` RLS policies in place (fail-closed, non-blocking).

## 2. Migration `0380_sole_owner_purchase_self_approval.sql` & `0380_revert.sql`

- **Sole-owner purchase approval logic — PASS:** Self-approval permitted only when `v_uid is not null` (L41–43), `public.auth_user_role() = 'Owner'` (L47), `coalesce(NEW.total_estimated_cost, 0) >= 5000000` (L48), and `v_active_owner_count = 1` (L49–55).
- **Concurrent Owner-count changes — MEDIUM:** L49–51 runs an unlocked `SELECT count(*)::integer FROM public.users WHERE role = 'Owner' AND is_active = true` under `READ COMMITTED` (TOCTOU window if a second Owner is activated concurrently; recommend advisory/row lock follow-up).
- **NPR 50,000 approval threshold — PASS:** `>= 5000000` paisa (L48), fails closed on `NULL`.
- **Direct RPC authorization — PASS:** Trigger function (not callable via PostgREST RPC), pinned `search_path`, revoked from `public, anon, authenticated` (L71).
- **Non-destructive recovery safety — LOW:** `0380_revert.sql` uses `psql`-specific `\i` (non-destructive; requires `psql` from repo root).

## 3. Cross-Role / Cross-Client Data Leakage & Financial Visibility

- **PASS:** Neither `0379` nor `0380` relaxes `SELECT` policies or exposes financial figures to `Client` or money-blind roles (`Warehouse`, `Technician`, `Driver`).

## 4. Backup Encryption & Recovery Safety (`scripts/db-backup-auto.ps1`)

- **Plaintext dumps left on primary disk — HIGH:** L75–121 writes unencrypted `.dump`/`.sql` files to `$primaryDir` and never deletes them after `.enc` creation.
- **DB credentials on CLI — MEDIUM:** L80, L83, L86 pass `$dbUrl` as a CLI argument to `pg_dump.exe`/`pg_dumpall.exe` (visible in process listings; prefer `PG*` env vars / `PGPASSFILE`).
- **Unauthenticated AES-CBC — MEDIUM:** L106–115 uses AES-256-CBC without HMAC/AEAD.
- **DPAPI `CurrentUser` lock-in — MEDIUM:** L95 binds decryption to the local Windows user profile (see `DB-PORTABLE-RECOVERY.md`).
- **Non-atomic lockfile — LOW:** L40–49 uses `Test-Path` + `Set-Content`.

## 5. Gate `DB-10` Conditions

1. Migrations `0379` and `0380` are **APPROVED** for Gate `DB-10`.
2. Before relying on `scripts/db-backup-auto.ps1` for production cutover, remediate the HIGH plaintext-retention finding and adopt portable authenticated encryption with owner approval.

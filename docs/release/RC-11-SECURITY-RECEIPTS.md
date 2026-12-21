# RC-11 Security & Blocker Receipts

| Item | Status | Evidence |
|---|---|---|
| Migration `0320`/`0327` duplication | **CLOSED** | `0320` removed; `0327_sweep_2026_12_18_fixes.sql` canonical; `MIGRATION_LEDGER.md` updated |
| Migration `0267`/`0268` checksums | **BLOCKED (staging)** | Requires `SUPABASE_ACCESS_TOKEN` to refresh staging pin after rehearsal |
| Migration `0319` recovery block | **CLOSED** | `8ab4cab7b` repaired inline `-- REVERT`; `verify-migration-reverts.mjs` **6/6 PASS** |
| `payment_intents` `TRUNCATE` | **VERIFIED LOCAL** | Revoked from `anon`/`authenticated` in `0329_backend_security_hardening.sql` (not applied live, N-5) |
| `credit_notes` `DELETE`/`INSERT` | **VERIFIED LOCAL** | `TRUNCATE` revoked in `0329`; direct finance `INSERT` kept per `O-80` |
| Owner-only financial approval (`R-1220.5`) | **OPEN (P1)** | `deposit.release` / online refund / `payment.reverse` still allow `Admin`/`Manager`/`Accounts` (`OS-035`) |
| PR #678 / #679 reconciliation | **CLOSED** | Integrated & reconciled with `OS-030` (`c481ad57`, `npm run gates` 18/18 PASS) |
| Preserved local WIP | **CLOSED** | `aa8b8bb02` (`0329`) integrated; `backup/local-wip-20261221` (`b90d89c36`) intact |
| Staging migration inventory | **BLOCKED (staging)** | `328` local vs `309` + 5 staging-only (20 Dec); requires `SUPABASE_ACCESS_TOKEN` |

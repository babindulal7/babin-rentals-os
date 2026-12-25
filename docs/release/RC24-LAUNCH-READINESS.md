# RC24 — Launch Readiness Summary

- **Date:** 2026-12-25
- **Candidate Branch / PR:** `rc24/post-verification-repair` — [PR #717](https://github.com/babindulal7/babin-rentals-os/pull/717)
- **Production Cutover Status:** **HOLD** (awaiting owner approval + resolution of 3 explicit DB cutover conditions below)
- **Authoritative System During Internal Trial:** **Booqable** (per launch policy)

## 1. Task Closure Summary

| Task | Priority | Status | Deliverable |
| :--- | :---: | :--- | :--- |
| `FIX-01` — CI failure | P0 | **DONE** | `docs/release/RC24-CI-ROOT-CAUSE.md` |
| `FIX-02` — Merge conflicts | P0 | **DONE** | `docs/release/RC24-INTEGRATION-REPORT.md` |
| `FIX-03` — Migration reconciliation | P0 | **DONE** | `docs/release/RC24-MIGRATION-RECONCILIATION.md` |
| `FIX-04` — Isolated migration rehearsal (`DB-08`) | P0 | **REHEARSED — BLOCKER FOUND (`0361`)** | `docs/release/DB-MIGRATION-REHEARSAL.md` |
| `FIX-05` — Portable disaster recovery | P0 | **DESIGNED — OWNER APPROVAL NEEDED** | `docs/release/DB-PORTABLE-RECOVERY.md` |
| `FIX-06` — Automated backup safety | P0 | **AUDITED — DRIFT & GAPS FOUND** | `docs/release/DB-BACKUP-AUTOMATION-AUDIT.md` |
| `FIX-07` — Storage and Vault recovery | P1 | **DONE** | `docs/release/DB-STORAGE-VAULT-RECOVERY.md` |
| `FIX-08` — Independent security review (`DB-10`) | P0 | **APPROVED WITH CONDITIONS** | `docs/release/RC24-INDEPENDENT-SECURITY-REVIEW.md` |
| `FIX-09` — Final verification | P0 | **18/18 LOCAL PASS — HOSTED CI DISPATCHED** | `docs/release/RC24-FINAL-VERIFICATION.md` |

## 2. Remaining Blockers Before Production Cutover (`HOLD`)

1. **`DB-08` (`0361` Production Schema Drift):** `0361_money_locks_and_safe_retries.sql` failed closed on the restored production backup because `public.create_draft_invoice_on_confirm()` on production differs from PGlite's replay. Must be reconciled with a forward-compatible patch before applying RC24 migrations to production.
2. **Portable Backup Recovery & Script Hardening (`FIX-05` / `FIX-06` / `DB-10`):**
   - Plaintext `.dump`/`.sql` files remain on `D:` after `.enc` creation (HIGH).
   - `D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1` differs from `scripts/db-backup-auto.ps1`, and `BabinRentals-DB-Backup-6H` has not executed yet (`LastTaskResult: 267011`).
   - Current DPAPI `CurrentUser` + AES-256-CBC prevents cross-machine recovery; owner approval needed to adopt `age` / AES-256-GCM with offline key escrow and run a cross-machine Google Drive restore drill.
3. **Owner Merge & Deployment Approval Gate:** Stopped here per mandatory restrictions (no merge to `main`, no production deployment, no hosted DB writes).

## 3. Launch Milestones

- **December 31, 2026:** Internal trial (Booqable remains authoritative)
- **January 31, 2027:** Production cutover
- **February 14, 2027:** Maximum planned cutover delay
- **February 18, 2027:** Public launch

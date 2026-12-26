# AGENT-06 — RC24 Integration & PR Reconciliation (`A6-29`)

- **Date:** December 25, 2026
- **Unified Audit Branch:** `audit/agent-06-final-cert-20261225`

---

## 1. PR #720 vs. PR #722 vs. `0b3131ae` Comparison

| Candidate / PR | Head Branch | Head SHA | Scope & Differences |
|---|---|---|---|
| **PR #720** | `infra/agent-04-database-readiness` | `02e498f2916f342093f03b8fe9e9627e2979bb8e` | Agent 04 backup/recovery scripts (`backup-crypto.mjs`, `backup-storage-aead.mjs`, `db-backup-auto.ps1`, `synthetic-recovery-drill.mjs`, tests) and `docs/db-readiness/` + `docs/verification/` docs. Lacks RC24 migrations `0331..0380` and app fixes. |
| **PR #722** | `rc24/backup-integration-fix` | `5b3769e016c6a6ae0161e856dd386f6acda7df5a` | Built on `1af9d214f`; integrated PR #720 (`a5a818551`, `0fb2b44ff`, `5b3769e01`) onto RC24. Does **not** include `0b3131ae` (`0380` Owner-locking alignment + two-session PG17 concurrency suite). |
| **RC24 Certified Final** | `rc24/certified-final-20261225` | `0b3131ae509742843af18a03b8cb465642fcc9ec` | Built on `1af9d214f`; adds `0380` Owner-changing advisory lock alignment, `0380_revert.sql` `0120` restoration, strengthened `soleOwnerPurchase0380.test.ts`, and `scripts/test-rc24-owner-concurrency-pg17.mjs`. |
| **Unified Audit Tree** | `audit/agent-06-final-cert-20261225` | *(this commit)* | Cleanly merges `0b3131ae` + PR #722 (`5b3769e01`) with **zero merge conflicts** (`git merge-tree` exit `0`). |

---

## 2. Backup Script & Scheduled Task Reconciliation

- Verified `D:\BabinDatabaseBackups\scripts\` vs repo `scripts/`:
  - `D:\BabinDatabaseBackups\scripts\babin-db-backup.ps1` exists only on `D:` and is invoked by `BabinRentals-DB-Backup-6H` (currently **`Disabled`**).
  - Active Windows scheduled tasks (`BabinRentalsOS-DBBackup-Regular-6h`, `Daily`, `Weekly`, `Monthly` — all **`Ready`**) invoke `c:\Users\use\Desktop\babin-rentals-os\scripts\db-backup-auto.ps1`.
- **Reconciliation Gap (Actionable at Merge):** `c:\Users\use\Desktop\babin-rentals-os` is currently checked out on `docs/agent-05-operational-readiness` (older `db-backup-auto.ps1`). Once the unified RC24 + PR #722 branch is authorized and merged to `main`, `c:\Users\use\Desktop\babin-rentals-os` must be fast-forwarded to `main` so the scheduled tasks execute the hardened `db-backup-auto.ps1`.

---

## 3. Confirmation of `A6-18` through `A6-25`, Migration Ordering & Security Policies

- **`A6-18`..`A6-25`:** Re-verified via `backup-hardening.test.mjs`, `failure-injection.test.mjs`, `restore-sandbox-drill.test.mjs` (`18/18` blocks), `synthetic-recovery-drill.mjs` (100% parity), `check-backup-freshness.ps1` (`HEALTHY`), `db-backup-auto.ps1 -DryRun` (`retention deletion disabled`), and `-SimulateFailure` (alert JSON written).
- **Migration Ordering:** `374` migrations in `supabase/migrations/` apply cleanly in order (`check:pglite` `374/374`, `db:plan:selftest` PASS, `0380` does not alter applied migration `0120`).
- **Security & Concurrency Policies:** `check:security` PASS, `check:lifecycle` PASS, and `test-rc24-owner-concurrency-pg17.mjs` (`5/5` two-session PG 17.12 concurrency scenarios PASS).

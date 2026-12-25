# RC25 — RC24 Baseline Certification Parity Report

- **Date:** 2026-12-26
- **Certified RC24 SHA:** `c2f4b56ec3843008d80e187b91c14e0f51d09507` (PR #717, `rc24/post-verification-repair` — **NOT** merged independently)
- **RC25 Candidate Worktree:** `C:\Users\use\worktrees\rc25-final-20261225`
- **RC25 Verified Final SHA:** `6da0820ae5dbad66f92801d5418ecc1b22a26838` (base inspected: `e9b26e1d2cbad3569e93035d08e06ba480132873`)
- **Git Ancestry (`git merge-base --is-ancestor c2f4b56ec HEAD`):** Exit code `1` (diverged history; verified by patch-equivalence and regression restoration)
- **Hosted Production Writes / Deployments:** **0** (Booqable remains authoritative)

---

## 1. Migration Repair Parity (`0361`, `0380`, `0380_revert`)

| Repair Item | Status in RC25 | Action / Evidence |
| :--- | :---: | :--- |
| `0361` CRLF→LF normalization (`pg_temp.patch`) | **RESTORED & VERIFIED** | Was missing in `e9b26e1d` (would have failed closed on production's Windows-applied CRLF `create_draft_invoice_on_confirm()`). Restored in `supabase/migrations/0361_money_locks_and_safe_retries.sql` + ported `src/lib/__tests__/migration0361Drift.test.ts`. |
| `0361` Exact-once fail-closed guard | **PRESERVED** | Verified by `migration0361Drift.test.ts` (rejects missing/duplicate targets). |
| `0380` NPR 50,000.00 threshold (`numeric(14,2)`) | **PRESERVED** | `c_owner_threshold constant numeric := 50000.00`. |
| `0380` Owner activation & promotion locking | **ENHANCED** | `count_active_owners_locked()` uses `pg_advisory_xact_lock(hashtext('babin:active_owner_count'))` + `deactivated_at is null` and aligns `enforce_users_role_ceiling()` on `public.users` with the same lock. |
| `0380` O-98 sole-Owner exception | **PRESERVED** | Verified by `soleOwnerPurchase0380.test.ts`. |
| `0380_revert.sql` inline rollback integrity | **ENHANCED** | Restores both `enforce_purchase_request_separation()` (0350) and `enforce_users_role_ceiling()` (0120) inline; drops `count_active_owners_locked()`. |

---

## 2. Backup Security Condition Resolution

All backup hardening conditions from RC24 independent security review are resolved and verified via `npm run test:backup` (**31 / 31 PASS**):
- Plaintext backup handling & owner-only permissions (`A6-19`): **PASS**
- Portable AES-256-GCM + scrypt encryption without DPAPI (`A6-18`): **PASS**
- Fail-closed remote artifact verification & SHA-256 download-back integrity (`A6-21`, `A6-23`): **PASS**
- `PGPASSFILE` special-character escaping & zero CLI credential exposure (`A6-21`, `A6-22`, `A6-24`, `A6-25`): **PASS**
- Atomic lockfile & stale-lock recovery (`A6-20`): **PASS**
- Local vs. off-machine freshness separation (`check-backup-freshness.ps1`): **PASS**
- Structured JSON failure webhook alert delivery (`BABIN_BACKUP_ALERT_WEBHOOK`): **PASS**
- Storage AEAD restore (`BABIN-AEAD-V1`): **PASS**

---

## 3. Exact Test & Rehearsal Results

| Suite | Result | Details |
| :--- | :---: | :--- |
| `npx vitest run src/lib/__tests__/migration0361Drift.test.ts src/lib/__tests__/soleOwnerPurchase0380.test.ts` | **2 / 2 PASS** | `27.21s` |
| `npm run test:backup` | **31 / 31 PASS** | `backup-db` (3), `check-dump` (8), `restore-sandbox-drill` (9), `backup-hardening` (7), `failure-injection` (4) |
| `node scripts/test-rc24-owner-concurrency-pg17.mjs` | **5 / 5 PASS** | Disposable PG 17.12, 382 migrations |
| `node scripts/test-rc24-financial-auth-concurrency-pg17.mjs` | **4 / 4 PASS** | Disposable PG 17.12, 382 migrations |
| `node scripts/test-rc25-uat-concurrency-and-rollback-pg17.mjs` | **3 / 3 PASS** | Disposable PG 17.12, 382 migrations + `0388..0380` revert & re-apply |
| **Production-Baseline Migration Rehearsal** (`babin_rehearsal_rc25_prod_20261226`) | **86 / 86 PASS** | Fresh restore of verified prod dump (`2026-12-24T22-51-38Z`), all 86 pending RC25 migrations applied transactionally in `25.61s`, 0 failures |
| `npm run gates` (18 canonical gates) | **18 / 18 PASS** | Uninterrupted `55m 41s` on `6da0820ae5dbad66f92801d5418ecc1b22a26838`, exit code `0` |

---

## 4. Remaining Operational Blockers

1. **Uncommitted WIP resolution:** **RESOLVED** — `uat02PhaseE.test.ts`, `OperationEvidenceStatus.tsx`, and `0387_o88_booking_pricing_integration.sql` were committed in `b678d480a`, and `0361_money_locks_and_safe_retries.sql` + `migration0361Drift.test.ts` were committed in `6da0820ae`.
2. **Real-device UAT** (`docs/uat/REAL-DEVICE-TEST-PLAN.md`) and **Owner merge/deployment authorization** remain required before production cutover.

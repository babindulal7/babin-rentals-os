# RC25 — RC24 Baseline Certification Parity Report

- **Date:** 2026-12-26
- **Certified RC24 SHA:** `7acee0c3800fdde134d39707ace4b90acff1e352` (PR `#721`, `rc24/certified-repair-20261225` — hosted `Standard CI` run [`51708448213`](https://github.com/babindulal7/babin-rentals-os/actions/runs/51708448213/job/159846541788) `SUCCESS`, **NOT** merged independently)
- **Prior RC24 Reference:** `c2f4b56ec3843008d80e187b91c14e0f51d09507` (PR `#717`, `rc24/post-verification-repair` — **NOT** merged independently)
- **RC25 Candidate Worktree:** `C:\Users\use\worktrees\rc25-final-20261225` (`rc25/final-consolidation-20261225`)
- **RC25 Canonical Reference Inspected:** `52a52514d9cb51ed8be3d1f4de7a92360e225e19` (supersedes `6da0820ae5dbad66f92801d5418ecc1b22a26838`; prior certified code SHA `b678d480a267a05bb5e9337d6ef2299848abc2eb`; PR #718/#719 docs integrated in `1ab011f66`; `DEC-UAT2-8` 8-char password alignment finalized in this parity commit)
- **Git Ancestry (`7acee0c38`):** Direct ancestor of RC25 HEAD (verified in `RC24-TO-RC25-HANDOVER.md`)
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

## 4. Final Parity Reconciliation Status & Remaining Blockers

1. **Completed in RC25 Final Parity:**
   - Uncommitted WIP resolution: **RESOLVED** (`uat02PhaseE.test.ts`, `OperationEvidenceStatus.tsx`, `0387` in `b678d480a`; `0361` + `migration0361Drift.test.ts` in `6da0820ae`).
   - RC24 PR `#721` (`7acee0c38`) ancestry & hosted CI run [`51708448213`](https://github.com/babindulal7/babin-rentals-os/actions/runs/51708448213/job/159846541788) transferred into `RC25-VERIFICATION-EVIDENCE.md`.
   - Password policy reconciled to **`DEC-UAT2-8` (`R-1225.8`)**: **8 chars**, `lower_upper_letters_digits_symbols`, no periodic expiry, 5-attempt/30-min lockout (`374fa44ee` + `docs/OPEN_DECISIONS.md`, `docs/uat/INTERNAL-TRIAL-READINESS.md`, `docs/db-readiness/*`).
   - All 12 new PR `#718` docs and all 10 new PR `#719` (`AGENT-05-*.md`) docs integrated (`1ab011f66`), and overlapping policy/training docs reconciled individually without overwriting newer RC25 rulings (`O-98`, `R-1222.20`, `0380`–`0388`).
   - Standalone `gdrive.exe` OAuth verified (`babindulal7@gmail.com`, valid token + auto-refresh) and `2026-12-25T20-25-02Z` regular AEAD backup + 5/5 remote SHA-256 readback `HEALTHY`.
2. **Remaining Hosted / Operational Blockers** (see `RC25-REMAINING-BLOCKERS.md`):
   - Owner Windows password entry in `taskschd.msc` (`LogonType: Password`) for 4 `BabinRentalsOS-DBBackup-*` tasks + `LastTaskResult = 0` proof.
   - Physical Mac restore drill, `BABIN_BACKUP_ALERT_WEBHOOK`, `auth-login-gate` deployment & GoTrue direct-password-grant closure.
   - Staging migration reconciliation (`DEC-UAT2-10` 13 prerequisites), 9-role staff UAT (`0/9`), live Booqable Bridge recovery, real-device UAT (`docs/uat/REAL-DEVICE-TEST-PLAN.md`), and Owner push/merge/deployment authorization.

# AGENT-04 — Final Readiness Assessment

**Date:** December 25, 2026  
**Branch:** `infra/agent-04-database-readiness`  
**Production:** `sxguwvgoserhdolewibb` (`PG 17.6`) | **Staging:** `klhmsrunqrdxjudyhnkm` (`PG 17.11`)

---

## 1. Acceptance Criteria Summary

| Criterion | Result / Status |
|---|---|
| **Verified Backup Inventory** | Prior `2026-12-12T19-47-03-117Z.sql` (`25,781,202` B) preserved untouched on `backups/` and `F:` (held per DB-READINESS-01); fresh AEAD `2026-12-25T02-29-23Z` snapshot on `D:`, `C:`, and Google Drive |
| **Backup Freshness** | Latest AEAD production dump: `2026-12-25T02-29-23Z` (< 15 min old at report time) |
| **Verified SHA-256 Integrity** | `dump.enc`: `4A767B3DF0A707381DD42D2BA51CE87452D61D8444FAF9EC9431FA0A13A2135D`; decrypted `dump`: `09EEE7A8EE81837DD31FB0BCCDA31D9CCFCD3606DFF6CF23F6EF4E8AD660E1EB` (exact match) |
| **Local Restoration Result** | `babin_restore_drill_20261225` verified via `psql` (`187` tables, `204` products, `28` units, `309` migrations; `11.45s` recorded) |
| **Off-Machine Restoration Result** | **PASS (Google Drive AEAD)** — Downloaded `2026-12-25T02-29-23Z.dump.enc` from Google Drive, verified SHA-256, decrypted via `AES-256-GCM + scrypt` (`scripts/backup-crypto.mjs`) with separate key, restored into `babin_offmachine_drill_20261225` in **`23.49s`** (0 app errors; 1,103/1,103 rows, 382 RLS policies, 4 GiST constraints, 4/4 critical RPCs). Mac secondary restore awaits Mac host access. |
| **Database Row-Count Reconciliation** | **PASS (Contradiction Resolved):** Live Prod has exact `1,103` rows across `187` `public` tables and `0` `clients`/`bookings`/`payments` (pre-launch clean state) |
| **Production vs Staging Migration Comparison** | Prod: `309` migrations; Staging: `316` migrations; drift documented (`0059–0082`, `0260–0271`, `0291`, `0293–0303`, `0334`) |
| **Exact Candidate SHA Tested** | PR `#721` (`rc24/certified-repair-20261225`, SHA `7acee0c3`) reviewed (`0380` rupee/paisa fix & `0330`/`0331` cleanup verified); `mergeable: CONFLICTING` — awaiting Agent 1 rebase for isolated PG17 rehearsal |
| **Recovery Time Achieved (RTO)** | `11.45s` local / `23.49s` off-machine Google Drive restore (~15–30 min end-to-end) |
| **Estimated Recoverable Data Window (RPO)** | Fresh AEAD dump `2026-12-25T02-29-23Z` (< 15 min old); 24h proposed daily |
| **Automation Preparation & Activation Status** | `scripts/db-backup-proposed.ps1` (Mutex + `PGPASSFILE` + grants/ACLs + remote size check), `scripts/backup-crypto.mjs`, `scripts/check-backup-freshness.ps1` (`HEALTHY`), `scripts/backup-storage-aead.mjs` (`--dry-run` ok); retention deletion **DISABLED**; duplicate `BabinRentals-DB-Backup-6H` **Disabled** |

---

## 2. Go / Conditional Go / Hold Recommendations

1. **December 31, 2026 Internal Trial:** **GO**
   - *Basis:* Live Production baseline verified (`1,103` rows, `0` unencrypted/open tables), portable AEAD encryption implemented, and independent off-machine Google Drive restore drill **PASSED** (`23.49s`). Production DB untouched.
2. **January 31, 2027 Production Cutover:** **HOLD**
   - *Blockers:* (a) Agent 1 must reconcile RC24 `0330`/`0331` duplicates and fix `0380` rupee/paisa bug, then pass isolated PG17 upgrade rehearsal; (b) Back up Storage object binaries (`7` prod objects) & Auth/Edge secrets; (c) Complete secondary Mac restore drill.
3. **February 18, 2027 Public Launch:** **HOLD**
   - *Blockers:* All January 31 blockers plus verified UAT-02 migrations (`0381+`) and automated backup freshness/failure alerting.

---

## 3. Remaining Owner Actions

1. Execute secondary restore drill on the Mac using `scripts/backup-crypto.mjs` + recovery key transferred out-of-band.
2. Authorize enabling retention deletion (7 daily / 4 weekly / 3 monthly) on `scripts/db-backup-proposed.ps1` once Mac drill passes.
3. Confirm Storage binary & Auth/Edge secret vault backup.

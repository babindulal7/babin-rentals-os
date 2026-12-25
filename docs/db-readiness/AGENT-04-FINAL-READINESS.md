# AGENT-04 — Final Readiness Assessment

**Date:** December 25, 2026  
**Branch:** `infra/agent-04-database-readiness`  
**Production:** `sxguwvgoserhdolewibb` (`PG 17.6`) | **Staging:** `klhmsrunqrdxjudyhnkm` (`PG 17.11`)

---

## 1. Acceptance Criteria Summary

| Criterion | Result / Status |
|---|---|
| **Verified Backup Inventory** | Prior `2026-12-12T19-47-03-117Z.sql` (`25,781,202` B) preserved untouched on `backups/` and `F:` (held per DB-READINESS-01); fresh `2026-12-24T22-51-38Z` snapshot present on `D:` and `C:` |
| **Backup Freshness** | Latest production dump: `2026-12-24T22-51-38Z` (~3.5h old at audit time) |
| **Verified SHA-256 Integrity** | Recorded in `DB-02-BACKUP-INTEGRITY.md` for `2026-12-24T22-51-38Z` artifacts; held Dec 12 files not hashed by AGENT-04 |
| **Local Restoration Result** | `babin_restore_drill_20261225` present on local PG 17.12 (`11.45s` recorded, 3 expected `supabase_vault` errors, 0 app errors); not re-run due to 100% host CPU / <2 GB free RAM |
| **Off-Machine Restoration Result** | **NOT VERIFIED / PENDING** — Google Drive `.enc` uses machine-bound Windows DPAPI (`CurrentUser`), blocking off-machine Mac decryption (`DEC-UAT2-10 #2` open) |
| **Database Row-Count Reconciliation** | **PASS (Contradiction Resolved):** Live Prod has exact `1,103` rows across `187` `public` tables and `0` `clients`/`bookings`/`payments` (pre-launch clean state) |
| **Production vs Staging Migration Comparison** | Prod: `309` migrations; Staging: `316` migrations; drift documented (`0059–0082`, `0260–0271`, `0291`, `0293–0303`, `0334`) |
| **Exact Candidate SHA Tested** | None yet — PR `#716` (`717c79aa`) & PR `#717` (`0a9c6984`) have `0330`/`0331` collisions and `0380` 100× rupee/paisa defect |
| **Recovery Time Achieved (RTO)** | `11.45s` local DB restore (~15–30 min end-to-end) |
| **Estimated Recoverable Data Window (RPO)** | ~3.5 hours (fresh dump) / 24h proposed daily |
| **Automation Preparation & Activation** | `scripts/db-backup-proposed.ps1` prepared with retention deletion **disabled**; 5 pre-existing Windows tasks found `Ready` (including duplicate 6h tasks) — Owner review required |

---

## 2. Go / Conditional Go / Hold Recommendations

1. **December 31, 2026 Internal Trial:** **CONDITIONAL GO**
   - *Condition:* Production backup/restore baseline is verified (`1,103` rows, `11.45s` local restore), **provided** no unverified RC24/UAT-02 migrations are applied to Production and off-machine portable encryption + Mac restore drill are scheduled before live client data enters Production.
2. **January 31, 2027 Production Cutover:** **HOLD**
   - *Blockers:* (a) Replace DPAPI-only key wrapping with portable off-machine encryption and pass an independent off-machine restore drill (`DEC-UAT2-10 #2`); (b) Reconcile RC24 `0330`/`0331` duplicates and fix `0380` rupee/paisa bug, then rehearse full upgrade on an isolated PG17 restore; (c) Back up Storage binaries & Auth/Edge secrets.
3. **February 18, 2027 Public Launch:** **HOLD**
   - *Blockers:* All January 31 cutover blockers plus verified UAT-02 migrations (`0381+`) and automated backup freshness/failure alerting.

---

## 3. Required Owner Decisions

1. Confirm off-machine backup destination (Mac / encrypted external SSD / Google Drive) and approve replacing Windows DPAPI-only key wrapping with portable encryption.
2. Approve retention policy (**7 daily / 4 weekly / 3 monthly**) before enabling deletion, and authorize cleanup of the duplicate `BabinRentals-DB-Backup-6H` Windows scheduled task.
3. Authorize off-machine restore drill on the selected destination (e.g., Mac).

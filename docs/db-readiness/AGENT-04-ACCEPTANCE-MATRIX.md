# AGENT-04 — Phase 4 Acceptance Matrix

**Date:** December 25, 2026 | **Branch:** `infra/agent-04-database-readiness` (PR `#720`)

| Gate | Requirement | Status | Evidence / Blocker |
|---|---|---|---|
| **A4-F01** | Complete full-ACL AEAD backup + roles + local/remote SHA-256 | **PASS** | `2026-12-25T03-00-06Z` (`122.62s`), `PGPASSFILE` + `icacls`, remote download-back SHA-256 verified on all 4 Google Drive artifacts |
| **A4-F02** | Independent PG17 full-ACL restore + grants/RLS/auth/unauth + synthetic tx | **PASS** | `babin_cert_drill_20261225` restored in `22.58s`; `anon=21`, `authenticated=292`, `service_role=326` grants match Prod; `1,103/1,103` rows; `382` RLS; auth/unauth & synthetic `C-9999`/`99990001` tx passed |
| **A4-F03** | Encrypted backup & isolated restore of 7 Storage objects | **PASS** | `2026-12-25T07-39-36-460Z` (`BABIN-AEAD-V1`): all `7` `evidence` objects (`1,448,204` B) encrypted, `9/9` artifacts uploaded to Google Drive (`1W1Oh8KfVWMr1mYESLz53sssDgUpWRBd1`) & download-back SHA-256 verified, isolated restore `7/7` (`aadLabel` + SHA-256 match) |
| **A4-F04** | Auth (`5` users) & Edge (`8` functions + `_shared`) recovery verification | **PASS (Documented)** | `5` `auth.users` verified in restored DB; `8` Edge Functions + `_shared` inventoried; Auth config & Edge secrets documented in Owner vault checklist |
| **A4-F05** | Automatic backup hardening, freshness separation, failure alerts & unattended execution | **PASS (Triggered Session 0; Logged-Out Test + `Daily`/`Weekly`/`Monthly` `Password` Pending)** | `BabinRentalsOS-DBBackup-Regular-6h` (`pwsh.exe` `7.7.1`, `LogonType: Password`, Session 0 `PID 496`) achieved **`LastTaskResult = 0`** (`2026-12-25T21-19-50Z`, `130.37s` `pg_dump` + AEAD + mirror + 5/5 Google Drive remote SHA-256 readback); `check-backup-freshness.ps1 -MaxAgeHours 6` → `localFreshness: HEALTHY`, `offMachineFreshness: HEALTHY` (`0.09h`, `EXIT=0`); `Daily`/`Weekly`/`Monthly` updated to `pwsh.exe` (`LogonType: Interactive` → Owner to switch to `Password` in `taskschd.msc`); genuine logged-out test ready |
| **A4-F06** | RC24 migration certification on isolated PG17 | **PENDING (Agent 1)** | PR `#721` (`7acee0c3`) fixes `0380` & `0330`/`0331` but is `CONFLICTING`; awaiting Agent 1 rebase for isolated PG17 rehearsal |
| **A4-F07** | Recover & verify `A6-18` through `A6-25` | **UNRESOLVED (Not Found)** | Not present in repo or GitHub issues/PRs; **not marked as passed** |
| **A4-F08** | Final certification deliverables & PR `#720` | **PASS** | All 4 Phase 4 deliverables + Phase 1–3 evidence published on PR `#720` |
| **A4-F09** | Off-Windows recovery key escrow & portable recovery verification | **PASS** | Owner confirmed off-Windows escrow complete (Dec 25, 2026; `sha256Prefix=295442327649863C`, preserved without rotation); clean-temp Google Drive `BABINAEAD1` (`4756DA86...`) + `BABIN-AEAD-V1` (`7/7` storage) portable recovery verified without DPAPI |

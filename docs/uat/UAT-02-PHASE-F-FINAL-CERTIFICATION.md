# UAT-02 Phase F — Final Acceptance & 56-Observation Master Register

**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Branch / PR:** `fix/uat-02-phase-c-20261225` (PR #723, targeting `rc24/post-verification-repair`)  
**Reconciled With:** PR #718 (`RULINGS-2026-12-25.md`, 12/12 Owner decisions), PR #722 (`0c67dd6b1f583a12a40fdf9dad5f2cf1a83853ae`), and Audit Repair Commit `22664d5a521b68aaee545bf3a055e4a21173b476`

---

## 1. Consolidated Migration & Rollback Inventory (`0381`–`0388`, Zero Collisions)

| # | Migration | Revert | Origin / Scope | Status |
|---|---|---|---|---|
| `0381` | `settings_and_audit_hardening.sql` | `0381_revert.sql` | `DEC-UAT2-5` per-key `set_setting()`, `DEC-UAT2-6` `audit_settings` Owner-only + `damage_findings` server actor | `PASS` (PGlite) |
| `0382` | `delegated_financial_approvals.sql` | `0382_revert.sql` | `DEC-UAT2-3` `financial_approval_requests`, `approvalLimit*Paisa`, `request_financial_approval`, `approve_financial_action` | `PASS` (PGlite) |
| `0383` | `auth_login_lockout.sql` | `0383_revert.sql` | `DEC-UAT2-8` `auth_login_attempts`, `check_login_lockout`, `record_login_attempt` (`service_role` only) | `PASS` (PGlite) |
| `0384` | `phase_d1_security_closure.sql` | `0384_revert.sql` | `UAT23-03..06`: atomic `record_login_attempt`, `client_uuid` payload/actor binding, two-party enforcement on all legacy reversal/refund/deposit-release paths | `PASS` (PGlite) |
| `0385` | `cancellation_fee_billing_o87.sql` | `0385_revert.sql` | `O-87` `cancel_booking_with_fee()` (Draft reuse, VAT, advance reconciliation, issued-invoice lock) | `PASS` (PGlite) |
| `0386` | `universal_pricing_engine_o88.sql` | `0386_revert.sql` | `O-88` `pricing_structure_total`, `pricing_quote_unit_price`, `pricing_quote_booking_line` | `PASS` (PGlite) |
| `0387` | `o88_booking_pricing_integration.sql` | `0387_revert.sql` | `O-88` catalog-resolved server-authoritative pricing (`create_booking`, `extend_booking`, `change_booking`), aligned rule keys (`action`, `from`, `to`, `HH24:MI`) | `PASS` (PGlite) |
| `0388` | `audit_closing_booqable_repairs.sql` | `0388_revert.sql` | Reconciled from `22664d5a5` without duplicating `0384`: `guard_damage_finding_decision()` rank check, `RP-02 FIN-05..08` daily closing, `RP-06 INV-02` Booqable feed status, `RP-12 BRG-04` bridge branch scope, `UAT23-04` Manager/Accounts/Coordinator branch scope | `PASS` (PGlite) |

**Non-Migration Repairs Preserved from `22664d5a5`:**
- `src/lib/syncEngine.ts`: paginated product/client pulls (`range()`, up to 6,000 rows) + active-rental pull (`SYNC-01..03`).
- `src/lib/syncContext.tsx`: truthful sync completion toast (`SYNC-05`).
- `scripts/test-audit-20261225-repairs.mjs`: 16/16 PGlite audit assertions (`UAT23-03..06`, `FIN-05..08`, `INV-02`, `BRG-04`).
- `src/lib/auth.tsx`: retains `auth-login-gate` Edge Function integration (supersedes `22664d5a5`'s client-removal stub).
- `src/modules/operations/OperationEvidenceStatus.tsx`: cleans up `setTimeout` via `useRef` + `useEffect` unmount cleanup to eliminate post-teardown `window is not defined` flake.

---

## 2. Complete 56-Observation Master Audit Register

### A. PR #723 Independent Audit Findings (`UAT23-01` – `UAT23-08`, 8 items)
| ID | Disposition | Verification |
|---|---|---|
| `UAT23-01` | **PARTIAL** | Browser calls `auth-login-gate` Edge Function; `check_login_lockout`/`record_login_attempt` remain `service_role`-only. Direct `/auth/v1/token` enforcement plan in `UAT-02-AUTH-BOUNDARY-PLAN.md`. |
| `UAT23-02` | **PARTIAL** | Lockout enforced in `auth-login-gate`; Turnstile + `captcha_token` forwarding / hosted Auth rate-limit rollout pending Owner approval. |
| `UAT23-03` | **PASS** | `0384` + `test-audit-20261225-repairs.mjs` (`UAT23-03a..d`), `uat02PhaseD.test.ts`. |
| `UAT23-04` | **PASS** | `0384` + `0388` (`Manager`/`Accounts`/`Coordinator` own-branch only; `Owner`/`Admin` org-wide), verified by `UAT23-04a..c`. |
| `UAT23-05` | **PASS** | `0384` payload/actor binding, verified by `UAT23-05a..d` & `uat02PhaseD.test.ts`. |
| `UAT23-06` | **PARTIAL** | Atomic `INSERT ... ON CONFLICT DO UPDATE` verified in PGlite (`UAT23-06`); real PG17 multi-session concurrency **BLOCKED** (`fe_sendauth`). |
| `UAT23-07` | **PASS** | `0381` + `settingsSync.ts` + `uat02PhaseE.test.ts` (missing `0` vs `1`, stale, omitted, conflicting `client_uuid`). |
| `UAT23-08` | **PASS** | `uat02PhaseC.test.ts` / `settings-db-locks.test.ts` confirm all earlier `settings_registry_key` & `settings_is_money_key` validators preserved. |

### B. Master Audit Packages (`RP-01` – `RP-16`, 48 items)
| Package | Observations | Status | Summary |
|---|---|---|---|
| `RP-01` | `FIN-01..04` | **PARTIAL** | `0384` + `0388` close legacy two-party bypasses; PG17 multi-session concurrency tests **BLOCKED** (`fe_sendauth`). |
| `RP-02` | `FIN-05..08` | **PASS** | `0388` `compute_daily_closing_expected_cash` (`Cash` expenses, branch scope, no 0-clamp, `Asia/Kathmandu`); verified by `FIN-05/06/07/08`. |
| `RP-03` | `FIN-09..10` | **PASS** | `0386` + `0387` server-authoritative O-88 pricing (`uat02PhaseD.test.ts`, `uat02PhaseE.test.ts`). |
| `RP-04` | `FIN-11..12` | **PARTIAL** | `FIN-11` two-party/idempotency verified; `FIN-12` TDS defaults blank awaiting accountant sign-off (2 Nov ruling). |
| `RP-05` | `INV-01, 03, 05` | **PASS** | GiST exclusion & partial return verified in `check:lifecycle` (`L3..L5`, `L7`, `L41`, `L161..L169`). |
| `RP-06` | `INV-02, 04` | **PARTIAL** | `INV-02` fail-safe `MISSING_SYNC_STATE` in `0388` (`INV-02` PASS); `INV-04` (6h threshold) pending Owner policy confirmation. |
| `RP-07` | `WH-01..05` | **PARTIAL** | `L6`, `L68`, `L185` PASS in PGlite; hosted UAT & collector ID policy confirmation pending. |
| `RP-08` | `SEC-01..02` | **PASS** | `0381` NULL-role guards & `check:security` (`check-null-role-guards.mjs`) PASS. |
| `RP-09` | `SEC-03..05` | **PARTIAL** | `0380` sole-Owner lock verified in PGlite; PG17 multi-session concurrency **BLOCKED** (`fe_sendauth`). |
| `RP-10` | `PORT-01..04` | **HOLD** | Online payments held disabled; `0384` enforces two-party approval on physical payment reversals. |
| `RP-11` | `PORT-05, RPT-03` | **PARTIAL** | `FIN-08` `Asia/Kathmandu` closing day boundary fixed (`0388`); cross-report `operationalDayStart` alignment open. |
| `RP-12` | `BRG-01..05` | **PARTIAL** | `BRG-04` branch scope fixed (`0388`, PASS); live Apps Script recovery & `BRG-05` 1-paisa tolerance open. |
| `RP-13` | `RPT-01..05` | **PARTIAL** | Paisa integer math preserved; live-data Booqable report reconciliation pending staging/prod read-only audit. |
| `RP-14` | `SYNC-01..03` | **PASS** | `src/lib/syncEngine.ts` paginated pulls + active-rental pull preserved from `22664d5a5`. |
| `RP-15` | `SYNC-04` | **PARTIAL** | `assertSession()` preserved in `syncEngine.ts`; multi-account runtime switch UAT open. |
| `RP-16` | `SYNC-05..06` | **PARTIAL** | `SYNC-05` truthful sync toast in `syncContext.tsx`; multi-tab/restart runtime matrix open. |

---

## 3. `REG-UAT-01` – `REG-UAT-18` Summary
- **PASS (15):** `REG-UAT-01..10`, `REG-UAT-13..17`
- **PARTIAL (2):** `REG-UAT-12` (hosted Auth Turnstile/WAF deploy pending), `REG-UAT-18` (PGlite `382/382` PASS; PG17 & staging apply pending `N-5`)
- **BLOCKED (1):** `REG-UAT-11` (real PG17 multi-connection concurrency blocked on local PG17 credentials `fe_sendauth: no password supplied`)

---

## 4. Remaining-Blocker Register
1. **Local PG17 Credentials (`fe_sendauth: no password supplied`):** `127.0.0.1:5432` requires Owner-supplied `PGPASSWORD` (outside repo) to run real multi-session financial concurrency, concurrent login lockout, concurrent sole-Owner role-change, and isolated PG17 migration rehearsal.
2. **Hosted Auth Boundary (`DEC-UAT2-8`):** Deploying `auth-login-gate`, adding `captcha_token` forwarding + enabling Turnstile/rate-limits (or private GoTrue gateway) requires Owner authorization.
3. **Staging / Production Migrations (`N-5`):** Held until Owner sign-off after backup & PG17 rehearsal.

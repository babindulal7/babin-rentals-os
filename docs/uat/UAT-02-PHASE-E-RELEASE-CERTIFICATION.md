# UAT-02 Phase E — Master Repair Register & Release Certification

**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Branch / PR:** `fix/uat-02-phase-c-20261225` (PR #723, targeting `rc24/post-verification-repair`)  
**Reconciled With:** PR #718 (`RULINGS-2026-12-25.md`, 12/12 Owner decisions) & PR #722 (`0c67dd6b1f583a12a40fdf9dad5f2cf1a83853ae`, DB Backup & Recovery)

---

## 1. Migration & Rollback Inventory (`0381`–`0387`, Zero Collisions)

| # | Migration | Revert | Scope | PGlite Status |
|---|---|---|---|---|
| `0381` | `settings_and_audit_hardening.sql` | `0381_revert.sql` | `DEC-UAT2-5` per-key `set_setting()`, `DEC-UAT2-6` `audit_settings` Owner-only + `damage_findings.approved_by` | `PASS` |
| `0382` | `delegated_financial_approvals.sql` | `0382_revert.sql` | `DEC-UAT2-3` `financial_approval_requests`, `approvalLimit*Paisa`, `request_financial_approval`, `approve_financial_action` | `PASS` |
| `0383` | `auth_login_lockout.sql` | `0383_revert.sql` | `DEC-UAT2-8` `auth_login_attempts`, `check_login_lockout`, `record_login_attempt` (`service_role` only) | `PASS` |
| `0384` | `phase_d1_security_closure.sql` | `0384_revert.sql` | Atomic `record_login_attempt`, `client_uuid` payload/actor binding, `Coordinator` branch scope, two-party enforcement on all legacy reversal/refund/deposit-release paths | `PASS` |
| `0385` | `cancellation_fee_billing_o87.sql` | `0385_revert.sql` | `O-87` `cancel_booking_with_fee()` (Draft reuse, VAT, advance reconciliation, issued-invoice lock) | `PASS` |
| `0386` | `universal_pricing_engine_o88.sql` | `0386_revert.sql` | `O-88` `pricing_structure_total`, `pricing_quote_unit_price`, `pricing_quote_booking_line` | `PASS` |
| `0387` | `o88_booking_pricing_integration.sql` | `0387_revert.sql` | `O-88` server-authoritative pricing on `create_booking`, `extend_booking`, `change_booking`; rejects manipulated `line_total` | `PASS` |

**PR #722 Reconciliation:** PR #722 contains backup/recovery scripts and docs only (no migrations after `0361`). Zero migration number or file conflicts with PR #723 (`0381`–`0387`).

---

## 2. `REG-UAT-01` – `REG-UAT-18` Final Status

| ID | Description | Status | Evidence |
|---|---|---|---|
| `REG-UAT-01` | `payment.record` 5 roles (O/A/M/C/Acc) | **PASS** | `rbac.test.ts`, `uat02PhaseC.test.ts`, `Finance.restricted.test.tsx` |
| `REG-UAT-02` | Handover `R-06` soft gate + reason | **PASS** | `check:lifecycle` (`L34`, `L68`), `0090` |
| `REG-UAT-03` | Delegated financial approval limits | **PASS** | `uat02PhaseC.test.ts` (PGlite + TS limits) |
| `REG-UAT-04` | Two-party self-approval rejection (incl. Owner) | **PASS** | `uat02PhaseC.test.ts`, `e2e-lifecycle.mjs` (`L179`) |
| `REG-UAT-05` | Duplicate `client_uuid` & split-tx escalation | **PASS** | `uat02PhaseC.test.ts`, `uat02PhaseD.test.ts` (`UAT23-05`) |
| `REG-UAT-06` | `purchase.approve` 50k threshold & sole-Owner | **PASS** | `soleOwnerPurchase0380.test.ts`, `uat02PhaseC.test.ts` |
| `REG-UAT-07` | Per-key `set_setting()` authorization | **PASS** | `uat02PhaseC.test.ts`, `uat02PhaseD.test.ts` |
| `REG-UAT-08` | `audit_settings` Owner-only & Accounts exclusion | **PASS** | `uat02PhaseC.test.ts` |
| `REG-UAT-09` | Spoofed `approved_by` rejected & `approved_at` stamped | **PASS** | `uat02PhaseC.test.ts`, `e2e-lifecycle.mjs` (`L174`) |
| `REG-UAT-10` | Direct `security_deposits` balance mutation rejected | **PASS** | `uat02PhaseC.test.ts`, `0346` |
| `REG-UAT-11` | Deposit release concurrency (real PG17) | **BLOCKED** | PGlite `FOR UPDATE` verified; real PG17 multi-connection blocked on local PG17 password (`fe_sendauth`) |
| `REG-UAT-12` | Password policy & 5/30 login lockout | **PARTIAL** | DB atomic lockout + `auth-login-gate` + `System.tsx` PASS; direct `/auth/v1/token` WAF/proxy rule pending hosted deploy (`UAT-02-AUTH-BOUNDARY-PLAN.md`) |
| `REG-UAT-13` | Canonical landing routes (`Driver -> /operations`, `Client -> /rentals`) | **PASS** | `uat02PhaseC.test.ts`, `roleTasks.test.ts` |
| `REG-UAT-14` | Cancellation fee billing on Draft invoice + VAT | **PASS** | `uat02PhaseD.test.ts` (`0385`) |
| `REG-UAT-15` | Advance reconciliation & refundable excess | **PASS** | `uat02PhaseD.test.ts` (`0385`) |
| `REG-UAT-16` | TS/PG pricing parity & server-authoritative booking pricing | **PASS** | `uat02PhaseD.test.ts`, `uat02PhaseE.test.ts` (`0386`, `0387`) |
| `REG-UAT-17` | Money-blind role financial leakage | **PASS** | `uat02PhaseD.test.ts`, `check:security`, `Finance.restricted.test.tsx` |
| `REG-UAT-18` | Migration & recovery verification | **PARTIAL** | PGlite `381/381` + all rollbacks PASS; isolated PG17 rehearsal & staging apply remain open (`N-5` / local PG17 password) |

---

## 3. Production & Staging Posture

- **Production (`sxguwvgoserhdolewibb`):** **HOLD** (`N-5`).
- **Staging (`klhmsrunqrdxjudyhnkm`):** **HOLD** pending local PG17 concurrency/rehearsal run (`PGPASSWORD`), off-machine restore proof, and `UAT-02-AUTH-BOUNDARY-PLAN.md` deployment.

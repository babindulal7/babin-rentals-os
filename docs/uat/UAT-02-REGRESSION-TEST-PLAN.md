# UAT-02-REGRESSION-TEST-PLAN — Positive & Negative Authorization Tests

**Task:** `UAT-02` — Permission and Policy Reconciliation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Target:** Execute against isolated **PGlite / local PG17** and **staging (`klhmsrunqrdxjudyhnkm`)** once Owner resolves `UAT-02-OWNER-DECISIONS.md` and approved repairs merge *(after RC24 verification completes)*.  
**Synthetic Data Rule:** Use `uat-<role>@babinrentals.test` and `SYN-*` records only. Zero real client PII. Zero production writes.

---

## 1. Automated Layer Mapping (Where Each Test Belongs)

| Layer | Suite / Tool | Purpose |
|---|---|---|
| **Unit / Matrix** | `src/actions/__tests__/core.test.ts`, `src/lib/__tests__/rbac*.test.ts` | Assert `MATRIX` / `checkCapability` matches approved ruling (`T-1`–`T-10`) |
| **Migration / RLS** | `npm run check:pglite` + `npm run check:lifecycle` (`scripts/e2e-lifecycle.mjs`) | Prove direct SQL / PostgREST enforcement under real role GUCs (`D-1`–`D-9`) |
| **UI / Screen** | Vitest jsdom + real-browser staging check (`ROLE-ACCEPTANCE-MATRIX.md`) | Prove hidden/disabled controls, zero leaked `Rs`, honest inline errors |
| **Direct API Probe** | Authenticated PostgREST curl/SDK probes on **staging only** | Prove UI hiding cannot be bypassed by raw REST/RPC requests |

---

## 2. Discrepancy Regression Test Matrix (`D-1`–`D-8` + `API-1`–`API-9`)

### `D-1` — `payment.record` (`canRecordPayment` & `payments_insert`)

| Test ID | Type | Role | Action / Layer | Expected (Option A: 5 roles) | Expected (Option B: 3 roles) |
|---|---|---|---|---|---|
| `REG-D1-P1` | Positive | `Owner`, `Coordinator`, `Accounts` | UI `Record Payment` + `payments_insert` | **ALLOW** (immutable row inserted) | **ALLOW** |
| `REG-D1-P2` | Positive/Neg | `Admin` | UI `Record Payment` + direct `INSERT /payments` | **ALLOW** *(both UI & DB)* | **DENY** *(both UI & DB)* |
| `REG-D1-P3` | Positive/Neg | `Manager` | UI `Record Payment` + direct `INSERT /payments` | **ALLOW** *(both UI & DB)* | **DENY** *(both UI & DB)* |
| `REG-D1-N1` | Negative | `Warehouse`, `Technician`, `Driver`, `Client`, `anon` | Direct `INSERT /payments` | **DENY (42501 / RLS)** | **DENY** |

### `D-2` — `payment.reverse` & `deposit.release` (`0330` / `R-1220.5`)

| Test ID | Type | Role | Action / Layer | Expected *(current ruling `R-1220.5`)* |
|---|---|---|---|---|
| `REG-D2-P1` | Positive | `Owner` | `INSERT /payment_reversals`, `INSERT /deposit_movements` (`'Released'`), `rpc/record_online_payment_refund` | **ALLOW** |
| `REG-D2-N1` | Negative | `Admin`, `Manager`, `Accounts`, `Coordinator` | UI buttons absent/disabled + direct `INSERT /payment_reversals` | **DENY** (RLS violation — proves `0330` applied!) |
| `REG-D2-N2` | Negative | `Admin`, `Manager`, `Accounts`, `Coordinator` | Direct `INSERT /deposit_movements` with `movement_type = 'Released'` | **DENY** (RLS violation) |
| `REG-D2-P2` | Positive | `Owner`, `Admin`, `Manager`, `Coordinator`, `Accounts` | Direct `INSERT /deposit_movements` with `movement_type = 'Received'` or `'Applied'` | **ALLOW** |
| `REG-D2-N3` | Negative | `Admin`, `Manager`, `Accounts`, `Coordinator` | Direct `rpc/record_online_payment_refund` | **DENY** (`GATE:OWNER_APPROVAL_REQUIRED`) |
| `REG-D2-N4` | Negative | `Warehouse`, `Technician`, `Driver`, `Client` | Any reversal / deposit read or write | **DENY** (0 rows SELECT, RLS error INSERT) |

### `D-3` — `gate.handover.payment_outstanding` (`R-06` / `0090`)

| Test ID | Type | Role | Action / Layer | Expected *(Option A: `R-06` soft gate)* | Expected *(Option B: money roles only)* |
|---|---|---|---|---|---|
| `REG-D3-N1` | Negative | Any handover role | Direct `UPDATE bookings SET stage='On Rent'` (no transition / no reason) | **DENY** (`validate_booking_gates` requires reason) | **DENY** |
| `REG-D3-N2` | Negative | `Warehouse` | Handover with outstanding balance and **blank** `overrideReason` | **DENY** (asks for named reason) | **DENY** |
| `REG-D3-P1` | Positive/Neg | `Warehouse` / `Technician` | Handover with outstanding balance + `overrideReason` (`≥10 chars`) | **ALLOW** + `audit_events` row records exact `rental_outstanding` & `deposit_pending`; **Warehouse sees 0 rupee amounts!** | **DENY** (requires money-role override) |
| `REG-D3-P2` | Positive | `Manager` / `Owner` | Handover with outstanding balance + `overrideReason` | **ALLOW** + audited | **ALLOW** + audited |
| `REG-D3-N3` | Negative | Any role | Close (`→ Closed`) with unpaid invoice | **DENY** (hard block unchanged) | **DENY** |

### `D-4` — `purchase.approve` & `case.resolve` (`0057`, `0069`, `0331`, `O-85`)

| Test ID | Type | Role | Action / Layer | Expected |
|---|---|---|---|---|
| `REG-D4-P1` | Positive | `Manager` | Approve `damage_findings` at `Rs 24,999` (`managerApprovalsToOwner = 'false'`, `0331` default) | **ALLOW** |
| `REG-D4-N1` | Negative | `Manager` | Approve `damage_findings` at `Rs 25,000` (or `NULL`!) | **DENY** (Owner-only) |
| `REG-D4-N2` | Negative | `Manager` | Approve `damage_findings` at `Rs 24,999` when `managerApprovalsToOwner = 'true'` | **DENY** (Owner-only) |
| `REG-D4-N3` | Negative | `Admin` | Approve `damage_findings` (`Rs 1,000`) or `purchase_requests` (`Rs 1,000`) | **DENY** (`0057`, `0069`, `rbac.ts`) |
| `REG-D4-P2` | Positive | `Manager` | Approve `purchase_requests` at `Rs 49,999` | **ALLOW** |
| `REG-D4-N4` | Negative | `Manager` | Approve `purchase_requests` at `Rs 50,000` *(after `DEC-UAT2-4` repair)* | **DENY** (Owner-only; currently PASSES — failing regression before fix!) |
| `REG-D4-N5` | Negative | `Coordinator`, `Accounts`, `Warehouse`, `Technician`, `Driver` | Approve/Reject `purchase_requests` or `damage_findings` | **DENY** |

### `D-5` — `set_setting()` Per-Key Scope (`0297`, `API-1`)

| Test ID | Type | Role | Action / Layer | Expected *(after `DEC-UAT2-5` Option A)* |
|---|---|---|---|---|
| `REG-D5-P1` | Positive | `Owner` | `rpc/set_setting` on `managerApprovalsToOwner` & `paymentHoldEnabled` | **ALLOW** |
| `REG-D5-P2` | Positive | `Admin` | `rpc/set_setting` on `operationalDayStart` (`B26`) & `rentalIntelligenceEnabled` (`R-1219.5`) | **ALLOW** |
| `REG-D5-N1` | Negative | `Admin` | Direct `rpc/set_setting` on `managerApprovalsToOwner` | **DENY** (`GATE:gate.settings.owner_only` — currently PASSES!) |
| `REG-D5-N2` | Negative | `Admin` | Direct `rpc/set_setting` on `paymentHoldEnabled` | **DENY** (currently PASSES!) |
| `REG-D5-N3` | Negative | `Manager`, `Coordinator`, `Accounts`, `Warehouse`, `Technician`, `Driver`, `Client` | Direct `rpc/set_setting` on any key | **DENY** (`GATE:gate.settings.role`) |

### `D-6` — `audit_events` Read & `audit_settings` Write (`R-1212.14`, `0018`, `API-2`)

| Test ID | Type | Role | Action / Layer | Expected |
|---|---|---|---|---|
| `REG-D6-P1` | Positive | `Owner`, `Admin`, `Manager` | `SELECT /audit_events` & UI `/admin/audit-log` | **ALLOW** (read-only) |
| `REG-D6-N1` | Negative | `Accounts` | `SELECT /audit_events` & UI `/admin/audit-log` | **0 rows / `RestrictedState`** (`R-1212.14`) |
| `REG-D6-N2` | Negative | `Coordinator`, `Warehouse`, `Technician`, `Driver`, `Client` | `SELECT /audit_events` | **0 rows** |
| `REG-D6-N3` | Negative | `Owner` | `UPDATE`/`DELETE /audit_events` | **DENY** (append-only, `P6`) |
| `REG-D6-P2` | Positive | `Owner` | `UPDATE /audit_settings` | **ALLOW** |
| `REG-D6-N4` | Negative | `Admin`, `Manager` | Direct `UPDATE /audit_settings` *(after `DEC-UAT2-6` repair)* | **DENY** (currently PASSES — failing regression before fix!) |

### `D-7` — Password Policy Check

| Test ID | Type | Layer | Expected |
|---|---|---|---|
| `REG-D7-P1` | Positive | `supabase/config.toml` + `backend-security-patch-20261220.test.ts` + hosted staging Auth | Accepts 8-char password with upper/lower/digit/symbol |
| `REG-D7-N1` | Negative | Hosted staging Auth signup/password change | Rejects 7-char password and rejects 8-char missing digit/symbol |
| `REG-D7-U1` | UI Copy | `Settings ▸ System` | Displays *"min 8 chars, mixed case, number, symbol"* (no stale `"min 12 chars"`) |

### `D-8` — Canonical Role Landing Route

| Test ID | Type | Role | Expected *(after `DEC-UAT2-9` consolidation)* |
|---|---|---|---|
| `REG-D8-P1` | Positive | `Owner`, `Admin`, `Manager`, `Coordinator`, `Accounts`, `Warehouse`, `Technician` | Redirects `/` → `/today` |
| `REG-D8-P2` | Positive | `Driver` | Matches chosen option (`/today` or `/operations`) consistently across all helpers |
| `REG-D8-P3` | Positive | `Client` | Redirects `/` → `/rentals` (never `/clients` staff directory!) |

---

## 3. Direct-API Law 6 & Bypass Probes (Staging Only — After `0321–0331` Applied)

| Probe ID | Role | Raw PostgREST / RPC Probe | Expected Result |
|---|---|---|---|
| `API-P1` | `Warehouse` | `GET /rest/v1/payments`, `/invoices`, `/security_deposits`, `/deposit_movements`, `/payment_reversals` | **200 OK, `[]` (0 rows)** — never an error leaked, never a row! |
| `API-P2` | `Technician` | Same as `API-P1` | **200 OK, `[]` (0 rows)** |
| `API-P3` | `Driver` | Same as `API-P1` + `PATCH /rest/v1/booking_transport` | **0 rows / DENY** |
| `API-P4` | `Warehouse` | `POST /rest/v1/purchase_requests` with `estimated_unit_cost: 5000` | **DENY** (`GATE:gate.purchase.cost_not_for_floor`, `0328`) |
| `API-P5` | `Warehouse`, `Technician`, `Accounts` | `POST /rest/v1/client_id_documents` | **DENY** (RLS, `0328` / `O-72`) |
| `API-P6` | `Warehouse` | `POST /rest/v1/damage_findings` with `estimated_cost: 9000` | **DENY** (`0321`) |
| `API-P7` | `Coordinator` | `PATCH /rest/v1/clients` changing `account_credit_paisa` | **DENY** (`0322` / `O-73`) |
| `API-P8` | `Client` (A) | `GET /rest/v1/bookings?client_id=eq.<Client-B>` + `client_message_events` + `payment_reminders` | **0 rows** on Client B; own reminders masked (`O-69` / `0319`) |
| `API-P9` | `authenticated` | `TRUNCATE public.bookings` (test in PGlite only — NEVER staging!) | **DENY** (`0329` / `R-1220.6`) |
| `API-P10` | `anon` | `GET /rest/v1/audit_events`, `/staff_directory_v`, `/bookings` | **0 rows / DENY** |
| `API-P11` | `Coordinator` / `Accounts` | `PATCH /rest/v1/security_deposits` lowering `pending_amount` or `held_amount` directly (`API-7`) | Record actual behavior (expect **DENY** after `DEC-UAT2-7` trigger) |
| `API-P12` | `Manager` | `PATCH /rest/v1/damage_findings` setting `approved_by = <owner_uuid>` (`API-6`) | Record actual behavior (expect **DENY** after `DEC-UAT2-6` trigger) |

---

## 4. Exit Criteria for UAT-02 Regression Pass

- [ ] Every applicable `REG-*` and `API-P*` probe executed and recorded `PASS` on exact candidate SHA.
- [ ] `npm run gates` green (`18/18` — includes `check:pglite`, `check:lifecycle`, `check:security`).
- [ ] Zero P0/P1 permission or Law 6 failures remain open.

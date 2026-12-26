# UAT-02-PERMISSION-AUDIT — Permission, Policy & Direct-API Security Reconciliation

**Task:** `UAT-02` — Permission and Policy Reconciliation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Scope:** Discrepancies `D-1`–`D-8` from `docs/uat/ROLE-ACCEPTANCE-MATRIX.md`, all **9 system roles**, frontend predicates (`src/lib/rbac.ts`, `src/actions/core.ts`, `src/data/nav.ts`), backend RPCs, RLS policies, DB triggers, and direct PostgREST API bypass vectors.  
**Status:** **READ-ONLY AUDIT COMPLETE — STOPPED AT OWNER APPROVAL GATE** *(no application code, RC24 verification, RC25, hosted DB, Auth settings, or Booqable records modified)*

> [!IMPORTANT]
> **Classification Key**
> - **App Defect:** Frontend/backend code disagrees with an approved ruling or violates least-privilege / consistency.
> - **Doc Drift:** Code and DB match the latest approved owner ruling; older specs/training/runbooks/comments lag behind.
> - **Policy Conflict:** Two repo documents state materially different operational rules and need Owner confirmation.
> - **Security Bypass (Direct API):** Authenticated role can bypass UI restrictions via raw PostgREST table/RPC calls until hardened.
> - **Pending Apply (`N-5`):** Fix exists in repo migrations (`0321–0331`) but is **not yet applied** to staging/live.

---

## 1. Executive Summary of Discrepancies `D-1` through `D-8`

| ID | Area | Primary Classification | Latest Approved Ruling | Frontend (`src/`) | Database (Migrations) | Security / Trial Risk |
|---|---|---|---|---|---|---|
| **D-1** | `payment.record` (`canRecordPayment`) | **App Defect** *(safe dir.: `UI ⊆ DB`)* | `PERMISSIONS.md` §4.6 (`C+ · Accounts`: 5 roles) | `rbac.ts:730`: **Owner · Coord · Accounts** *(drops Admin, Manager)* | `0018:50-55` `payments_insert`: **5 roles** (`Owner, Admin, Manager, Coord, Accounts`) | **Medium** — blocks Admin/Manager backup in UI; direct API works |
| **D-2** | `payment.reverse` & `deposit.release` | **Doc/Training Drift + Pending Apply (`N-5`)** | **`R-1220.5` / `O-86` (20 Dec):** **Owner-only** until limits configured | `rbac.ts:741,752` & `core.ts:146,312`: **Owner-only** ✅ | `0330`: **Owner-only** (`written, NOT applied!`). Pre-`0330` live/staging (`0018`) still allows **M+** / **C+ · Accounts**! | **High until `0330` applied** |
| **D-3** | `gate.handover.payment_outstanding` | **Policy/SOP Conflict & Doc Drift** | **`R-06` (4 Sep) / `PERMISSIONS.md` §6.1:** soft gate — warns, requires named reason, audited | `gates.ts:156`, `HandoverWorkspace.tsx:602`: soft warning + `overrideReason` (`R-06`) | `0090:88-150` `validate_booking_gates()`: warns & requires `app.stage_override_reason`, audits amounts | **Medium** — Runbook (`24 Nov`) contradicts actual code/DB; Floor SOP unclear |
| **D-4** | `purchase.approve` & `case.resolve` | **Doc Drift + Missing DB Threshold (`Rs 50k`)** | `0057` (`12 Aug`), `0069` (`24 Aug`), **`R-1220.4` (`O-85`)**, **`RULING 2026-12-23` (`0331`)** | `rbac.ts:478,819`: **Owner · Manager only** (Admin refused); `damage` `<25k`/`≥25k`; `purchase` **no 50k check** | `0057`: `damage` `<25k` M, `≥25k` O (Admin refused). `0069`: `purchase` O/M **no 50k check!** `0331` **NOT applied (`N-5`)** | **Medium** — Manager can approve `≥ Rs 50k` purchase; Admin/M+ summary docs stale |
| **D-5** | `settings.manage` vs `set_setting` | **Doc Drift + Direct-API Privilege Bypass (`0297`)** | `0158` (`Owner-only`) vs `B26`/`0238` (`Owner + Admin` op. settings) vs `R-1219.5` (`O-75` RI pilot) | `rbac.ts:853` `canManageSettings`: **Owner-only**; `rbac.ts:943,948`: **Owner + Admin** | `0297:71-73` `set_setting()`: **Owner + Admin for EVERY registry key** (incl. `managerApprovalsToOwner`, `paymentHoldEnabled`!) | **High** — Admin can weaken Owner-only approval routing via direct RPC call! |
| **D-6** | `admin.audit_view` & `audit_settings_update` | **Doc Drift (`view`) + Critical RLS Defect (`update`)** | **`R-1212.14` (`S-2a/c`):** Accounts excluded from Audit Log (`✕`). `PERMISSIONS.md` §6.2 #3: audit config **Owner-only** | `rbac.ts:914` & `audit.ts:82`: `Owner, Admin, Manager` only ✅ | `audit_events_select` (`0018:180`): O/A/M ✅. **`audit_settings_update` (`0018:193`): O/A/M ❌ (should be Owner-only!)** | **High** — Manager & Admin can modify `audit_settings` directly via API |
| **D-7** | Password policy (8 vs 12 chars, copy) | **Doc/UI Copy Drift + Hosted Auth Config Pending** | **`RULINGS-2026-12-23-password-length.md`:** **8 chars** + `O-78` (b) complexity | `System.tsx:281` **stale copy** (*"min 12 chars, 90-day expiry"*). `config.toml:189,193`: `8` + `lower_upper_letters_digits_symbols` ✅ | External: **Hosted Supabase Auth dashboard** (not controlled by `config.toml`); lockout/expiry unbuilt | **Low–Med** — confusion & hosted policy drift |
| **D-8** | Role landing route helpers | **Code Inconsistency (Low Risk)** | `W61` (`defaultNavTarget`: staff `/today`, Client `/rentals`) | 3 helpers disagree: `rbac.ts:89` (`Driver→/operations`, `Client→/clients`), `rbac.ts:1268` (`Driver→/today`, `Client→/rentals`), `nav.ts:272` (`Staff→/today`, `Client→/rentals`) | N/A (routing only) | **Low** — dead/divergent helper risk |

---

## 2. Detailed Forensic Analysis (`D-1`–`D-8`)

### D-1 — `payment.record` (`canRecordPayment`) → **App Defect**
- **Ruling / Spec:** `docs/PERMISSIONS.md` §4.6 specifies `payment.record` = **`C+ · Accounts`** (`Owner`, `Admin`, `Manager`, `Coordinator`, `Accounts`).
- **Frontend:** `src/actions/core.ts:143-144` maps `payment.create` → `rbac.canRecordPayment(ctx.role, online)`. `src/lib/rbac.ts:730-733` returns `role === 'Owner' || role === 'Coordinator' || role === 'Accounts'` — **omitting `Admin` and `Manager`**.
- **Database:** `supabase/migrations/0018_manager_role_policies.sql:50-55` (`payments_insert`) allows `('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')`.
- **Verdict:** **Real application defect** (UI/action narrower than DB and spec). Does not weaken security (`UI ⊆ DB`, `P3` holds), but blocks `Admin`/`Manager` backup coverage during counter rush while leaving direct API insert open to them. Note `src/actions/core.ts:301` even comments on this mismatch!

### D-2 — `payment.reverse` & `deposit.release` → **Doc/Training Drift + Pending Apply (`N-5`)**
- **Ruling:** `RULINGS-2026-12-20.md` (`R-1220.5` / `O-86` / `ADM-5` / `OS-035`) explicitly narrows both **payment reversals / refunds** and **deposit release** to **Owner-only** until explicit per-role approval limits are configured.
- **Frontend:** `src/lib/rbac.ts:741-756` (`canReleaseDeposit`, `canReversePayment`) and `src/actions/core.ts:145-146, 311-312` enforce **Owner-only** ✅.
- **Database:** `supabase/migrations/0330_os035_owner_only_deposit_release_and_refunds.sql` narrows:
  - `deposit_movements_insert`: `movement_type = 'Released'` → `auth_user_role() = 'Owner'`; other types keep `('Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts')`.
  - `payment_reversals_insert`: `auth_user_role() = 'Owner'`.
  - `record_online_payment_refund(...)`: rejects non-Owner with `GATE:OWNER_APPROVAL_REQUIRED`.
  - **⚠ Critical Note:** `0330` is **WRITTEN, NOT APPLIED (`N-5`)**. Until `0330` is applied to staging/live, `0018`'s wider policies (`payment_reversals_insert`: `Owner/Admin/Manager`; `deposit_movements_insert`: 5 roles) remain active on hosted DBs!
  - **Secondary Code Note (`0330:70-73`):** `if v_user_id is null then select id into v_user_id from public.users where role = 'Owner' limit 1;` — unreachable from `authenticated` (since `auth_user_role()` fails closed when unauthenticated), and still worth removing in a later cleanup so audit actors are never synthesized.
- **Drift Found:** `STAFF_TRAINING_PHASE1.md`, `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md`, and `WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` still teach Manager/Admin/Accounts reversals & deposit refunds. *(Already corrected in `docs/uat/STAFF-TRAINING-PLAN.md`.)*

### D-3 — `gate.handover.payment_outstanding` → **Policy/SOP Conflict & Doc Drift**
- **Ruling:** `RULINGS-2026-09-04.md` (`R-06`, binding per `R-00`) & `PERMISSIONS.md` §6.1: *"Warns, does not block. Proceeding with an outstanding balance or an unpaid deposit requires a named override reason, recorded in `audit_events` with the amounts as they stood."*
- **Frontend:** `src/lib/gates.ts:156-172` labels it `whoMayOverride: 'Any staff (soft warning)'`; `src/modules/rentals/HandoverWorkspace.tsx:598-616` sends `overrideReason` through `runFloorVerb` → `app.stage_override_reason`.
- **Database:** `supabase/migrations/0090_r06_handover_money_gate_warns.sql:88-150` (`validate_booking_gates()`) warns, requires a non-empty `app.stage_override_reason` (refusing direct `UPDATE bookings SET stage='On Rent'` without it!), and writes an `audit_events` row capturing exact amounts as they stood.
- **Conflict Source:** `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov) states Warehouse cannot self-certify money gates and must wait for Accounts/Manager clearance — contradicting `R-06` and the actual trigger.
- **Verdict:** **Policy/SOP conflict** requiring Babin's confirmation (keep `R-06` soft gate OR restrict unpaid release to money roles).

### D-4 — `purchase.approve` & `case.resolve` → **Doc Drift + Missing DB Threshold (`Rs 50,000`)**
- **Latest Rulings:**
  - `case.resolve` (damage): `0057` (`12 Aug 2026`) → **Owner · Manager only** (Admin refused!), `< Rs 25,000` Manager, `≥ Rs 25,000` (or `NULL`!) Owner-only. `RULING 2026-12-23` (`0331`, written/not applied) restores `standard` as default (superseding `0266`'s `owner_only` default).
  - `purchase.approve`: `0069` (`24 Aug 2026`) → **Owner · Manager only** (Admin refused!). `R-1220.4` / `O-85` seeds `Rs 50,000` provisional threshold (`Manager < Rs 50,000`, `Owner ≥ Rs 50,000`).
- **Frontend:** `src/lib/rbac.ts:819` (`canApproveDamage`) and `src/lib/rbac.ts:478` (`canApprovePurchase`) match **Owner · Manager only** (Admin excluded). `damage.ts` enforces `Rs 25,000`. **`canApprovePurchase` has NO `Rs 50,000` parameter or check.**
- **Database:** `0057_damage_approval_rank.sql` enforces `Rs 25,000` (`NULL` → Owner-only). **`0069_purchase_approval_owner_manager_only.sql` enforces NO `Rs 50,000` threshold** — a Manager can approve any purchase amount via UI or direct API!
- **Note on `0331`:** Written, **NOT applied (`N-5`)**; until applied, hosted DBs running `0266` still default `auth_manager_approvals_to_owner()` to `true` (Owner-only)!
- **Verdict:** Summary rows in `PERMISSIONS.md` §3/§6.1 claiming `Admin`/`M+` are **Doc Drift**; missing `Rs 50,000` threshold in `canApprovePurchase` + `0069` is a **real threshold gap**. Also note `settingsRegistry.ts:206` and `settingsStore.ts:662` carry stale comments citing `default on` / `0266`.

### D-5 — `settings.manage` vs `set_setting()` → **Doc Drift + High-Severity Direct-API Bypass**
- **Rulings:**
  - `PERMISSIONS.md` §4.10 says `settings.manage` is `Owner`-only in code (`canManageSettings`), while §3 grid shows `Admin ✅`.
  - `0158_settings_table.sql:161` originally restricted `set_setting()` to **`Owner` only**.
  - `B26` (`0238_rental_day_start_setting.sql:43`) widened `set_setting()` to **`Owner` + `Admin`** so Admin could edit `operationalDayStart` (and later `R-1219.5` / `O-75` allowed Admin to toggle `rentalIntelligenceEnabled`).
- **Database Exposure (`0297_settings_revisions_and_reasons.sql:71-73`):** `set_setting()` checks `auth_user_role() not in ('Owner', 'Admin')` **with NO per-key restriction!** Therefore, an `Admin` can call `supabase.rpc('set_setting', ...)` directly via PostgREST to change **ANY** registered setting key, including:
  - **`managerApprovalsToOwner`** (flipping Owner-only approval routing back to Manager!)
  - **`paymentHoldEnabled`** (disabling the online payment hold guard from `0298`!)
  - Financial/deposit/booking-rule settings!
- **Frontend:** `src/lib/rbac.ts:853` (`canManageSettings`) stays **Owner-only**; `canManageOperationsRules` (`:943`) and `canSwitchRentalIntelligencePilot` (`:948`) are **Owner + Admin**.
- **Verdict:** **Confirmed security privilege-scope defect** in `set_setting()` (`0297`) — widening `0158` globally to `Admin` instead of allow-listing operational keys (`operationalDayStart`, `rentalIntelligenceEnabled`, etc.).

### D-6 — `admin.audit_view` & `audit_settings_update` → **Doc Drift + Critical RLS Defect**
- **`admin.audit_view`:** `R-1212.14` (`S-2a/c`) ruled **Accounts stays out of the Audit Log**. `src/lib/rbac.ts:914`, `src/lib/queries/audit.ts:82`, and `0018:180` (`audit_events_select`) all enforce **`Owner · Admin · Manager` only** ✅. Only `PERMISSIONS.md` §4.10 (`M+ · Accounts`) and §13 `A-a` (`Owner · Admin · Accounts`) are **Doc Drift**.
- **Bonus Critical Bypass Found — `audit_settings_update` (`0018_manager_role_policies.sql:193-198`):**
  ```sql
  create policy audit_settings_update on audit_settings
    for update using (auth_user_role() in ('Owner', 'Admin', 'Manager'));
  ```
  `PERMISSIONS.md` §6.2 #3 explicitly lists *"Change audit configuration (level, retention, legal hold)"* as **Owner-only** (never delegated, not even to Admin!). Yet **both `Admin` and `Manager`** can directly `UPDATE public.audit_settings` via PostgREST!

### D-7 — Password Policy → **Doc/UI Copy Drift + External Config Pending**
- **Ruling:** `RULINGS-2026-12-23-password-length.md` sets **min 8 characters** (superseding 12 in `O-78` answer of 22 Dec). Complexity class (b) (`lower_upper_letters_digits_symbols`) stands.
- **Repo:** `supabase/config.toml:189,193` matches (`8`, `lower_upper_letters_digits_symbols`) ✅.
- **Stale Copy Found:** `src/modules/settings/sections/System.tsx:281` still reads *"Intended rule: min 12 chars, mixed case, number, symbol, 90-day expiry."* (Also line `287` still says *"Not built yet — arrives with T1-15"* despite `limboState` PIN switch being built.)
- **External Gap:** `config.toml` applies **only** to the local Docker stack. Hosted staging (`klhmsrunqrdxjudyhnkm`) and production (`sxguwvgoserhdolewibb`) Auth settings must be confirmed/updated by Babin in the Supabase Dashboard. 90-day expiry & 5-attempt/30-min lockout are not implemented in code or DB.

### D-8 — Landing Route Helpers → **Code Inconsistency (Low Risk)**
- `src/lib/rbac.ts:89` `getRoleHomeRoute`: `Driver → /operations`, `Client → /clients`.
- `src/lib/rbac.ts:1268` `getRoleHomePath`: `Driver → /today`, `Client → /rentals`.
- `src/data/nav.ts:272` `defaultNavTarget`: `Staff → /today`, `Client → /rentals`.
- `src/data/nav.ts:115` `getRoleHomeNav`: `Staff → /today`, `Client → /rentals`.
- **Verdict:** Consolidate after RC24 so tests and callers share a single canonical helper (`defaultNavTarget`).

---

## 3. Financial Visibility Verification Across All Nine Roles (Law 6)

| Role | `auth_can_view_money()` | `payments` / `invoices` / `security_deposits` SELECT | `clients` ID Doc Read (`O-75` / `0321`) | `clients` ID Doc Write (`O-72` / `0328`) | `purchase_requests` Cost Write (`O-71` / `0328`) | Direct Money Write Guard (`0092`/`0321`) | Residual Risk |
|---|---|---|---|---|---|---|---|
| **Owner** | `true` | All rows | Unmasked | Allowed | Allowed | Exempt | None |
| **Admin** | `true` | All rows | Unmasked | Allowed | Allowed | Exempt | **Bypass:** `set_setting` (`D-5`), `audit_settings` (`D-6`) |
| **Manager** | `true` | All rows | Unmasked | Allowed | Allowed | Exempt | **Bypass:** `audit_settings` (`D-6`), `purchase ≥50k` (`D-4`), `0330` unapplied |
| **Coordinator** | `true` | Booking money + client balance/deposit | Read | Allowed | Allowed | Exempt | **Gap:** column masking on `products` purchase cost must be verified on hosted views |
| **Accounts** | `true` | All rows | Read | **Denied** *(after `0328`)* | Allowed | Exempt | `0328` & `0330` not applied on hosted DBs yet |
| **Warehouse** | `false` | **0 rows** (`0011` + `0018` `auth_is_finance_or_admin()`) | `"on file"` only *(after `0321`)* | **Denied** *(after `0328`)* | **Blocked (`=0` only)** *(after `0328`)* | Trigger active *(after `0321`)* | **CRITICAL while `0321`/`0328` unapplied!** |
| **Technician** | `false` | **0 rows** | `"on file"` only *(after `0321`)* | **Denied** *(after `0328`)* | **Blocked (`=0` only)** *(after `0328`)* | Trigger active *(after `0321`)* | **CRITICAL while `0321`/`0328` unapplied!** |
| **Driver** | `false` | **0 rows** | Trip-scoped *(0182)* / Denied *(0321)* | **Denied** | **Blocked (`=0` only)** | Trigger active *(after `0321`)* | **CRITICAL while `0321`/`0328` unapplied!** |
| **Client** | `false` | Own rows via portal views only | Own only | **Denied** *(after `0321`)* | **Denied** | Trigger active *(after `0321`)* | **CRITICAL while `0319`/`0321` unapplied** (`O-69` masking!) |

---

## 4. Direct API / PostgREST Security Bypass Findings

| # | Vector (Direct API Call Bypassing UI) | Who Can Abuse | Severity | Evidence | Status |
|---|---|---|---|---|---|
| **API-1** | `POST /rest/v1/rpc/set_setting` for `managerApprovalsToOwner` or `paymentHoldEnabled` | **Admin** | **HIGH** | `0297:71-73` allows `Owner`/`Admin` on all keys; no per-key Owner-only check | **OPEN** (proposed repair in `UAT-02-PROPOSED-REPAIRS.md`) |
| **API-2** | `PATCH /rest/v1/audit_settings` (altering audit level / retention / config) | **Admin, Manager** | **HIGH** | `0018:193-198` `audit_settings_update` admits O/A/M; violates §6.2 #3 (`Owner-only`) | **OPEN** (proposed repair) |
| **API-3** | `POST /rest/v1/payment_reversals` or `deposit_movements` (`'Released'`) or `rpc/record_online_payment_refund` | **Admin, Manager, Accounts, Coord** *(pre-`0330`)* | **HIGH** | `0330` fixes all 3, **but is NOT applied to staging/live (`N-5`)** | **PENDING APPLY (`N-5`)** |
| **API-4** | `PATCH /rest/v1/purchase_requests` setting `status='Approved'` for `≥ Rs 50,000` | **Manager** | **MEDIUM** | `0069:52-91` checks role (`Owner`/`Manager`) only; zero amount ceiling | **OPEN** (pending `DEC-UAT2-4` / `O-85` confirmation) |
| **API-5** | `INSERT`/`UPDATE` on `damage_findings`, `cases`, `clients`, `purchase_requests` money columns + `client_id_documents` | **Warehouse, Tech, Driver, Client** *(pre-`0321`/`0328`)* | **CRITICAL** | Closed by `0321` + `0328`, **NOT applied to staging/live (`N-5`)** | **PENDING APPLY (`N-5`)** |
| **API-6** | Spoofing `approved_by` on `damage_findings` / `purchase_requests` (`approved_by != auth.uid()`) | **Manager, Owner** | **LOW–MED** | Explicit `TODO(decision)` in `0057:100` & `0069:110` (`CHECK` checks non-null only, not actor identity) | **OPEN** (see `DEC-UAT2-6`) |
| **API-7** | Direct `UPDATE /rest/v1/security_deposits` bypassing `deposit_movements` (`'Released'`) | **Coordinator, Accounts, Manager, Admin** | **MEDIUM–HIGH** | `0018:76-88` allows 5 roles to INSERT/UPDATE `security_deposits` directly; verify whether trigger blocks lowering `held_amount` / `pending_amount` outside `deposit_movements` | **OPEN — verify on RC24/PG17** |
| **API-8** | `INSERT /rest/v1/payments` by `Admin` or `Manager` despite UI omitting them | **Admin, Manager** | **LOW** | `0018:50-55` permits 5 roles; `rbac.ts:730` permits 3 (mismatch, not privilege escalation if `PERMISSIONS.md` §4.6 governs) | **OPEN** (`DEC-UAT2-1`) |
| **API-9** | `TRUNCATE` / direct DML on `payment_intents` & `calendar_feed_tokens` | **authenticated / anon** *(pre-`0329`)* | **HIGH** | Closed by `0329` (`R-1220.6/7`), **NOT applied (`N-5`)** | **PENDING APPLY (`N-5`)** |

---

## 5. Summary of Required Corrections to Training Materials & SOPs

*(Proposed text edits only — do not overwrite existing docs until Owner approves at gate.)*

| Document | Stale Statement | Proposed Correction |
|---|---|---|
| `docs/plans/evidence/STAFF_TRAINING_PHASE1.md` | *"Manager, Admin or Owner reverses it"* (Track 3 Task 1 & card) | *"Owner reverses it (`R-1220.5` / `0330`) until approval limits are configured."* Add Owner-only note for deposit release, `O-71` (no cost on PR draft), `O-72` (no client ID upload by floor), and 8-char password rule. |
| `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` | Warehouse cannot release unpaid handover; Accounts releases deposits; baseline `0269` | Align handover gate wording with Owner's decision on `DEC-UAT2-2` (`R-06` soft warn vs clearance); update deposit release to Owner-only (`0330`); update baseline note to `0331`. |
| `docs/verification/WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` | *"Accountant/Manager"* handle deposit refund/reversal | Update to **Owner-only (`0330`)** until approval limits are configured. |
| `docs/PERMISSIONS.md` | §4.10 `admin.audit_view` mentions Accounts; §13 `A-a` mentions Accounts; §3 `settings.manage` shows Admin ✅; §6.1 `purchase.approve` / `case.resolve` note ambiguity; §11 password note | Sync §4.10/§13 `A-a` with `R-1212.14` (remove Accounts); note `set_setting` per-key Owner-only split once approved; sync §11 with `RULINGS-2026-12-23` (8 chars); clarify `Owner · Manager` only on damage/purchase. |
| `src/modules/settings/sections/System.tsx:281,287` | *"Intended rule: min 12 chars..."* and *"T1-15 not built yet"* | Post-RC24: update copy to **8 chars** (`RULINGS-2026-12-23`) and remove outdated T1-15 note. |

---

## 6. Owner Approval Gate

**This audit stops here.** Zero application code, migration, Auth setting, or hosted DB changes have been made. Proceed only after Babin answers the decisions in [`UAT-02-OWNER-DECISIONS.md`](UAT-02-OWNER-DECISIONS.md).

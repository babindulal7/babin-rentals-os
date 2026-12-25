# UAT-02-OWNER-DECISIONS — Individual Decisions Pending Owner Approval

**Task:** `UAT-02` — Permission and Policy Reconciliation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Gate Rule:** **Do NOT treat any option below as approved.** Existing owner rulings (`R-06`, `R-1212.14`, `R-1220.4`, `R-1220.5`, `RULING 2026-12-23`) remain strictly preserved until Babin answers.

---

## Decision `DEC-UAT2-1` — Should `Admin` and `Manager` record payments? (`D-1`)

- **Evidence:** `docs/PERMISSIONS.md` §4.6 (`payment.record`) and DB `payments_insert` (`0018:50-55`) allow **Owner · Admin · Manager · Coordinator · Accounts**. `src/lib/rbac.ts:730` (`canRecordPayment`) omits **Admin** and **Manager**.
- **Conflict type:** Application defect (`UI ⊆ DB`, safe direction).
- **Options:**
  - **(a) Restore `Admin` and `Manager` in `canRecordPayment()`** *(aligns UI with `PERMISSIONS.md` §4.6 & DB `0018`, enables desk backup during counter rush)*
  - **(b) Narrow `PERMISSIONS.md` §4.6 & DB `payments_insert` to `Owner · Coordinator · Accounts` only** *(stricter under `B-1`)*
- **Owner answer:** `☐ (a)   ☐ (b)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-2` — Handover unpaid payment/deposit gate (`D-3`)

- **Evidence:** `RULINGS-2026-09-04.md` (`R-06`), `PERMISSIONS.md` §6.1, `src/lib/gates.ts:156`, and DB `validate_booking_gates()` (`0090:88-150`) implement a **soft gate**: warns, requires a named reason (`app.stage_override_reason`), logs amounts to `audit_events`, and allows handover to proceed. `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov) says Warehouse must wait for Accounts/Manager clearance.
- **Conflict type:** Policy/SOP conflict (`R-06` is the current binding ruling).
- **Options:**
  - **(a) Preserve `R-06` soft gate** *(any handover staff may release unpaid with mandatory named reason + audit; update the 24 Nov runbook to match)*
  - **(b) Narrow unpaid handover override to money roles (`Owner / Admin / Manager / Accounts / Coordinator`)** *(new ruling superseding `R-06`; requires migration + UI change after RC24)*
- **Owner answer:** `☐ (a)   ☐ (b)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-3` — `payment.reverse` & `deposit.release` during Dec 31 trial (`D-2`)

- **Evidence:** `R-1220.5` / `O-86` (20 Dec) + `0330` make both **Owner-only** until explicit per-role approval limits are configured. Older training docs still mention Manager/Admin/Accounts.
- **Options:**
  - **(a) Keep Owner-only for the Dec 31 internal trial** *(apply `0330` to staging/live after backup; use updated `STAFF-TRAINING-PLAN.md`)*
  - **(b) Provide explicit per-role NPR limits** *(e.g. Manager/Accounts up to `Rs X` — Babin must supply exact figures; never invented per `B-5`)*
- **Owner answer:** `☐ (a)   ☐ (b) Limits: ___________   Date / Initials: ___________`

---

## Decision `DEC-UAT2-4` — Enforce `Rs 50,000` ceiling on `purchase.approve` in code & DB? (`D-4`)

- **Evidence:** `R-1220.4` / `O-85` seeds `purchase.approve` as **Manager `< Rs 50,000`, Owner `≥ Rs 50,000`** (provisional). Currently neither `src/lib/rbac.ts:478` (`canApprovePurchase`) nor `0069` (`auth_can_approve_purchase()`) checks the amount — a Manager can approve any purchase amount. Also confirm whether **`Admin`** stays **excluded** on both `damage` (`0057`) and `purchase` (`0069`).
- **Options:**
  - **(a) Confirm `Rs 50,000` threshold & keep `Admin` excluded; build DB + UI enforcement post-RC24** *(matches `O-85`)*
  - **(b) Keep `Owner · Manager` without a hard DB threshold during the Dec 31 trial, and enforce before Day X (`2027-01-31`)**
  - **(c) Change threshold to another figure:** `Rs _____________`
- **Owner answer:** `☐ (a)   ☐ (b)   ☐ (c)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-5` — Lock `set_setting()` per key so `Admin` cannot flip Owner-only switches (`D-5`, `API-1`)

- **Evidence:** `0297:71-73` allows **`Owner` and `Admin`** to modify **every** registered setting key — including **`managerApprovalsToOwner`** and **`paymentHoldEnabled`** — bypassing `canManageSettings` (`Owner`-only in `rbac.ts:853`).
- **Options:**
  - **(a) Restrict `set_setting()` per key: `Admin` keeps explicitly approved operational keys (`operationalDayStart` per `B26`, `rentalIntelligenceEnabled` per `R-1219.5`); security/approval/money keys (`managerApprovalsToOwner`, `paymentHoldEnabled`, etc.) become `Owner`-only** *(recommended security fix, preserves existing `B26` and `R-1219.5` rulings)*
  - **(b) Keep all registry keys writable by both `Owner` and `Admin`** *(requires amending `canManageSettings` and accepting Admin can flip approval routing)*
- **Owner answer:** `☐ (a)   ☐ (b)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-6` — Tighten `audit_settings_update` to Owner-only (`D-6`, `API-2`) & verify `approved_by = auth.uid()` (`API-6`)

- **Evidence:**
  1. `audit_settings_update` (`0018:193-198`) lets `Owner`, `Admin`, **and `Manager`** update `audit_settings` directly via API, violating `PERMISSIONS.md` §6.2 #3 (*Owner-only*).
  2. `damage_findings` (`0057:100`) and `purchase_requests` (`0069:110`) check `approved_by IS NOT NULL` only — not `approved_by = auth_user_id()`.
- **Options:**
  - **Audit config (`audit_settings_update`):** `☐ (a) Restrict to Owner-only (matches §6.2 #3)` · `☐ (b) Keep current (requires amending §6.2)`
  - **Approver identity (`approved_by`):** `☐ (a) Enforce approved_by = auth_user_id() in DB trigger` · `☐ (b) Defer post-trial`
- **Owner answer:** `Date / Initials: ___________`

---

## Decision `DEC-UAT2-7` — Confirm `security_deposits` direct-write guard (`API-7`)

- **Evidence:** `0018:76-88` (`security_deposits_insert` / `update`) lets `Owner, Admin, Manager, Coordinator, Accounts` write directly to `security_deposits`. `0330` restricts `'Released'` on `deposit_movements_insert` only.
- **Options:**
  - **(a) Authorize read-only PG17/migration check & add trigger blocking non-Owner reduction of `held_amount` / `pending_amount` outside `deposit_movements` (`0330`)**
  - **(b) Defer until `deposit` approval limits are built**
- **Owner answer:** `☐ (a)   ☐ (b)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-8` — Password policy copy & hosted Auth update (`D-7`)

- **Evidence:** `RULINGS-2026-12-23-password-length.md` sets **8 chars** + `O-78` complexity (b). `System.tsx:281` still shows *"min 12 chars, 90-day expiry"*. Hosted Supabase Auth dashboard must be updated manually by Babin (outside repo).
- **Questions:**
  1. Confirm hosted **staging** and **production** Supabase Auth password minimum is updated to **8 chars** with `lower_upper_letters_digits_symbols`.
  2. Confirm whether **90-day expiry** and **5-attempt / 30-min lockout** are deferred past Dec 31 trial.
- **Owner answer:** `☐ Confirmed (8 chars + complexity b, expiry/lockout deferred)   ☐ Other: ___________   Date / Initials: ___________`

---

## Decision `DEC-UAT2-9` — Canonical landing route for `Driver` & `Client` (`D-8`)

- **Evidence:** Three helpers disagree: `getRoleHomeRoute` (`Driver → /operations`, `Client → /clients`), `getRoleHomePath` (`Driver → /today`, `Client → /rentals`), and `defaultNavTarget` (`Staff → /today`, `Client → /rentals`).
- **Options:**
  - **(a) Standardize on `defaultNavTarget` (`Staff → /today`, `Client → /rentals`)** *(aligns with `W61` & `App.tsx`)*
  - **(b) Send `Driver → /operations` directly (trip queue first), all other staff → `/today`, `Client → /rentals`**
- **Owner answer:** `☐ (a)   ☐ (b)   Date / Initials: ___________`

---

## Decision `DEC-UAT2-10` — Authorize pending migration sequence (`N-5`) & `O-87` / `O-88` reminder

- **Carried over from `UAT-01` (`INTERNAL-TRIAL-READINESS.md`):**
  1. Confirm applying **`0321–0331`** (incl. `0325`, `0328`, `0329`, `0330`, `0331`) to **staging first** after backup (`N-5`) — until applied, `API-3`, `API-5`, and `API-9` stay exposed on hosted DBs!
  2. Confirm `O-87` (cancellation fee billing) & `O-88` (floor-staff bookings vs tiered pricing) handling for Dec 31 trial.
- **Owner answer:** `☐ Approved for staging rehearsal after backup   ☐ Hold   Notes: ___________   Date / Initials: ___________`

# ROLE-ACCEPTANCE-MATRIX — All 9 Roles, Permissions & Financial Visibility

**Task:** `UAT-01` — Internal Trial Acceptance Preparation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Target Environment:** Isolated Staging (`klhmsrunqrdxjudyhnkm`) with synthetic accounts (`uat-<role>@babinrentals.test`)  
**Authority Verified Against:** `docs/PERMISSIONS.md`, `src/lib/rbac.ts`, `src/data/nav.ts`, `src/actions/core.ts`, `RULINGS-2026-12-12.md` through `RULINGS-2026-12-23-*.md`  
**Execution Status:** **PENDING VERIFIED RC24 CANDIDATE** *(zero application code modified)*

> [!IMPORTANT]
> **Law 6 & Permission Laws (P1–P10)**
> - **Four money-blind roles:** `Warehouse`, `Technician`, `Driver`, `Client` (no purchase costs/ROI/reports; `Client` sees own booking totals/invoices/deposit only per `PERMISSIONS.md` §5/§7 — subject to `O-69` masking for `client_message_events` & `payment_reminders`).
> - **UI ⊆ DB (`P3`):** UI hiding is convenience; **RLS and database triggers are the real enforcement (`P2`)**. Every negative test below must verify both **UI absent/restricted** AND **direct API/URL blocked**.
> - **Stricter wins (`B-1`):** Where code and documentation disagree, the conflicts are documented explicitly in **§6** for Owner ruling before RC24 execution.

---

## 1. Synthetic Test Accounts (Nine Roles + Unauthenticated)

*(Fictional staging addresses only; do not commit passwords or tokens.)*

| # | System Role (`system_role` enum) | Synthetic Staging Email | Staff? | Money Scope | Expected Default Landing Route* |
|---|---|---|---|---|---|
| 1 | `Owner` | `uat-owner@babinrentals.test` | Yes | **All** | `/today` |
| 2 | `Admin` | `uat-admin@babinrentals.test` | Yes | **All** | `/today` |
| 3 | `Manager` | `uat-manager@babinrentals.test` | Yes | **All** | `/today` |
| 4 | `Coordinator` | `uat-coord@babinrentals.test` | Yes | **Booking + Client balance/deposit only** | `/today` |
| 5 | `Warehouse` | `uat-warehouse@babinrentals.test` | Yes | **None (Law 6)** | `/today` |
| 6 | `Technician` | `uat-technician@babinrentals.test` | Yes | **None (Law 6)** | `/today` |
| 7 | `Accounts` | `uat-accounts@babinrentals.test` | Yes | **All** | `/today` |
| 8 | `Driver` | `uat-driver@babinrentals.test` | Yes | **None (Law 6)** | `/operations` or `/today` *(see §6 D-8)* |
| 9 | `Client` | `uat-client@babinrentals.test` | **No** (External) | **Own records only (Portal)** | `/rentals` *(see §6 D-8)* |
| 0 | `Anonymous` (Signed Out) | *(incognito, no session)* | No | **None** | `/login` (public catalogue/link routes only) |

---

## 2. Financial Visibility Matrix (Law 6 — Verify DOM + API + Export)

| Financial / Sensitive Data | Owner | Admin | Manager | Accounts | Coordinator | Warehouse | Technician | Driver | Client |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Booking totals, discount, VAT, advance, outstanding | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | Own only |
| Client balance, deposit held, credit limit | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | Own only |
| Payments, invoices, receipts, `security_deposits` | ✅ | ✅ | ✅ | ✅ | ✅ (booking) | **✕** (0 rows) | **✕** (0 rows) | **✕** (0 rows) | Own only |
| Rental rates, replacement value, deposit % | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | Quote/req only |
| Purchase price, book value, depreciation, maint. cost | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | **✕** | **✕** |
| Utilisation %, ROI, payback, P&L, cash flow, VAT return | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | **✕** | **✕** |
| Supplier cost / sub-rental margin | ✅ | ✅ | ✅ | ✅ | Cost ✅ / Margin **✕** | **✕** | **✕** | **✕** | **✕** |
| Crew payout rates, TDS | ✅ | ✅ | ✅ | ✅ | **✕** (billed only) | **✕** | **✕** | **✕** | **✕** |
| Expenses | ✅ | ✅ | ✅ | ✅ | View all (no approve) | Own only | Own only | Own only | **✕** |
| Client PAN / Citizenship / ID documents — **Read** (`O-75` / `R-1219.16`) | Unmasked | Unmasked | Unmasked | Read | Read | **✕** ("on file" only) | **✕** ("on file" only) | **✕** | Own only |
| Client ID documents — **Record/Write** (`O-72` / `0328`) | ✅ | ✅ | ✅ | **✕** | ✅ | **✕** *(collector ID OK)* | **✕** *(collector ID OK)* | **✕** | **✕** |
| Purchase Request cost estimate (`O-71` / `0328`) | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** (draft w/o cost) | **✕** (draft w/o cost) | **✕** | **✕** |
| Reminder/damage payloads (`O-69` / `0319`) | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | Masked (`O-69` b) |
| Partner temporary stock cost (`T2-24`) | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | **✕** |
| Delivery zone fee (`T4-07`) | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** (`null`) | **✕** (`null`) | **✕** (`null`) | **✕** |
| Client PII CSV export (`R-1207`) | ✅ | ✅ | ✅ | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |

*Test Rule:* On every money-blind screen (`Warehouse`, `Technician`, `Driver`), execute `Ctrl+F` for `Rs`, `NPR`, `रु`, `VAT`, `Discount`, `Total` **AND** inspect Network/JSON responses for `payments`, `invoices`, `security_deposits`, `estimated_cost`, `fee_paisa`. Zero leaked amounts allowed.

---

## 3. Navigation & Route Boundary Matrix (`src/data/nav.ts`)

| Route / Surface | Gate Type | Owner | Admin | Manager | Coord. | Warehouse | Tech. | Accounts | Driver | Client |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `/today` | Staff | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | 👁 | ◐ (D1) | **✕** |
| `/rentals/new` (`/rentals?action=new`) | Staff | ✅ | ✅ | ✅ | ✅ | ◐ (no disc/Rs) | **✕** | **✕** | **✕** | **✕** |
| `/operations` (Pack/Handover/Return/Reset) | Staff + Floor | ✅ | ✅ | ✅ | ◐ (no write) | ✅ | ✅ | **✕** | ◐ (trips) | **✕** |
| `/rentals` | Staff *(Client=Portal)* | ✅ | ✅ | ✅ | ✅ | ◐ (no Rs) | 👁 | ◐ (money) | ◐ (trips) | ◐ (own) |
| `/rentals/:id/packing,handover,return,reset` | Floor Suffix | ✅ | ✅ | ✅ | **✕** write | ✅ | ✅ | **✕** | **✕** | **✕** |
| `/calendar` | Staff | ✅ | ✅ | ✅ | ✅ | 👁 | 👁 | 👁 | ◐ (own) | **✕** |
| `/crew` | Staff | ✅ | ✅ | ✅ | ◐ (billed) | **✕** | **✕** | ◐ (pay/TDS) | **✕** | **✕** |
| `/inventory` | Staff | ✅ | ✅ | ✅ | ◐ (booking Rs) | ◐ (no Rs) | ◐ (cond/maint) | ◐ (cost) | **✕** | **✕** |
| `/inventory/warehouses` | Staff | ✅ | ✅ | ✅ | 👁 | ✅ | 👁 | 👁 | **✕** | **✕** |
| `/clients` | Staff | ✅ | ✅ | ✅ | ◐ | ◐ (walk-in) | ◐ (name) | ◐ (terms/VAT) | ◐ (trip) | **✕** |
| `/clients/import`, `/clients/duplicates` | Staff + M+ | ✅ | ✅ | ✅ | Import ✅ / Merge **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |
| `/finance`, `/finance/*` | **`MONEY_ROUTES`** | ✅ | ✅ | ✅ | ◐ (no P&L/dash) | **✕** | **✕** | ✅ | **✕** | **✕** |
| `/approvals` | **`MONEY_ROUTES`** | ✅ | ✅ | ✅ *(std)* | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |
| `/reports/*` | **`MONEY_ROUTES`** | ✅ | ✅ | ✅ | ◐ (C7 only) | **✕** *(ops only)* | **✕** *(ops only)* | ✅ | **✕** | **✕** |
| `/admin/audit-log` | **`MONEY_ROUTES`** + `M+` | 👁 | 👁 | 👁 | **✕** | **✕** | **✕** | **✕** (`R-1212.14`) | **✕** | **✕** |
| `/admin/backup` | **`MONEY_ROUTES`** | ✅ | ◐ (run only) | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |
| `/admin/numbering` | **`MONEY_ROUTES`** | ✅ | 👁 | 👁 | **✕** | **✕** | **✕** | 👁 | **✕** | **✕** |
| `/tools/pricing`, `/depreciation`, `/latefee`, `/coupons` | **`MONEY_ROUTES`** | ✅ | ✅ | ✅ | ✅ | **✕** | **✕** | ✅ | **✕** | **✕** |
| `/settings` ▸ General / Business | `canViewSettingsGeneral` | ✅ | ✅ | 👁 | 👁 | **✕** | **✕** | 👁 | **✕** | **✕** |
| `/settings` ▸ People & Access | `canViewSettingsPeople` | ✅ | ◐ | 👁 | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |
| `/settings` ▸ Branches | `canViewBranchDirectory` | ✅ | ✅ | 👁 | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |
| `/settings` ▸ System (Own Profile/PIN) | Staff | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **✕** |
| `/rider/:token` | Public Token | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only |
| `/unsubscribe` | Public Token | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only |
| `/pay/link/:token` | Public Token | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only | Token-only |

---

## 4. Approval Ladder & Owner-Only Powers (RC24 Baseline)

| Capability / Gate | Threshold | Standard Routing (`0331` default) | When `managerApprovalsToOwner = true` | Notes |
|---|---|---|---|---|
| `damage` charge approval (`case.resolve`) | `< Rs 25,000` | **Owner · Manager** *(Admin refused in `rbac.ts`/`0057`)* | **Owner** | `O-85` provisional figure |
| `damage` charge approval / write-off | `≥ Rs 25,000` | **Owner only** | **Owner only** | `PERMISSIONS.md` §6.2 #5 |
| `purchase.approve` | `< Rs 50,000` | **Owner · Manager** *(Admin refused in `rbac.ts`/`0069`)* | **Owner · Manager** | `O-85` / `R-1220.4` |
| `purchase.approve` | `≥ Rs 50,000` | **Owner only** | **Owner only** | Verify threshold path on RC24 (§6 D-4) |
| `late_fee` waiver (`canApproveLateFeeWaiver`) | Any amount | **Owner · Manager** | **Owner** | No threshold; every waiver approved |
| `gate.extend.clash` (`0241`) | Any clash | **Owner · Admin · Manager** | **Owner** | Reason `≥10 chars` |
| `expense.approve` | `< Rs 25,000` / `≥` | M+ · Accounts `< 25k` / Owner `≥ 25k` | Same | Never own submission (`P7`) |
| `payment.reverse` / online refund (`0330`) | Unconfigured | **Owner only** (`R-1220.5` / `O-86`) | **Owner only** | Narrowed from M+ until limits set |
| `deposit.release` (`0330`) | Unconfigured | **Owner only** (`R-1220.5` / `O-86`) | **Owner only** | Narrowed from M+ · Accounts until limits set |
| `credit.override` — approved limit (`O-74`) | Any | **C+ (incl. Coordinator)** (`R-1219.15`) | Same | Store credit stays **M+** (`0322` / `O-73`) |
| `glossary.manage` (`0225`) | Any | **Owner only** (online) | **Owner only** | Immutable revisions |
| `settings.rental_day_start` (`0237`) | Any | **Owner · Admin** | **Owner · Admin** | Quarter-hour increments |
| `settings.rental_intelligence_enabled` (`0297`) | Any | **Owner · Admin** | **Owner · Admin** | Default Off; view = C+ (`R-1219.1/5`) |
| Backup **Restore** / Counter reset / BS table / Audit config / Grant Admin | Any | **Owner only** | **Owner only** | `PERMISSIONS.md` §6.2 |

---

## 5. Per-Role Acceptance Test Scripts (All 9 Roles)

*(Execute each row as the named synthetic account. Record `PASS` / `FAIL` / `BLOCKED` + screenshot for any failure.)*

### 5.1 Owner (`uat-owner@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-OWN-01** | Open `/today`, `/finance`, `/settings` (all 4 tabs), `/admin/audit-log`, `/admin/backup`, `/admin/numbering` | All load; amounts formatted `Rs 1,85,000`; branch phone/address visible | `PENDING` |
| **R-OWN-02** | Execute `payment.reverse` and `deposit.release` on synthetic records (`0330`) | Both succeed with audited reason/receipt | `PENDING` |
| **R-OWN-03** | Approve Rs 25,000+ damage finding & write-off | Succeeds; Manager cannot | `PENDING` |
| **R-OWN-04** | Toggle `managerApprovalsToOwner` switch On then back Off (`0331`) | Routing flips cleanly; missing row defaults to `standard` | `PENDING` |
| **R-OWN-05** | Toggle `rentalIntelligenceEnabled` (verify ships Off) | Visible in `Settings ▸ System`; toggles server-side only | `PENDING` |
| **R-OWN-06** | Attempt `UPDATE`/`DELETE` on `audit_events` (DB check) & try demoting last active Owner (`0101`) | Both refused! | `PENDING` |
| **R-OWN-07** | Approve glossary wording (`0225`) | Immutable revision logged; visible to staff | `PENDING` |
| **R-OWN-08** | Attempt approving own expense submission (`T-10`) | Refused (`P7`, no self-approval even for Owner) | `PENDING` |

### 5.2 Admin (`uat-admin@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-ADM-01** | Open `/settings` ▸ Branches, People & Access, System; toggle `rentalDayStart` (`0237`) and `rentalIntelligenceEnabled` (`0297`) | All allowed; audited | `PENDING` |
| **R-ADM-02** | Try promoting a user to `Admin` or `Owner`, or editing/deactivating an `Owner` (`0101`, `0171`) | **Refused / not offered** (`set_staff_role` Owner-only per `R-27` / §6.2 #6) | `PENDING` |
| **R-ADM-03** | Open `/admin/backup` | Can view / run backup; **Restore is Owner-only (not offered/refused)** | `PENDING` |
| **R-ADM-04** | Attempt `case.resolve` (damage), `purchase.approve`, `payment.reverse`, `deposit.release`, counter reset | **Refused** per `rbac.ts` / `0057` / `0069` / `0330` / §6.2 | `PENDING` |
| **R-ADM-05** | Attempt `payment.record` *(see discrepancy D-1 in §6)* | Record actual behavior & confirm with Owner | `PENDING` |
| **R-ADM-06** | Open `/admin/numbering` and `/admin/audit-log` | Read-only; no edit/reset | `PENDING` |

### 5.3 Manager (`uat-manager@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-MGR-01** | Run full floor loop (Pack, Handover, Return, Reset) on synthetic booking | All 4 succeed | `PENDING` |
| **R-MGR-02** | Approve damage finding Rs 24,999 (`standard` routing `0331`) | Succeeds | `PENDING` |
| **R-MGR-03** | Attempt damage finding Rs 25,000 | **Refused** (Owner-only) | `PENDING` |
| **R-MGR-04** | Approve purchase request `< Rs 50,000`; decide extension clash (`≥10` char reason) | Succeeds | `PENDING` |
| **R-MGR-05** | Block & unblock / deactivate & reactivate `SYN-CL-06` (`<10` vs `≥10` chars) | `<10` refused; `≥10` succeeds | `PENDING` |
| **R-MGR-06** | Open `/settings` (General, People, Branches) and try saving changes | Read-only; cannot save | `PENDING` |
| **R-MGR-07** | Attempt `payment.reverse`, `deposit.release`, `/admin/backup` | **Refused** (`0330` / §3) | `PENDING` |
| **R-MGR-08** | Attempt `payment.record` *(see discrepancy D-1 in §6)* | Record actual behavior & confirm with Owner | `PENDING` |

### 5.4 Coordinator (`uat-coord@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-CRD-01** | Create Quote → Confirm → Edit (`rental.change`) → Record Advance Payment (7 methods) → Issue Draft Invoice | All succeed | `PENDING` |
| **R-CRD-02** | Verify client approved credit limit update (`O-74` / `R-1219.15`) vs store credit (`O-73` / `0322`) | Credit limit succeeds; **direct store credit update refused** | `PENDING` |
| **R-CRD-03** | Record client ID document (`O-72`) and view client ID (`O-75`) | Both succeed | `PENDING` |
| **R-CRD-04** | Open Reports / Finance / Inventory | Booking money visible; **purchase cost, ROI, utilisation %, P&L, payout rates, sub-rental margin absent** | `PENDING` |
| **R-CRD-05** | Try opening Pack / Handover / Return / Reset, Void Invoice, Daily Closing sign-off, Audit Log, Client Block, Deposit Release, Payment Reverse, Branches tab | **All absent or refused** (`C9`, `C6`, `R-1212.14`, `0330`) | `PENDING` |
| **R-CRD-06** | Cancel `Quote`/`Booked` (`≥10` reason) vs cancel `Packed` | Before `Packed` succeeds; `Packed` refused | `PENDING` |
| **R-CRD-07** | Attempt creating offer campaign (`T5-12` / `0224`) | **Refused** (M+ only) | `PENDING` |

### 5.5 Warehouse (`uat-warehouse@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-WH-01** | **Law 6 sweep** across `/today`, `/rentals`, Booking Detail, Pack, Handover, Return, Reset, Inventory, Reports, Exports, Network JSON | **0 matches** for `Rs`, `NPR`, `रु`, rates, discounts, totals, purchase costs, delivery fees | `PENDING` |
| **R-WH-02** | Execute Pack → Handover → Return (with damage photo + note) → Reset (`Self-QC` ticked) | All succeed; damage form shows **no cost field** | `PENDING` |
| **R-WH-03** | Check Handover payment/deposit gate display *(note discrepancy D-3 in §6!)* | Gate shows status **without rupee amount**; record whether release is soft-warn or blocked | `PENDING` |
| **R-WH-04** | Quick-add unit, update rack/shelf/bin (`T2-17`), print QR label, create walk-in client (no commercial section), draft purchase request (no cost `O-71`) | All succeed; zero money fields rendered | `PENDING` |
| **R-WH-05** | Attempt recording discount line in `create_booking`, recording client ID doc (`O-72`), reading client ID/PAN (`O-75`), stock adjust (`0140`), maintenance clear, `/settings`, `/finance`, `/admin/*` | **All refused / absent** (`collector ID` remains allowed!) | `PENDING` |
| **R-WH-06** | Submit own fuel expense (`E2`) | Sees **own** submission only; cannot approve or see others' | `PENDING` |

### 5.6 Technician (`uat-technician@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-TEC-01** | **Law 6 sweep** across all visible screens & Network JSON | **0 rupee figures**, zero money tables | `PENDING` |
| **R-TEC-02** | Execute Pack, Handover, Return, Reset (`D3` / `0180`); log maintenance job note & clear maintenance (`T2-06` / `0184`) | All succeed | `PENDING` |
| **R-TEC-03** | Draft purchase request (no cost `O-71`) and record meter hours at Return | Succeeds without cost field | `PENDING` |
| **R-TEC-04** | Attempt editing unit serial/rack/bin (`T2-17`), creating booking, recording client ID (`O-72`), reading client ID (`O-75`), opening `/finance`, `/settings`, `/crew` | **All refused / absent** | `PENDING` |
| **R-TEC-05** | Client visibility check (`T2`) | Sees client name & booking ref only (no phone/PAN/money) | `PENDING` |

### 5.7 Accounts (`uat-accounts@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-ACC-01** | Open `/finance` Dashboard, Who Owes, Invoices, Payments, Expenses, Reports (incl. VAT/TDS/P&L/ROI) | All load; deposits separated from revenue | `PENDING` |
| **R-ACC-02** | Issue invoice, record payment (7 methods), void unpaid invoice (`≥10` char reason), create expense, sign off Daily Closing | All succeed | `PENDING` |
| **R-ACC-03** | Attempt `payment.reverse` and `deposit.release` (`0330` / `R-1220.5`) | **Refused** (Owner-only until limits set!) | `PENDING` |
| **R-ACC-04** | Attempt recording client ID document (`O-72` / `0328`) vs reading ID (`O-75`) | Read OK; **write refused** | `PENDING` |
| **R-ACC-05** | Attempt `/admin/audit-log` (`R-1212.14`), Pack/Handover/Return/Reset, editing booking lines, changing client membership (`A5`), editing Settings | **All refused / absent** | `PENDING` |
| **R-ACC-06** | Print/preview invoice | Branch address, phone & VAT `623587106` rendered | `PENDING` |

### 5.8 Driver (`uat-driver@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-DRV-01** | Sign in on mobile viewport (`390px`) | Sees **own assigned open trips only** (items, destination, receiver name/phone inside trip) | `PENDING` |
| **R-DRV-02** | **Law 6 sweep** across assigned trip, notifications, exports | **0 rupee figures**, zero pricing/deposit info | `PENDING` |
| **R-DRV-03** | Transition assigned trip `In Transit → Delivered` with proof photo + signature (`T4-03`) | Succeeds; cannot access other drivers' trips | `PENDING` |
| **R-DRV-04** | Submit own fuel/transport expense (`E2`) | Saves; sees own only | `PENDING` |
| **R-DRV-05** | Attempt `/clients` directory, `/inventory`, `/finance`, `/settings`, `/rentals/new`, `/crew`, `/admin/*`, editing booking | **All refused / absent** | `PENDING` |

### 5.9 Client (`uat-client@babinrentals.test`)

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-CLI-01** | Open portal for `SYN-CL-01` | Sees **own** bookings (6-step client timeline), own invoices/payments/deposits, own cases (no amount until approved), own documents | `PENDING` |
| **R-CLI-02** | Cross-client isolation (`D-5`) — attempt querying `SYN-CL-04` booking/invoice/payment/case/document | **0 rows returned**, zero leakage | `PENDING` |
| **R-CLI-03** | Attempt every staff route (`/today`, `/operations`, `/inventory`, `/crew`, `/clients`, `/finance`, `/tools`, `/settings`, `/admin/*`, `/rentals/:id/packing`) | **All blocked** (`STAFF_ROUTES` + `MONEY_ROUTES` + `FLOOR_ROUTE_SUFFIXES`) | `PENDING` |
| **R-CLI-04** | Check `client_message_events` & `payment_reminders` (`O-69` / `0319`) | Amount fields masked per `R-1219.12` (option b) | `PENDING` |
| **R-CLI-05** | Verify 4 allowed writes (gear request, extension request, payment proof upload, sign agreement) | Go to staff queue only; never mutate booking/invoice/stock directly | `PENDING` |

### 5.10 Anonymous / Unauthenticated

| ID | Positive / Negative Check | Expected | Status |
|---|---|---|---|
| **R-ANO-01** | Open `/today`, `/rentals`, `/finance`, `/settings` signed out | Redirected to `/login`; 0 rows from staff tables/views/RPCs | `PENDING` |
| **R-ANO-02** | Attempt invalid `/rider/bad-token` and `/pay/link/bad-token` | Uniform safe error (`"This link is no longer valid"`), zero leaked tokens/PII | `PENDING` |

---

## 6. Discrepancies Found During Preparation — Owner Decisions Approved 25 Dec 2026 (`RULINGS-2026-12-25.md`, Implementation Pending)

> **Important:** All 8 discrepancies now have explicit Owner decisions (`12/12` in [`UAT-02-APPROVED-OWNER-DECISIONS.md`](UAT-02-APPROVED-OWNER-DECISIONS.md)). **Existing stricter controls (including `0330` Owner-only reversal/deposit release) stay active until Phase C implementation & verification finish.**

| ID | Discrepancy | Source A (Docs / Older Guides) | Source B (Code / Newer Rulings) | Approved Owner Decision (25 Dec 2026) |
|---|---|---|---|---|
| **D-1** | **`payment.record` excludes Admin & Manager in `rbac.ts`** | `docs/PERMISSIONS.md` §4.6: `C+ · Accounts` (Owner, Admin, Manager, Coordinator, Accounts) | `src/lib/rbac.ts:730`: `canRecordPayment()` allows **Owner · Coordinator · Accounts** only! | **`DEC-UAT2-1` (A):** Restore all 5 roles (`WP-P1-1`) |
| **D-2** | **Stale reversal & deposit-release authority in training/runbooks** | `STAFF_TRAINING_PHASE1.md`, `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md`, `WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` say Manager/Admin/Accounts reverse payments & release deposits | `docs/PERMISSIONS.md` §4.6/§6.1, `src/lib/rbac.ts:741,752` & migration `0330` (`R-1220.5` / `O-86`): **Owner-only** until limits configured | **`DEC-UAT2-3` (B):** Delegated per-tx limits (50k/25k/10k/5k, Owner Unlimited, no self-approval) — **keep `0330` until verified!** (`WP-P0-1`) |
| **D-3** | **Handover payment gate contradiction** | `docs/PERMISSIONS.md` §6.1: *"Any staff — warning shown, release allowed"* (21 Jul soft gate / 7 Sep ruling) | `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` (24 Nov): *"Warehouse cannot self-certify money gates; Accounts/Manager clearance required"* | **`DEC-UAT2-2` (A):** Preserve `R-06` soft gate; runbook updated (`WP-P1-4`) |
| **D-4** | **`purchase.approve` Rs 50,000 branch & Admin exclusion** | `docs/PERMISSIONS.md` §3/§6.1: Admin listed on purchase/damage in some tables | `docs/PERMISSIONS.md` §4.3 & `src/lib/rbac.ts:478,819`: **Owner · Manager only** (Admin refused); no Rs 50k branch in `canApprovePurchase` | **`DEC-UAT2-4` (A):** Manager `< NPR 50,000`, Owner `≥ NPR 50,000`, Admin excluded, sole-active-Owner purchase exception (`WP-P0-5`) |
| **D-5** | **`settings.manage` Admin cell** | `docs/PERMISSIONS.md` §3 marks Admin ✅ on Settings General/Financial/Branches | `src/lib/rbac.ts:853` (`canManageSettings`): **Owner only** (except `0237` rental day start & `0297` RI pilot = Owner · Admin) | **`DEC-UAT2-5` (A):** Per-key `set_setting()` allow-list; sensitive/unclassified fail closed to Owner-only (`WP-P0-3`) |
| **D-6** | **`admin.audit_view` Accounts cell** | `docs/PERMISSIONS.md` §4.10 & §13 `A-a` still mention Accounts | `R-1212.14` (`src/lib/rbac.ts:914` & §3 grid): **Accounts excluded (`✕`)** | **`DEC-UAT2-6` (A+A):** `audit_settings_update` Owner-only (Accounts excluded from view) + DB `approved_by` identity (`WP-P0-4`) |
| **D-7** | **Password length doc drift** | `docs/PERMISSIONS.md` §11 & older `O-78` text reference 12 chars / unbuilt lockout | `RULINGS-2026-12-23-password-length.md`: **8 chars** + complexity (b); hosted Supabase dashboard must be updated by Babin | **`DEC-UAT2-8`:** 8 chars, 4 classes, no expiry, 5-attempt/30-min server lockout (`WP-P0-6`) |
| **D-8** | **Three landing-route helpers disagree slightly** | `src/lib/rbac.ts:89` `getRoleHomeRoute`: Driver → `/operations`, Client → `/clients` | `src/lib/rbac.ts:1268` `getRoleHomePath`: Driver → `/today`, Client → `/rentals`; `src/data/nav.ts:272` `defaultNavTarget`: Staff → `/today`, Client → `/rentals` | **`DEC-UAT2-9` (B):** Staff `/today`, **`Driver` `/operations`**, **`Client` `/rentals`** (`WP-P2-1`) |

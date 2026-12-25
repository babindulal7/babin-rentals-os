# UAT-MASTER-CHECKLIST — Babin Rentals OS Internal Trial

**Task:** `UAT-01` — Internal Trial Acceptance Preparation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Target Trial Date:** 2026-12-31 (Internal Launch & start of parallel run alongside Booqable per `R-1212.1`)  
**Execution Status:** **PENDING VERIFIED RC24 CANDIDATE** *(no live/staging testing performed during preparation; no application code, hosted DB, backup, or Booqable modified)*  
**Target Environment:** Isolated Staging (`klhmsrunqrdxjudyhnkm` / `babin-staging`) with synthetic data only  
**Authoritative References:** `docs/00_READ_FIRST.md` → `CLAUDE.md` → `docs/PERMISSIONS.md` → `RULINGS-*.md` (through `RULINGS-2026-12-24.md`) → `docs/PRODUCT_RULES.md` → `docs/WORKFLOWS.md` → `docs/USABILITY_TESTS.md`

> [!IMPORTANT]
> **Hard Preparation & Execution Guardrails**
> - **Do not** run UAT writes against production (`sxguwvgoserhdolewibb`) or Booqable. During the Dec 31 parallel run, Booqable remains the authoritative booking and tax ledger until Day X (**2027-01-31**, `R-08.4` / `R-1212.5`).
> - **Do not** modify or delete database backups or interfere with `BabinRentals-DB-Backup-6H` / `DB-READINESS-01`.
> - **Synthetic data only:** use `SYN-` / `UAT-` records with fictional names, `@babinrentals.test` addresses, and synthetic serial numbers. Never record real client phones, PANs, citizenship/ID numbers, card/bank details, or passwords in test logs or bug reports.
> - **Vocabulary & Laws:** always use **"client"** (never "customer", Law 15); integer paisa arithmetic rendered with lakh grouping (`Rs 1,39,506`); deposits are liabilities (Law 5); payments are immutable (Law 4); nothing is deleted (Law 3); errors inline, toasts for successes only (Law 12).

---

## 1. Companion Deliverables

| File | Purpose |
|---|---|
| [`UAT-MASTER-CHECKLIST.md`](UAT-MASTER-CHECKLIST.md) | This file — end-to-end scenarios, checklists, synthetic dataset, bug template |
| [`ROLE-ACCEPTANCE-MATRIX.md`](ROLE-ACCEPTANCE-MATRIX.md) | All 9 roles, Law 6 financial visibility, negative auth checks, permission gaps |
| [`REAL-DEVICE-TEST-PLAN.md`](REAL-DEVICE-TEST-PLAN.md) | Mobile / tablet / desktop tests, breakpoints, touch floors, offline/network, Krug screen check |
| [`STAFF-TRAINING-PLAN.md`](STAFF-TRAINING-PLAN.md) | SOP review, updated 3-track training plan, bilingual EN/NE quick cards, attendance log |
| [`INTERNAL-TRIAL-READINESS.md`](INTERNAL-TRIAL-READINESS.md) | RC24 entry gates, baseline snapshot, missing criteria, owner decisions, rollback plan |

---

## 2. Entry Criteria (Before Executing Any Row Below)

Mark `PASS` only after the verified RC24 candidate is available and staged.

| Gate | Requirement | Owner | Status |
|---|---|---|---|
| **E1** | Verified **RC24** commit SHA identified with green `Standard CI` / `npm run gates` receipt (`18/18` checks) matching exact SHA | Release / CI | `PENDING RC24` |
| **E2** | RC24 frontend deployed to staging review URL (or confirmed local build pointed at staging) | Release / Owner | `PENDING RC24` |
| **E3** | Staging DB (`klhmsrunqrdxjudyhnkm`) migration ledger reconciled & required migrations applied (`0293–0331` per approved bundle, esp. `0297`, `0303`, `0321–0331`) after verified backup (`N-5`); PostgREST schema cache reloaded | Owner | `PENDING` |
| **E4** | Synthetic 9-role accounts provisioned on staging (`uat-<role>@babinrentals.test`) with unique passwords (≥8 chars, upper/lower/digit/symbol per `RULINGS-2026-12-23-password-length.md` + `O-78`) and **no shared logins** | Owner | `PENDING` |
| **E5** | Synthetic dataset loaded (`SYN-*` clients, products, serials, external hold) — zero real PII | UAT Lead | `PENDING` |
| **E6** | Role/permission discrepancies flagged in `ROLE-ACCEPTANCE-MATRIX.md` §6 acknowledged or resolved | Owner | `PENDING` |
| **E7** | Backup readiness (`DB-READINESS-01`) confirmed untouched and active | Owner | `READY` (do not alter) |

---

## 3. Synthetic Test Dataset (Use Exclusively)

*(All IDs, names, serials, phones, and tax IDs below are fictional placeholders for staging UAT.)*

### 3.1 Synthetic Clients

| Ref | Display Name | Type | Membership / Terms | Notes |
|---|---|---|---|---|
| `SYN-CL-01` | `Aarav Productions Test` | Organisation (Film) | None · Immediate | Primary happy-path client |
| `SYN-CL-02` | `Sagarmatha Studio Test` | Organisation (Ad Agency) | Member 10% · Credit test | Discount stacking & credit limit test |
| `SYN-CL-03` | `Kiran Freelance Test` | Individual | None · Immediate | Walk-in & ID-card collateral (`D1`) |
| `SYN-CL-04` | `Cross-Tenant Client B Test` | Organisation | None · Immediate | Portal isolation test (`D-5`) |
| `SYN-CL-05` | `Zero-Value Partner Test` | Organisation | None · Immediate | Zero-value close override (`§4.51`) |
| `SYN-CL-06` | `Block-Test Client` | Individual | None · Immediate | Block/unblock & deactivate/reactivate (`R-1213.1/2`) |

### 3.2 Synthetic Catalogue & Serials

| SKU / Ref | Model | Tracking | Daily Rate | Default Deposit | Replacement Ref | Synthetic Serials / Qty |
|---|---|---|---|---|---|---|
| `SYN-CAM-FX6` | `Sony FX6 Test Kit` | Serialized | Rs 7,000 | Rs 10,000 | Rs 6,50,000 | `UAT-FX6-001`, `UAT-FX6-002`, `UAT-FX6-003` |
| `SYN-CAM-FX3` | `Sony FX3 Test Body` | Serialized | Rs 5,000 | Rs 10,000 | Rs 4,50,000 | `UAT-FX3-001`, `UAT-FX3-002` |
| `SYN-LNS-2470` | `FE 24-70mm GM II Test` | Serialized | Rs 2,500 | Rs 5,000 | Rs 2,40,000 | `UAT-LNS-001`, `UAT-LNS-002` |
| `SYN-ACC-TRIPOD` | `Flowtech 75 Tripod Test` | Serialized | Rs 1,500 | Rs 2,000 | Rs 1,50,000 | `UAT-TRP-001` |
| `SYN-BND-DOC` | `FX6 Docu Bundle Test` | Bundle | Rs 12,000 | Rs 15,000 | — | Body + 24-70 + Tripod + 2x Battery |
| `SYN-QTY-CBL` | `SDI Cable 10m Test` | Quantity | Rs 200 | Rs 0 | Rs 3,000 | Qty `10` |
| `SYN-CON-TAPE` | `Gaffer Tape Roll Test` | Consumable | Rs 800 | Rs 0 | — | Qty `20` (sold/consumed) |
| `SYN-SVC-CREW` | `AC Operator Test` | Service/Crew | Rs 4,000 | Rs 0 | — | Non-physical (exempt from Pack scan) |

### 3.3 Synthetic External Hold (Booqable Mirror Test)

| Ref | Product / Serial | Window (NPT) | Label Expected |
|---|---|---|---|
| `SYN-HOLD-9021` | `SYN-CAM-FX6` / `UAT-FX6-003` | Day+2 `06:00` → Day+5 `06:00` | Neutral chip: `Held in Booqable #9021` (not gold) |

---

## 4. Test Suite A — Booking-to-Return Full Lifecycle (Core Happy Path)

**Precondition:** `SYN-CL-01` active, `UAT-FX6-001` free across test window, online connectivity.

| ID | Step / Scenario | Role(s) | Exact Action | Expected Result | Status | Evidence / Defect |
|---|---|---|---|---|---|---|
| **UAT-A01** | Create Quote (atomic `create_booking`, R-43) | Coordinator | `/rentals?action=new` → `SYN-CL-01` → 1 day (09:00–18:00 NPT) → `SYN-CAM-FX6` → Save Quote | Atomic booking header + lines created; `BK-` number minted monotonically (Law 7); stage = `Quote`; zero reservations held yet | `PENDING` | |
| **UAT-A02** | Edit Quote & verify project name | Coordinator | Edit booking note / project name (`SYN Documentary Test`), save, reload | Edit persists after hard reload; `rental_day_start` remains fixed once confirmed (`0288`) | `PENDING` | |
| **UAT-A03** | Confirm Booking (`Quote → Booked`) | Coordinator | Click **Confirm Booking** | Stage reads back `Booked` from server (`R-40`); GiST reservation minted in `inventory_reservations` for test window; Draft invoice created if enabled (`T3-14`) | `PENDING` | |
| **UAT-A04** | Change Confirmed Booking (`rental.change`, `0243`) | Coordinator | Add `SYN-QTY-CBL` (qty 2) to confirmed `Booked` order, save | Revision-locked atomic update succeeds; Draft invoice resyncs; concurrent stale edit refused (`gate.booking.concurrent_change`) | `PENDING` | |
| **UAT-A05** | Record Advance Payment (prior to Handover) | Coordinator | Record Rs 5,000 via `Fonepay` with ref `SYN-FP-001` | Receipt shows `Fonepay` + reference; `PAY-` number minted; payment row immutable (Law 4) | `PENDING` | |
| **UAT-A06** | Record Cash Security Deposit (separate liability) | Coordinator | Record Rs 10,000 deposit | Deposit recorded in `security_deposits`; **Rental Total and Outstanding balance DO NOT decrease** (Law 5) | `PENDING` | |
| **UAT-A07** | Pack Booking (`Booked → Packed`) | Warehouse | Open `/operations` → **Start Packing** → scan/type `UAT-FX6-001` + tick `SYN-QTY-CBL` qty 2 → attach pack photo if required → **Complete Packing** | Progress hits 100%; zero money tokens in DOM (`Ctrl+F`: `Rs`, `NPR`, `रु` = 0); stage reads back `Packed` | `PENDING` | |
| **UAT-A08** | Remove packed line guard | Coordinator | While `Packed`, attempt to remove/reduce `SYN-CAM-FX6` line | Refused with `gate.booking.packed_line_removed` ("unpack on floor first") | `PENDING` | |
| **UAT-A09** | Handover (`Packed → On Rent`, R-42 single path) | Warehouse | Open **Handover** → verify ID & authorization checkboxes → capture receiver drawn signature + witness → complete Handover | Stage reads back `On Rent`; zero rupee amounts shown to Warehouse; payment/deposit gates show status without figures | `PENDING` | |
| **UAT-A10** | Handover Receiver Override (`D2` / `0179`) | Warehouse | On separate test booking, leave Receiver Unverified → test reason `<10 chars` then `≥10 chars` | `<10 chars` refused inline; `≥10 chars` succeeds and logs audited `gate.handover.receiver_unverified` | `PENDING` | |
| **UAT-A11** | Return & Clean Inspection (`On Rent → Returned`) | Warehouse or Technician | Open **Return & Inspect** → mark `UAT-FX6-001` & cables **Returned** (OK) → complete Return | Stage reads back `Returned`; returned usable serials release reservations on Completed session; zero money figures visible | `PENDING` | |
| **UAT-A12** | Cleaning & Reset (`Returned` item → `Available`) | Technician | Open **Cleaning & Reset** → `Start` → checklist → `Done → QC` (different user, or self-QC path in UAT-B12) | Item returns to `In Stock` / `Available`; booking stage remains `Returned` (never fakes `Closed`!) | `PENDING` | |
| **UAT-A13** | Issue Invoice & Settle Balance | Accounts | Open booking → issue invoice (sequential `INV-`, VAT 13%) → record remaining balance payment via `Bank Transfer` ref `SYN-BT-001` | Issued invoice immutable; Outstanding = `Rs 0`; deposit still segregated | `PENDING` | |
| **UAT-A14** | Deposit Release (`deposit.release`, `R-1220.5` / `0330`) | **Owner** *(verify non-Owner refused)* | Release Rs 10,000 cash deposit with receipt note | Owner succeeds; deposit liability moves to `Released`; Accounts/Manager/Coordinator refusal verified per `0330` | `PENDING` | |
| **UAT-A15** | Close Rental (`Returned → Closed`) | Accounts / Manager / Owner | Click **Close Rental** after all 6 close gates pass (invoice exists, settled, deposit resolved, zero open cases, zero live reservations, zero pending damage) | Stage reads back `Closed`; timestamp recorded; audit trail intact | `PENDING` | |
| **UAT-A16** | Non-physical / Service-only Booking | Coordinator | Create & confirm booking with `SYN-SVC-CREW` only → fulfill via service path | Exempt from barcode Pack/Return scans (`0139`); advances cleanly without fabricating equipment movements | `PENDING` | |
| **UAT-A17** | Consumable Line at Counter / Floor (`T3-30`) | Warehouse + Coordinator | Add `SYN-CON-TAPE` qty 1 at Pack/Handover (Warehouse sees no price); Coordinator/Accounts sees line price | Warehouse adds without seeing `Rs`; stock decrements accurately on Handover; missing product row blocks Handover (`0142`) | `PENDING` | |
| **UAT-A18** | Revert Pre-Handover & Terminal Archive (`0167`) | Manager / Owner | Revert a `Booked` order to `Quote` (reason `<10` refused, `≥10` accepted); archive a `Closed` order (`≥10` reason) | Reservations released on revert; archived booking remains searchable (Law 3); post-handover revert refused | `PENDING` | |
| **UAT-A19** | Reopen Closed Booking (stage only) | Manager / Owner | Reopen a `Closed` test booking with reason | Stage reopens; issued invoice remains untouched (`R-03`/§4.1); Coordinator/Warehouse refused | `PENDING` | |
| **UAT-A20** | Cancel Booking (Before vs After Packed) | Coordinator / Manager | Cancel a `Quote`/`Booked` order (Coord); attempt cancel of a `Packed` order (Coord vs Manager) | Coord succeeds before `Packed` (reason `≥10` chars); Coord refused on `Packed`; Manager succeeds on `Packed` (`≥10` chars); reservations released; history retained | `PENDING` | |

---

## 5. Test Suite B — Overdue, Partial Return, Damage & Missing Equipment

| ID | Scenario | Role(s) | Exact Steps & Test Inputs | Expected Result | Status | Evidence / Defect |
|---|---|---|---|---|---|---|
| **UAT-B01** | 06:00 NPT Operational Day Boundary | Coordinator | Book Fri `19:00 NPT` → Sun `05:45 NPT`, then shift return to Sun `06:05 NPT` | `05:45 NPT` resolves to Saturday operational day (**2 rental days**); `06:05 NPT` rolls into Sunday (**3 rental days**) | `PENDING` | |
| **UAT-B02** | Late Return Band — Grace (`≤30 min`) | Warehouse + Coordinator | Scheduled `18:00 NPT`, return at `18:25 NPT` | Band = `None` (grace period); fee = `Rs 0`; Warehouse sees band text only, zero rupees | `PENDING` | |
| **UAT-B03** | Late Return Band — Half Day (`31 min–1h59m`) | Warehouse + Coordinator | Scheduled `18:00 NPT`, return at `19:45 NPT` | Band = `Half Day`; fee **suggested, never auto-charged**; day rate includes equipment + crew + per-day transport only (excludes flat transport & services per `O-67`) | `PENDING` | |
| **UAT-B04** | Late Return Band — Full Day (`≥2h` / multi-day) | Warehouse + Coordinator | Scheduled `18:00 NPT`, return next day `02:00 NPT` (`+8h`) | Band = `Full Day`; fee suggestion = 1 full day; Warehouse sees operational band only | `PENDING` | |
| **UAT-B05** | Overdue Escalation & On-Stop (`R-24.3`, `R-25.4`) | Coord / Manager / Owner | Verify overdue booking at `+24h` (Stage 2) | Client flagged `On Stop` (blocks new checkout unless audited Manager/Owner override); escalation stages clearly visible: 0–24h Coord check-in, 24–72h Manager demand, 7d+ Owner legal | `PENDING` | |
| **UAT-B06** | Partial Return — Serial Split Custody | Warehouse | Booking with 3 serialized cameras (`UAT-FX6-001`, `002`, `UAT-FX3-001`). Return 2 (`FX6-001`, `FX6-002`); leave `FX3-001` **Not Returned** | Item counts partition (`Ready 0 · Picked Up 1 · Returned 2 · Missing 0`, sum = 3); booking stays `On Rent` with `Partial Return` badge; returned 2 units release holds and enter Reset; `FX3-001` reservation remains active | `PENDING` | |
| **UAT-B07** | Partial Return — Quantity Line Split (`0177`) | Warehouse | 4x `SYN-QTY-CBL` on rent; return 2 now, interrupt session, reopen; later return remaining 2 | Interrupted open session retains holds; Completed partial session releases only verified returned qty (`2`); cannot exceed booked qty (`4`) | `PENDING` | |
| **UAT-B08** | Damage Return — Mandatory Photo & Note Gate (`L68` / `0234`) | Warehouse | Flag `UAT-LNS-001` as **Damaged**: (a) submit with 0 photos; (b) submit with 1 photo & `"Broken"` (6 chars); (c) submit with 1 photo & `"Front element deep scratch 12mm"` (31 chars) | (a) Refused inline & by DB trigger; (b) Refused (`≥10 chars`); (c) Accepted! No cost field visible to Warehouse; damage finding created in `Pending Approval` | `PENDING` | |
| **UAT-B09** | Damage Return — Signature or Refusal Gate (`T2-19` / `0242`) | Warehouse | With flagged unit, attempt Complete Return without signature/refusal → tick `Client refused to sign` with 5-char reason → retry with 12-char reason | Unsigned refused; 5-char refusal refused; 12-char refusal succeeds and logs audit event | `PENDING` | |
| **UAT-B10** | Damage Approval Ladder (`< Rs 25k` vs `≥ Rs 25k`, `0331`) | Manager / Admin / Owner | (a) Test finding Rs 24,999 with default `standard` routing (`0331`); (b) Test finding Rs 25,000; (c) Test Admin attempt; (d) Flip `managerApprovalsToOwner = true` and verify Manager refused | (a) Manager approves; (b) Manager refused, Owner approves; (c) Admin refused per `canApproveDamage()` / `0057`; (d) Under Owner-only switch, Manager refused at Rs 24,999 too. Approved item auto-moves to `Maintenance` | `PENDING` | |
| **UAT-B11** | Damage Decline & Re-review (`0303`) | Manager / Owner | Decline a pending damage finding with reason; check Today cockpit & Booking Detail | Finding shows declined status/reason (no `declined_at does not exist` error!); Close gate stays clean/explicit; booking cannot close while any `Pending Approval` finding exists (`R-41`) | `PENDING` | |
| **UAT-B12** | Reset Self-QC When Alone on Shift (`W43` / `0183`) | Warehouse / Tech | Same user who cleaned unit clicks `Done → QC` without ticking checkbox → then ticks `"I am alone on shift"` + reason | Blocked without checkbox; succeeds with checkbox + audit flag `qc_self_checked = true` | `PENDING` | |
| **UAT-B13** | Reset Blocked by Recorded QC Defect (`0177`) | Technician | Fail QC check on unit, then try stamping Reset Complete | Completion stamp refused until QC defect cleared / moved to Maintenance | `PENDING` | |
| **UAT-B14** | Missing Equipment & Case Resolution | Warehouse + Manager + Owner | At Return, mark `UAT-TRP-001` as **Missing** with note → open Case → attempt Manager approval on Rs 1,50,000 write-off | Warehouse raises case (no cost); Booking cannot close while open case exists (`gate.close.open_case`); write-off ≥ Rs 25,000 requires **Owner**; `Missing` unit unavailable for new booking | `PENDING` | |
| **UAT-B15** | Damage Shortfall vs Deposit (Information Only, `O-66`) | Accounts / Owner | Deposit held Rs 10,000; approved damage charge Rs 14,000 | Deposit applied Rs 10,000, refund Rs 0, shortfall Rs 4,000 shown clearly for information (per `O-66` option c ruling); verify invoice/VAT handling matches accountant manual SOP | `PENDING` | |
| **UAT-B16** | Mid-Rental Extension — Free vs Clash (`T3-17` / `T3-29`) | Coordinator + Manager | (a) Extend `On Rent` booking +1 day on free unit; (b) Extend into another booking's dates | (a) Dates updated, days incremented, Draft invoice updated without numbering; (b) Blocked for Coordinator (`gate.extend.clash`); Manager decides with `≥10 char` reason (standard routing `0331`) | `PENDING` | |
| **UAT-B17** | Late-Fee Waiver Approval (`canApproveLateFeeWaiver`) | Coordinator + Manager + Owner | Coordinator submits late-fee waiver → Manager approves (standard) → repeat with `owner_only` switch On | Standard: Manager approves (no threshold — every waiver requires approver); Owner-only: Owner required | `PENDING` | |

---

## 6. Test Suite C — Payment, Deposit, Refund & Invoice Verification

### 6.1 Foundation Spec §2.8 Reference Case (Mandatory Exact Match)

Verify screen totals, pricing pipeline, Draft invoice, and issued invoice match **to the exact rupee (0 paisa variance)**:

| Line | Expected Exact Value | Actual OS Value | PASS / FAIL |
|---|---:|---:|---|
| Gross Equipment Subtotal | `Rs 1,32,750` | | `PENDING` |
| Discount (7%, half-up) | `Rs 9,293` | | `PENDING` |
| Taxable Subtotal | `Rs 1,23,457` | | `PENDING` |
| VAT (13%, half-up) | `Rs 16,049` | | `PENDING` |
| **Rental Total** *(excludes deposit)* | **`Rs 1,39,506`** | | `PENDING` |
| Advance Paid | `Rs 15,000` | | `PENDING` |
| **Outstanding Balance** | **`Rs 1,24,506`** | | `PENDING` |
| Security Deposit *(segregated liability)* | `Rs 20,000` | | `PENDING` |
| Total Cash Collected at Counter | `Rs 35,000` | | `PENDING` |

*(Startup self-check: `REFERENCE_CASE_ERROR` in `src/lib/money.ts` must be `null`.)*

### 6.2 Financial Scenarios

| ID | Scenario | Role(s) | Test Steps | Expected Result | Status | Evidence / Defect |
|---|---|---|---|---|---|---|
| **UAT-C01** | All 7 Payment Methods (`R-1213.3`) | Coordinator / Accounts | Open Record Payment modal | Separate buttons for `Bank Transfer`, `Cash`, `Fonepay`, `eSewa`, `Khalti`, `Card`, `Cheque`; non-cash requires transaction ref | `PENDING` | |
| **UAT-C02** | Payment Over-Invoice / Over-Booking Guards (`0118`) | Accounts | Attempt payment > invoice outstanding or advance > booking estimate | Refused by DB trigger (`gate.payment.over_invoice` / `gate.payment.over_booking`); zero row inserted | `PENDING` | |
| **UAT-C03** | Immutable Payment + Reversal (`Law 4`, `0330`) | Accounts vs **Owner** | Record wrong amount Rs 5,500; Accounts/Manager/Admin try to edit/delete/reverse; **Owner** reverses with reason, then records correct Rs 5,000 | Edit/delete impossible for everyone; Accounts/Manager/Admin reversal refused (`0330` / `R-1220.5`); Owner reversal writes linked reversal row; original row stays visible | `PENDING` | |
| **UAT-C04** | Deposit Liability Segregation (`Law 5`) | Coordinator / Accounts | Record Rs 20,000 deposit on booking with Rs 1,39,506 total & Rs 15,000 advance | Outstanding stays `Rs 1,24,506` (NOT `1,04,506`); Finance dashboard reports Deposits Held separately from Income/Revenue | `PENDING` | |
| **UAT-C05** | Deposit Refund Same-Rail (`R-25.5`, `0330`) | **Owner** *(verify others refused)* | Release Rs 20,000 deposit (clean) or Rs 14,000 net (after Rs 6,000 damage) | Non-Owner refused under `0330`; Owner succeeds; receipt shows deduction vs net refund | `PENDING` | |
| **UAT-C06** | Citizenship ID Collateral (`D1` / `0181`, `O-72`, `O-75`) | Coord + Warehouse + Manager | (a) Warehouse tries to record client ID document; (b) Coord records ID doc in lieu of deposit; (c) Warehouse views booking; (d) Try Close Rental while ID held; (e) Return ID, retry Close | (a) Refused (`O-72` / `0328`); (b) Succeeds; (c) Warehouse sees only "ID on file" (`O-75`), no number/PAN; (d) Close refused (`gate.close.collateral_held`); (e) Unblocked after ID returned | `PENDING` | |
| **UAT-C07** | Invoice Issue & Monotonic Numbering (`Law 7`, `R-24.2`) | Accounts | Convert Draft → Issued invoice; check number format & print preview | Monotonic `INV-` sequence; branch address, phone & VAT `623587106` print in header; issued invoice immutable | `PENDING` | |
| **UAT-C08** | Invoice Void & Credit Note (`0117`, `0324`, `O-80`) | Coordinator vs Accounts/Manager | (a) Coord attempts void; (b) Accounts voids unpaid invoice with `<10` char reason; (c) Retry `≥10` chars; (d) Void paid invoice without credit note vs with credit note | (a) Coord refused; (b) `<10` char refused; (c) Voided cleanly; (d) Paid void requires credit note (`gate.invoice.void_paid`); sequential credit note number (`0324`) | `PENDING` | |
| **UAT-C09** | Unpaid Invoice Blocks Close | Accounts | Attempt Close Rental on `Returned` booking with Rs 6,250 unpaid | Refused inline displaying exact remaining balance (`Rs 6,250`) | `PENDING` | |
| **UAT-C10** | Zero-Value Close Override (`§4.51`) | Owner / Manager | Booking `SYN-CL-05` with Rs 0 total, no invoice → Close Rental with `<10` then `≥10` char reason | Passes only with explicit zero-value override + `≥10` char reason; empty sum does not bypass unpaid rentals | `PENDING` | |
| **UAT-C11** | Deposit-Skip Close (`0155`) | Manager / Owner vs Coord | With unresolved deposit, attempt Close as Coord → attempt as Manager with `≥10` char reason (if setting On) | Coord refused (`gate.close.deposit_skip_role`); Manager passes only when setting On + `≥10` char reason; deposit stays a liability (no money moves); `close_deposit_skipped` audited | `PENDING` | |
| **UAT-C12** | Discount Governance & Stacking Cap (`D3`, `Law 10`, `0316`, `O-68`) | Coordinator | Apply 10% discount (no approval); apply `-5%` and `120%`; apply member 10% + manual 20% stack (total 30% > 25% cap) | 10% succeeds ungated; `-5%` and `120%` refused; stack caps at 25% trimming **member share first** (`O-68`) | `PENDING` | |
| **UAT-C13** | Expense Submit & No Self-Approval (`P7`, `T-10`) | Warehouse + Accounts + Owner | Warehouse submits fuel claim Rs 1,200 (sees own only); Accounts submits Rs 5,000 claim and tries approving own; Manager/Owner approves | Warehouse sees only own claim; **no self-approval at any role**; threshold `Rs 25,000` provisional (`O-85`) | `PENDING` | |
| **UAT-C14** | Daily Closing & Booqable Recon (`R-25.2`) | Coordinator vs Accounts/Manager | Coord attempts sign-off on Daily Closing; Accounts signs off; compare totals to synthetic Booqable register | Coord reads only, cannot sign (`0117` / R-1212.14); Accounts signs off online (refused offline); rental money & deposits listed separately | `PENDING` | |
| **UAT-C15** | Who Owes / Statement / Accountant Pack | Coordinator / Accounts | Open `/finance/who-owes`, check `SYN-CL-01` & `SYN-CL-02`, export CSV / report | Numbers match ledger to exact rupee; Coordinator exports omit purchase/ROI/payout columns | `PENDING` | |
| **UAT-C16** | Online Payment Link (`T7-15`) *(if enabled on RC24)* | Coordinator + Public | Generate payment link for booking; open `/pay/link/:token` incognito | Amount is server-computed (tamper-proof); scoped to single booking only; `pay-verify` refuses unverified writes (`R-1220.9`) | `PENDING` | |

---

## 7. Test Suite D — Inventory Availability & Duplicate Serial Tests

| ID | Scenario | Role(s) | Exact Steps | Expected Result | Status | Evidence / Defect |
|---|---|---|---|---|---|---|
| **UAT-D01** | Double-Booking Serial Block (GiST Exclusion) | Coordinator | Confirm `SYN-CAM-FX6` (`UAT-FX6-001`) Day+1 `06:00` → Day+3 `06:00`. Create 2nd booking overlapping Day+2 `06:00` → Day+4 `06:00` with same serial | 2nd confirmation refused by Postgres GiST constraint; calendar shows clear conflict | `PENDING` | |
| **UAT-D02** | Same-Day Turnaround (`[start, end)` half-open, Law 9) | Coordinator | Booking 1 ends Day+3 `06:00`; Booking 2 starts Day+3 `06:00` same serial | Accepted cleanly (no overlap on half-open interval) | `PENDING` | |
| **UAT-D03** | Duplicate Serial Number Refusal (`product_units_serial_no_key`) | Warehouse / Manager | Quick-add unit with serial `UAT-FX6-001` (already exists); repeat with lowercase/spaces `" uat-fx6-001 "` | Exact duplicate rejected by DB UNIQUE constraint with plain inline error (never silent overwrite, never fake toast). **Verify normalization behavior for case/whitespace** *(log if duplicate slips through!)* | `PENDING` | |
| **UAT-D04** | Duplicate Asset Tag Refusal (`product_units_asset_tag_key`) | Warehouse / Manager | Attempt to assign an already-used `asset_tag` | Rejected by DB UNIQUE constraint with clear inline message | `PENDING` | |
| **UAT-D05** | Duplicate `client_uuid` Idempotency (`Law 8`) | Coordinator / Warehouse | Double-tap Confirm Booking / New Client (`QuickCreateDialog`) / Record Payment | Single row created; replay returns existing record with zero duplicate side effects (validates `OS-BUG-02` fix!) | `PENDING` | |
| **UAT-D06** | Booqable External Hold Clash (`T9-02`, `0291`/`0312`) | Coordinator | Attempt to book `UAT-FX6-003` across `SYN-HOLD-9021` window (Day+2 to Day+5); switch to `UAT-FX6-001` | Refused with neutral chip `"Held in Booqable #9021"`; switching to free unit succeeds; released reservations do not false-clash (`0312`) | `PENDING` | |
| **UAT-D07** | Maintenance / Planned Downtime Blocking (`T2-21`) | Technician / Warehouse | Put `UAT-FX3-002` into Maintenance / Planned Downtime; try booking across that window | Item unavailable for booking during downtime window; clear status badge (icon + text + colour, Law 11) | `PENDING` | |
| **UAT-D08** | Bundle Component Availability (`SYN-BND-DOC`) | Coordinator | Hold `UAT-TRP-001` separately, then check availability of `SYN-BND-DOC` bundle | Bundle reflects unavailable component accurately | `PENDING` | |
| **UAT-D09** | Allow Overbooking Per Product (`T2-23` / `0252`) | Manager / Owner | Attempt overbooking on standard product (blocked) vs product with `Allow overbooking` enabled (audited warning) | Standard refused; flagged product shows warning, logs `override_records` + reason | `PENDING` | |
| **UAT-D10** | Bulk Stock Adjustment (`0140`) | Warehouse vs Manager | Warehouse tries stock adjust (refused); Manager enters delta `-100` (negative result refused); Manager enters `+2` with `<10` then `≥10` char reason | Only Manager+ with `≥10` char reason & non-negative result succeeds; append-only `stock_adjustments` row | `PENDING` | |
| **UAT-D11** | Unit Identity & Shelf Coordinate Persist (`T2-17`) | Warehouse vs Technician | Warehouse updates rack/shelf/bin on `UAT-FX6-001`, hard reloads page; Technician tries editing serial/rack | Warehouse edit persists after reload; Technician denied identity/location edit (condition/meter only) | `PENDING` | |
| **UAT-D12** | Partner / Temporary Stock (`T2-24` / `0253` / `0272`) | Coordinator vs Warehouse | View temporary partner stock line | Coordinator sees partner cost (not margin); Warehouse sees zero cost figures | `PENDING` | |
| **UAT-D13** | Overbooking Capacity Spanning Window Start (`0309`) | Coordinator | Place long booking starting before target window and ending mid-window; test new booking starting on target window | Long hold counted accurately; capacity never over-allocated | `PENDING` | |
| **UAT-D14** | Confirm Releases Surplus Units (`0317`) | Coordinator | Create quote reserving extra units, reduce qty, confirm | Surplus unit holds released automatically | `PENDING` | |
| **UAT-D15** | Stock Check — Unverified Never Auto-Missing | Warehouse | Run Stock Check leaving 1 unit unscanned | Unit stays unverified; becomes `Missing` only via explicit `"Confirm missing"` opening a Case | `PENDING` | |

---

## 8. Test Suite E — Security, Offline, Audit & UX Invariants

| ID | Scenario | Expected Result | Status | Evidence / Defect |
|---|---|---|---|---|
| **UAT-E01** | Direct URL Role Guard (`P1`, `P10`) | Money-blind roles typing `/finance`, `/approvals`, `/reports`, `/admin`, `/tools/pricing`, `/tools/depreciation`, `/tools/latefee`, `/tools/coupons`, `/settings?tab=business` see `RestrictedState` (no data flash) | `PENDING` | |
| **UAT-E02** | Audit Log Immutability (`P6`, `D-7`) | Owner sees Audit Log read-only; no edit/delete button exists; DB rejects `UPDATE`/`DELETE` on `audit_events` | `PENDING` | |
| **UAT-E03** | Offline Custody Fail-Closed (`R-40`) | Airplane mode → attempt `Confirm Booking`, `Pack`, `Handover`, `Return`, `Record Payment` | All custody & money writes refused with honest `"Not saved / offline"` inline message — **never** `"Saved"` or fake queued custody | `PENDING` | |
| **UAT-E04** | Shared-Device PIN Switch (`T1-15`, `P8`) | Switch user via Name + 4-digit PIN (`O-18`) from Owner to Warehouse | Previous user's DOM/cache unmounted (`limboState`), Warehouse sees zero money, PIN never widens device role | `PENDING` | |
| **UAT-E05** | Vocabulary Audit (`Law 15`) | Search visible UI across Today, Rentals, Operations, Clients, Finance, Print previews for `"customer"` / `"Customer"` | Zero occurrences; always `"client"` / `"Client"` | `PENDING` | |
| **UAT-E06** | Five Screen States (`Law 16`) | Spot-check Rentals, Inventory, Clients, Operations, Finance: Loading, Empty, Error, Restricted, Offline | Distinct visual states; failed read NEVER displays as `0` or empty list (`OS-BUG-03` regression check) | `PENDING` | |
| **UAT-E07** | Client Block / Deactivate Reason (`R-1213.1/2`, `0289`) | Manager blocks/deactivates `SYN-CL-06` with 5-char reason, then 12-char reason; unblock/reactivate | `<10` chars refused; `≥10` chars accepted & audited | `PENDING` | |
| **UAT-E08** | Error Copy & Toast Rule (`Law 12`) | Trigger validation refusal + successful save | Errors inline beside control (plain English, no raw Postgres SQL); toasts for successes only | `PENDING` | |
| **UAT-E09** | Nepali Toggle & Glossary (`C-6`) *(if active on RC24)* | Check whether Nepali activation flag is still HOLD; verify English button names intact on Phase 1 screens | No broken layout/missing font (`Asar`/`Hind` `.woff2`) | `PENDING` | |
| **UAT-E10** | Hired Rider Link (`W49`, `T4-08`) | Open `/rider/:token` for single synthetic delivery job → pick up → deliver with signature → reopen link | Single job only; zero prices; reused/expired/invalid token shows uniform `"This link is no longer valid"` (`R-1220.12`) | `PENDING` | |

---

## 9. Daily Opening, Closing & Shift Handover Checklists

*(Use every day from Dec 31 internal launch through Day X.)*

### 9.1 Morning Opening Checklist (`06:00–09:00 NPT` · On-Duty Desk + Floor)

- [ ] Confirm operational day rollover (`06:00 NPT` in Settings; matches Kathmandu shift clock).
- [ ] Sign in using **personal named account** (never shared login; check PIN switch if counter tablet shared).
- [ ] Verify top bar shows **online / synced** indicator and no `SchemaGuardBanner` or pending outbox conflict banner.
- [ ] **Floor:** Review Today ▸ Pickups due today, Overdue returns, Pending Cleaning/Reset queue.
- [ ] **Desk:** Review Today ▸ New online requests (if enabled), Quotes awaiting confirmation, Overdue clients (`On Stop`), At-risk bookings.
- [ ] **Booqable Dual-Entry Check:** Verify Booqable external holds synced for today (`T9-02`, target `07:00 NPT`); note any unit showing `"Held in Booqable #..."`.
- [ ] **Cash & Collateral Check (Desk/Accounts):** Verify opening cash float and physical collateral ID envelope count match yesterday's closing handover note.
- [ ] **Hardware Quick Check:** Counter PC browser loaded cleanly; mobile/tablet battery ≥80% and camera lens clean for damage/pack photos.
- [ ] Review previous shift's **Shift Handover** note and tick `Acknowledge` (`T4-05` / `0186`).

### 9.2 Shift Handover Checklist (3 Shifts · Morning → Afternoon → Night)

- [ ] All completed `Pack`, `Handover`, `Return`, and `Reset` sessions show **`Completed`** (no stranded `In Progress` session unless explicitly handed over with booking ref).
- [ ] List all **open exceptions**: partial returns still on location, damaged units awaiting Manager/Owner approval, missing accessories, unpaid handovers.
- [ ] List any **Booqable vs OS differences** encountered during the shift (booking ref only — zero client phone/PAN!).
- [ ] List any **physical collateral IDs** received or returned during the shift (count only, no ID numbers in chat/notes).
- [ ] List any **cash / Fonepay / eSewa / Khalti / Bank** receipts awaiting verification (count + reference, no sensitive client bank details).
- [ ] Submit formal **Shift Handover** note in the OS (`Team Notes` / `Shift Handover`) with outgoing & incoming staff initials; incoming shift clicks **Acknowledge**.
- [ ] If switching operator on a shared tablet/phone, perform **PIN switch** or **Sign Out** so the next operator's own name writes the audit trail (`P8`).

### 9.3 Evening Closing Checklist (`18:00–20:30 NPT` · Desk + Accounts + Manager)

- [ ] Confirm every returned unit from today is either **In Stock** (`Reset` completed) or explicitly in **Cleaning/Reset** or **Maintenance** queue (no ghost status).
- [ ] Confirm every **Damaged** unit returned today has **≥1 clear photo + ≥10-char note + signature/refusal**.
- [ ] Confirm every **Cash / Digital payment** received today has the right method button (7 methods) and transaction ref (for non-cash).
- [ ] Complete **Daily Closing** in `/finance/closing` (signed by Accounts/Manager/Admin/Owner — NOT Coordinator). Separate rental money from security deposits!
- [ ] **20:00 NPT Booqable Reconciliation (`R-25.2`):** Run `docs/verification/T9_NIGHTLY_RECONCILE.sql` read-only comparison (Booqable vs OS) for: Created · Picked up · Returned · Money received (NPR) · Deposits in/out (NPR).
- [ ] Record results in `docs/verification/TRIAL_2027-01-11.md` (note: any defect-caused difference resets the 14-day zero-variance streak, `R-25.7`).
- [ ] File any day's OS bugs in `docs/verification/FLOOR_BUG_LIST_2027-01.md` (`FB-` number) using the template in §10.
- [ ] Confirm automated backup status healthy (read-only check — **do not** run destructive DB commands) and lock counter devices.

---

## 10. Staff Feedback & Bug-Reporting Template

*(Aligned with `docs/verification/FLOOR_BUG_LIST_2027-01.md` §1–§2. **PRIVACY RULE: NEVER include client phone numbers, ID/PAN numbers, card/bank details, or passwords.** Booking reference is sufficient.)*

### 10.1 Quick WhatsApp Template (English)

```text
UAT / OS problem
Date & Time (NPT): 2026-12-31 14:25
Test ID (if UAT): UAT-A07 (or "live-trial")
Booking: BK-SYN-0042 (or "none")
My role: Warehouse
Device & Browser: iPhone 17 Pro Safari / iPad Pro / Counter PC Chrome
Screen / URL: /rentals/BK-SYN-0042/packing
I was trying to: complete packing
Screen said: (copy exact message, or "nothing")
What happened: Confirm button stayed enabled and stage did not move
Severity: P0 / P1 / P2
Screenshot attached: Yes / No
```

### 10.2 Quick WhatsApp Template (नेपाली)

```text
UAT / OS समस्या
मिति र समय (NPT): 2026-12-31 14:25
टेस्ट नम्बर (UAT भए): UAT-A07 (छैन भने "live-trial")
बुकिङ नम्बर: BK-SYN-0042 (छैन भने "छैन")
मेरो भूमिका: Warehouse
उपकरण र ब्राउजर: मेरो फोन / iPad / काउन्टर PC
म के गर्दै थिएँ: Start Packing पूरा गर्ने
स्क्रिनमा लेखिएको: (सन्देश जस्ताको तस्तै, केही छैन भने "केही छैन")
के भयो: बटन थिच्दा केही भएन
गम्भीरता: P0 / P1 / P2
स्क्रिनसट संलग्न: छ / छैन
```

### 10.3 Severity & Escalation SLA

| Severity | Definition | SLA | Immediate Action |
|---|---|---|---|
| **P0 — Critical** | Wrong money, double-booking, data loss, **money-blind role sees any rupee figure**, cross-client data leak, app down | Notify Babin **within 30 min**; fix same day | **Halt OS for that workflow**; use Booqable only |
| **P1 — Major** | Role cannot finish a normal job, receipt fails to print, defect causes Booqable reconcile mismatch (breaks 14-day streak!) | Fix **within 2 days** | Written workaround from Babin / Manager |
| **P2 — Minor** | Layout issue, misleading label, filter resets, non-blocking annoyance | Fix within 2 days or schedule January | Continue workflow and note on feedback log |

### 10.4 Structured UAT Defect & Feedback Row

| Ref (`UAT-F-##` / `FB-##`) | Date (NPT) | Test ID | Role · Device | Expected | Actual | Class (`Bug`/`Training`/`Decision`) | Severity (`P0`/`P1`/`P2`) | Owner / Status |
|---|---|---|---|---|---|---|---|---|
| `TEMPLATE-01` | `YYYY-MM-DD` | `UAT-XXX` | `Role · Device` | `...` | `...` | `Bug` | `P1` | `New` |

---

## 11. Master Execution Summary Sign-Off (Complete After RC24 Run)

| Suite | Total Cases | Passed | Failed | Blocked | Notes |
|---|---:|---:|---:|---:|---|
| A — Booking-to-Return Lifecycle | 20 | 0 | 0 | 0 | Pending RC24 |
| B — Overdue / Partial / Damage / Missing | 17 | 0 | 0 | 0 | Pending RC24 |
| C — Payment / Deposit / Refund / Invoice | 16 + §2.8 | 0 | 0 | 0 | Pending RC24 |
| D — Inventory Availability & Duplicate Serial | 15 | 0 | 0 | 0 | Pending RC24 |
| E — Security / Offline / Audit / UX | 10 | 0 | 0 | 0 | Pending RC24 |
| **Total** | **78 + §2.8** | **0** | **0** | **0** | **Ready for execution on RC24** |

- **UAT Lead Sign-Off:** `______________________` · Date (NPT): `____________`
- **Accounts Lead Sign-Off:** `______________________` · Date (NPT): `____________`
- **Owner (Babin) Sign-Off:** `______________________` · Date (NPT): `____________`

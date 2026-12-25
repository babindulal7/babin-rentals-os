# AGENT-05 — Role-Specific Training Manual (Simple English)

**Project:** Babin Rentals OS  
**Target Trial:** December 31, 2026 Internal Parallel Trial *(Booqable remains authoritative master & tax ledger)*  
**Environment for Practice:** Isolated Staging (`klhmsrunqrdxjudyhnkm`) with `TRAINING <First Name>` synthetic clients only.  
**Core Rules:** Always say **"client"** (never "customer"). Never share logins. Never delete records (Law 3). Floor roles (`Warehouse`, `Technician`, `Driver`) never see money (Law 6).

---

## Module 1: Owner

**Scope:** Full operational, financial, security, and emergency authority.

1. **Dashboard & Daily Overview (`/today`, `/reports/*`):**
   - Review today's pickups, returns, overdue rentals, cash/bank collections, and open approval queues.
   - Verify figures render in integer rupees with lakh grouping (`Rs 1,85,000`).
2. **Financial Approvals (`/approvals`, `/finance`):**
   - Approve damage/case charges `≥ Rs 25,000` and write-offs `≥ Rs 25,000`.
   - Approve expenses `≥ Rs 25,000` (never approve your own expense submission — `P7`).
   - Approve late-fee waivers and extension clashes when `managerApprovalsToOwner = true`.
3. **Purchase Approvals (`DEC-UAT2-4`):**
   - Approve purchases `≥ Rs 50,000` (and `< Rs 50,000` if escalating).
   - Sole-active-Owner purchase self-approval exception applies **only** to `purchase.approve`, never to reversals or deposit releases.
4. **Deposit Release & Payment Reversals (`0330` Active Fallback):**
   - **During Dec 31 trial (until `DEC-UAT2-3` is implemented & verified):** **Only Owner** can execute `payment.reverse` and `deposit.release`.
   - Original payment rows remain visible (Law 4); reversals append a negative/reversal row with `≥10`-char reason.
   - Once `DEC-UAT2-3` lands, Owner configures per-tx limits (`Admin 50k / Manager 25k / Accounts 10k / Coordinator 5k`), and **no self-approval** applies even to Owner.
5. **Staff Permissions (`/settings` ▸ People & Access):**
   - Only Owner can grant/revoke `Admin` or `Owner`, reset numbering counters, restore backups, or change `audit_settings` (`DEC-UAT2-6`).
   - Cannot demote/deactivate the last active Owner (`0101`).
6. **Reports & Audit Logs (`/admin/audit-log`):**
   - Audit log is append-only; no one (including Owner) can edit or delete audit rows.
7. **Emergency Decisions:**
   - Authorize P0 stop-the-line fallback to Booqable-only, maintenance freeze, or `DB-READINESS-01` recovery.

---

## Module 2: Admin and Manager

**Scope:** Daily operations leadership (`Manager`) and system configuration (`Admin`).

1. **Booking Management (`/rentals`, `/calendar`):**
   - Create, confirm, edit (`rental.change`), revert pre-handover (`Booked → Quote`), reopen `Closed` stage, and cancel even `Packed` bookings (`≥10`-char reason).
   - Approve extension clashes (`gate.extend.clash`, `≥10`-char reason).
2. **Client Management (`/clients`, `/clients/duplicates`):**
   - Block/unblock and deactivate/reactivate clients (`≥10`-char reason, `R-1213.1/2`).
   - Merge duplicate client records (`/clients/duplicates`).
   - Set store credit (`O-73`) and approved credit limits (`O-74`).
3. **Approved Payment Recording:**
   - Record payments across the 7 methods (`Bank Transfer`, `Cash`, `Fonepay`, `eSewa`, `Khalti`, `Card`, `Cheque`).
   - *Trial Note:* Code defect `rbac.ts:730` (`DEC-UAT2-1`) currently blocks Admin/Manager from `payment.record` until `WP-P1-1` lands; escalate to Coordinator/Accounts/Owner if blocked during walkthrough.
4. **Approval Limits:**
   - **Manager:** Approves damage findings `< Rs 25,000` (when `managerApprovalsToOwner = false`), purchases `< Rs 50,000`, expenses `< Rs 25,000`, and late-fee waivers. Escalates `≥ Rs 25,000` damage/expense and `≥ Rs 50,000` purchase to Owner.
   - **Admin:** **Excluded** from damage approval (`0057`), purchase approval (`0069`), payment reversal, and deposit release (`0330`). Admin can configure `operationalDayStart` and `rentalIntelligenceEnabled` in `/settings`, and run (not restore) `/admin/backup`.
5. **Operational Exceptions:**
   - Handle `On Stop` overdue client overrides (audited), `Packed` cancellations, and `24–72h` overdue demand escalations (`R-25.4`).
6. **Staff Coordination & Escalation:**
   - Enforce individual logins + 4-digit PIN switching (`O-18`), triage daily floor blockers, and escalate P0/P1 issues or `≥ limit` approvals to Owner within SLA.

---

## Module 3: Coordinator (Booking Desk)

**Scope:** Client-facing bookings, quotations, availability, and desk coordination (money-sighted for booking/client balances; **no** purchase cost, ROI, P&L, or payout rates).

1. **New Bookings & Quotations (`/rentals?action=new`):**
   - Search for existing client first (zero duplicates).
   - Select Kathmandu operational dates (`06:00 NPT` day boundary).
   - Add equipment/bundles/crew, verify 13% VAT & subtotal, save **Quote** or click **Confirm Booking** (`Booked`).
2. **Equipment Availability:**
   - Check `/calendar` and product availability; respect **Held in Booqable** (`external_holds`) neutral chips — never force a double booking.
3. **Client Verification:**
   - Record and view client ID/Citizenship/PAN documents (`O-72`, `O-75`).
   - Update approved credit limit (`O-74`); **do not** attempt direct store-credit edits (`O-73`, Manager+ only).
4. **Booking Amendments (`rental.change`):**
   - Update items/quantities or project name on `Booked` orders. Cannot change `rental_day_start` after confirmation (`0288`) or remove an already-packed line (`gate.booking.packed_line_removed`).
5. **Preparation & Handover Coordination:**
   - Hand off `Booked` orders to Warehouse queue; record advance payments and security deposits (separate from rent — Law 5).
   - Cannot open floor Pack/Handover/Return/Reset write screens (`C9`).
6. **Return Scheduling & Outstanding Payment Communication:**
   - Monitor returns due today, send `0–24h` overdue check-in reminders, issue Draft invoices, and communicate outstanding balances.
   - Cannot void invoices, sign off `/finance/closing`, or reverse/release payments/deposits (`0330`).

---

## Module 4: Warehouse and Caretaker

**Scope:** Physical equipment preparation, custody, return inspection, and reset (**Law 6: strictly money-blind — zero `Rs`/`NPR`/`रु` on any screen**).

1. **Equipment Preparation (`/operations` ▸ Start Packing):**
   - Open `Booked` order → click **Start Packing** → type or scan serial/unit.
2. **Serial Number Verification & Packing:**
   - Verify exact serial numbers, pack accessories/consumables (`SYN-CON-TAPE` without seeing prices), capture pack photo if required, reach 100% → **Complete Packing** (`Packed`).
3. **Handover (`/rentals/:id/handover`):**
   - Verify Government ID checkbox and Booking Authorization. Check ID collateral status (`"on file"` only — **never** record or view client ID documents per `O-72`/`O-75`; recording a **collector's** ID is allowed).
   - If payment/deposit shows unpaid warning: **`R-06` soft gate (`DEC-UAT2-2`)** allows release only with a **named override reason** (audited with your identity & server time). Never bypass ID, signature, or availability hard gates.
   - Capture receiver drawn signature + witness → **Handover Equipment** (`On Rent`).
4. **Partial Returns (`/rentals/:id/return`):**
   - Tick returned units **Returned** and unreturned units **Not Returned** (split custody).
5. **Cleaning & Quality Control (`/rentals/:id/reset`):**
   - Click **Start** → clean/check sensor/battery/cables → **Done → QC** (`Available`).
   - If alone on shift, tick **"I am alone on shift"** and enter reason (`W43` / `0183`).
6. **Damage & Missing Equipment:**
   - Flag **Damaged** with **≥1 photo + ≥10-char description** (`L68` gate) + returning signature (or `"Client refused to sign"` + `≥10`-char reason, `T2-19`).
   - Draft purchase requests without cost estimates (`O-71`).
7. **Shared Device Rule:** Always switch user via **Name + 4-digit PIN** (`O-18`).

---

## Module 5: Technician

**Scope:** Equipment inspection, maintenance, repair readiness, and floor support (**Law 6: strictly money-blind**).

1. **Equipment Inspection & Return Support:**
   - Perform Pack, Handover, Return, and Cleaning/Reset (`D3` / `0180`); record meter hours at Return.
2. **Maintenance & Repair Tracking (`/inventory`):**
   - Log maintenance job notes, track planned downtime, and **clear maintenance** (`T2-06` / `0184`) once bench-tested.
   - Cannot edit unit serial numbers or rack/shelf/bin locations (`T2-17`, Warehouse only).
3. **Damage Reporting:**
   - Flag damaged items with photo + `≥10`-char technical note; draft replacement/parts purchase requests **without** entering cost (`O-71`).
4. **Equipment Readiness:**
   - Certify cleaned/repaired gear back to `Available` via QC so Desk can book it safely.

---

## Module 6: Accounts

**Scope:** Financial accuracy, invoicing, payments, tax, reconciliation, and daily closing (**excluded from `/admin/audit-log` per `R-1212.14`**).

1. **Payment Recording (`/finance/payments`):**
   - Record payments using exact method (`Bank Transfer`, `Cash`, `Fonepay`, `eSewa`, `Khalti`, `Card`, `Cheque`) + reference number.
   - Payments are immutable (`Law 4`): never edit/delete; escalate mistakes to **Owner** for reversal (`0330`) during trial.
2. **Invoice Verification & VAT/TDS (`/finance/invoices`):**
   - Verify 13% Nepal VAT, monotonic `INV-` numbers, branch header & VAT `623587106`, and crew payout TDS.
   - Void unpaid invoices (`≥10`-char reason); paid invoices require a credit note (`O-80`).
3. **Outstanding Balances & Deposit Reconciliation:**
   - Monitor `/finance` Who Owes; keep **security deposits segregated** from rental revenue (`Law 5`).
   - Escalate deposit releases to **Owner** (`0330`) during Dec 31 trial.
4. **Daily Closing & Booqable Reconciliation (`/finance/closing`):**
   - Sign off Daily Closing online (Coordinator cannot).
   - At **20:00 NPT**, compare Created, Picked Up, Returned, Money Received (NPR), and Deposits In/Out against Booqable (`TRIAL_2027-01-11.md`).
5. **Financial Exception Escalation:**
   - Report any 1-rupee variance, missing invoice, or duplicate payment immediately as a `FB-` defect.

---

## Module 7: Driver and Delivery Staff

**Scope:** Transport runs, physical delivery/collection, and own fuel expenses (**Law 6: strictly money-blind**; landing route `/operations` per `DEC-UAT2-9`).

1. **Assigned Deliveries (Mobile `390px`):**
   - Open your assigned trips only; check destination, receiver name/contact, and item list.
2. **Equipment Handover & Collection Confirmation (`T4-03`):**
   - Transition trip `In Transit → Delivered` with **proof-of-delivery photo + receiver signature**.
3. **Return Coordination & Delivery Exceptions:**
   - Report delays, wrong address, or client unavailability immediately to Coordinator/Warehouse. Never leave gear unattended without signature.
4. **Expenses (`E2`):**
   - Submit your own fuel/transport claim; you see your own submissions only.

---

## One-Page Counter Booking Guide (Printable)

1. **Search Client First:** `/clients` or inside `New Rental` — never create a duplicate client.
2. **Check Availability:** Verify dates (`06:00 NPT` day boundary) and confirm no **Held in Booqable** badge overlaps.
3. **Create Quote:** `/rentals?action=new` → Client → Dates → Items → Save Quote (`BK-` number minted).
4. **Confirm Booking:** Click **Confirm Booking** → status becomes **`Booked`** and reserves inventory.
5. **Take Advance & Deposit:** Click **Record Payment** (exact method + ref). Record Security Deposit **separately** (never reduces rent).
6. **Parallel Entry:** Enter the **exact same booking & payment in Booqable** (master & tax ledger until 2027-01-31).

---

## Payment & Deposit Quick Guide (Printable)

- **7 Approved Payment Methods:** `Bank Transfer` · `Cash` · `Fonepay` · `eSewa` · `Khalti` · `Card` · `Cheque`. Always enter reference # for non-cash.
- **Law 4 (Immutable Payments):** Wrong amount or wrong method? **Do not edit.** Escalate to **Owner** to reverse (`0330`), then record the corrected payment.
- **Law 5 (Deposits ≠ Rent):** Security deposits are liabilities. They do **not** reduce Outstanding Balance and are **not** included in Rental Total.
- **Deposit Release:** **Owner-only (`0330`)** during Dec 31 trial. After `DEC-UAT2-3` is verified, delegated limits apply (`Admin 50k / Manager 25k / Accounts 10k / Coordinator 5k`, no self-approval).
- **VAT:** Standard Nepal **13% VAT** applies to rental & cancellation service lines (`O-87`).

---

## Role-Based Permission Reference (Dec 31 Trial Baseline)

| Capability | Owner | Admin | Manager | Coord. | Accounts | Warehouse | Tech. | Driver | Client |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| See Money / Prices | ✅ | ✅ | ✅ | Booking/Client | ✅ | **✕** | **✕** | **✕** | Own only |
| Create / Edit Booking | ✅ | ✅ | ✅ | ✅ | **✕** | Walk-in/No Rs | **✕** | **✕** | Request only |
| Pack / Handover / Return / Reset | ✅ | ✅ | ✅ | **✕** | **✕** | ✅ | ✅ | Trip only | **✕** |
| Record Payment (`7` methods) | ✅ | *Pending `DEC-UAT2-1`* | *Pending `DEC-UAT2-1`* | ✅ | ✅ | **✕** | **✕** | **✕** | Online link |
| Reverse Payment / Release Deposit | ✅ | **✕** *(pending `DEC-UAT2-3`)* | **✕** *(pending `DEC-UAT2-3`)* | **✕** *(pending `DEC-UAT2-3`)* | **✕** *(pending `DEC-UAT2-3`)* | **✕** | **✕** | **✕** | **✕** |
| Approve Purchase | `≥50k` + all | **✕** | `<50k` | **✕** | **✕** | Draft (no Rs) | Draft (no Rs) | **✕** | **✕** |
| Approve Damage | `≥25k` + all | **✕** | `<25k` | **✕** | **✕** | Flag only | Flag only | **✕** | **✕** |
| Read / Record Client ID | ✅ | ✅ | ✅ | ✅ | Read only | **✕** *(Collector ID OK)* | **✕** *(Collector ID OK)* | **✕** | Own only |
| Daily Closing Sign-Off | ✅ | ✅ | ✅ | **✕** | ✅ | **✕** | **✕** | **✕** | **✕** |
| Audit Log View | 👁 | 👁 | 👁 | **✕** | **✕** | **✕** | **✕** | **✕** | **✕** |

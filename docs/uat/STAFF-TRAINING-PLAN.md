# STAFF-TRAINING-PLAN — SOP Review, Training Curriculum & Bilingual Quick Sheets

**Task:** `UAT-01` — Internal Trial Acceptance Preparation  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Target Training Window:** **2026-12-26 to 2026-12-30** *(ahead of Dec 31 internal launch)*; Phase 2 hardware session on **2027-01-10** (`R-1212.8`)  
**Training Environment:** Isolated Staging (`klhmsrunqrdxjudyhnkm`) with `TRAINING <first name>` synthetic clients only — **never live data, never shared logins**  
**Languages:** English & Nepali (नेपाली) — *UI buttons remain in English while Nepali activation is on HOLD; Nepali sheets quote exact English button labels.*

> [!IMPORTANT]
> **Dec 25 Owner Policy Update (`RULINGS-2026-12-25.md`, 12/12 Approved — Local RC25 Verified, Hosted Staging Pending):**
> - **Unpaid Handover (`DEC-UAT2-2`):** `R-06` soft gate confirmed — authorized floor staff may release with warning + named reason + audit (zero rupee figures shown; ID/signature/availability gates stay hard).
> - **Payment Reversal & Deposit Release (`DEC-UAT2-3`):** Delegated limits approved (`Admin 50k / Manager 25k / Accounts 10k / Coordinator 5k / Owner Unlimited`, **no self-approval even for Owner**). Implemented locally in RC25 (`0382`/`0384`/`0388`); **hosted environments retain Owner-only controls until staging migration acceptance & verification complete.**
> - **Password & Lockout (`DEC-UAT2-8`):** Min `8` chars, upper+lower+digit+symbol, **no 90-day expiry**, `5` failed attempts → `30`-min lockout *(hosted `auth-login-gate` deployment & GoTrue direct-password-grant closure pending)*.
> - **Landing Routes (`DEC-UAT2-9`):** Staff → `/today`, `Driver` → `/operations`, `Client` → `/rentals`.

---

## 1. Review of Existing Training Materials & SOPs

Every existing training/SOP document in the repository was audited against current rulings through **2026-12-24** and `src/lib/rbac.ts`:

| Existing Document | Current Status | Findings & Required Updates |
|---|---|---|
| `docs/plans/evidence/STAFF_TRAINING_PHASE1.md` | **Primary Active Base — Needs 4 Updates** | **Keep:** Counter-PC manual/tick workflow, staging-only rule, night-shift inclusion, EN/NE quick sheets, 20:00 NPT Booqable rule.<br>**Update needed:** (1) Still says *"Manager, Admin or Owner reverses a payment"* → **STALE** under `R-1220.5` / `0330` (now **Owner-only** until limits set); (2) Missing `deposit.release` **Owner-only** rule; (3) Missing `O-71`/`O-72`/`O-75` floor rules (no purchase cost estimate, no recording/reading client ID docs — collector ID stays OK); (4) Missing updated password rule (`RULINGS-2026-12-23`: min **8 chars**, upper/lower/digit/symbol). |
| `docs/plans/evidence/STAFF_TRAINING_AND_QUICK_SHEETS.md` | **Partially Superseded** | Explicitly superseded for Phase 1 by `STAFF_TRAINING_PHASE1.md`. Uses older stage name `Handover Complete` (now `On Rent`), assumes scanner/iPad in Phase 1, and still references `STAFF-01..04` dated `2083-08-02`. Do **not** print this sheet as-is for Dec 31. |
| `docs/verification/COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md` | **Needs Reconciliation** | Good 6-step dual-entry walkthrough & Law 6 check, **but** (1) states Warehouse cannot release unpaid bookings without Accounts/Manager clearance — conflicts with `PERMISSIONS.md` §6.1 soft gate (flagged in `ROLE-ACCEPTANCE-MATRIX.md` D-3); (2) references baseline `0269` (repo is now at `0331`); (3) lists Accounts for deposit refunds (now **Owner-only** under `0330`). |
| `docs/verification/WEEK_3_STAFF_AND_DEVICE_ACCEPTANCE_PLAN.md` | **Good Scenario Source — Needs Minor Refresh** | Excellent RC-01–RC-15 cases & §2.8 reference math; **but** (1) says *"Accountant/Manager"* handle deposit refunds/reversals (stale post `0330`); (2) dates from Dec 8–14 before `R-1213`, `R-1219`, `R-1220`, `R-1223`. |
| `docs/verification/FLOOR_BUG_LIST_2027-01.md` | **Current & Ready** | Clean EN/NE WhatsApp report format, P0/P1/P2 SLAs, privacy rules, daily triage loop. Align test IDs when used during UAT. |
| `docs/verification/TRIAL_2027-01-11.md` | **Current & Ready** | Aligned with `R-25.1/2/7` (14-day zero-variance streak, 20:00 NPT `T9_NIGHTLY_RECONCILE.sql`, Booqable master ledger). Note filename keeps `2027-01-11` for link stability. |
| `docs/USABILITY_TESTS.md` | **Current & Ready** | 8-point screen check & monthly 3-person usability protocol ready for **Device Day (2027-01-10)** and **2027-01-20**! |

---

## 2. Updated Pre-Training Setup Checklist (Owner / Trainer — 25 min)

- [ ] Confirm RC24 staging smoke check (`ROLE-ACCEPTANCE-MATRIX.md` or `STAGING_ROLE_SMOKE_SHEET_2026-12.md`) is **PASS** before inviting staff to train (never train on a broken screen).
- [ ] Provision **one personal named account per trainee** (including night shift & drivers) — **zero shared logins**. Password policy: ≥8 chars with upper, lower, digit, symbol (`RULINGS-2026-12-23-password-length.md` + `O-78`).
- [ ] Create one synthetic client per trainee: `TRAINING <First Name>` (`SYN-` prefix, zero real phones/PANs).
- [ ] Confirm 3+ synthetic products with free stock across the upcoming 7 days plus 1 synthetic Booqable external hold (`SYN-HOLD-9021`).
- [ ] Print the **updated EN/NE Quick Reference Cards (§4)** double-sided — English front, Nepali back — plus the **Daily Opening/Closing & Bug-Report Card (§5–§6)**.

---

## 3. Training Schedule & 3-Track Curriculum (Dec 26–30 Prep)

*(Adjust exact hours to avoid peak pickup/return rushes; recommended quiet window **11:00–13:00 NPT**.)*

| Track | Target Roles | Duration | Suggested Date | Format |
|---|---|---|---|---|
| **Track 1: Desk** | Coordinator, Manager, Admin, Owner | 45 min | **2026-12-27** *(makeup Dec 29)* | Counter PC, live staging hands-on |
| **Track 2: Floor & Logistics** | Warehouse, Technician, Driver *(incl. night shift)* | 60 min | **2026-12-28** *(night shift brief Dec 29)* | Counter PC + Phone/iPad touch preview |
| **Track 3: Accounts & Close** | Accounts, Manager, Admin, Owner | 40 min | **2026-12-29** | Counter PC, live staging hands-on |
| **Track 4: Dry-Run Huddle** | All Staff + Owner | 30 min | **2026-12-30** | End-to-end relay + 20:00 NPT reconcile rehearsal |
| **Phase 2: Hardware Day** | Floor + Desk + Driver (3-person Krug test) | 2 hrs | **2027-01-10** (`R-1212.8`) | iPhone 17 Pro, iPad Pro, Scanner, Label Printer |

### 3.1 Track 1 — Desk Practice Tasks (Coordinator, Manager, Admin, Owner)
1. **Quote → Confirm:** `Rentals → "New Rental"` → pick `TRAINING <name>` → dates in Kathmandu time (06:00 NPT rollover) → add 2 items → save Quote → **"Confirm Booking"** → verify status **`Booked`**.
2. **Double-Booking & Booqable Hold:** Try booking the same serial across overlapping dates and a unit held in Booqable (`SYN-HOLD-9021`) → read the refusal aloud; never force or bypass.
3. **Edit & Project Name:** Change item qty / project name on confirmed booking (`rental.change`). Try changing `rental_day_start` → verify expected refusal (`0288`).
4. **Payment (7 Methods):** Click **"Record Payment"**, tap the exact method button (`Bank Transfer`, `Cash`, `Fonepay`, `eSewa`, `Khalti`, `Card`, `Cheque`), enter reference for non-cash.
5. **Deposit vs Rent (`Law 5`):** Record a cash deposit or citizenship ID card (`D1`); confirm **Rental Total & Outstanding do NOT change**.
6. **Reason Discipline (`≥10 chars`):** Manager/Admin/Owner practice blocking/unblocking and deactivating/reactivating `TRAINING` client (`R-1213.1/2`); note 5-char reason is refused.
7. **Approvals (`0331` standard default):** Manager approves a `< Rs 25,000` damage finding and an extension clash (`≥10 char` reason); confirm `≥ Rs 25,000` escalates to Owner.
8. **Dual-Entry Rule:** Re-enter the same synthetic job in training notes matching Booqable fields (during Dec 31–Jan 31 real jobs go in **both** Booqable and OS).

### 3.2 Track 2 — Floor & Driver Practice Tasks (Warehouse, Technician, Driver)
*(Trainees verify zero `Rs` / `NPR` / `रु` prices appear on any floor screen — that is **intentional**, Law 6!)*
1. **Pack (`Warehouse` / `Technician`):** `"Start Packing"` → type serial/name (no scanner needed in Phase 1) → tick all items → mark 1 missing to see red blocker → resolve and complete Pack (`Booked → Packed`).
2. **Handover (`Warehouse` / `Technician`):** `"Handover"` → verify Government ID checkbox & Booking Authorization → verify ID card collateral status (`"on file"` only — **do not** enter client ID document as Warehouse, `O-72`; collector ID entry is allowed!) → capture drawn signature + witness → confirm stage **`On Rent`**.
3. **Partial Return & Damage (`Warehouse` / `Technician`):** `"Return & Inspect"` → return 1 unit OK, leave 1 `"Not Returned"` (see split custody), flag 1 unit `"Damaged"` with **≥1 photo + ≥10-char description**; test `"Client refused to sign"` with `≥10-char` reason (`T2-19`).
4. **Reset & Self-QC (`Warehouse` / `Technician`):** `"Cleaning & Reset"` → `"Start"` → `"Done → QC"`; practice `"I am alone on shift"` checkbox with reason (`W43` / `0183`).
5. **Consumables & Purchase Draft:** Add consumable line at floor without seeing price; draft a purchase request **without cost estimate** (`O-71`).
6. **Driver Run (`Driver`):** Open assigned trip on mobile → check destination & receiver contact → upload proof of delivery + signature → submit own fuel expense (`E2`).
7. **Shared-Device PIN Switch:** Practice switching user with Name + **4-digit PIN** (`O-18`) — never keep the previous person's session open!

### 3.3 Track 3 — Accounts & Manager Finance Tasks (Accounts, Manager, Admin, Owner)
1. **Issue Invoice & Verify VAT (`13%`):** Verify Foundation §2.8 math (`Rs 1,32,750 - 7% = 1,23,457 + 13% VAT = 1,39,506`), branch header & VAT `623587106`, monotonic `INV-` number.
2. **Payment Correction (`R-1220.5` / `0330`):** Record a wrong amount → verify **Accounts/Manager cannot reverse** → escalate to **Owner** → Owner reverses with reason → original row remains visible → Accounts records corrected row.
3. **Deposit Release (`R-1220.5` / `0330`):** Verify **Owner-only** release while approval limits are unconfigured; confirm net refund calculation after damage deduction.
4. **Invoice Void & Credit Note:** Void an unpaid invoice (`≥10 char` reason) and review credit note rule for paid invoices (`0117` / `O-80`).
5. **Expenses & No Self-Approval:** Submit an expense, confirm self-approval is blocked, have a second authorized person approve.
6. **Daily Closing & 20:00 NPT Reconcile:** Accounts/Manager sign off `/finance/closing` (Coordinator cannot sign!); verify rental receipts & deposits reported separately; rehearse Booqable comparison row.

---

## 4. Updated Bilingual Quick Reference Cards (Print Double-Sided)

### 4.1 Card A — Desk (English)
| Step | Do | Rule / Check |
|---|---|---|
| Search first | Find client before adding new | Zero duplicate clients |
| Create booking | `New Rental` → client → dates → items → `Confirm Booking` | Kathmandu `06:00 NPT` day boundary; status = **Booked** |
| Clash / Booqable hold | Read exact refusal message | Never force a double booking; pick another unit or escalate |
| Payments | `Record Payment` → exact method button (7) → ref # | Never edit/delete; corrections require **Owner reversal** (`0330`) |
| Deposit | Record separately (or ID collateral `D1`) | **Deposit ≠ Rent**; Outstanding does not drop (`Law 5`) |
| Deposit release | Request **Owner** release after Return (`0330`) | Owner-only until approval limits configured |
| Block / Deactivate | Enter reason `≥ 10 characters` | Audited (`R-1213.1/2`) |
| Parallel run | Enter **same job** in Booqable AND OS | Booqable stays master & tax ledger until **2027-01-31** |

### 4.1 Card A — डेस्क पाना (नेपाली)
| चरण | गर्ने काम | नियम / जाँच |
|---|---|---|
| पहिले खोज्ने | नयाँ ग्राहक थप्नुअघि नाम/फोन खोज्ने | दोहोरिएको ग्राहक बनाउनु हुँदैन |
| बुकिङ बनाउने | `"New Rental"` → ग्राहक → मिति → सामान → `"Confirm Booking"` | काठमाडौं `06:00 NPT` दिन सीमा; स्थिति **Booked** हुन्छ |
| मिति जुध्दा / Booqable होल्ड | रोकिएको सन्देश ध्यान दिएर पढ्ने | जबरजस्ती नगर्ने; अर्को सामान छान्ने वा म्यानेजरलाई भन्ने |
| भुक्तानी | `"Record Payment"` → सही तरिका बटन (७ मध्ये) → रेफरेन्स | भुक्तानी सच्याउन/मेटाउन मिल्दैन; **Owner** ले मात्र रिभर्स गर्छ |
| धरौटी (Deposit) | छुट्टै दर्ता गर्ने (वा परिचयपत्र धरौटी `D1`) | **धरौटी भाडा होइन**; बाँकी भाडा रकम घट्दैन (`Law 5`) |
| धरौटी फिर्ता | सामान फिर्ता पछि **Owner** बाट मात्र फिर्ता (`0330`) | सीमा नतोकिएसम्म Owner बाट मात्र |
| Block / Deactivate | कम्तीमा `१० अक्षर` को कारण लेख्ने | अडिटमा सुरक्षित रहन्छ (`R-1213.1/2`) |
| समानान्तर अवधि | **एउटै काम** Booqable र OS दुवैमा राख्ने | **2027-01-31** सम्म मुख्य कर खाता Booqable नै |

---

### 4.2 Card B — Floor & Logistics (English)
| Step | Do | Rule / Check |
|---|---|---|
| No money on screen | Expected! | Floor never sees prices, totals, deposits, or costs (`Law 6`) |
| Pack | `"Start Packing"` → type serial/name → tick every item | Progress 100%; blockers cleared; status = **Packed** |
| Handover | `"Handover"` → ID/Auth checks → receiver signature + witness | Do NOT upload client ID docs (`O-72`); collector ID OK; status = **On Rent** |
| Return | `"Return & Inspect"` → tick each unit returned / not returned | Damage needs **≥1 photo + ≥10-char note + signature/refusal** |
| Reset | `"Cleaning & Reset"` → `"Start"` → `"Done → QC"` | Alone on shift? Tick `"I am alone on shift"` + reason |
| Shared tablet | Switch via **Name + 4-digit PIN** | Your own name must appear on every audit entry |
| Purchase request | Draft item & qty only | Do NOT enter prices/costs (`O-71`) |
| Offline / refusal | Read message, do **NOT** fake complete | Tell Desk & finish job in Booqable if OS blocks |

### 4.2 Card B — फ्लोर पाना (नेपाली)
| चरण | गर्ने काम | नियम / जाँच |
|---|---|---|
| रकम देखिँदैन | यो सामान्य हो! | फ्लोरमा भाडा, धरौटी वा मूल्य देखिँदैन (`Law 6`) |
| प्याक | `"Start Packing"` → सिरियल/नाम टाइप → सबै टिक | प्रगति १००%; अवरोध छैन; स्थिति **Packed** |
| ह्यान्डओभर | `"Handover"` → ID/अधिकार जाँच → हस्ताक्षर + साक्षी | ग्राहकको ID कागजात अपलोड नगर्ने (`O-72`); कलेक्टर ID मिल्छ |
| फिर्ता | `"Return & Inspect"` → सामान फिर्ता / `"Not Returned"` | क्षति भए **कम्तीमा १ फोटो + १० अक्षर टिप्पणी + हस्ताक्षर/अस्वीकार** |
| रिसेट | `"Cleaning & Reset"` → `"Start"` → `"Done → QC"` | एक्लै ड्युटी भए `"I am alone on shift"` टिक + कारण |
| साझा ट्याब्लेट | **नाम + ४ अंकको PIN** बाट बदल्ने | हरेक काममा आफ्नै नाम अडिटमा बस्नुपर्छ |
| खरिद अनुरोध | सामान र संख्या मात्र लेख्ने | मूल्य वा लागत नलेख्ने (`O-71`) |
| अफलाइन / अवरोध | सन्देश पढ्ने, जबरजस्ती पूरा नभन्ने | डेस्कलाई खबर गर्ने र Booqable मा काम पूरा गर्ने |

---

### 4.3 Card C — Accounts & Owner Close (English)
- **Invoices:** Monotonic `INV-` sequence; 13% VAT; issued invoices immutable (void needs `≥10 char` reason; paid void needs credit note).
- **Payments:** Immutable (`Law 4`); wrong entry requires **Owner reversal** (`0330`), then re-entry.
- **Deposits:** Balance-sheet liability (`Law 5`); **Owner-only release** until approval limits configured (`0330`).
- **Expenses:** Submit & approve under `Rs 25,000` (provisional); **never approve your own claim**.
- **Daily Closing:** Signed online by `Accounts` / `Manager` / `Admin` / `Owner` (Coordinator excluded).
- **20:00 NPT Check:** Compare Created, Picked Up, Returned, Money (NPR), Deposits In/Out — OS vs Booqable. Record differences honestly!

### 4.3 Card C — लेखा पाना (नेपाली)
- **इनभ्वाइस:** क्रमिक `INV-` नम्बर; १३% भ्याट; जारी पछि बदल्न मिल्दैन (रद्द गर्न १०+ अक्षर कारण; भुक्तानी भएकोमा क्रेडिट नोट अनिवार्य)।
- **भुक्तानी:** सच्याउन/मेटाउन मिल्दैन (`Law 4`); गल्ती भए **Owner** ले रिभर्स गरेर फेरि सही राख्ने (`0330`)।
- **धरौटी:** दायित्व खातामा छुट्टै (`Law 5`); सीमा नतोकिएसम्म **Owner बाट मात्र फिर्ता** (`0330`)।
- **खर्च:** रु २५,००० भित्र स्वीकृति; **आफ्नै खर्च आफै स्वीकृत गर्न पाइँदैन**।
- **दैनिक क्लोजिङ:** `Accounts` / `Manager` / `Admin` / `Owner` ले अनलाइन साइन गर्ने (Coordinator होइन)।
- **२०:०० बजे मिलान:** बनेका बुकिङ, गएका/आएका सामान, रकम र धरौटी — OS र Booqable दाँज्ने।

---

## 5. Escalation & Bug-Reporting Quick Card (Post Beside Counter PC)

1. **Never work around an OS block** — finish urgent client jobs in **Booqable**.
2. Take a full-screen screenshot (ensure no sensitive phone/PAN/bank info is shared in group chat).
3. Send Babin the WhatsApp template from `UAT-MASTER-CHECKLIST.md` §10 (`OS problem / Booking / Role / Device / Action / Exact message / What happened / P0-P1-P2`).
4. **P0 trigger (stop OS for that job immediately + call Babin within 30 min):** wrong money, double-booking, data loss, **money visible to Warehouse/Technician/Driver**, app down.

---

## 6. Training Attendance & Sign-Off Log *(Synthetic Template — No Phones/Passwords)*

| Staff Code / First Name | Role | Track(s) | Device Used | Own Login? | Practice Booking Done? | Sign-Off Date (NPT) | Trainer Initials |
|---|---|---|---|:-:|:-:|---|---|
| `STAFF-01` *(example)* | Owner | T1 + T3 | Counter PC | ☐ | ☐ | — | — |
| `STAFF-02` | Admin | T1 + T3 | Counter PC | ☐ | ☐ | — | — |
| `STAFF-03` | Manager | T1 + T2 + T3 | PC + iPad | ☐ | ☐ | — | — |
| `STAFF-04` | Coordinator | T1 | Counter PC | ☐ | ☐ | — | — |
| `STAFF-05` | Warehouse (Day) | T2 | PC + Phone | ☐ | ☐ | — | — |
| `STAFF-06` | Warehouse (Night) | T2 | PC + Phone | ☐ | ☐ | — | — |
| `STAFF-07` | Technician | T2 | iPad + Phone | ☐ | ☐ | — | — |
| `STAFF-08` | Accounts | T3 | Counter PC | ☐ | ☐ | — | — |
| `STAFF-09` | Driver | T2 (Driver) | Phone | ☐ | ☐ | — | — |

**Training Ready Gate:** `0 / 9` signed off *(update during Dec 26–30 sessions after RC24 smoke test passes)*.

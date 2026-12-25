# AGENT-05 — Individual Staff Seat Checklists & Competency Assessment Form

**Project:** Babin Rentals OS · **Phase 1 — Training Preparation**  
**Prepared:** 2026-12-25 (Kathmandu, NPT)  
**Total Staff Seats:** **11** *(9 core role slots; `Coordinator` split into Morning `SEAT-04A`, Evening `SEAT-04B`, Night `SEAT-04C` per Owner ruling 2026-12-25)*  
**Rule:** Zero real staff credentials, passwords, or PII in GitHub. All sign-offs remain `0 / 11 PENDING` until live training on the certified RC24 SHA.

---

## 1. SOP Consistency Verification (HR, Warehouse, Security & Rental SOPs)

| SOP Domain | Verified Against | Alignment Confirmed |
|---|---|---|
| **HR & Provisioning** | `STAFF_PROVISIONING_AND_ROSTER_RUNBOOK.md`, `RULINGS-2026-12-23`, `DEC-UAT2-8` | Individual logins (no shared accounts), `≥8`-char password (4 classes, no expiry), 4-digit PIN (`O-18`), Law 3 deactivate-never-delete |
| **Warehouse & Floor** | `COUNTER_DUAL_ENTRY_TRIAL_RUNBOOK.md`, `PERMISSIONS.md` §6.1, `DEC-UAT2-2` | Law 6 zero money, `R-06` soft handover gate (warning + named reason + audit), `L68` damage photo + `≥10`-char note, `T2-19` refusal reason, `W43` alone-on-shift self-QC |
| **Security & Privacy** | `PERMISSIONS.md` P1–P10, `O-71`, `O-72`, `O-75`, `R-1212.14` | Floor cannot write/read client ID docs (collector ID OK), floor purchase drafts omit cost, Accounts excluded from `/admin/audit-log`, zero PII in WhatsApp bug reports |
| **Rental & Finance** | `PRODUCT_RULES.md`, `RULINGS-2026-12-25.md` (`DEC-UAT2-3/4`), `TRIAL_2027-01-11.md` | `06:00 NPT` operational day, 13% VAT, Law 4 immutable payments, Law 5 deposits ≠ rent, `0330` Owner-only reversal/deposit release until `DEC-UAT2-3` verified, Booqable master ledger |

---

## 2. Individual Training Checklists (All 11 Staff Seats)

### SEAT-01 — `TRAINING-OWNER-01` (`Owner`)
- [ ] **Login & Security:** Personal login (`≥8` chars, 4 classes), 4-digit PIN set, understands `aal2` status.
- [ ] **Permissions Mapped:** Full money/reports/audit view; `payment.reverse` & `deposit.release` (**Owner-only** under `0330` during trial); `purchase.approve ≥ Rs 50k` (+ sole-active-Owner purchase exception); `damage ≥ Rs 25k`; `set_setting` & `audit_settings` Owner-only; cannot self-approve own expense (`P7`).
- [ ] **Scenarios Assigned:** Ex 01–04, 08–12, 14, 18–25.
- [ ] **SOPs Verified:** `0330` fallback, `DB-READINESS-01` recovery authority, P0 stop-the-line declaration.

### SEAT-02 — `TRAINING-ADMIN-02` (`Admin`)
- [ ] **Login & Security:** Personal login + 4-digit PIN; cannot demote/deactivate last Owner (`0101`).
- [ ] **Permissions Mapped:** Booking/client management; `set_setting` limited to `operationalDayStart` & `rentalIntelligenceEnabled`; `/admin/backup` view/run (no restore); **excluded** from `damage`, `purchase.approve`, `payment.reverse`, `deposit.release`. *(Note: `canRecordPayment` `DEC-UAT2-1` fix pending Phase C.)*
- [ ] **Scenarios Assigned:** Ex 01–04, 11–12, 21–25.
- [ ] **SOPs Verified:** Staff provisioning escalation, Cloudflare/Supabase outage reporting.

### SEAT-03 — `TRAINING-MGR-03` (`Manager`)
- [ ] **Login & Security:** Personal login + 4-digit PIN.
- [ ] **Permissions Mapped:** Full floor + desk ops; approves `damage < Rs 25k`, `purchase < Rs 50k`, `expense < Rs 25k`, late-fee waivers, `gate.extend.clash`, `Packed` cancellations, client block/unblock (`≥10` char reason); **cannot** reverse payments or release deposits (`0330`). *(Note: `canRecordPayment` `DEC-UAT2-1` fix pending Phase C.)*
- [ ] **Scenarios Assigned:** Ex 01–07, 11–12, 14–17, 19–25.
- [ ] **SOPs Verified:** `24–72h` overdue demand escalation (`R-25.4`), P0/P1 triage.

### SEAT-04A — `TRAINING-COORD-04A` (`Coordinator` — Morning Shift)
- [ ] **Login & Security:** Personal login + 4-digit PIN; signs out/switches cleanly at shift handover.
- [ ] **Permissions Mapped:** Client search/create, ID doc read/write (`O-72`/`O-75`), `Quote → Booked`, `rental.change`, `Record Payment` (7 methods), `security_deposits` record, `credit.override` (`O-74`); **blocked** from Pack/Handover/Return/Reset write, invoice void, Daily Closing sign-off, store credit (`O-73`), and reversal/deposit release (`0330`).
- [ ] **Scenarios Assigned:** Ex 01–04, 08–12, 14, 20–23, 25.
- [ ] **SOPs Verified:** Morning `T9-02` Booqable hold check, `06:00 NPT` day boundary, dual-entry Booqable-first rule.

### SEAT-04B — `TRAINING-COORD-04B` (`Coordinator` — Evening Shift)
- [ ] **Login & Security:** Personal login + 4-digit PIN; verifies shift handover from Morning Coordinator.
- [ ] **Permissions Mapped:** Identical to `SEAT-04A` (`Coordinator` boundary).
- [ ] **Scenarios Assigned:** Ex 01–04, 08–12, 14, 20–23, 25.
- [ ] **SOPs Verified:** Return scheduling, `0–24h` overdue check-in, pre-20:00 NPT dual-entry parity check.

### SEAT-04C — `TRAINING-COORD-04C` (`Coordinator` — Night Shift)
- [ ] **Login & Security:** Personal login + 4-digit PIN; verifies shift handover from Evening Coordinator.
- [ ] **Permissions Mapped:** Identical to `SEAT-04A` (`Coordinator` boundary).
- [ ] **Scenarios Assigned:** Ex 01–04, 08–12, 14, 20–23, 25.
- [ ] **SOPs Verified:** Night-shift Booqable-first booking/return intake, `06:00 NPT` rollover accuracy, P0 escalation.

### SEAT-05 — `TRAINING-WH-DAY-05` (`Warehouse` — Day Shift)
- [ ] **Login & Security:** Personal login + 4-digit PIN on shared floor tablet/PC.
- [ ] **Permissions Mapped:** **Strictly money-blind (`Law 6`)**; Pack, Handover (`R-06` soft gate with named reason), Return (partial/damage), Reset/QC; rack/shelf/bin edits (`T2-17`); purchase draft **without cost** (`O-71`); **blocked** from client ID docs (`O-72`/`O-75`, collector ID OK) and `/finance`.
- [ ] **Scenarios Assigned:** Ex 05–07, 13, 15–17, 21–23, 25.
- [ ] **SOPs Verified:** `L68` damage photo + `≥10`-char note, `T2-19` refusal reason, immediate P0 stop if `Rs` appears.

### SEAT-06 — `TRAINING-WH-NIGHT-06` (`Warehouse` — Night Shift)
- [ ] **Login & Security:** Personal login + 4-digit PIN on shared floor tablet/PC.
- [ ] **Permissions Mapped:** Identical to `SEAT-05` (`Warehouse` money-blind boundary).
- [ ] **Scenarios Assigned:** Ex 05–07, 13, 15–17, 21–23, 25 + **Alone-on-shift self-QC (`W43`/`0183`)**.
- [ ] **SOPs Verified:** `"I am alone on shift"` checkbox + reason discipline, night handover readiness.

### SEAT-07 — `TRAINING-TECH-07` (`Technician`)
- [ ] **Login & Security:** Personal login + 4-digit PIN.
- [ ] **Permissions Mapped:** **Strictly money-blind (`Law 6`)**; Pack/Handover/Return/Reset (`0180`), meter hours, maintenance log & clear (`0184`), purchase draft without cost (`O-71`); **blocked** from serial/rack/bin edits (`T2-17`), client ID docs (`O-72`/`O-75`), and `/finance`.
- [ ] **Scenarios Assigned:** Ex 13, 15, 17, 21–23, 25 + maintenance clear & meter hours.
- [ ] **SOPs Verified:** Technical damage documentation, bench-test readiness before QC `Available`.

### SEAT-08 — `TRAINING-ACC-08` (`Accounts`)
- [ ] **Login & Security:** Personal login + 4-digit PIN.
- [ ] **Permissions Mapped:** Full finance/reports/VAT/TDS/expenses (`< Rs 25k`); `/finance/closing` sign-off; **blocked** from `payment.reverse` & `deposit.release` (`0330` Owner-only), `/admin/audit-log` (`R-1212.14`), and client ID write (`O-72`).
- [ ] **Scenarios Assigned:** Ex 08–10, 18–19, 21–25.
- [ ] **SOPs Verified:** §2.8 math, Law 4/5, `20:00 NPT` `T9_NIGHTLY_RECONCILE.sql` + `TRIAL_2027-01-11.md` streak rules.

### SEAT-09 — `TRAINING-DRV-09` (`Driver`)
- [ ] **Login & Security:** Personal login on mobile (`390px`), lands on `/operations` (`DEC-UAT2-9`).
- [ ] **Permissions Mapped:** **Strictly money-blind (`Law 6`)**; own assigned trips only (`In Transit → Delivered` with proof photo + signature, `T4-03`); own fuel expense (`E2`); **blocked** from other drivers' trips, `/clients`, `/inventory`, `/finance`.
- [ ] **Scenarios Assigned:** Delivery proof + signature, return coordination, own fuel claim, Ex 21–23, 25.
- [ ] **SOPs Verified:** Never leave gear without receiver signature; report delays/exceptions to Desk immediately.

---

## 3. Printable Staff Competency Assessment & Sign-Off Form

*(Complete one form per staff member after live training on the certified RC24 candidate in staging.)*

```text
========================================================================
       BABIN RENTALS OS — STAFF COMPETENCY ASSESSMENT & SIGN-OFF
========================================================================
Seat ID: ____________   Synthetic/Confirmed Name: _____________________
Assigned Role: ___________________   Shift (if applicable): ____________
Candidate SHA Tested: __________________   Date (NPT): ____-__-__

PART A: COMPETENCY CHECKLIST (Trainer Marks PASS / FAIL / N/A)
[ ] 1. Signed in with own personal account & 4-digit PIN (no shared login)
[ ] 2. Demonstrated core role workflow end-to-end without trainer prompt
[ ] 3. Correctly applied 06:00 NPT day / Law 4 / Law 5 / Law 6 rules
[ ] 4. Attempted & respected negative permission boundary (refused cleanly)
[ ] 5. Demonstrated P0/P1 bug report (zero PII) & Booqable-only fallback
[ ] 6. Completed assigned practical exercises without unresolved failures

PART B: RESULT & SIGN-OFFS
Overall Competency Result:   [ ] PASS (Ready for Dec 31 Trial)   [ ] NEEDS RETRAINING
Open Issues / Follow-Up: ______________________________________________

Trainer Name & Signature: ____________________   Date: ____-__-__
Staff Acknowledgment:     ____________________   Date: ____-__-__
========================================================================
```

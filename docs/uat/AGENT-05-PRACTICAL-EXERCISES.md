# AGENT-05 — 25 Practical Operational Exercises

**Project:** Babin Rentals OS  
**Environment:** Isolated Staging (`klhmsrunqrdxjudyhnkm`) with synthetic `SYN-*` / `TRAINING *` records only  
**Status:** **READY FOR EXECUTION** *(0 / 25 executed; awaiting certified RC24 candidate SHA and Dec 26–30 staff sessions)*  
**Rule:** Never fabricate PASS results. Record actual `PASS` or `FAIL` with screenshot/log evidence during live walkthroughs.

---

## Summary Ledger

| # | Exercise | Assigned Role(s) | Status |
|---|---|---|---|
| 01 | New client registration *(UI term: Client)* | Coordinator | `PENDING` |
| 02 | Equipment search and availability | Coordinator | `PENDING` |
| 03 | New booking and quotation | Coordinator | `PENDING` |
| 04 | Booking confirmation | Coordinator | `PENDING` |
| 05 | Equipment preparation | Warehouse | `PENDING` |
| 06 | Serial number assignment | Warehouse | `PENDING` |
| 07 | Packing and handover | Warehouse | `PENDING` |
| 08 | Payment recording | Accounts / Coordinator | `PENDING` |
| 09 | Partial payment | Accounts / Coordinator | `PENDING` |
| 10 | Security deposit collection | Coordinator / Accounts | `PENDING` |
| 11 | Booking extension | Coordinator + Manager | `PENDING` |
| 12 | Booking amendment | Coordinator | `PENDING` |
| 13 | Partial return | Warehouse / Technician | `PENDING` |
| 14 | Overdue equipment | Coordinator / Manager | `PENDING` |
| 15 | Damage reporting | Warehouse / Technician | `PENDING` |
| 16 | Missing accessories | Warehouse | `PENDING` |
| 17 | Cleaning and QC | Technician / Warehouse | `PENDING` |
| 18 | Financial settlement | Accounts + Owner | `PENDING` |
| 19 | Booking completion | Accounts / Manager | `PENDING` |
| 20 | Booking cancellation | Coordinator / Manager | `PENDING` |
| 21 | Unauthorized approval attempt | Accounts / Coordinator / Warehouse / Admin | `PENDING` |
| 22 | Internet outage | All Staff (Desk + Floor) | `PENDING` |
| 23 | Application failure | All Staff (Desk + Floor) | `PENDING` |
| 24 | Booqable and Babin OS reconciliation | Accounts + Owner | `PENDING` |
| 25 | Emergency fallback | Owner + All Staff | `PENDING` |

---

## Exercise 01 — New Client Registration
- **Assigned role:** Coordinator
- **Starting conditions:** Signed into staging as `Coordinator`; synthetic client `TRAINING <First Name>` does not yet exist.
- **Step-by-step instructions:**
  1. Open `/clients` and search for `TRAINING <First Name>` to confirm no duplicate exists.
  2. Click **New Client** (note: system uses "client", never "customer").
  3. Enter synthetic name, organization type, fictional phone (`+977-98000000XX`), and fictional email (`@babinrentals.test`).
  4. Save and reload `/clients`.
- **Expected result:** Client record saves cleanly, appears in search after reload, and no duplicate is created.
- **Common mistakes:** Skipping search first; entering real client phone/PAN/citizenship numbers.
- **Escalation procedure:** If save fails or duplicate check errors, screenshot and report to Trainer/Babin with role and exact message.
- **PASS/FAIL criteria:** PASS if client persists across reload with synthetic data only; FAIL if duplicate created, real PII entered, or save fails.
- **Evidence required:** Screenshot of saved client profile + confirmation of search hit.

## Exercise 02 — Equipment Search and Availability
- **Assigned role:** Coordinator
- **Starting conditions:** Signed in as `Coordinator`; `SYN-CAM-FX6` has `UAT-FX6-001` free and `UAT-FX6-003` held in `SYN-HOLD-9021`.
- **Step-by-step instructions:**
  1. Open `/calendar` and `/inventory`.
  2. Search `SYN-CAM-FX6` for `Day+2 06:00 NPT` to `Day+5 06:00 NPT`.
  3. Inspect the neutral **Held in Booqable #9021** badge.
  4. Attempt to select the held window vs an open window.
- **Expected result:** Availability accurately reflects free units vs `SYN-HOLD-9021` (neutral badge, not gold).
- **Common mistakes:** Ignoring `06:00 NPT` operational day boundary or trying to force-book a held unit.
- **Escalation procedure:** If Booqable hold is missing or wrong, notify Owner/Coordinator to refresh `T9-02` holds.
- **PASS/FAIL criteria:** PASS if held window is blocked/flagged and free unit is selectable; FAIL if double-booking is allowed.
- **Evidence required:** Screenshot of `/calendar` showing `Held in Booqable` badge.

## Exercise 03 — New Booking and Quotation
- **Assigned role:** Coordinator
- **Starting conditions:** Synthetic client `SYN-CL-01` active; `SYN-CAM-FX6` available for 2 operational days.
- **Step-by-step instructions:**
  1. Open `/rentals?action=new`.
  2. Select `SYN-CL-01`, set dates (`06:00 NPT` rollover), add `1x SYN-CAM-FX6`.
  3. Verify subtotal, 13% Nepal VAT, and lakh-grouped total (`Rs ...`).
  4. Click **Save Quote**.
- **Expected result:** Atomic booking created with monotonic `BK-` number, stage = `Quote`, zero inventory reservations yet.
- **Common mistakes:** Selecting wrong operational day (after `06:00 NPT` counts as next day); forgetting project name.
- **Escalation procedure:** If pricing differs from §2.8 math or fails to save, log `FB-` bug and stop OS entry for that quote.
- **PASS/FAIL criteria:** PASS if `BK-` quote saves with exact 13% VAT math and `Quote` stage; FAIL if math wrong or save fails.
- **Evidence required:** Quote `BK-` number and screenshot of quote totals.

## Exercise 04 — Booking Confirmation
- **Assigned role:** Coordinator
- **Starting conditions:** Saved `Quote` from Exercise 03.
- **Step-by-step instructions:**
  1. Open the `Quote` booking detail.
  2. Click **Confirm Booking**.
  3. Reload the page and check `/calendar`.
- **Expected result:** Stage reads back `Booked` from server (`R-40`); GiST reservation minted; Draft invoice created if enabled.
- **Common mistakes:** Assuming offline click confirmed the booking (custody transitions are online-only).
- **Escalation procedure:** If overlap error appears, verify no conflicting hold/booking exists; escalate to Manager if unresolved.
- **PASS/FAIL criteria:** PASS if stage persists as `Booked` and unit is reserved on calendar; FAIL if stage reverts or reservation missing.
- **Evidence required:** Screenshot of `Booked` stage + calendar reservation block.

## Exercise 05 — Equipment Preparation
- **Assigned role:** Warehouse
- **Starting conditions:** `Booked` order from Exercise 04; signed in as `Warehouse` on floor PC/tablet.
- **Step-by-step instructions:**
  1. Open `/operations` and locate the `Booked` order.
  2. Click **Start Packing** (`/rentals/:id/packing`).
  3. Perform Law 6 check (`Ctrl+F` for `Rs`, `NPR`, `रु` = 0).
- **Expected result:** Packing workspace opens with item list and quantities; zero monetary figures anywhere in DOM.
- **Common mistakes:** Staying logged in as Coordinator on a shared tablet instead of PIN-switching to `Warehouse`.
- **Escalation procedure:** **P0 STOP-THE-LINE** if any rupee figure appears on Warehouse screen; notify Babin within 30 minutes.
- **PASS/FAIL criteria:** PASS if packing screen loads and 0 money tokens exist; FAIL if any price/rupee leaks.
- **Evidence required:** Screenshot of `/packing` confirming 0 money figures.

## Exercise 06 — Serial Number Assignment
- **Assigned role:** Warehouse
- **Starting conditions:** Inside `/rentals/:id/packing` from Exercise 05.
- **Step-by-step instructions:**
  1. Type or scan `UAT-FX6-001` into the serial field.
  2. Attempt to assign an invalid/duplicate serial (`UAT-FX6-999` or already-assigned unit) to observe refusal.
  3. Assign valid `UAT-FX6-001` and tick accessories.
- **Expected result:** Valid serial binds to the line and marks `Ready`; invalid/conflicting serial is rejected inline.
- **Common mistakes:** Leaving trailing spaces or picking a unit in maintenance/another booking.
- **Escalation procedure:** If valid free unit is rejected, escalate to Manager/Technician to check stuck reservation or maintenance flag.
- **PASS/FAIL criteria:** PASS if valid serial assigns cleanly and invalid serial is refused; FAIL if conflict allowed.
- **Evidence required:** Screenshot of assigned serial `UAT-FX6-001` in `Ready` state.

## Exercise 07 — Packing and Handover
- **Assigned role:** Warehouse
- **Starting conditions:** All items in `Ready` state; client/receiver at counter.
- **Step-by-step instructions:**
  1. Reach 100% pack progress and click **Complete Packing** (`Booked → Packed`).
  2. Open **Handover** (`/rentals/:id/handover`).
  3. Verify Government ID & Authorization checkboxes (note: do **not** upload client ID doc as Warehouse, `O-72`; collector ID entry is OK).
  4. If unpaid warning appears (`R-06` soft gate), enter a named override reason (`≥10` chars).
  5. Capture drawn receiver signature + witness → click **Handover Equipment**.
- **Expected result:** Stage reads back `On Rent`; zero rupee figures shown; `R-06` override audited with Warehouse actor identity.
- **Common mistakes:** Trying to upload client citizenship doc as Warehouse; leaving reason blank on unpaid handover.
- **Escalation procedure:** If hard gate (ID/signature/availability) blocks legitimately, resolve with Coordinator/Manager; never fake completion.
- **PASS/FAIL criteria:** PASS if stage reaches `On Rent` with signature, witness, and zero money exposed; FAIL otherwise.
- **Evidence required:** Screenshot of `On Rent` stage and handover completion.

## Exercise 08 — Payment Recording
- **Assigned role:** Accounts (or Coordinator)
- **Starting conditions:** `Booked` or `On Rent` synthetic booking with issued/draft invoice.
- **Step-by-step instructions:**
  1. Open booking → click **Record Payment**.
  2. Select exact method button (e.g., `Fonepay`), enter full rental amount and reference `SYN-FP-101`.
  3. Save and verify `PAY-` receipt number.
- **Expected result:** Immutable `PAY-` row created (Law 4); Outstanding drops by exact payment amount.
- **Common mistakes:** Choosing `Cash` when client paid via `Fonepay`; omitting bank/wallet reference; trying to edit a saved payment.
- **Escalation procedure:** If wrong amount/method was saved, do **not** delete — escalate to **Owner** for reversal (`0330`).
- **PASS/FAIL criteria:** PASS if `PAY-` row records exact method/ref and Outstanding updates; FAIL if editable or math wrong.
- **Evidence required:** Screenshot of payment row with `PAY-` number and method.

## Exercise 09 — Partial Payment
- **Assigned role:** Accounts or Coordinator
- **Starting conditions:** Booking total `Rs 15,820` (example); current paid `Rs 0`.
- **Step-by-step instructions:**
  1. Click **Record Payment** → enter `5000` (50% / partial advance) via `Cash`.
  2. Save and reload booking detail.
  3. Verify Remaining Outstanding = `Total - 5,000`.
- **Expected result:** Partial payment recorded; booking remains open with exact remaining balance shown.
- **Common mistakes:** Recording partial payment as a security deposit or vice versa.
- **Escalation procedure:** Escalate to Accounts/Owner if outstanding calculation mismatches `Total - Paid`.
- **PASS/FAIL criteria:** PASS if `Paid` and `Outstanding` reflect exact partial payment; FAIL if balance wrong.
- **Evidence required:** Screenshot of booking financial summary showing partial paid & remaining due.

## Exercise 10 — Security Deposit Collection
- **Assigned role:** Coordinator or Accounts
- **Starting conditions:** Active synthetic booking with `Rs 10,000` deposit requirement.
- **Step-by-step instructions:**
  1. Record `Rs 10,000` cash security deposit (or ID collateral `D1`).
  2. Check Rental Total and Outstanding Balance before and after.
- **Expected result:** Deposit recorded in `security_deposits` liability; **Rental Total and Outstanding Balance do NOT change (`Law 5`)**.
- **Common mistakes:** Entering deposit as a rental advance payment.
- **Escalation procedure:** If deposit reduces Outstanding Balance, **P0 STOP-THE-LINE**; report to Babin immediately.
- **PASS/FAIL criteria:** PASS if deposit is segregated and Outstanding is unchanged; FAIL if mixed with rent.
- **Evidence required:** Screenshot showing deposit held separately from Rental Total & Outstanding.

## Exercise 11 — Booking Extension
- **Assigned role:** Coordinator + Manager
- **Starting conditions:** `On Rent` synthetic booking; test both a non-clashing extension and a clashing extension.
- **Step-by-step instructions:**
  1. Coordinator extends return date by 1 day when free → verify new total & reservation update.
  2. Attempt extension that clashes with another booking/hold → verify `gate.extend.clash` blocks Coordinator.
  3. Manager reviews clash and approves/rejects with `≥10`-char reason (`0241`).
- **Expected result:** Free extension updates cleanly; clashing extension requires Manager/Admin/Owner decision (`≥10`-char reason).
- **Common mistakes:** Extending without checking Booqable holds; entering `<10`-char reason.
- **Escalation procedure:** Escalate clashing extensions to Manager/Owner; never override without audit reason.
- **PASS/FAIL criteria:** PASS if non-clash extends and clash enforces M+ approval; FAIL if clash succeeds unapproved.
- **Evidence required:** Screenshot of extended dates and clash-gate prompt/audit.

## Exercise 12 — Booking Amendment
- **Assigned role:** Coordinator
- **Starting conditions:** `Booked` synthetic order (pre-pack) and a `Packed` synthetic order.
- **Step-by-step instructions:**
  1. On `Booked` order, add `2x SYN-QTY-CBL` and update project name via `rental.change` → save.
  2. Attempt changing `rental_day_start` → observe expected refusal (`0288`).
  3. On `Packed` order, attempt removing packed item `SYN-CAM-FX6` → observe `gate.booking.packed_line_removed`.
- **Expected result:** Pre-pack line/name edits succeed & resync Draft invoice; `rental_day_start` and packed-line removal are refused.
- **Common mistakes:** Trying to remove packed gear from desk without asking Warehouse to unpack first.
- **Escalation procedure:** Coordinate with Warehouse to unpack before desk amendment.
- **PASS/FAIL criteria:** PASS if valid edits persist and guarded edits refuse cleanly; FAIL if packed line silently disappears.
- **Evidence required:** Screenshot of amended `Booked` order + refusal message on `Packed` line.

## Exercise 13 — Partial Return
- **Assigned role:** Warehouse or Technician
- **Starting conditions:** `On Rent` order with 2+ items (e.g., `UAT-FX6-001` + `2x SYN-QTY-CBL`).
- **Step-by-step instructions:**
  1. Open `/rentals/:id/return`.
  2. Mark `UAT-FX6-001` **Returned** (OK) and mark `SYN-QTY-CBL` **Not Returned**.
  3. Complete partial return session.
- **Expected result:** Split custody recorded: `UAT-FX6-001` enters reset/return queue while unreturned cables remain `On Rent`.
- **Common mistakes:** Marking the whole booking returned when cables/batteries are still with client.
- **Escalation procedure:** Notify Coordinator immediately to follow up with client on unreturned items.
- **PASS/FAIL criteria:** PASS if returned unit releases and unreturned unit stays on rent; FAIL if all items close.
- **Evidence required:** Screenshot of split-custody return status.

## Exercise 14 — Overdue Equipment
- **Assigned role:** Coordinator + Manager
- **Starting conditions:** `On Rent` synthetic booking past scheduled return time (`+2h` and `+24h` test cases).
- **Step-by-step instructions:**
  1. Inspect overdue booking on `/today` and `/rentals`.
  2. Verify duration band shown to Floor (no rupees) and suggested late fee shown to Desk (not auto-charged).
  3. On `+24h` `On Stop` client, attempt new checkout → verify block unless Manager/Owner audited override.
- **Expected result:** Escalation tiers (`0–24h` Coord, `24–72h` Manager, `7d+` Owner) and `On Stop` guard work as designed.
- **Common mistakes:** Charging late fee without approval or waiving late fee without Manager/Owner approval.
- **Escalation procedure:** Escalate `24h+` overdue to Manager; `7d+` to Owner (`R-25.4`).
- **PASS/FAIL criteria:** PASS if `On Stop` blocks new checkout and Floor sees zero rupees; FAIL if fee leaks or block fails.
- **Evidence required:** Screenshot of overdue indicator & `On Stop` block.

## Exercise 15 — Damage Reporting
- **Assigned role:** Warehouse or Technician
- **Starting conditions:** `On Rent` synthetic unit returning with simulated damage.
- **Step-by-step instructions:**
  1. Open **Return & Inspect** → flag `UAT-FX6-001` as **Damaged**.
  2. Try submitting without photo or with `<10`-char note → verify `L68` gate blocks submission.
  3. Attach `≥1` synthetic photo, enter `≥10`-char description, capture signature (or `"Client refused to sign"` + `≥10`-char reason, `T2-19`).
- **Expected result:** Return completes to `Returned` with damage case opened; zero cost/rupee field shown to Floor.
- **Common mistakes:** Omitting photo, writing `"broken"` (`<10` chars), or skipping refusal reason.
- **Escalation procedure:** Notify Manager (`< Rs 25k`) or Owner (`≥ Rs 25k`) for damage charge assessment.
- **PASS/FAIL criteria:** PASS if gate enforces photo + 10-char note + signature/refusal and hides cost; FAIL if blank damage saves.
- **Evidence required:** Screenshot of submitted damage case with photo & no cost field.

## Exercise 16 — Missing Accessories
- **Assigned role:** Warehouse
- **Starting conditions:** `On Rent` bundle/kit returning missing 1 accessory/cable.
- **Step-by-step instructions:**
  1. Open **Return & Inspect**.
  2. Mark main body **Returned** and missing accessory **Not Returned** / **Missing** with `≥10`-char note.
  3. Complete return and alert Coordinator.
- **Expected result:** Missing accessory stays flagged/open; booking cannot close (`Close Rental` blocked) until resolved.
- **Common mistakes:** Ignoring missing small accessories (chargers, caps, SDI cables) at the counter.
- **Escalation procedure:** Coordinator contacts client; Manager/Owner assesses replacement charge if unrecovered.
- **PASS/FAIL criteria:** PASS if missing item blocks clean closure and alerts Desk; FAIL if booking closes with missing item.
- **Evidence required:** Screenshot of missing-item flag and blocked close gate.

## Exercise 17 — Cleaning and QC
- **Assigned role:** Technician or Warehouse
- **Starting conditions:** `Returned` unit in Cleaning & Reset queue (`/rentals/:id/reset`).
- **Step-by-step instructions:**
  1. Click **Start** on Cleaning & Reset.
  2. Complete physical checklist (optics, sensor, battery, cables).
  3. Click **Done → QC** (test both two-person QC and `"I am alone on shift"` self-QC with reason, `W43`/`0183`).
- **Expected result:** Unit returns to `Available`; booking stage remains `Returned` (never fakes `Closed`).
- **Common mistakes:** Marking `Available` without inspecting battery/card slots; ticking self-QC without a real reason.
- **Escalation procedure:** If defect found during cleaning, route unit to Maintenance (`Technician`) instead of `Available`.
- **PASS/FAIL criteria:** PASS if unit becomes `Available` and booking stays `Returned`; FAIL if booking auto-closes.
- **Evidence required:** Screenshot of unit `Available` in `/inventory` and booking still `Returned`.

## Exercise 18 — Financial Settlement
- **Assigned role:** Accounts + Owner
- **Starting conditions:** `Returned` booking with Draft invoice and `Rs 10,000` cash deposit held.
- **Step-by-step instructions:**
  1. Accounts issues final VAT invoice (`13%` VAT, monotonic `INV-` number).
  2. Accounts records remaining rental balance (`Outstanding = Rs 0`).
  3. Accounts attempts `deposit.release` → verify refusal (`0330`).
  4. **Owner** executes `deposit.release` (refunding net deposit after any approved damage deduction).
- **Expected result:** Invoice issued & immutable; rental settled; deposit released by Owner only (`0330`).
- **Common mistakes:** Accounts trying to release deposit directly; forgetting to settle approved damage before deposit refund.
- **Escalation procedure:** Escalate all deposit releases and payment reversals to Owner until `DEC-UAT2-3` is verified.
- **PASS/FAIL criteria:** PASS if Accounts settles invoice, Accounts release is blocked, and Owner release succeeds; FAIL otherwise.
- **Evidence required:** Screenshots of `INV-` invoice, `Rs 0` outstanding, Accounts block, and Owner deposit release.

## Exercise 19 — Booking Completion
- **Assigned role:** Accounts or Manager
- **Starting conditions:** `Returned` booking with all 4+ closing gates satisfied (invoice issued, `Outstanding = 0`, deposit settled, zero open damage/reservations).
- **Step-by-step instructions:**
  1. Open booking detail and inspect Closing Gates panel.
  2. Click **Close Rental**.
  3. Verify stage reads back `Closed` with timestamp.
- **Expected result:** Stage transitions `Returned → Closed` and audit timestamp is recorded.
- **Common mistakes:** Trying to close before deposit is released or while a damage case is still open.
- **Escalation procedure:** Resolve whichever red gate blocks closure (Accounts for invoice/balance, Owner for deposit, Manager/Owner for damage).
- **PASS/FAIL criteria:** PASS if all gates green and stage becomes `Closed`; FAIL if closes with open dues/cases.
- **Evidence required:** Screenshot of `Closed` booking stage.

## Exercise 20 — Booking Cancellation
- **Assigned role:** Coordinator (pre-pack) and Manager (post-pack)
- **Starting conditions:** One `Booked` order and one `Packed` order.
- **Step-by-step instructions:**
  1. Coordinator cancels `Booked` order with `≥10`-char reason → verify reservations release and record stays searchable (Law 3).
  2. Coordinator attempts cancelling `Packed` order → verify refusal.
  3. Manager cancels `Packed` order with `≥10`-char reason.
  4. Verify cancellation fee / advance handling per current baseline (note `O-87` Draft invoice billing is pending Phase C).
- **Expected result:** Pre-pack cancellation succeeds for Coordinator; `Packed` cancellation requires Manager+; record retained.
- **Common mistakes:** Entering `<10`-char reason; expecting deleted record (Law 3 preserves all cancelled bookings).
- **Escalation procedure:** Escalate `Packed` cancellations to Manager; escalate advance refunds to Owner (`0330`).
- **PASS/FAIL criteria:** PASS if role boundaries and reservation release work; FAIL if reservations remain stuck.
- **Evidence required:** Screenshot of `Cancelled` stage + freed unit on `/calendar`.

## Exercise 21 — Unauthorized Approval Attempt
- **Assigned role:** Accounts, Coordinator, Warehouse, Admin
- **Starting conditions:** Signed into each role on staging.
- **Step-by-step instructions:**
  1. `Accounts` attempts `payment.reverse`, `deposit.release`, and opening `/admin/audit-log`.
  2. `Coordinator` attempts approving damage, voiding invoice, and signing `/finance/closing`.
  3. `Warehouse` attempts opening `/finance` or drafting purchase request with cost (`O-71`).
  4. `Admin` attempts `purchase.approve`, `case.resolve`, or demoting last `Owner` (`0101`).
  5. `Owner` attempts approving own expense submission (`P7`).
- **Expected result:** **Every single unauthorized attempt is refused** in both UI and DB/API (`P2`, `P3`, `P7`).
- **Common mistakes:** Testing only UI button hiding without checking direct URL/API refusal.
- **Escalation procedure:** **P0 STOP-THE-LINE** if any unauthorized approval or self-approval succeeds.
- **PASS/FAIL criteria:** PASS if 100% of unauthorized attempts are blocked; FAIL if any succeeds.
- **Evidence required:** Screenshots/network logs of refusals for all 5 sub-checks.

## Exercise 22 — Internet Outage
- **Assigned role:** All Staff (Desk + Floor)
- **Starting conditions:** Active counter session; simulate network disconnect (airplane mode / Wi-Fi off) during a booking or handover.
- **Step-by-step instructions:**
  1. Disconnect device from internet.
  2. Attempt a custody transition (`Confirm Booking` or `Handover Equipment`) → observe fail-closed error (`R-40`: custody RPCs never queue offline).
  3. Switch to offline fallback procedure (verify Booqable / paper log if Booqable also unreachable).
  4. Reconnect internet and verify no duplicate/ghost custody transition occurred.
- **Expected result:** Custody transitions refuse cleanly offline; staff do not fake completion and follow fallback protocol.
- **Common mistakes:** Refreshing repeatedly or clicking Confirm multiple times assuming it queued.
- **Escalation procedure:** Immediately notify Desk/Manager; continue in Booqable (or paper docket if total internet loss) and reconcile once online.
- **PASS/FAIL criteria:** PASS if fail-closed message appears and zero duplicate records occur on reconnect; FAIL if partial/corrupt state saved.
- **Evidence required:** Screenshot of offline fail-closed message + clean post-reconnect state.

## Exercise 23 — Application Failure
- **Assigned role:** All Staff (Desk + Floor)
- **Starting conditions:** Simulated app crash, blank screen, or unresponsive button on a staging workflow.
- **Step-by-step instructions:**
  1. Stop clicking repeatedly; take a full-screen screenshot (masking any sensitive data).
  2. Complete the urgent client transaction in **Booqable** (authoritative system).
  3. Send the exact WhatsApp bug report (`FB-` format: Booking, Role, Device, Action, Exact Message, What Happened — zero PII/phones/passwords).
- **Expected result:** Client is served with zero delay in Booqable; clean PII-free bug report sent to Babin.
- **Common mistakes:** Trying workarounds in Babin OS or pasting client phone/ID numbers into WhatsApp group chat.
- **Escalation procedure:** P0 issues (wrong money/stock, floor sees money, app down) → call Babin **within 30 minutes**.
- **PASS/FAIL criteria:** PASS if Booqable job completes cleanly and bug report follows `FLOOR_BUG_LIST_2027-01.md` template without PII; FAIL if PII leaked or job dropped.
- **Evidence required:** Drafted PII-free bug report message + screenshot.

## Exercise 24 — Booqable and Babin OS Reconciliation
- **Assigned role:** Accounts + Owner
- **Starting conditions:** End of synthetic training day (`20:00 NPT` drill) with at least 3 synthetic bookings, 2 payments, 1 deposit, and 1 cancellation.
- **Step-by-step instructions:**
  1. Run `T9_NIGHTLY_RECONCILE.sql` (or staging reconciliation query) for the test date (`06:00–06:00 NPT` bookings; calendar-day money).
  2. Compare Created, Picked Up, Returned, Money Received (NPR), and Deposits In/Out as `Booqable / OS`.
  3. Match booking references before comparing totals.
  4. Log any variance in `TRIAL_2027-01-11.md` format and open `FB-` row if caused by a defect.
- **Expected result:** Every booking and rupee matches, or every difference is explained with evidence and `FB-` link.
- **Common mistakes:** Comparing totals without matching booking references (hiding missing + duplicate errors); mixing deposits into rental revenue.
- **Escalation procedure:** Any unexplained 1-rupee or inventory difference resets the 14-day streak to 0 and requires same-day `FB-` triage.
- **PASS/FAIL criteria:** PASS if reconciliation sheet is complete, deposits segregated, and variances logged honestly; FAIL if numbers forced to match.
- **Evidence required:** Completed synthetic daily reconciliation row.

## Exercise 25 — Emergency Fallback
- **Assigned role:** Owner + All Staff
- **Starting conditions:** Simulated P0 trigger (e.g., Floor sees rupee figure, or double-booking detected).
- **Step-by-step instructions:**
  1. Staff member triggers **Stop-the-Line** immediately and notifies Babin within 30 minutes.
  2. Owner declares **Booqable-Only Fallback** for the affected workflow (or whole app).
  3. Staff pause OS entry for affected scope and operate exclusively in Booqable.
  4. Owner logs incident (`CUTOVER_INCIDENT_LOG.md` / `FB-` P0) and verifies `DB-READINESS-01` backups are untouched.
- **Expected result:** Zero client disruption; zero further OS corruption; clean transition back to Booqable-only until P0 is fixed and re-verified on staging.
- **Common mistakes:** Continuing to enter jobs in Babin OS after a P0 is spotted; running ad-hoc DB fixes on live.
- **Escalation procedure:** Owner + Dev/Agent triage; **no production cutover** until resolved and re-verified.
- **PASS/FAIL criteria:** PASS if staff execute Booqable-only switch cleanly within 15 minutes and log P0; FAIL if OS writes continue during P0.
- **Evidence required:** Completed emergency fallback drill log signed by Owner/Trainer.

---

## Phase 2 — 12 Core Operational Walkthrough Scripts (Synthetic Dataset)

All 12 required operational walkthroughs use synthetic records (`SYN-CL-01..06`, `SYN-CAM-FX6` / `UAT-FX6-001..003`, `SYN-HOLD-9021`) in staging (`klhmsrunqrdxjudyhnkm`):

| # | Operational Walkthrough | Covered Exercises | Key Synthetic Script & Verification Focus |
|---|---|---|---|
| **W-01** | New booking and equipment availability | Ex 01, 02, 03, 04 | Search `SYN-CL-01` → check `SYN-HOLD-9021` on `/calendar` → create 2-day `SYN-CAM-FX6` quote (`06:00 NPT` boundary, 13% VAT) → **Confirm Booking** (`Booked`). |
| **W-02** | Duplicate equipment and serial allocation | Ex 02, 06 | Attempt booking `UAT-FX6-003` during `SYN-HOLD-9021` window (refused) → assign `UAT-FX6-001` at Pack → test duplicate/invalid `UAT-FX6-999` refusal. |
| **W-03** | Preparation, packing and handover | Ex 05, 07 | Warehouse PIN switch → **Start Packing** (`0` money tokens in DOM) → **Complete Packing** (`Packed`) → **Handover** with `R-06` soft gate reason (`≥10` chars) + drawn signature + witness (`On Rent`). |
| **W-04** | Full and partial returns | Ex 13, 16 | **Return & Inspect** on 2-line order: mark `UAT-FX6-001` **Returned** and `SYN-QTY-CBL` **Not Returned** → verify split custody & blocked closure until resolved. |
| **W-05** | Cleaning, QC and equipment reset | Ex 17 | **Cleaning & Reset** → **Start** → complete physical checks → **Done → QC** (`Available`); confirm booking stays `Returned` (never auto-closes). |
| **W-06** | Overdue rentals, damage and missing equipment | Ex 14, 15, 16 | Verify `+24h` `On Stop` client block; flag `UAT-FX6-001` **Damaged** with `≥1` photo + `≥10`-char note + signature (or `"Client refused to sign"` + `≥10`-char reason); confirm zero cost field shown to Floor. |
| **W-07** | Payments, deposits, refunds and outstanding balances | Ex 08, 09, 10, 18 | Record partial `Fonepay` payment (`SYN-FP-101`), record `Rs 10,000` deposit (`Law 5`: Outstanding unchanged), verify Accounts blocked on `deposit.release` (`0330`), Owner executes release. |
| **W-08** | Approval limits and unauthorized actions | Ex 11, 20, 21 | Manager approves `<25k` damage & `<50k` purchase; Owner approves `≥50k` purchase; verify Accounts/Coord/Warehouse/Admin refusals and Owner self-expense refusal (`P7`). |
| **W-09** | Alone-on-shift exceptions | Ex 17 (`W43`/`0183`) | Night-shift `Warehouse` (`SEAT-06`) opens **Cleaning & Reset** when no second staff member is present → ticks **"I am alone on shift"** → enters mandatory `≥10`-char operational reason → completes QC (`Available`) with self-QC audit stamp. |
| **W-10** | Internet outage and manual fallback | Ex 22, 23, 25 | Disconnect Wi-Fi → attempt **Handover Equipment** → verify fail-closed message (`R-40`, no offline custody queue) → record numbered paper docket / Booqable fallback → reconnect & verify zero duplicate transitions. |
| **W-11** | Daily Booqable reconciliation | Ex 24 | Run `T9_NIGHTLY_RECONCILE.sql` after `20:00 NPT` → match booking references first → enter `Booqable / OS` counts & NPR totals (deposits segregated) → log any mismatch as `FB-` defect. |
| **W-12** | End-of-day financial settlement | Ex 18, 19 | Issue `13%` VAT invoice (`INV-`), settle remaining balance (`Outstanding = Rs 0`), Owner releases deposit (`0330`), verify all closing gates green → **Close Rental** (`Closed`) + `/finance/closing` sign-off. |


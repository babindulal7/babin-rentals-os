# AGENT-05 — Daily Operations & Floor Checklists (Printable)

**Project:** Babin Rentals OS · **Trial:** 2026-12-31 Parallel Run  
**Rule:** Print compactly for Counter PC & Warehouse desk. Never write passwords, tokens, or real client PII on checklists.

---

## 1. Daily Opening Checklist (Desk + Floor — 06:00–08:00 NPT)

- [ ] **Personal Login:** Sign in with your own individual account (`≥8` chars). Never use another staff member's session.
- [ ] **Shared Tablet/PC PIN:** Confirm 4-digit PIN switching (`O-18`) is active on shared counter/floor devices.
- [ ] **System Reachability:** Confirm **Booqable** (master) and **Babin Rentals OS** load cleanly with no maintenance banner.
- [ ] **Previous-Day Reconcile:** Confirm yesterday's `20:00 NPT` reconciliation status in `TRIAL_2027-01-11.md` (`Reconciled` or `Open` with active `FB-` tickets).
- [ ] **Booqable Holds Sync (`T9-02`):** Confirm open & upcoming Booqable rentals are reflected as `Held in Booqable` in Babin OS before taking new bookings.
- [ ] **Today's Queue (`/today`):** Review today's pickups, scheduled returns, overdue rentals (`0–24h`, `24–72h`, `7d+`), and `On Stop` clients.
- [ ] **P0 Check:** Confirm zero open P0 defects before starting daily dual entry.

---

## 2. Warehouse Preparation Checklist (Per `Booked` Order)

- [ ] **PIN Check:** Confirm your own `Warehouse` or `Technician` name is active on the floor device.
- [ ] **Law 6 Check:** Confirm **zero** rupee amounts (`Rs`, `NPR`, `रु`) appear on `/operations` or `/packing`. (If any appear → **P0 STOP-THE-LINE**!)
- [ ] **Open Packing:** `/operations` → **Start Packing** on the `Booked` order.
- [ ] **Serial Assignment:** Type or scan exact serial number for each serialized item; verify unit is not in maintenance or held.
- [ ] **Accessories & Consumables:** Verify batteries, chargers, cards, cables, and cases; add consumables if needed (no prices shown).
- [ ] **Pack Photo:** Attach pack photo if required by workflow.
- [ ] **Complete Packing:** Reach 100% progress → click **Complete Packing** (stage = **`Packed`**).

---

## 3. Handover & Return / QC Checklist

### A. Handover (`Packed → On Rent`)
- [ ] **ID & Authorization:** Check Government ID checkbox and Booking Authorization.
- [ ] **ID Collateral Rule (`O-72` / `O-75`):** Verify `"on file"` status only — **do NOT upload or read client ID documents as Warehouse/Technician**. (Recording a **collector's** ID is permitted.)
- [ ] **Payment / Deposit Gate (`R-06`):** If unpaid warning shows, proceed **only** with a named override reason (`≥10` chars); never bypass ID, signature, or availability hard gates.
- [ ] **Signatures:** Capture drawn receiver signature + witness → **Handover Equipment** (`On Rent`).

### B. Return & QC (`On Rent → Returned → Available`)
- [ ] **Return Scan (`/rentals/:id/return`):** Tick each unit **Returned** or **Not Returned** (partial return split custody).
- [ ] **Overdue Band:** Note duration band (`Grace`, `Half Day`, `Full Day`) — Floor never sees rupee fines.
- [ ] **Damage Gate (`L68` / `T2-19`):** Any damaged item requires **≥1 photo + ≥10-char description + returning signature** (or `"Client refused to sign"` + `≥10`-char reason).
- [ ] **Complete Return:** Click **Complete Return** (`Returned`).
- [ ] **Cleaning & Reset (`/rentals/:id/reset`):** Click **Start** → clean optics/sensor, charge batteries, coil cables → **Done → QC** (`Available`).
- [ ] **Alone on Shift (`W43`):** Tick `"I am alone on shift"` + enter reason if self-QC is required.

---

## 4. Daily Closing Checklist (Accounts / Manager / Owner — 20:00 NPT)

- [ ] **All Handovers & Returns Logged:** Confirm every physical pickup/return of the operational day (`06:00–06:00 NPT`) is updated in **both** Booqable and Babin OS.
- [ ] **Payments & Deposits Segregated (`Law 4` / `Law 5`):** Verify all 7 payment methods match bank/wallet/cash slips and deposits are never counted as rental revenue.
- [ ] **Daily Closing Sign-Off:** Accounts / Manager / Admin / Owner signs off `/finance/closing` online (`Coordinator` excluded).
- [ ] **20:00 NPT Reconciliation:** Run `T9_NIGHTLY_RECONCILE.sql` and compare `Booqable / OS` counts (Created, Picked Up, Returned, Money Received NPR, Deposits In/Out).
- [ ] **Match References First:** Match booking references before comparing totals so missing + duplicate errors cannot cancel out.
- [ ] **Log Discrepancies & Bugs:** Record every variance in `TRIAL_2027-01-11.md` and open a `FB-` row in `FLOOR_BUG_LIST_2027-01.md` (zero PII/phones/passwords).
- [ ] **Streak Check (`R-25.7`):** Mark Streak = `+1` **only** if money matches to the rupee and booking/inventory variance = `0`; otherwise reset Streak to `0`.
- [ ] **Sign-Out:** Log out of all counter/shared sessions.

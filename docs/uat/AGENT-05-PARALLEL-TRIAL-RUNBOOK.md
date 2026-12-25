# AGENT-05 — December 31 Parallel Trial Runbook

**Project:** Babin Rentals OS  
**Trial Start:** Thursday, 31 December 2026 (Kathmandu, NPT)  
**Authoritative Master & Tax Ledger:** **Booqable** (`R-25.2`, `RULINGS-2026-12-25.md`)  
**Production Cutover Target:** 31 January 2027 (Day X, **HOLD** until 14-day zero-variance streak + Owner Go/No-Go on 29 Jan)

> [!IMPORTANT]
> **Golden Rule of the Parallel Trial:**
> 1. **Booqable is the source of truth** for all client commitments, official tax invoices, and financial records until Day X.
> 2. **Never enter a transaction twice in the same authoritative system.** Enter each real job once in **Booqable** and once in **Babin OS**.
> 3. **Never work around an OS bug** — complete the client's job in Booqable immediately and log the OS defect (`FB-`).

---

## 1. Pre-Trial Entry Gate (Must Pass Before Dec 31 Opening)

- [ ] Certified **RC24** SHA deployed to authorized environment with `18/18` gates green.
- [ ] Staging/trial DB migration sequence reconciled (`DEC-UAT2-10` 13 prerequisites) and PostgREST schema reloaded.
- [ ] Open Booqable holds imported/verified (`T9-02`) and opening balances reconciled (`T9-01`).
- [ ] All 9 staff have individual named accounts (`≥8`-char password, 4-digit PIN) and `9/9` genuine sign-offs (`AGENT-05-STAFF-ACCEPTANCE-MATRIX.md`).
- [ ] `DB-READINESS-01` backups & 6-hour scheduled backup active and untouched.

---

## 2. Opening Procedure (06:00–08:00 NPT)

1. **Confirm System Access:**
   - Every staff member logs into their own account on Counter PC, iPad, or mobile.
   - Verify 4-digit PIN switch works on shared devices.
2. **Verify Staff Permissions:**
   - Confirm Floor roles (`Warehouse`, `Technician`, `Driver`) see **zero** rupee figures (`Law 6`).
   - Confirm `0330` Owner-only guard is active for payment reversals & deposit releases (until `DEC-UAT2-3` is verified).
3. **Check Booqable Availability:**
   - Confirm Booqable web admin loads, active orders are visible, and daily counter printer/receipts work.
4. **Check Babin OS Availability:**
   - Confirm Babin OS `/today`, `/rentals`, `/operations`, `/finance` load without errors or maintenance banner.
5. **Confirm Previous-Day Reconciliation:**
   - Check `TRIAL_2027-01-11.md`: review yesterday's `Booqable / OS` result, open `FB-` tickets, and current streak count.
6. **Review Active and Overdue Bookings:**
   - Review today's pickups, returns, overdue list (`0–24h` Coord, `24–72h` Manager, `7d+` Owner), `On Stop` clients, and `Held in Booqable` calendar blocks.

---

## 3. During Operations (Continuous Dual Entry)

1. **Record Authoritative Transaction in Booqable First:**
   - Create the booking, take payment/deposit, or issue official tax invoice in **Booqable**.
2. **Enter Matching Transaction into Babin OS:**
   - Using your own named account, enter the exact same client, operational dates (`06:00 NPT` boundary), items/serials, payment method (7 options), and segregated deposit (Law 5) into **Babin OS**.
   - **Never** enter the same transaction twice inside Booqable or twice inside Babin OS.
3. **Compare Equipment Availability:**
   - Confirm free stock and `Held in Booqable` blocks match between both systems before promising gear to any client.
4. **Compare Booking Amounts:**
   - Compare subtotal, discount, 13% VAT, and Rental Total to the rupee.
5. **Compare Payments and Deposits:**
   - Verify payment method, reference #, and amount match; verify security deposits remain separated from rental revenue (`Law 5`).
6. **Record Discrepancies Immediately:**
   - Note any mismatch (availability, rupee total, stage gate, missing item) immediately in the daily discrepancy log.
7. **Escalate Critical Defects:**
   - **P0** (wrong money, double booking, data loss, Floor sees money, app down): **Stop OS entry for that workflow**, call Babin **within 30 minutes**, continue in Booqable.
   - **P1** (role blocked on normal task): document workaround, report via WhatsApp `FB-` template (zero PII), fix within 2 days.

---

## 4. Closing Procedure (20:00 NPT Daily)

1. **Compare All Daily Bookings:**
   - Run `T9_NIGHTLY_RECONCILE.sql` after `20:00 NPT` for the operational day (`06:00–06:00 NPT`).
   - Match booking references first (so a missing order and a duplicate order cannot cancel each other out), then compare `Created`, `Picked Up`, `Returned`, and `Cancelled` counts (`Booqable / OS`).
2. **Reconcile Payments and Deposits:**
   - Compare calendar-day `Money Received (NPR)` and `Deposits In / Out (NPR)` separately (`Booqable / OS`).
   - Sign off `/finance/closing` online (`Accounts` / `Manager` / `Admin` / `Owner`).
3. **Verify Outstanding Balances:**
   - Confirm `Who Owes` / outstanding receivables match Booqable to the rupee.
4. **Review Inventory Status:**
   - Confirm `On Rent`, `In Cleaning/Reset`, `In Maintenance`, and `Available` counts match physical warehouse shelves.
5. **Record Unresolved Discrepancies:**
   - Enter daily totals in `TRIAL_2027-01-11.md` and open a `FB-` defect in `FLOOR_BUG_LIST_2027-01.md` for every defect-driven difference.
   - Any rupee or inventory mismatch resets the 14-day streak (`R-25.7`) to `0`.
6. **Complete Daily Acceptance Report:**
   - Reviewer marks the day **`Reconciled`** (all differences explained with evidence) or **`Open`** (unresolved/missing evidence) and shares the summary with Babin.

---

## 5. December 31 Trial Schedule, Staff Assignments & Escalation Contacts

### 5.1 Trial Day Schedule (2026-12-31, NPT)

| Time (NPT) | Window | Activity | Responsible Seat(s) |
|---|---|---|---|
| **06:00–08:00** | Opening | System checks, `T9-02` Booqable holds check, active/overdue review | `SEAT-04A` (Coord Morning), `SEAT-05` (WH Day), `SEAT-03` (Manager) |
| **08:00–14:00** | Morning Shift | Dual entry (Booqable first → Babin OS), Pack/Handover, deliveries | `SEAT-04A`, `SEAT-05`, `SEAT-07` (Tech), `SEAT-09` (Driver), `SEAT-08` (Accounts) |
| **14:00–20:00** | Evening Shift | PIN handover, dual entry, return inspections, cleaning & QC | `SEAT-04B` (Coord Evening), `SEAT-05`/`SEAT-06`, `SEAT-07`, `SEAT-08` |
| **20:00–20:30** | Daily Close | `/finance/closing` sign-off, `T9_NIGHTLY_RECONCILE.sql`, `FB-` triage | `SEAT-08` (Accounts), `SEAT-03` (Manager), `SEAT-01` (Owner) |
| **20:00–06:00** | Night Shift | Night bookings/returns (Booqable first → OS), alone-on-shift QC if needed | `SEAT-04C` (Coord Night), `SEAT-06` (WH Night) |

### 5.2 Escalation Contacts Matrix *(Role-Based — Zero Personal Phones/Credentials in GitHub)*

| Severity / Issue Type | First Contact | Escalation Target | Response SLA | Channel |
|---|---|---|---|---|
| **P0** (Law 6 money leak, double-booking, wrong math, data loss, app down) | Duty Manager (`SEAT-03`) | **Owner (`SEAT-01` — Babin Dulal)** | **< 30 min** | Direct call + PII-free WhatsApp `FB-` template |
| **P1** (Role blocked on normal workflow, reconcile variance) | Duty Coordinator / Accounts | **Owner (`SEAT-01`) + Dev Triage** | **< 2 hours** | WhatsApp `FB-` template + `FLOOR_BUG_LIST_2027-01.md` |
| **P2** (Non-blocking UI/label defect) | Duty Manager (`SEAT-03`) | **January Backlog (`FB-`)** | **< 24 hours** | `FLOOR_BUG_LIST_2027-01.md` |
| **Auth / Account Lockout** | Admin (`SEAT-02`) | **Owner (`SEAT-01`)** | **< 1 hour** | In-person / Official staff channel |
| **DB / Backup Incident** | Owner (`SEAT-01`) | **Agent 4 (`DB-READINESS-01` SOP)** | **Immediate freeze** | `DATABASE-DISASTER-RECOVERY-SOP.md` |

### 5.3 Trial Suspension & Rollback Criteria

**Suspend Babin OS immediately (continue 100% in Booqable) if any of the following occur:**
1. Any `Law 6` breach (rupee figure visible to `Warehouse`, `Technician`, or `Driver`).
2. Any double-booking or inventory allocation collision between Booqable and Babin OS.
3. Any unexplained financial/deposit discrepancy (`> 0` paisa) or broken `13%` VAT math.
4. Any `Supabase` / `Cloudflare Access` / application outage exceeding 15 minutes during counter hours.
5. Any unauthorized role approval, self-approval, or missing audit record.

**Rollback Rule:** Because **Booqable remains authoritative**, rolling back the trial requires **zero data migration** — staff simply pause OS entry and operate exclusively in Booqable until the `P0` defect is fixed, verified on staging, and cleared by the Owner. **Production cutover (`Day X`) remains HOLD.**


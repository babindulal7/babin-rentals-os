# AGENT-05 — Emergency Fallback Procedures & Quick Card

**Project:** Babin Rentals OS · **Trial Phase:** Parallel Run (Booqable Master)  
**Authority Notice:** **Production cutover is NOT authorized.** Booqable remains the authoritative system throughout the internal trial.

---

## 1. When Staff MUST Stop Using Babin OS & Use Booqable Exclusively

**Immediate Stop-the-Line (`P0`) Triggers — Call Babin within 30 minutes:**
1. **Any floor role (`Warehouse`, `Technician`, `Driver`) sees rupee figures (`Rs`, `NPR`, `रु`), rates, or financial totals (`Law 6` breach).**
2. **Two bookings reserve the same serialized unit for overlapping dates (double-booking).**
3. **Financial calculation error** (wrong 13% VAT, deposit reducing Outstanding Balance, wrong payment total).
4. **Data loss** (missing client, booking, payment, or audit record).
5. **Application down, database outage, or Cloudflare Access block** preventing normal counter work.
6. **Unauthorized access** (wrong role able to approve, reverse payment, release deposit, or view restricted PII).

**Rule:** Do **not** invent workarounds inside Babin OS. Serve the client in **Booqable** immediately, preserve a screenshot (no PII in group chat), and wait for Owner clearance before resuming OS entry for that workflow.

---

## 2. Emergency Fallback Procedures (All 9 Scenarios)

| # | Incident | Immediate Staff Action | Fallback Operation | Recovery / Escalation |
|---|---|---|---|---|
| **1** | **Internet Failure** | Stop clicking online buttons (custody RPCs fail closed offline, `R-40`). | Use mobile hotspot if available for Booqable; if total internet loss, record handovers/returns on numbered **paper counter dockets** (Booking #, Serials, Time, Signature). | Once online, enter into **Booqable first**, then Babin OS; verify zero duplicate custody transitions. |
| **2** | **Cloudflare Access Failure** | Screenshot exact Cloudflare error code/Ray ID. Do not attempt bypasses. | Switch immediately to **Booqable** for all counter & floor work. | Report to Babin/Admin within 30 min; wait for Cloudflare Access / DNS verification before resuming OS. |
| **3** | **Supabase Outage** | Stop OS entry immediately; do not refresh repeatedly or force writes. | Operate exclusively in **Booqable** (check Supabase status if needed by Admin/Owner). | Owner/Admin verifies DB & PostgREST health after outage and reconciles any gap from Booqable before resuming OS. |
| **4** | **Application Crash** | Take full-screen screenshot (mask PII), note role, device, and exact action. | Complete the client transaction in **Booqable** immediately. | Send `FB-` WhatsApp report (`FLOOR_BUG_LIST_2027-01.md` format); resume only after fix/reload verified. |
| **5** | **Incorrect Availability** | **Do NOT hand over or confirm** the conflicting unit in Babin OS. | Check physical shelf + **Booqable** availability (master). Use Booqable to complete safe allocation. | **P0 Alert** to Babin within 30 min; check `T9-02` `external_holds` & `inventory_reservations`; log `FB-`. |
| **6** | **Incorrect Financial Calculation** | Do **not** issue invoice or accept wrong receipt in Babin OS. | Calculate and issue the official invoice/receipt in **Booqable** (master tax ledger). | **P0 Alert** to Babin + Accounts within 30 min; log `FB-` with booking # and expected §2.8 / 13% VAT math. |
| **7** | **Missing Customer (Client) or Booking Records** | Do **not** create a duplicate record blindly; search by alternate spelling/code first. | Verify record in **Booqable** and continue serving client there. | **P0 Alert** to Babin; check if RLS/filter/sync issue vs missing data; never run ad-hoc deletes/inserts on prod. |
| **8** | **Unauthorized Access** | Stop using the affected screen/account immediately; do **not** test further on live data. | Lock/sign out the session; continue operations in **Booqable**. | **P0 Security Alert** to Babin within 30 min; Owner reviews `/admin/audit-log` & revokes/rotates affected session if needed. |
| **9** | **Database Recovery Incident** | Freeze all OS writes immediately (`Read-Only / Booqable-Only` notice in staff WhatsApp). | Operate 100% in **Booqable** until Owner announces recovery complete. | **Owner-only:** Follow `DATABASE-DISASTER-RECOVERY-SOP.md` (`DB-READINESS-01`) — verify SHA-256, decrypt `.dpapi`/AES, test restore in **isolated PG17 first**, disable outbound webhooks/emails, reconcile counts, never `supabase db reset` on prod (`N-5`). |

---

## 3. Printable Emergency Fallback Card (Post at Counter & Warehouse)

```text
+------------------------------------------------------------------+
|        BABIN RENTALS OS — EMERGENCY FALLBACK CARD (DEC 31)       |
+------------------------------------------------------------------+
| 1. BOOQABLE IS MASTER: Never delay a client. Finish in Booqable! |
| 2. STOP OS IMMEDIATELY IF:                                       |
|    - Warehouse/Tech/Driver sees Rs/NPR (Law 6)                   |
|    - Double-booking / wrong stock / wrong money / missing record |
|    - App crash, Cloudflare block, Supabase outage, no internet   |
| 3. ESCALATE P0 WITHIN 30 MIN: Call Babin + send screenshot:      |
|    Booking # | Role | Device | Action | Exact Error Message      |
|    (NEVER send client phone, ID number, bank details, password!) |
| 4. PRODUCTION CUTOVER IS NOT AUTHORIZED.                         |
+------------------------------------------------------------------+
```

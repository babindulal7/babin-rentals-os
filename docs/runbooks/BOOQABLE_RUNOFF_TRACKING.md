# Booqable Run-Off Tracking Protocol & Countdown Checklist (T9-06)

**Card:** T9-06 · Run-off  
**Period:** Begin only after the signed-off Day X cutover (31 January 2027, R-08.4). Booqable keeps running for the run-off and is not renewed on 18 February 2027 (R-08.5), so verify the access end date (D-08d). End when all remaining rental obligations are settled.  
**Status:** Run-off Operational Protocol  
**Auditor / Staff Lead:** Babin + Rental Staff  

---

## 1. Principles of Run-Off
- **No new bookings in Booqable:** Only after an explicitly approved Day X should new Booqable bookings stop; until then, Booqable remains the fallback source of truth.
- **Custody in Booqable:** Returning gear for these older bookings is scanned, inspected, and closed **in Booqable**.
- **External holds automatically release:** As each Booqable booking closes, its OS calendar hold (T9-02) expires or is cleared, returning units to the OS available pool.
- **Money recorded in Booqable:** Outstanding balances for legacy bookings are settled in Booqable.
- **Target Zero (N = 0):** Track until N = 0 with no artificial date. Do not force-close live rentals or release equipment holds before verified return.

---

## 2. Daily Tracking Protocol on Today Dashboard
A short status banner on the Today screen displays:
> **"Booqable rentals still out: N"**

### Daily Checklist:
1. Open Booqable active orders list.
2. Count open rentals (Status: `Started` / `Picked Up`).
3. Update countdown counter:
   - When `N > 0`: Staff monitor expected return dates. If a client is late, contact via WhatsApp.
   - When `N = 0`: Complete T9-08 archive verification and seek separate owner approval for any non-renewal or cancellation step (R-08.5); do not auto-cancel.

---

## 3. Escalation for Overdue Legacy Bookings
If an open Booqable rental becomes overdue after the approved Day X:
1. Contact client for immediate return.
2. Flag unit in OS inventory as "Legacy Overdue" to prevent false availability.
3. If unit is lost, file a lost equipment case in OS and bill replacement value.

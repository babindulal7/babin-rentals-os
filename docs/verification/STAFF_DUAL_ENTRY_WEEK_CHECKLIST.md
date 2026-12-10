# Staff dual-entry week — test sheet

**Purpose:** find what the unit tests can't. Real staff on their own phones and logins run real
counter work in Babin Rentals OS alongside Booqable (R-25.1) on **staging**.
**Rule it measures:** R-39, fewest clicks. A flow over its tap budget is a defect
(`RULINGS-2026-09-19.md`).
**Length:** 5 working days. **Who:** at least one person per role in use: Owner, Manager,
Coordinator, Warehouse, Technician, Accounts, Driver.

---

## Before day 1 (Babin, about 30 minutes)

- [ ] Each person has their own staging login with the right role. No shared accounts.
- [ ] Each person signs in on **their own phone** (and the counter PC). Note the device and browser.
- [ ] Staging has the 0274–0276 migrations, so you test what will ship.
- [ ] One printed copy of the log below at the counter, or a shared sheet with the same columns.

## Every flow, every time: one line in the log

| Time | Who (role) | Device | Flow | Taps | Budget | Over? | Hesitated where? | Error seen (exact words) | Booqable matched? |
|---|---|---|---|---|---|---|---|---|---|
| 09:12 | Coordinator | own Android | New rental, walk-in | 14 | ? | | "picked wrong client" | — | yes |

- **Taps:** count from intent ("I need to make a rental") to the success toast.
- **Hesitated where:** any pause over about 3 seconds, wrong tap or "where is…?". Each one is a
  defect under R-39 even if the flow finished.
- **Error seen:** copy it exactly, or take a screenshot. Never colour-only (Law: errors inline).

## Flows to run at least once per day

- [ ] New rental (walk-in): quote → confirm → pickup
- [ ] Phone reservation, later picked up
- [ ] Return with nothing wrong
- [ ] Return with one damaged item (photo + signature)
- [ ] Partial return (one item comes back late)
- [ ] Extension of an active rental
- [ ] Payment: cash, then Fonepay QR. Check Outstanding updates and the deposit is **not**
      counted in Rental Total (Law: deposits are liabilities).
- [ ] Payment correction (must be a reversal, never an edit)
- [ ] Counter sale (consumable)
- [ ] Delivery job → assign driver → rider link → delivered with proof
- [ ] Warehouse staff open a booking: confirm they see **no money anywhere** (Law 6)
- [ ] Shift handover at end of day + 20:00 reconciliation (R-25.2)

## End of each day (10 minutes)

1. Count the log lines marked **Over?** and **Hesitated**.
2. Compare the OS Daily Closing with Booqable and the cash drawer. Any variance is a defect, with
   the booking number.
3. Send the sheet (photo is fine) to the build channel. Each Over / Hesitated / Error row becomes
   a task in `docs/plans/`.

## Exit criteria for the week

- [ ] Zero errors that blocked a flow on days 4 and 5
- [ ] Every flow within budget, or a defect filed for it
- [ ] Zero money visible to Warehouse, Technician or Driver
- [ ] Five daily reconciliations with zero unexplained variance

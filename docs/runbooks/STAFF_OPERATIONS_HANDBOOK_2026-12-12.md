# Staff Operations Handbook — Babin Rentals OS (12 Dec 2026)

**Source of truth for roles/permissions:** `docs/PERMISSIONS.md` §2–§3 (nine roles).
**Companion:** `docs/plans/evidence/STAFF_TRAINING_AND_QUICK_SHEETS.md` (practice tasks, EN/NE quick sheets).
**Status:** derived from approved repository definitions. Screens were **not** re-verified
against a live build for this handbook — confirm each step on the running build during
the first supervised shift, and report mismatches instead of improvising.

## The rental day
The operational day runs **06:00 → 06:00 Kathmandu time** (D4). A pick-up at 05:30
belongs to yesterday's operational day. "Today" on floor screens means this
operational day, not the calendar day.

## One rental, start to finish

1. **Morning shift** — Open Today. Work the queues in order: today's pick-ups,
   returns due, overdue. Check notices/approvals assigned to your role.
2. **Rental creation** (Coordinator/Manager; Warehouse may create without a
   discount line) — client first (never reuse another client's record), dates
   bounding the operational day, lines with explicit days ≥ 1, deposit recorded
   as a liability (a deposit never reduces what is outstanding).
3. **Confirmation** — availability is fail-closed: a clash refuses instead of
   overbooking (unless an approved override applies to your role). Read the
   refusal; fix the cause (dates/quantities/substitute), don't retry blindly.
4. **Equipment preparation (Pack)** — scan/type each serial; the checklist must
   be complete before handover. Missing item = stop, tell the coordinator.
5. **Dispatch (Handover)** — receiver verification, signatures, evidence photos.
   Payment/deposit gates show pass/fail. Money-blind roles (Warehouse,
   Technician, Driver) never see amounts — "Payment required" with no figure
   is correct behaviour, not a bug.
6. **Returns** — scan in, condition-check each unit. OK / Flag / Damage photo /
   Missing note. Damage goes in as description + evidence + severity; floor
   roles never enter a cost.
7. **Cleaning & Reset** — clean, QC checklist, restock to its location; the
   unit returns to Available only when Reset completes.
8. **Damage reporting** — raise a Case from the return (photo + note). Floor
   roles raise and evidence; disposition/cost/closure are Manager+ / Accounts.
9. **Payment recording** (Coordinator/Accounts/Manager) — record against the
   booking/invoice; payments are immutable — a wrong payment is corrected by
   a reversal entry, never by editing or deleting.
10. **Shift handover** — leave a note on anything unfinished: waiting gear,
    missing items, damage cases, money gates open. Write it in the booking /
    shift note, not from memory.
11. **End-of-day reconciliation** (Manager/Accounts) — today's payments vs
    invoices, deposits held, overdue list, open cases. Discrepancies go to
    Manager/Owner the same evening, not tomorrow.

## Role guides (from PERMISSIONS.md §2–§3)

| Role | Owns | Never sees / never does | Escalate to |
|---|---|---|---|
| Owner | Everything + Owner-only list (§6.2) | — | — |
| Admin | Manager's grant + users (≤Manager), Settings, branches, backups (run; restore is Owner-only) | Owner-only items | Owner |
| Manager | Daily ops, floor verbs, approvals under threshold, reversals, full Reports; Settings view-only | Settings writes, users, integrations, backups | Owner/Admin |
| Coordinator | Bookings end-to-end (not Pack/Handover/Return/Reset), clients, payments, quotes/invoices | Purchase cost, ROI, P&L, payout rates; cannot block/merge clients | Manager |
| Warehouse | Pack · Handover · Return · Reset, scan, stock check, damage/maintenance raise, quick-add equipment | **All money**; no discount line; purchase/pricing sections hidden | Coordinator/Manager |
| Technician | Floor verbs, maintenance jobs, cases (write), condition at intake | **All money** | Warehouse/Manager |
| Accounts | Finance full: payments, invoices/credit notes, expenses under threshold, VAT, Reports | No payment reversals, no floor verbs, no booking edits | Manager/Owner |
| Driver | Own assigned trips only: header, items, destination, receiver contact inside the trip | All money; no directory access | Coordinator |
| Client | Portal only: own bookings/invoices/payments | Everything else | Front desk |

Common mistakes: (1) working from memory instead of the booking note;
(2) treating a money-blind "Payment required" as an error and asking the
client for money on the floor — route to Coordinator; (3) editing dates
after Pack instead of telling the coordinator; (4) marking Reset complete
before QC; (5) sharing one login — sign in as yourself, always.

## Troubleshooting — staff actions vs administrator-only

| Problem | Staff action (any role) | Administrator / Owner only |
|---|---|---|
| Login fails | Check caps-lock/network; retry once; note the exact message + time; ask Manager. Never share credentials. | Resetting another user's access, role changes |
| Internet disconnected | Custody verbs (Pack/Handover/Return/Reset) need connection and will refuse — do not force. Keep the gear physically safe, note serials on paper, retry when back. Scans/notes queue offline. | Server/network changes |
| Availability says booked but shelf is full (or inverse) | Stop; do not promise the gear. Note booking + unit serials; Coordinator/Manager resolves. | Overrides, hold/reservation fixes |
| Payment recording failed | Do not re-record blindly (duplicates). Note amount/method/time; Coordinator/Accounts checks whether it landed before retrying. | Reversals, invoice void/credit note |
| Wrong rental status | Do not try to force the stage. Note what you expected vs what shows; Manager corrects via the proper verb. | Stage/admin corrections |
| Printer problems | Fall back to on-screen document; note booking + time. Check paper/power only. | Printer/network configuration |
| Document generation failed | Retry once after reload of the booking; note the document type. | Template/config changes |
| Browser refresh / lost screen | Refresh and re-open the booking — saved work persists, unsaved form text may not. Re-check the stage before acting. | — |
| Shared workstation | Lock/sign out when leaving; next person signs in as themselves. | User administration |
| Unexpected error | Note the reference/message shown, time, booking; continue on paper-safe tasks; tell Manager. Never delete data to "fix" it. | Logs, config, database |

**Never:** bypass a gate, delete operational records, edit production
configuration, or use another person's login. If in doubt, stop and escalate —
a delayed rental is recoverable; a corrupted record is not.

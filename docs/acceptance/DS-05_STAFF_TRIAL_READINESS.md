# DS-05 — Staff trial readiness

**Verdict: DOCUMENTS PASS; staff acceptance BLOCKED.** The trial protocol, daily reconciliation template, and 12 usability task scripts exist in the repo. Real staff sessions (1–29 Jan 2027) have not happened and cannot be simulated.

## 5.1 Prerequisite evidence map (from `docs/verification/TRIAL_2027-01-11.md`)

| Prerequisite | Evidence link | Status in this lane |
|---|---|---|
| G1–G8 passed on staging | — | PARTIAL — G1, G9, G10 have live-apply gaps (§1.3) |
| T9-01 catalogue and client import reconciled | — | BLOCKED — export not in checkout; synthetic dry-run only (§2) |
| T9-02 open and upcoming Booqable holds verified | — | BLOCKED — same export dependency |
| T9-07 Phase 1 staff training completed | — | OUT OF SCOPE — lane B |
| T1-13 named staff accounts ready | — | OUT OF SCOPE — lane A |

Owner action: the trial cannot start until these four rows have real links. This lane cannot supply them.

## 5.2 Daily reconciliation template (from `TRIAL_2027-01-11.md`)

The template is a Markdown table with 29 daily rows (1–29 Jan 2027) plus a differences log. Every row must be filled as **Booqable / OS** with:

- Created / Picked up / Returned counts
- Money received (NPR) — rental only, deposits separate (Law 5)
- Deposits in / out (NPR)
- Differences column (blank only after verifying both sources)
- Streak counter (resets to 0 on any unexplained difference)
- Evidence links and reviewer name
- Result: **Pending / Reconciled / Open**

**Pass rule (R-25.7):** 14 consecutive streak days, then written sign-off from Babin and the accountant. The streak must start by 15 Jan to finish before the 29 Jan go/no-go.

This lane does not populate the template — it is the owner's daily record during the live trial.

## 5.3 Usability test protocol (from `docs/verification/T9-09_USABILITY_TEST_ROUNDS_PROTOCOL_2026-11-23.md`)

### 12 Tasks (U1–U12) — Desktop Counter Edition

| Task | Participant | Target screen | Key observation |
|---|---|---|---|
| U1 · Find Next Pickup & Outstanding Requirements | P2 (Desk) | `/today` | Pickup queue, NPT time, packing status badge, drill-in |
| U2 · Pack Gear with Manual Serial Verification | P1 (Warehouse) | `/rentals/detail` | Asset-code search, photo upload, "Finish Packing" clarity, zero money |
| U3 · Desk Handover & Authorized Collector Verification | P2 (Desk) | Handover Modal | ID type selection, signature canvas, unpacked warning, status → `Out` |
| U4 · Partial Return Check-In | P1 or P2 | Receive Return Modal | Line-item selection, "1 returned, 1 remains OUT", GiST reservation holds |
| U5 · Damage Logging & Assessment Routing | P1 (Technician) | Return Inspection Modal | "Flag Issue" discoverable, whole-rupee input, condition → `Damaged`, Owner inbox |
| U6 · Booking Extension Negotiation | P2 (Desk) | Extend Booking Action | Calendar conflict fail-closed, 06:00 NPT day, whole-rupee quote, audit log |
| U7 · Manual Counter Payment & Who Owes | P2 (Desk) | Payments Drawer → WhoOwesWidget | Methods (Fonepay/Cash/Bank), whole rupees, immutable receipt, balance updates live |
| U8 · Quick Equipment Availability Check | P3 (New) | `/calendar` or `/inventory` | "FX6" search, 06:00 NPT boundary, visual bar differentiation |
| U9 · New Client Intake from WhatsApp Note | P3 (New) | Add Client Drawer | Phone space stripping, PAN 9-digit check, duplicate instant, secure doc upload |
| U10 · Warehouse Money-Blindness Verification | P1 (Warehouse) | Warehouse Dashboard | Zero price columns, zero deposit fields, zero invoice buttons (Law 6 / RLS) |
| U11 · Navigation & Unsaved Draft Preservation | P3 (New) | Booking Shell → Calendar → Shell | Warn or auto-preserve draft, items/dates intact on return |
| U12 · Physical Storage Location Reassignment | P1 (Technician) | Unit Detail Modal | Find by serial, editable location, hard-refresh persists |

### Participant matrix (3 per round, ~45 min each)

- **P1 — Floor Specialist** (Warehouse / Technician) — money-blind
- **P2 — Desk Specialist** (Coordinator / Admin) — money-facing
- **P3 — Fresh / External User** (New hire, driver, non-technical proxy) — zero training

### Facilitator rules (Steve Krug)

1. Never teach: "We are testing the system, not you."
2. No leading questions. Silent → "What are you thinking?" Asks what to click → "What would you do if I weren't here?"
3. Intervene only on >3 min stall with high frustration → record "No (Stuck)", advance.
4. Screen capture with audio, participant consent.

### Scoring dimensions per task

1. **Completion** — Solo / Assisted (1 non-leading prompt) / Blocked
2. **Critical Errors** — Wrong item/booking, financial discrepancy, Law 6 violation, false "Saved", lost data on nav/refresh
3. **Execution Metrics** — Time, hesitation points, verbatim quotes
4. **Verification** — Hard reload persists state (YES/NO)

### Problem ranking (Harm > Frequency > Autonomy)

| Priority | Definition | Examples |
|---|---|---|
| **P0** — Critical Safety & Integrity | Fix before any cutover | Financial inaccuracy, money leak to Warehouse, false "Saved", double custody |
| **P1** — Workflow Blocker | Fix in current sprint | Can't complete without instructions, search fails on spacing, form wipe |
| **P2** — User Friction | Fix before staff trial | >30 s hesitation on primary action, unclear status label, touch target < 44 px |
| **P3** — Polish & Wording | — | Terminology, copy clarity |

Output: `docs/verification/USABILITY_<YYYY-MM-DD>.md` with top 10 ranked problems, top 3 must-fix, quick fixes list, Babin sign-off.

### Automated pre-flight harness

`scripts/verify-usability-test-protocol.mjs` validates before human testing:
1. Staging fixtures exist (bookings, items, clients, roles)
2. Financial masking for Warehouse/Technician tokens
3. Custody RPCs return with atomic DB locks
4. Phone/PAN sanitizers handle spaces
5. Monetary outputs are whole rupees, zero paisa decimals

## 5.4 Round schedule

| Round | Timing | Environment | Scope |
|---|---|---|---|
| Round 1 (Rehearsal) | **Before Day X** | Staging (`babin-staging` / `klhmsrunqrdxjudyhnkm`) | Desk counter workflow, manual search, whole rupee, floor returns, photo uploads |
| Round 2 (Trial) | **Wed 20 Jan 2027 (6 Magh)** | Staging with trial cutover corpus | Real order parallel run, dual entry, multi-staff contention |
| Round 3+ (Monthly) | First Sunday monthly, 11:00–13:00 NPT | Staging | Post-launch continuous UX optimization |
| Phase 2 (Hardware) | Post-Go-Live Device Day | Physical iPad Pro, Zebra/Netum scanner, TSC label printer | Hardware barcode scanning, on-glass iPad driver signature |

**Owner action:** The Round 1 rehearsal is a **pre-Day-X gate**. This lane has the protocol and scoring sheets; it cannot run the sessions or produce the sign-off.

## 5.5 What this lane cannot do

- Populate daily reconciliation rows — requires live dual entry on real jobs
- Run usability sessions with real staff — requires P1/P2/P3 participants and facilitator
- Sign off the 14-day streak — requires Babin and accountant written approval
- Verify T9-02 open holds — requires the Booqable export this lane does not have

The trial readiness **documents** are in the repo; the trial **evidence** is owner-only.

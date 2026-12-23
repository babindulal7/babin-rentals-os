# PLAN.md — Babin Rentals OS: the road to go-live

> **Owner scope update — 12 Nov 2026 (design/plan, NOT shipped):** Coordinated launch target by **18 February 2027** now includes the **full company website at babinrentals.com**, **client portal and booking at book.babinrentals.com**, and staff **Babin Rentals OS**. This supersedes the older interpreted B5/T10 choice to build the full marketing website after launch. Public booking starts with **pickup AND return date/time**; launch defaults are manual staff approval, guest requests on, public base prices on, eligible signed-in client discounts on and new-request staff notifications on, all Owner/Admin-configurable in OS Settings with backend audit. See [owner rulings](RULINGS-2026-11-12-unified-launch.md) and the [unified workstream/release plan](docs/plans/UNIFIED_LAUNCH_2027-02-18.md). Existing G1–G10 release safety gates remain mandatory; this update does **not** approve a merge, hosted staging charge, live settings/schema mutation, domain change, payment activation, deployment or Booqable cancellation.


**Version 1.4 · 31 Oct 2026 (14 Kartik 2083) · Owner: Babin Dulal · Status: ACTIVE**

*v1.4 (31 Oct, on `main` `9e219db`): the Booqable round of 27 Oct — [`RULINGS-2026-10-27-booqable.md`](RULINGS-2026-10-27-booqable.md) B1–B56 and Claude's K1–K7 — adds 29 cards across T1–T7 (store parity, stock tools, sign-in security, team tools), all tagged **[go-live] · slips first** except T1-16 and T2-25; closes O-1, O-2 and O-3; indexes O-18 (PIN length) and O-19 (who writes team notes); sizes recounted by script (§3).*

*v1.3 (evening): merges the second workflow package (v3: the fuller CI-off check list, T0-10/T0-11, the richer evidence card (T2-18), T2-17, T9-09, the usability guide) with the v2 lane choices; T2-02 to T2-05 and T2-07 are built on `main`. Babin asked Claude to choose who does what, so [L12](RULINGS-2026-10-26-workflow.md) moves T8 to Codex-1 and keeps two writing cards with Claude.*

*v1.1 (afternoon): Babin's workflow round — [`RULINGS-2026-10-26-workflow.md`](RULINGS-2026-10-26-workflow.md) W1–W91 —
adds 32 cards to T0–T9, sets the agent lanes (Codex-1 · Gemini · Codex-2, Claude reviews), turns CI off
in favour of local checks, and makes Claude read-only on GitHub.*

> **This is a new file.** The PLAN.md that existed before October is not in the repository and
> is **not** reconstructed here. Babin ruled on 26 Oct 2026 that the new master roadmap becomes
> PLAN.md (`RULINGS-2026-10-26.md` S4). Old citations such as "PLAN.md §4.31" are handled in §8.

**What this file is:** the one ordered plan for finishing the app — the finish line, the tracks,
the calendar, the decisions index and the way agents work. **What it is not:** a rulebook. Laws
live in [`docs/PRODUCT_RULES.md`](docs/PRODUCT_RULES.md); permissions in
[`docs/PERMISSIONS.md`](docs/PERMISSIONS.md); dated decisions in `RULINGS-*.md`. Where this file
disagrees with any of those, they win (authority order: [`docs/00_READ_FIRST.md`](docs/00_READ_FIRST.md)).

The build-ready work lives in [`docs/plans/`](docs/plans/README.md) — one file per track, each
task a card with files, database work, acceptance checks and size.

---

## §0 Laws

The laws are in [`docs/PRODUCT_RULES.md`](docs/PRODUCT_RULES.md) (Laws 1–16, permission laws
P1–P10). The ten most easily broken are listed in [`CLAUDE.md`](CLAUDE.md). The boundaries an
agent may never cross without Babin's explicit word (N-1 … N-8, e.g. **never apply a migration
to the live project**) are in `CLAUDE.md` → "Authority to resolve conflicts".

The #1 product priority stays **ease of use — fewest taps (R-39)**. Every task below inherits it.

---

## §1 The finish line

**Go-live (day X)** = the day staff take **every new rental** in the OS: **31 Jan 2027 (17 Magh 2083)** (R-08.4). **Switch-off** = Booqable
**not renewed** at its renewal on **18 Feb 2027 (6 Falgun 2083)** (R-08.5; plan for access ending that day, R-1212.4; notice terms read by 15 Jan, R-1212.3) (S8).

Go-live happens only when all ten are true:

| # | On go-live day | Track |
|---|---|---|
| G1 | Live database carries every verified migration, applied by Babin after a backup and a staging rehearsal; nine-role checks pass on staging; live smoke tests pass. | T1 |
| G2 | The full floor loop runs on real devices with real data: book → pack (camera photos) → hand over (one drawn signature, ID or cash deposit, collectors list, gates) → return (damage photos) → reset ("needed next", self-QC when alone) → invoice → payment → close; staff switch users on shared devices by name + PIN; scanning any label shows who has the item. | T2, T1-15 |
| G3 | Booking and money rules are in: re-book, paste a WhatsApp list, per-product deposits entered, cancellation tiers set, non-VAT bills classified, draft invoice from Confirm numbered on full payment, change/extend confirmed bookings, share documents, who-owes list, find and availability in two taps, opening balances in daily closing. | T3 |
| G4 | Delivery dispatch with zone fees and one-time rider links, shared team notes and shared shift handover (three shifts) work across devices. | T4 |
| G5 | In-app notifications, phone pop-ups, the approvals inbox, role home screens, the emailed morning digest, and the automatic client emails (pickup/return reminders and receipts, late return, damage notice, payment reminders) work from `@babinrentals.com`. | T5 |
| G6 | Every staff screen is in Nepali, approved by Babin, switchable per user. | T6 |
| G7 | Online booking is live at `book.babinrentals.com`: verified-email accounts, public daily rates, staff-confirmed requests, online payment (Fonepay at minimum; eSewa and Khalti when their merchant accounts are open). Cross-client test D-5 passes. **Gate for the 18 Feb 2027 launch, not Day X** (R-1212.7, with R-08.7 and R-08.8). | T7 |
| G8 | Membership plans are loaded with proration and renewal; crew overtime and TDS work; staff renting gets the 20% staff discount. | T8 |
| G9 | Booqable data is imported, open Booqable rentals block availability in the OS, and the trial has reconciled. | T9 |
| G10 | Hosting on Cloudflare Pages, error monitoring on, backups scheduled, rollback written down. | T1 |

The 27 Oct round adds store parity, stock tools, sign-in security and team tools to day X
([`RULINGS-2026-10-27-booqable.md`](RULINGS-2026-10-27-booqable.md)). Those cards are tagged **slips
first**: if a lane falls behind, they move after day X and do not hold go-live (B56).

Anything not on this list waits until after go-live ([`T10`](docs/plans/T10_AFTER_GO_LIVE.md)).

---

## §2 Where the build stands — measured 26 Oct 2026

Measured on a clean clone of `main` at `34cce2d` (Linux, Node 22). Nothing below is copied from an
older receipt.

| Gate | Result |
|---|---|
| Typecheck (`tsc --noEmit`) | **0 errors** |
| Migrations rebuilt from scratch (`check:pglite`) | **174 / 174**, 0 anon-readable views, 0 unauthorized anon RPCs, 93 definer functions pinned |
| Booking lifecycle through Postgres + RLS (`check:lifecycle`) | **33 / 33 green** |
| Unit and screen tests (`vitest`, `VITE_DATA_SOURCE=mock` as in CI) | **5,739 / 5,739 passed** in 463 files |
| Actions implemented (`npm run completion`) | **55 / 58** — the 3 missing are inspection stubs nothing calls |
| Routed screens on the database | **50 / 60** — 0 on seed data; the other 10 are sign-in, 404, onboarding and three static pages |
| Capabilities mapped | **48 / 48** |
| GitHub CI | **Historical (26 Oct 2026):** GitHub-hosted jobs were blocked; W75 temporarily required local verification. **Superseded 9 Nov position (R-9.9):** an exact-head merge gate on every PR. **Current policy (owner ruling of 18 Dec 2026, R-1218.2, `docs/DEVELOPMENT-WORKFLOW.md`):** one `Standard CI` job runs on pushes to `main` (docs-only pushes skipped) on the self-hosted Mac, and on manual dispatch for a branch. Local gates (§6.4) remain mandatory before push. Do not call a run a pass for a different SHA, and do not mistake a skipped or queued job for a pass. |

What stops go-live today:

1. **Not released.** Per the 17 Oct read-only ledger, live Supabase stops at `0164`; **19 migrations
   (0157–0177)** wait, plus 7 rename mismatches and 2 unexplained live rows (`npm run db:plan`).
   No staging project, no fresh backup, no nine-role check on real logins, Storage scoping not
   accepted on a hosted project. Never driven on a physical phone, iPad, scanner or offline.
2. **The floor loop is not finished live.** Camera upload (T2-01), drawn signatures (T2-02), the
   ID-card deposit (T2-03), the Gate 1 override (T2-04) and Technician floor verbs (T2-05) are built
   on `main` (26 Oct) but not on staging or live; still open: evidence leftovers (T2-18), collectors and
   ID on file (T2-12), repair clearance, printing, offline. *(Update 31 Oct, from the card statuses: T2-06, T2-07, T2-08,
   T2-10, T2-12, T2-13, T2-14 and T2-16 are now on `main` too — still not on staging or live; open:
   evidence leftovers T2-18, unit details T2-17, scanner acceptance T2-09, device day T2-11.)*
3. **About 280 "not built / not tracked yet" markers on ~50 screens** (photo upload, printing,
   delivery, maintenance job detail, warehouse transfers, expense reversal …).
4. **Browser-only features refuse on the live app:** Productions, Team Notes, Shift Handover,
   Warranty claims, Coupons, Delivery.
5. **Not started:** notifications and email, online booking and payments, full Nepali (only the
   switch exists; ~4,400 distinct screen strings measured), Booqable cutover tooling.
6. **Process:** this file was missing; 90 remote branches and 9 open PRs; several agents edited
   one checkout at once, so verification receipts kept going stale.

---

## §3 Tracks

| ID | Track | Delivers | Go-live? | Lane · agent | Size* |
|---|---|---|---|---|---|
| [T0](docs/plans/T0_REPO_HYGIENE.md) | Repo & process hygiene | PR/branch triage, doc truth, tests never use live settings, one gate command, CI on as merge gate | Yes (week 1) | A · Codex-1 + Babin | 2 (+ Babin's triage; 6 built) |
| [T1](docs/plans/T1_RELEASE.md) | Release & infrastructure | Backup, staging, migrations live, hosting, email DNS, monitoring, switch user by PIN, Settings that tell the truth, two-step sign-in for money roles, sign-in history | Yes | A · Codex-1 + Babin | 38 (≈ 8 slips first) |
| [T2](docs/plans/T2_FLOOR.md) | Floor loop completion | Camera evidence fixes (T2-18), saving a unit's details, collectors, repair clearance, self-QC, printing and the pick list, scanner, scan → item card, offline, devices; **stock tools:** planned downtime, time between rentals, overbooking per product, temporary stock; Return signature on damage; consumables at the floor | Yes | A · Codex-1 | 28 (≈ 15 slips first; 13 built) |
| [T3](docs/plans/T3_BOOKING_MONEY.md) | Booking & money rules | Re-book, paste a list, fully booked options, deposits, cancellation tiers, non-VAT bills, draft invoice at Confirm, change/extend, share, who owes, find/availability, balances, accountant pack, expenses; tags, project name and shoot location, pro forma, rental day start setting, extension clash, consumables, counter sale | Yes | C · Codex-2 | 64 (≈ 16 slips first; 1 built) |
| [T4](docs/plans/T4_SHARED_TOOLS.md) | Shared operations tools | Delivery dispatch, zones, rider links, team notes, shift handover, old-data export; route order and map links, phone calendars, report a problem, bulk edit | Yes | B · Gemini | 21 (≈ 13 slips first; 4 built) |
| [T5](docs/plans/T5_NOTIFICATIONS.md) | Notifications & email | In-app centre, email service, digest, automatic client emails (with the review link), payment reminders, pop-ups, approvals, role homes; offer emails, editable texts | Yes | B · Gemini | 35 (≈ 8 slips first) |
| [T6](docs/plans/T6_NEPALI.md) | Nepali language | Glossary, string catalogue, approved Nepali, layout pass | Yes | B · Gemini | 30 |
| [T7](docs/plans/T7_ONLINE_BOOKING.md) | Online booking & payments | Public catalogue (show-online flags, dates first), client accounts with ID, requests (12 h notice, 1 h answer, project and location), Fonepay/eSewa/Khalti; recommended items, options on one page, Away switch, payment links, analytics, old store links | Yes | C · Codex-2 | 43 (≈ 11 slips first) |
| [T8](docs/plans/T8_MEMBERSHIP_CREW.md) | Membership & crew | Plans, proration, renewal, overtime, TDS, staff discount | Yes | A · Codex-1 | 14 (1 built) |
| [T9](docs/plans/T9_CUTOVER.md) | Booqable cutover | Import (no Booqable photos), holds, trial, day X; website stays, booking links redirect (R-1212.6), archive, non-renewal, usability rounds | Yes | A · Codex-1 + Babin | 11 (+ Babin's days) |
| [T10](docs/plans/T10_AFTER_GO_LIVE.md) | After go-live | Productions, coupons, warranty, ROI/depreciation, admin tools, width | No | — | — |

\* Size = agent build sessions for the **open** cards, counted by script at the middle of each range
in [`docs/plans/README.md`](docs/plans/README.md) (S 1 · M 2.5 · L 5; one session ≈ one task branch).
Open work on 31 Oct (`main` `9e219db` plus the 27 Oct round) ≈ **283 agent sessions — lane A ≈ 92,
lane B ≈ 85, lane C ≈ 106** — plus ≈ 14 for Babin's and Claude's cards. Of these, ≈ **68 are slips
first** (A 22, B 20, C 26). *(The 26 Oct figures — ≈ 215; A 72, B 61, C 75 — were estimates by hand;
counted this way, `main` at `6f01439` held ≈ 237.)* Without the slips-first cards the lanes hold
≈ 70 (A), 65 (B) and 80 (C) sessions — **about 5–6 a week** to the go/no-go (29 Jan, 13 weeks), more
if features must be on staging by M3 (3 Jan). Cards merged 27–31 Oct, counted the same way: lane A
≈ 20, lane B ≈ 12, lane C ≈ 3 (T3-01 and the first part of T3-14) — **lane C carries the most and
moved the least**, so Claude reports its pace at every check-in (§7). The slips-first cards need about
2 more a week per lane, or they move after day X (B56).
Cards tagged **[go-live] · slips first** move after day X before anything else; **[soon]** cards may
slip to the first two weeks after day X; untagged and plain **[go-live]** cards may not slip. Owner
time is listed separately in [`docs/plans/BABIN_ACTIONS.md`](docs/plans/BABIN_ACTIONS.md).

**Dependencies (read top to bottom):**

```
T0 ─▶ everything
T1 staging ─▶ T2/T3/T4/T5/T7/T8 acceptance on staging ─▶ T1 live apply batches
T1 email DNS ─▶ T5 email ─▶ T7 client sign-up emails
T2 evidence upload ─▶ T2 signatures, T2 ID deposit photo, T4 delivery proof, T7 portal documents
T6 glossary ─▶ T6 waves ─▶ (T7 and T5 client-facing Nepali)
T9 holds import ─▶ T9 trial ─▶ day X ─▶ T9 run-off ─▶ Booqable not renewed (18 Feb 2027)
```

---

## §4 Decisions

### §4.1 Ruled on 26 Oct 2026

Babin answered 54 questions in 15 tappable rounds. All are recorded in
[`RULINGS-2026-10-26.md`](RULINGS-2026-10-26.md): scope rulings **S1–S15** and decisions
**D1–D34**. Each track cites the ones it uses. Six change permission cells or gates (D1, D2, D3,
D29, D30, D34); those cells change in `docs/PERMISSIONS.md` **in the same commit as the code**
(B-3), not before — until then a "ruled, not yet in code" box at the top of PERMISSIONS.md lists
them.

Afternoon round: [`RULINGS-2026-10-26-workflow.md`](RULINGS-2026-10-26-workflow.md) — **W1–W91** (the
daily workflow and how we build) and Claude's resolutions **L1–L12**. W43 (self-QC), W49 (rider
links), W53 (switch user by PIN) and W88 (desk staff change confirmed bookings) change permission
cells or gates when their cards land (B-3).

Booqable round (27 Oct): [`RULINGS-2026-10-27-booqable.md`](RULINGS-2026-10-27-booqable.md) — **B1–B56**
(what to take from Babin's Booqable study: store parity, stock tools, bookings and money, sign-in
security, team tools) and Claude's resolutions **K1–K7**. Answers that
change a permission cell or gate when their card lands (B-3): B19 (Return signature on damage, T2-19),
B21/B40 (two-step sign-in enforced in Postgres, T1-17), B22 (sign-in history, Owner/Admin, T1-18),
B26 (day start, Owner/Admin, T3-28), B32 (rates by % Owner only, T4-12), B41 (extension clash: a
Manager decides, T3-29), B43 (offer emails: Owner/Admin/Manager, T5-12), B51 (counter sale: the floor
starts it, the desk takes payment, T3-31).

### §4.2 Open and answered decisions

**Answered 5 Nov 2026 — conflict repair:** Babin's latest explicit product ruling wins over older specifications (Foundation is the fallback); Nepali activates only after the whole staff app is approved; agents ask Babin about new product decisions while resolving routine engineering independently. Recorded in `RULINGS-2026-11-05.md` C-2–C-4; implementation tracked by T0-12. These are answered rules, not new open decisions.

**Owner update, 2 November 2026 (takes precedence over older defaults below):** See [RULINGS-2026-11-02-OWNER.md](RULINGS-2026-11-02-OWNER.md) and [latest Open Decisions entry](docs/OPEN_DECISIONS.md). O-4 05:30 digest and O-12 excess credit are confirmed. O-14: issued invoice → separate additional invoice for new charges; draft → edit the same draft, subject to O-17 accounting sign-off. Scooter delivery NPR 150 inside / NPR 250 outside; van fee per vehicle × zone in Settings, amounts pending. O-20 Elite fixed annual fee, amount pending. O-5 owner states 1.5% TDS for service, O-6 owner states IRD-certified e-billing is not needed, O-7 no VAT on explicitly Non-VAT bills; all three require accountant/legal classification validation before automating. O-10 **answered with recommended Option A, accepted by Babin 2 Nov**: confirmed pre-start bookings cancelled >48 h before start free; >24 h to 48 h: >2-day bookings pay 50% of rental subtotal before VAT, 1–2-day bookings free; final 24 h: 1–2-day bookings pay one rental day, >2-day bookings pay **higher of one rental day or 50%**. Applies by notice before scheduled booking start, not time since booking creation. Drafts free. This is a **decision only, not shipped pricing logic**. Staff may override cancellation suggestions only within authorized audited roles. O-11 agreement approach and O-16 printer/scanner selection approved in principle, final terms/models still due. Booqable renewal confirmed by owner as **18 February 2027**; any March 2027 renewal/cancellation references are stale and cutover chronology must be reconciled.

Each has a ⭐ default the build may use until Babin answers (CLAUDE.md B-5). Full text and history
stay in [`docs/OPEN_DECISIONS.md`](docs/OPEN_DECISIONS.md).

| ID | Question | ⭐ Default until answered | Blocks |
|---|---|---|---|
| O-1 | *(ruled 27 Oct — B5: the root redirects to `book.babinrentals.com` from day X; a full website after go-live)* | — | T9-05, T7-17 |
| O-2 | *(ruled 27 Oct — B39: sub-rent → nearest similar item → full refund or account credit, the client's choice)* | — | T7-07, T3-29 |
| O-3 | *(ruled 27 Oct — B38: no; the deposit is taken at handover, cash or ID)* | — | T7-05 |
| O-4 | Morning digest send time. | 05:30 NPT, before the 06:00 rental day | T5-04 |
| O-5 | TDS rate on crew payouts. | Accountant to supply; payouts show "TDS: rate not set" until then | T8-08 |
| O-6 | Is IRD-certified e-billing required? (D14) | Accountant to confirm by 30 Nov | T3-05 |
| O-7 | How non-VAT bills appear in the VAT register and returns. | Separate section "Non-VAT bills"; accountant confirms | T3-04 |
| O-8 | *(replaced by O-16)* | — | — |
| O-9 | Membership plan table content (D32). | Babin sends it; plans stay empty until then | T8-01 |
| O-10 | **Answered 2 Nov — Option A:** free >48 h; >24–48 h, 50% only for duration >2 rental days; final 24 h, one day or (duration >2 d) higher of one day and 50%. | Documentation approved; T3-03 must still implement, test and configure. | T3-03 |
| O-11 | Rental agreement terms text. | Babin supplies; current template wording until then | T3-06 |
| O-12 | A plan downgrade where the unused-days credit is larger than the new fee. | The rest becomes the client's account credit, not cash | T8-03 |
| O-13 | What a cancellation fee % is taken from. | The booking's rental total before VAT | T3-03 |
| O-14 | A numbered (fully paid) invoice that later changes — extension, late fee, damage (W17). | Accountant decides: second invoice or credit note; until then the app blocks the change with a clear message | T3-14 step 4 |
| O-15 | Fee for each delivery zone (W48, L6). | Rs 3,500 for each valley zone; outside the valley quoted | T4-07 |
| O-16 | Label printer and Bluetooth scanner models (W54, S14). | Claude proposes 2–3 of each with Nepal prices at a check-in; Babin buys | T2-08, T2-09 |
| O-17 | VAT timing: may the tax invoice wait until the client pays in full (W16), even for credit clients who pay weeks later? [VAT Act 2052 §6](https://nepallaws.com/Laws/value-added-tax-act-2052/section-6-place-and-time-of-supply/) puts the time of a supply at the earliest of invoice, service or payment, with its own rule for part payments | As ruled (number on full payment) until the accountant answers; if the invoice must come earlier, the numbering moment becomes one setting. The numbering step ships only after the answer | T3-14 |
| O-18 | **Answered 1 Nov (Babin: "4 pin"):** the switch-user PIN is **4 digits**. The shipped `0066` still enforces 6, so T1-15 includes the migration that moves it to 4 (stricter rules kept: weak-PIN list, lockout) | 4 digits | T1-15 code |
| O-19 | **Answered 1 Nov (Babin: "all staff yes"):** every staff member may write team notes. `rbac.canCreateTeamNote` now matches `0185` | Every staff role (not Client) | T4-04 — done |
| O-20 | What fee sits on a custom-fee plan (Elite's annual fee is blank in the plans Babin sent) — a listed fee, or per-client negotiation? (D22 implementation, T8-03 review) | ⭐ Per-client negotiation kept: the change into the plan is refused without a negotiated fee (`GATE:membership.custom_fee`), the negotiated fee is recorded on the membership row and prices later changes out of it (a renewal carries it onto the new term), and a membership with no fee on record anywhere is refused (`GATE:membership.fee_unknown`). Babin answers to unblock | T8-03 |
| O-28 (answered 18 Nov: grid replaces per-zone fee) | Q-1 Does the zone × vehicle grid (0244) replace the per-zone fee on delivery_zones (0189), or do both stay? (R-9.18 follow-up). Built: 0246 (`get_day_route` reads the grid), 0247 (per-zone fee retired at entry; column kept). Booking form and delivery assign sheet read and write the grid. Local gates only; not applied (N-5). | T4-07 |
| O-29 (answered 18 Nov: Owner and Manager) | Q-2 Who may type grid amounts: Owner only (built, B-1 stricter) or Manager and up? | Open. Built Owner-only until Babin answers. | T4-07 |
| O-30 (answered 18 Nov: zone chosen at booking; jobs inherit it) | Q-3 How does a delivery job get its zone. | Built: 0246 (booking zone field, setter RPC, job vehicle class), the New Rental zone picker, and the job vehicle-class picker on the assign sheet. Browser-checked 18 Nov in mock mode (picker and assign sheet render; the zone list and class save need a real project, see PROGRESS). | T4-07 |
| O-28b (answered 19 Nov: hybrid; eight follow-ups answered 19 Nov, see OPEN_DECISIONS §23 and RULINGS-2026-11-19 S2: names both, one or two trips chosen per booking, grid fill yes, old fee column kept, late-night flat in Settings, waiting added after the trip, Car / pickup unset, outsourced by manual quote with approval) | Official delivery charging method: named zones with a road-distance band kept as a check, priced from the zone × vehicle grid. | Ruled. The distance band is a field to add on a later card; the draft amounts are recorded in OPEN_DECISIONS §23 and are not entered. Babin enters real amounts in Settings after testing on real trips. | T4-07 |
| O-21 — answered 13 Dec: keep seven (R-1213.3) | Payment method picker: keep the seven distinct labels (Bank Transfer · Cash · Fonepay · eSewa · Khalti · Card · Cheque) or cut to T3-15's four buttons (Cash · Bank transfer · Fonepay · eSewa/Khalti)? | ⭐ Seven kept: eSewa and Khalti are different wallets and Card/Cheque are real receipts; every method stays one tap, so the card's ≤4-tap condition holds | — |
| O-22 — answered 5 Nov | Glossary editing in Settings: who may edit, and draft approval versus immediate application? | Babin: Owner only; approved term changes apply throughout the app immediately. Whole-app activation remains separately gated. | T0-12 / T6 glossary; `RULINGS-2026-11-05.md` C-6 |
| O-23 (D-UX-01) — answered 13 Dec: ⭐ kept (R-1213.4) | Reusable cases and containers: what is a case ID, who labels it, who is responsible after return? | No persistent case manifest; no case count shown | UX-P22 |
| O-24 (D-UX-02) — answered 13 Dec: ⭐ kept (R-1213.4) | Which sub-items are stock-tracked and which are checklist-only? Which version applies to old rentals? | Keep today's behaviour | UX-P21, UX-P22 |
| O-25 (D-UX-03) — answered 13 Dec: ⭐ kept (R-1213.4) | Testing bay: saved in the database or a local note? How is custody shown? | Local note only; no custody change | UX-P23 |
| O-26 (D-UX-04) — answered 13 Dec: ⭐ kept (R-1213.4) | QC templates per category, handling of client media and settings resets, quick-shelve eligibility. | No templates; current Reset checklist | UX-P26 |
| O-27 (D-UX-05) — answered 13 Dec: ⭐ kept (R-1213.4) | Should the future-availability rule of 24 Oct change? | **Do not change** | UX-P26 |
| O-23 (D-UX-01) | Reusable cases and containers: what is a case ID, who labels it, who is responsible after return? | No persistent case manifest; no case count shown | UX-P22 |
| O-24 (D-UX-02) | Which sub-items are stock-tracked and which are checklist-only? Which version applies to old rentals? | Keep today's behaviour | UX-P21, UX-P22 |
| O-25 (D-UX-03) | Testing bay: saved in the database or a local note? How is custody shown? | Local note only; no custody change | UX-P23 |
| O-26 (D-UX-04) | QC templates per category, handling of client media and settings resets, quick-shelve eligibility. | No templates; current Reset checklist | UX-P26 |
| O-27 (D-UX-05) | Should the future-availability rule of 24 Oct change? | **Do not change** | UX-P26 |
| S-1 (7 Dec 2026; Warehouse Branches closed 8 Dec, R-08.2) | Settings scope for floor and desk roles: which of General, People & Access, Branches and the database read close to Technician, Driver, Coordinator, Accounts (and Warehouse for the database read) (six sub-questions in OPEN_DECISIONS, 7 Dec entry) | Answered 12 Dec (R-1212.9 to R-1212.12): General follows the §3 grid (Owner, Admin, Manager, Coordinator, Accounts); People & Access and the branch directory are Owner, Admin, Manager; Warehouses moves to Inventory ▸ More; the database follows in 0285–0287 (R-1212.11). | 46_settings |
| S-2 (8 Dec 2026) | Admin entry points: (a) Accounts on the audit log (grid 👁, database refuses); (b) the numbering registry is ✕ for four roles in the grid but readable by every staff role in migration 0033; (c) Audit Settings and Activity Log have no grid row (OPEN_DECISIONS §25) | Answered 12 Dec: Accounts is out of the audit log (R-1212.14); the numbering registry is read by Owner, Admin, Manager, Accounts in the database too (R-1212.11, 0285). | 46_settings, 0033 |
| D-08 (8 Dec 2026) | Booqable run-off: how long both apps run, Day X, the 18 Feb 2027 renewal, and how a double-entered booking is reconciled (OPEN_DECISIONS, 8 Dec entry) | Answered in part: one month, as a test (R-08.3); Day X 31 Jan 2027 (R-08.4); Booqable keeps running and is not renewed on 18 Feb 2027 (R-08.5); both sync (R-08.6); public booking at the 18 Feb launch (R-08.7). Answered 12 Dec: Booqable wins until Day X, the OS from Day X (D-08c, R-1212.5); plan for access to end 18 Feb, open rentals closed or moved by 17 Feb (D-08d, R-1212.4). | T9-08, T9-05 |
| D-08e (8 Dec 2026) | Booqable online store from Day X (31 Jan 2027) to the public launch (18 Feb 2027): keep taking online bookings, synced into the OS, or off (OPEN_DECISIONS, 8 Dec entry) | Answered (R-08.8, "Feb 18 live"): Booqable online booking stops at Day X; public online booking opens 18 Feb 2027 (R-08.7). | T9-05 |
| D-08f (8 Dec 2026) | What babinrentals.com shows from the 18 Feb 2027 launch: the whole-root redirect (T9-05, B5) or the company website with scoped redirects (12 Nov UL-01; Day X runbook) (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.6): the company website stays on `babinrentals.com`; only booking links redirect. | T9-05, T9-08 |
| D-08g (8 Dec 2026) | The 31 Dec 2026 internal launch and where the one-month test starts (R-24.1, R-08.3) (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.1): staff start on 31 Dec 2026; the test runs 31 Dec 2026 to 31 Jan 2027. | T9-05, T9-03 |
| D-08h (8 Dec 2026) | PLAN §1 G7: move "online booking is live" from the go-live gate to the 18 Feb 2027 launch (R-08.7, R-08.8) (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.7): G7 moves to the 18 Feb launch. | T7-11, T9-05 |
| D-08i (8 Dec 2026) | Slip rule: X may slip to 15 Feb (PLAN §1 slack); R-08.4 fixes X at 31 Jan and R-08.1 withdraws 10 Mar (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.2): Day X may slip once, to Sun 14 Feb 2027 at the latest. | T9-04, T9-05 |
| D-08j (8 Dec 2026) | The Booqable notice-terms check is dated 1 Feb, after Day X (31 Jan) (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.3): the check is due 15 Jan 2027. | T9-08 |
| D-08k (pre-existing) | Device day: 10 Jan (PLAN, T9-09 prompt) or Phase 2 after go-live (T9_CUTOVER) (OPEN_DECISIONS, 8 Dec entry) | Answered 12 Dec (R-1212.8): device day is 10 Jan 2027. | T9-09 |
| O-45 (CFG-D1) | Custom roles or per-staff permission overrides beyond the nine fixed roles? See `docs/OPEN_DECISIONS.md` §26. | Nine fixed roles | CFG-08b |
| O-46 (CFG-D2) | May Pack, Handover or Reset become optional stages? See `docs/OPEN_DECISIONS.md` §26. | No skipping | CFG-07 |
| O-47 (CFG-D3) | Should discounts above a configured size need approval (Law 10)? See `docs/OPEN_DECISIONS.md` §26. | Ungated | CFG-05 |
| O-48 (CFG-D4) | ~~Approval routing key and default~~ — answered by R-22.8 (on by default); implemented 12 Dec 2026. See `docs/OPEN_DECISIONS.md` §26. | Answered | CFG-08, A032 |
| O-49 (CFG-D5) | Recommended deposit 25% / min Rs 10,000, or the per-product default deposit (R-24.4)? See `docs/OPEN_DECISIONS.md` §26. | Both as today | CFG-06 |
| O-50 (CFG-D6) | Nine settings save but nothing reads them. Wire or remove? See `docs/OPEN_DECISIONS.md` §26. | Read-only, "not yet active" | CFG-02 |
| O-51 (CFG-D7) | Multi-currency or other calendars in scope? See `docs/OPEN_DECISIONS.md` §26. | Not in scope | CFG-14 |
| O-52 (CFG-D8) | Who may change money settings: Owner and Admin (B26), or Owner only for tax and advance? See `docs/OPEN_DECISIONS.md` §26. | Owner and Admin | CFG-03 |
| O-53 (CFG-D9) | Who may choose a non-default rental-day start for one booking? See `docs/OPEN_DECISIONS.md` §26. | Unchanged | CFG-04 |
| O-54 (CFG-D10) | May public pages read the rental-day start? See `docs/OPEN_DECISIONS.md` §26. | Public pages count from 06:00 | CFG-11 |
| O-55 (CFG-D11) | Enforce each product's stored minimum rental days? See `docs/OPEN_DECISIONS.md` §26. | Not enforced | CFG-04 |
| O-56 (CFG-D12) | May a role override a booking limit for one staff booking? See `docs/OPEN_DECISIONS.md` §26. | No override | CFG-04, CFG-08 |
| O-57 (CFG-D13) | Must a settings change carry a written reason, and for which settings? See `docs/OPEN_DECISIONS.md` §26. | Optional, no field shown | CFG-03, CFG-15 |
| O-58 (B2-1) | ANSWERED 19 Dec: 0298 seeds the hold Off and keeps an existing row (R-1219.2). See `docs/OPEN_DECISIONS.md` (18 Dec, live batch 2). | Seed Off, keep later changes | Live batch 2 |
| O-59 (B2-2) | ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md. 0302 adds a public QR resolver and no way to create tokens; its header says owner approval first. Include or leave out? See `docs/OPEN_DECISIONS.md` (18 Dec). | Leave out | Live batch 2 |
| O-60 (B2-3) | ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md. 0291 on live: it adds comments and recreates two identical triggers; apply in a quiet window, or leave live as it is? See `docs/OPEN_DECISIONS.md` (18 Dec). | Leave live as it is | Live batch 2 |
| O-61 (B2-4) | 0298, 0300 and 0301 have no Revert. Write one for each, apply without, or leave out? See `docs/OPEN_DECISIONS.md` (18 Dec). | ANSWERED 19 Dec for batch 2 (R-1219.7): approved. Batch-3 reverts (0315, 0316, 0319) still to write | Live batch 2 |
| O-62 (B2-5) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Six old numbers (0059, 0060, 0069, 0073, 0081, 0082) have no row on live. Check by catalog, check by hand, or treat as applied? See `docs/OPEN_DECISIONS.md` (18 Dec). | Catalog check, read-only | Live batch 2 |
| O-63 (B2-6) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Staging lacks 0260 and 0261, which live has. Catch staging up before the rehearsal? See `docs/OPEN_DECISIONS.md` (18 Dec). | Catch staging up first | Live batch 2 |
| O-64 (B2-7) | `authenticated` can run the client-message processor on live and staging today. Apply 0305 (in #661) alone and soon, or with batch 3? See `docs/OPEN_DECISIONS.md` (18 Dec). | ANSWERED 19 Dec (R-1219.8): 0305 alone, staging then live after a backup. Staging done; live waits for Babin's backup confirmation | Live, after the backup |
| O-65 (BR-1) | Caps, rate limit and bot protection on public booking requests (bug-review #31). Babin names the numbers, launch as it is, or add Turnstile? See `docs/OPEN_DECISIONS.md` (18 Dec, bug-review follow-ups). | ANSWERED 19 Dec (R-1219.14): no caps before launch; nothing built. Today: no cap. | Live batch 3 |
| O-59 (B2-2) | ANSWERED 19 Dec (R-1219.14): left out. 0302 adds a public QR resolver and no way to create tokens; its header says owner approval first. Include or leave out? See `docs/OPEN_DECISIONS.md` (18 Dec). | Leave out | Live batch 2 |
| O-60 (B2-3) | ANSWERED 19 Dec (R-1219.15): live left as it is. 0291 on live: it adds comments and recreates two identical triggers; apply in a quiet window, or leave live as it is? See `docs/OPEN_DECISIONS.md` (18 Dec). | Leave live as it is | Live batch 2 |
| O-61 (B2-4) | ANSWERED 19 Dec (R-1219.16): Claude writes the reverts. 0298, 0300 and 0301 have no Revert. Write one for each, apply without, or leave out? See `docs/OPEN_DECISIONS.md` (18 Dec). | Write reverts first | Live batch 2 |
| O-62 (B2-5) | ANSWERED 19 Dec (R-1219.17): Claude checks read-only. Six old numbers (0059, 0060, 0069, 0073, 0081, 0082) have no row on live. Check by catalog, check by hand, or treat as applied? See `docs/OPEN_DECISIONS.md` (18 Dec). | Catalog check, read-only | Live batch 2 |
| O-63 (B2-6) | ANSWERED 19 Dec (R-1219.18): Babin applies 0260 and 0261 to staging first. Staging lacks 0260 and 0261, which live has. Catch staging up before the rehearsal? See `docs/OPEN_DECISIONS.md` (18 Dec). | Catch staging up first | Live batch 2 |
| O-64 (B2-7) | ANSWERED 19 Dec (R-1219.11): apply 0305 alone, staging then live, after a fresh backup. 0305 is already on main (c5a210abd), so no PR is needed. `authenticated` can run the client-message processor on live and staging today. See `docs/OPEN_DECISIONS.md` (18 Dec). | Apply alone after a fresh backup | Staging, then live (Babin applies) |
| O-65 (BR-1) | Caps, rate limit and bot protection on public booking requests (bug-review #31). Babin names the numbers, launch as it is, or add Turnstile? See `docs/OPEN_DECISIONS.md` (18 Dec, bug-review follow-ups). | Open. Today: no cap. | Live batch 3 |
| O-66 (BR-2) | ANSWERED 20 Dec 2026: option (c), per RULINGS-2026-12-20.md. A deposit shortfall and income taken from a deposit (bug-review #7): become invoice charges and lines, or stay information only? See `docs/OPEN_DECISIONS.md` (18 Dec). | (c), as built: information only. | Live batch 3 |
| O-67 (BR-3) | ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md. Does a per-day service recur in the late day rate (bug-review #8)? See `docs/OPEN_DECISIONS.md` (18 Dec). | Equipment, crew, transport only (12 Aug) | Late fees |
| O-68 (BR-4) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. When a discount cap is reached, which share is trimmed (bug-review #6, 0316)? See `docs/OPEN_DECISIONS.md` (18 Dec). | The member share | Live batch 3 |
| O-69 (BR-5) | May a client read amounts in their own reminder and charge rows (0319, Law 6)? See `docs/OPEN_DECISIONS.md` (18 Dec). | ANSWERED 19 Dec (R-1219.12): hide the amounts from clients (0319 views). Today: they can. | Live batch 3 |
| O-70 (RI-1) | ANSWERED 19 Dec: the system role Coordinator is also included (R-1219.1). Owner, Admin, Manager and Coordinator see the pilot; the crew role "Rental Coordinator" is dropped. See `docs/OPEN_DECISIONS.md` (18 Dec, pilot). | Owner, Admin, Manager and Coordinator | Pilot release (#666) |
| O-71 (SEC-1) | ANSWERED 19 Dec: no, a money role enters the cost (R-1219.10). May the floor (Warehouse, Technician) put a cost estimate on a purchase request it drafts? Law 6 says it sees no money; W9 lets it draft. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | ANSWERED 19 Dec (R-1219.10): the floor drafts without a cost; a money role enters it. Guard in 0321 (batch 3); the entry screen is not built | OS-02 batch 3 |
| O-72 (SEC-2) | ANSWERED 19 Dec: Owner, Admin, Manager and Coordinator only (R-1219.11). Who may record a client's ID document? W10 says Warehouse sees none; today every staff role but Driver can record one. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | ANSWERED 19 Dec (R-1219.11): the booking desk and Manager+ only (Owner, Admin, Manager, Coordinator). Policies in 0321 (batch 3) | OS-02 batch 3 |
| O-73 (LAW6-CRED) | Should a Coordinator be able to set a client's store credit by a direct update? PERMISSIONS C5 says credit overrides are Manager and above; the database lets Coordinator write it today, and L145 pins that. See `docs/OPEN_DECISIONS.md` (19 Dec). | (a) Manager and above only, enforced in the database · (b) keep and amend C5. ANSWERED 19 Dec: (a), store credit is Owner, Admin or Manager only (R-1219.6; 0322). The approved credit limit is still open | OS-02 Law 6 credit path |
| O-74 (LAW6-LIMIT) | May a Coordinator change a client's approved credit limit by a direct update? PERMISSIONS C5 and `credit.override` say a limit override is Manager and above; the database lets a Coordinator write it today. See `docs/OPEN_DECISIONS.md` (19 Dec). | (a) Manager and above only, enforced in the database · (b) keep and amend C5. Stricter reading ⭐ (a); nothing changes until Babin answers | OS-02 Law 6 credit path |
| O-75 (SEC-3) | Who may read a client's ID document? Today Warehouse and Technician can read the row (masked number). W10 says Warehouse sees no ID documents; PERMISSIONS §10 keeps them from Floor and Driver. See `docs/OPEN_DECISIONS.md` (19 Dec). | (a) Owner, Admin, Manager, Coordinator and Accounts only · (b) keep today's masked read. Stricter reading ⭐ (a); nothing changes until Babin answers | OS-02 identity documents |
| O-87 (MR-1) | The cancellation fee is worked out but never billed (no invoice line, no VAT). Bill it as one service line on the Draft invoice, as a separate invoice, or by hand for the trial? See `docs/OPEN_DECISIONS.md` (19 Dec, OS-03). | One line on the Draft invoice | OS-03 |
| O-88 (MR-2) | Floor-made bookings price tiered products at daily rate × days. Port the tier engine to the database, refuse such lines for floor staff, or flag for re-quote? See `docs/OPEN_DECISIONS.md` (19 Dec, OS-03). | Refuse for the trial, port before launch | OS-03 |
| O-99 (RET-1, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.16): damage on quantity stock is a damage finding with product and quantity and no unit; those units stay out of availability until repaired (back to stock) or written off (stock reduced). Built in 0345. See `docs/OPEN_DECISIONS.md` §29. |
| O-74 (LAW6-LIMIT) | May a Coordinator change a client's approved credit limit by a direct update? PERMISSIONS C5 and `credit.override` say a limit override is Manager and above; the database lets a Coordinator write it today. See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.15): (b), a Coordinator may set the approved credit limit; C5 and credit.override amended | OS-02 Law 6 credit path |
| O-75 (SEC-3) | Who may read a client's ID document? Today Warehouse and Technician can read the row (masked number). W10 says Warehouse sees no ID documents; PERMISSIONS §10 keeps them from Floor and Driver. See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.16): (a), only Owner, Admin, Manager, Coordinator and Accounts read a document; the floor learns only that one is on file | OS-02 identity documents |
| O-71 (SEC-1) | May the floor (Warehouse, Technician) put a cost estimate on a purchase request it drafts? Law 6 says it sees no money; W9 lets it draft. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | ANSWERED 19 Dec (R-1219.9): no, a money role fills the cost; build pending | OS-02 batch 2 |
| O-72 (SEC-2) | Who may record a client's ID document? W10 says Warehouse sees none; today every staff role but Driver can record one. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | ANSWERED 19 Dec (R-1219.10): Owner, Admin, Manager, Coordinator; build pending | OS-02 batch 2 |
| O-73 (RI-3) | Should the Today "Fleet Intelligence" entry come back? Removed by the #666 revert; the gate PR does not restore it (R-1219.4). See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.7): left out | Pilot release |
| O-74 (RI-4) | Where does the Owner switch the pilot on in Settings, and must the value come from the server? No Settings row exists; a device-saved value can enable the pilot. See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.6): Settings row, server value only; no device fallback | Pilot release |
| O-75 (RI-5) | May Admin switch the pilot on? R-1218.4 names the Owner; B-1 gives the Owner only (R-1219.4). See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.5): Owner and Admin (reverses R-1219.4) | Pilot release |
| O-76 (RI-6) | Which drawer does the pilot return with: the pre-#666 drawer, or `main`'s drawer with the #666 safety context? See `docs/OPEN_DECISIONS.md` (19 Dec). | ANSWERED 19 Dec (R-1219.8): the pre-#666 drawer, as built | Pilot release |
| O-61 (B2-4) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. 0298, 0300 and 0301 have no Revert. Write one for each, apply without, or leave out? See `docs/OPEN_DECISIONS.md` (18 Dec). | Write reverts first | Live batch 2 |
| O-64 (B2-7) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Preparation only, not applied (N-5). `authenticated` can run the client-message processor on live and staging today. Apply 0305 (in #661) alone and soon, or with batch 3? See `docs/OPEN_DECISIONS.md` (18 Dec). | (a), prepared as a standalone bundle; not applied (N-5) | Standalone hotfix (0305) |
| O-69 (BR-5) | May a client read amounts in their own reminder and charge rows (0319, Law 6)? See `docs/OPEN_DECISIONS.md` (18 Dec). | Open. Today: they can. | Live batch 3 |
| O-70 (RI-1) | ANSWERED 19 Dec: the system role Coordinator is also included (R-1219.1). Owner, Admin, Manager and Coordinator see the pilot; the crew role "Rental Coordinator" is dropped. See `docs/OPEN_DECISIONS.md` (18 Dec, pilot). | Owner, Admin, Manager and Coordinator | Pilot release (#666) |
| O-71 (SEC-1) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. May the floor (Warehouse, Technician) put a cost estimate on a purchase request it drafts? Law 6 says it sees no money; W9 lets it draft. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | No, a money role fills the cost | OS-02 batch 2 |
| O-72 (SEC-2) | ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Who may record a client's ID document? W10 says Warehouse sees none; today every staff role but Driver can record one. See `docs/OPEN_DECISIONS.md` (18 Dec, OS-02). | Owner, Admin, Manager, Coordinator | OS-02 batch 2 |
| AP-1 (16 Dec 2026) | Should overrides, refunds and write-offs wait in the Approvals inbox before they happen? None has a pending record in the database (OPEN_DECISIONS §27) | Open. Until ruled, they are not listed on live. | T12-07 |
| O-82 (ADM-1, 20 Dec 2026) | ANSWERED 20 Dec: defaults accepted (R-1220.1). Configurable roles and overrides reach only inside the base role's branch scope; never above a higher system role. See `RULINGS-2026-12-20.md`. | (b), accepted | Centralized administration (CFG-08b) |
| O-83 (ADM-2, 20 Dec 2026) | ANSWERED 20 Dec: defaults accepted (R-1220.2). "Assistant Manager" and "Senior Coordinator" are job titles that map to the security role Coordinator. See `RULINGS-2026-12-20.md`. | Coordinator, accepted | Centralized administration |
| O-84 (ADM-3, 20 Dec 2026) | ANSWERED 20 Dec: defaults accepted (R-1220.3). Discounts stay ungated (Law 10); any threshold ships Off. Settles CFG-D3. | Ungated, accepted | Centralized administration |
| O-85 (ADM-4, 20 Dec 2026) | ANSWERED 20 Dec: defaults accepted (R-1220.4). Approval figures seeded as written, provisional until the owner confirms each. | Seeded, accepted | Approval limits table (CFG roadmap §0.4 step 4) |
| O-86 (ADM-5, 20 Dec 2026) | ANSWERED 20 Dec: defaults accepted (R-1220.5). An approval type with no approved figure is Owner-only. This narrows deposit release, which is Accounts and Manager today. | Owner-only, accepted | Approval limits table (CFG roadmap §0.4 step 4) |
| O-98 (PUR-1, 22 Dec 2026) | ANSWERED 22 Dec. Once a request has been priced at Rs 50,000 or more, only the Owner decides it, even if lowered. See `RULINGS-2026-12-22-purchase.md`. | (b) Owner only | Built in 0334 |
| RC19-1 | Which line is the 31 Dec trial candidate: the integration tip, or a line that also carries RC-16 (R-1221.x) and RC-17? | **Answered 22 Dec (R-1222.17): the RC-21 candidate, PR #691** | RC-19 candidate; RC-15 coordination |
| RC19-2 | Are R-1221.x and the unpushed local commit `a379822b2` part of the candidate? | Not included | RC-19 candidate |
| RC19-3 | May Warehouse read `id_doc_type` and the last four ID digits through `online_profiles_v` (T7-03 masked read, or the O-75 no-ID-document-row reading)? | Masked read unchanged; stricter reading not applied | RC-19.3 identity privacy |
| RC19-4 | May floor roles link evidence only to bookings they work on, or to any booking in their branch? | Branch rule (0332) | RC-19.4 evidence |
| RC19-5 | Should evidence reads be limited by branch, including Driver? | Unchanged | RC-19.4 evidence |
| RC19-6 | Should online refund amounts be Owner-only under R-1220.5 (0260 admits Owner, Admin, Manager, Accounts)? | Unchanged; recorded | RC-19.5 financial authority |
| RC19-7 | Should expense approval fall back to Owner-only when no approver is configured? | Self-approval refused; no configured-approver rule | RC-19.5 financial authority |
| RC19-8 | Approval thresholds and branch-level rules for money actions. | None set; deposit release Owner-only (R-1220.5) | RC-19.5 financial authority |
| O-89 (BQB-1, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved. Investigate held deposits on #1674 and #1476; add deposit-field support to the bridge; no client balance changes until verified. | Unexplained; due left as Booqable has it | Bridge audit |
| O-90 (BQB-2, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): investigation only. Reconcile the seven cancelled orders and #713 one by one, #44 first, with transaction evidence and a recommended settlement each. No refund, transfer, waiver or cancellation revenue without Babin. | Listed as exceptions only | Bridge audit |
| O-91 (BQB-3, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved. Report gross receivables separately from client credits, computed from the data each run, never typed. | Show netted and owed-only figures | Bridge audit |
| O-92 (BQB-4, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved. Refunds stay separate transaction entries. | As built (R-1222.2) | T9 cutover |
| O-93 (BQB-5, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved with change. Sum matching bulk lines into one hold while keeping each line ID, period and history, with no double count. 0329 now does this (R-1222.1 amended). | As built (R-1222.1) | Booqable hold sync |
| O-94 (BQB-6, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved. Restrict link sharing, keep authorised staff access. Drive showed the workbooks already owner-only; links and steps for Babin in the privacy doc. | No agent change | Bridge privacy |
| O-95 (BQB-7, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved with change. Fetch and reconcile VAT and TDS now; where Booqable has no TDS, find the accounting source; never estimate a missing tax amount. | Shown as not verified | Bridge audit |
| O-96 (BQB-8, 22 Dec 2026) | ANSWERED 22 Dec (R-1222.5): approved. Rename both tiles to say what they count. | Labels unchanged | Office report |
| O-97 (BQB-9, 22 Dec 2026) | Freshness limit per bridge dataset before it shows STALE. | No limit set | Bridge workbook |
| O-100 (OD-1, 22 Dec 2026) | Non-Owner `Applied` deposit movement with only a reason. See `docs/OPEN_DECISIONS.md` §31. | Allowed with a reason | Deposits |
| O-101 (OD-2, 22 Dec 2026) | Manager approves own purchase request under Rs 50,000. See `docs/OPEN_DECISIONS.md` §31. | Allowed | Purchasing |
| O-102 (OD-3, 22 Dec 2026) | Price rise below Rs 50,000 after approval needs re-approval? See `docs/OPEN_DECISIONS.md` §31. | No | Purchasing |
| O-103 (OD-4, 22 Dec 2026) | Approved expense amount frozen? See `docs/OPEN_DECISIONS.md` §31. | Not frozen | Expenses |
| O-104 (OD-6, 22 Dec 2026) | Crew payout TDS rate from Settings instead of the caller? See `docs/OPEN_DECISIONS.md` §31. | Caller-supplied | Crew payouts |
| O-105 (OD-7, 22 Dec 2026) | Role an inactive user row resolves to. See `docs/OPEN_DECISIONS.md` §31. | Client, no client record (0349) | Auth |
| O-106 (22 Dec 2026) | Owner-above-⭐ Rs 25,000 rule for quantity write-offs, and the value used. See `docs/OPEN_DECISIONS.md` §31. | Owner, Admin or Manager, any amount | Inventory (0345) |
| ~~O-107~~ (23 Dec 2026) | **ANSWERED** by R-1223.2: Record Deposit on the booking page (0362). | — | Deposits |
| O-108 (23 Dec 2026) | Should cash payments count in Daily Closing without choosing a bank account, and should cash refunds and expenses be subtracted? See `docs/OPEN_DECISIONS.md` §32. | Only payments on an account with channel Cash count, as today | Daily Closing |
| O-109 (23 Dec 2026) | Booqable during the parallel run: which changes must the nightly list report, may one hold take two units, when does a vanished hold stop blocking, and should a stale feed stop a booking from confirming (R-05.5)? See `docs/OPEN_DECISIONS.md` §32. | As today | Booqable bridge |
| O-110 (23 Dec 2026) | Billing after a bill exists: how are later equipment, a date change, one-off items on an extension and a rental that shrank after payment billed and numbered? See `docs/OPEN_DECISIONS.md` §32. | As today | Billing, VAT |
| O-111 (23 Dec 2026) | Who may clear a QC defect, and on which screen? See `docs/OPEN_DECISIONS.md` §32. | Nobody; the unit stays blocked | Quality |
| O-112 (23 Dec 2026) | May staff type an invoice's date, and how far back or forward? See `docs/OPEN_DECISIONS.md` §32. | Any date before issue, as today | Invoices |
| O-113 (23 Dec 2026) | When a booking's client changes after a bill or payment exists, do the bill and payments move to the new client? See `docs/OPEN_DECISIONS.md` §32. | Edit booking refuses once billed, as today | Bookings |
| O-114 (23 Dec 2026) | Block a deposit refund while the rental still owes money? See `docs/OPEN_DECISIONS.md` §32. | Not blocked, as today; Owner only | Deposits |

### §4.3 How a new decision gets in

Mark the code `TODO(decision)`, add the full entry to `docs/OPEN_DECISIONS.md`, add one row to
§4.2 here, and work on something unblocked. Never invent a product decision.

---

## §5 Calendar

Dates in AD with BS (computed with `src/lib/bs.ts`).

| Milestone | By | What is true |
|---|---|---|
| **M0** | 1 Nov 2026 · 16 Kartik 2083 | This plan merged; T0 done; Babin's week-1 actions started (accounts, backup, merchant applications). |
| **M1** | 22 Nov · 6 Mangsir | **Live batch 0** (0163 alone — closes six anonymous RPCs). Staging rehearses 0157–0177; nine role seats pass; Cloudflare staging behind Access; email domain verified. |
| **M2** | 6 Dec · 20 Mangsir | **Live batch 1 applied by Babin** (the rest of 0157–0177, after a fresh backup). Camera evidence, signatures, ID deposit on staging. Glossary approved. |
| **M3** | 3 Jan 2027 · 19 Poush | Go-live features complete on staging (T2–T5, T8, T3); Fonepay online payment working on staging; Nepali wave 1 (floor) approved. **Live batch 2.** |
| **M4** | 10 Jan · 26 Poush | Device day (iPhone 17 Pro, M4 iPad Pro, Bluetooth scanner, airplane mode) with **usability round 1** (T9-09); D-5 green; security review closed; Booqable data imported and holds live. **Live batch 3.** |
| **Internal launch** | **Thu 31 Dec · 16 Poush** (R-1212.1) | Staff start using the OS; the one-month test (R-08.3) begins. |
| **M5** | 15 Jan 2027 · 1 Magh | Booqable notice terms read in Account & billing (R-1212.3), so the switch-off plan is known before Day X. |
| **Trial** | 31 Dec–31 Jan · 16 Poush–17 Magh (R-1212.1) | Every real job entered in both systems; daily reconcile at 20:00 (R-25.2); Booqable's record wins until Day X, the OS's from Day X (R-1212.5). Nepali waves 2–4 land during the trial; staff switch language as each wave is approved. **Usability round 2 on Wed 20 Jan · 6 Magh** ⭐. |
| **Go / no-go** | 29 Jan · 15 Magh | Babin decides against the §1 list. Nepali 100% approved. |
| **X — go-live** | **Sun 31 Jan · 17 Magh** (R-08.4) | New rentals OS-only; Booqable online booking stops (R-08.8). Public online booking opens with the 18 Feb 2027 launch (R-08.7). |
| **M6** | Wed 17 Feb · 5 Falgun (R-1212.4) | Every open Booqable rental closed or moved into the OS; Booqable data archived. Plan as if access ends 18 Feb 2027. |
| **M7** | 8 Feb · 25 Magh | Booqable non-renewal confirmed in Account & billing, 10 days before the 18 Feb 2027 renewal (margin from the earlier plan; notice terms read by 15 Jan, R-1212.3). |
| **Public launch** | **Thu 18 Feb · 6 Falgun** (R-08.7) | Coordinated launch: `book.babinrentals.com`, the client portal and the company website (12 Nov owner update, UL-01). The company website stays on `babinrentals.com`; only booking links redirect (R-1212.6). |

**Every day:** Claude check-ins at **7:38 AM and 7:38 PM** NPT (W77 — Babin asked for 8; the scheduler runs slightly early) — what changed on GitHub, the fast
checks re-run on `main`, what looks wrong, and the next prompt to paste.

**Every month after X:** usability round on the first Sunday, 11:00–13:00 ⭐ (`docs/USABILITY_TESTS.md`, T9-09).

**Slack (R-1212.2):** X is 31 Jan 2027 and may slip once, to Sun 14 Feb 2027 (2 Falgun) at the latest, so Day X stays before the 18 Feb renewal. The last open
Booqable rental is closed or moved by Wed 17 Feb (R-1212.4). If T7 payments lag, go live with Fonepay only — never let a
missing wallet hold X.

---

## §6 How agents work

Ruled 26 Oct afternoon (W74–W78, W90, L5).

1. **Who builds, who reviews.** **Codex and Gemini build** on Babin's computer. **Claude reviews**
   and never writes to GitHub: it reads the repository, checks every new commit at **7:38 AM and
   7:38 PM** NPT, re-runs the fast checks, and sends Babin a short summary with links, problems and the next
   prompt. Claude's own work (plans, prompts, patches) arrives **as files** that Babin applies.
2. **Three lanes, one agent each, each in its own git worktree** — never two agents in one checkout
   (the 23 Oct "source changed during verification" failures came from that):
   - **Lane A · Codex-1:** T0 (code cards), T1 (code cards), T2 floor (with the 27 Oct stock tools), T9 cutover tooling, **then T8 membership & crew** (L12).
   - **Lane B · Gemini:** T4 shared tools, T5 notifications & email, then T6
     Nepali waves (glossary and machinery early).
   - **Lane C · Codex-2:** T3 booking & money, then T7 online booking & payments.
   - **Claude's own cards (arrive as files, Babin approves):** T6-01 Nepali glossary draft and
     T7-01 online-booking spec. Everything else Claude does is review.
   - **Why this split (L12):** money, permission and security cards (T2-03, T3, T7, T8) go to the Codex
     lanes because they end in Postgres migrations that must pass `check:pglite` + `check:lifecycle`;
     Gemini takes the high-volume UI and text work (delivery, notes, notification screens, Nepali
     extraction) where its large context helps; Claude reads every migration and every money or
     permission diff before Babin merges.
   - **27 Oct (K1):** the stock tools (planned downtime, time between rentals, overbooking per product,
     temporary stock) go to lane A, which already owns the floor transition function that makes
     reservations — one lane owns every stock availability change; the store, money and day-start
     cards go to lane C; route, phone calendars, report a problem, bulk edit, offer emails and editable
     texts go to lane B.
3. **One card = one branch.** Branch name `lane-<a|b|c>/<card-id>-<slug>`, e.g.
   `lane-a/T2-01-camera-evidence`. Each card has a ready prompt in
   [`docs/plans/prompts/`](docs/plans/prompts/README.md) — paste it into the lane's agent.
4. **Run these local checks before you push** (CI is one job on `main` since Babin's 18 Dec ruling R-1218.2; it runs on
   the owner's runner — [`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md) §6). Before an agent says a card
   is done, and again before Babin merges it, run **every step `.github/workflows/ci.yml` runs, in its
   order** — the list is in [`docs/plans/README.md`](docs/plans/README.md), and `npm run gates` is the same
   list as one command: typecheck · lint · local API guards · unit tests with coverage (one pass, mock data) · migrations from scratch ·
   planner selftests · financial integrity · security · lifecycle · server contracts · partial Return · lint:progress ·
   receipt test · page shell · UI copy · contrast · fixture imports · production bundle. SQL changes need
   `check:pglite` and `check:lifecycle` green in the same run (R-35 "Verified"). Drive the changed
   screen in `npm run dev:mock` at 375 / 820 / 1440. Paste the results into the card's PROGRESS entry.
5. **Migration numbers are claimed, not guessed.** Claim the next free number in
   [`docs/plans/MIGRATION_LEDGER.md`](docs/plans/MIGRATION_LEDGER.md) in the branch's first commit.
   If two branches collide, the later merge renumbers (as 0175 → 0177 did).
6. **Files no lane may edit without saying so in its prompt:** `PLAN.md`, `docs/PERMISSIONS.md`,
   `src/lib/rbac.ts`, `src/actions/core.ts`, `src/lib/money.ts`, `src/lib/pricingPipeline.ts`.
   A card that must change one says so; the lane merges it before another lane touches the file.
   **Nepali extraction (T6) touches every screen:** Gemini converts a module only when no open
   card in lanes A or C touches that module's files — the T6 prompts list which modules are free.
7. **Database first.** A permission or gate changes in Postgres (migration + lifecycle step) before
   the UI offers it (P2, P3, N-3).
8. **Live database:** agents write, number and verify migrations; **Babin applies** them in the
   planned batches after a backup (N-5). Staging gets every migration first.
9. **Every card ends with a `PROGRESS.md` entry** (Did / Ruled / Verified, a Completion block
   printed by `npm run completion`, a Remaining block — `npm run lint:progress` checks both), and
   ticks its card in the track file.
10. **Done means:** real data, permissions enforced in the database, the five screen states
    (loading, empty, error, restricted, offline), phone/tablet/desktop, the **screen check** in
    [`docs/USABILITY_TESTS.md`](docs/USABILITY_TESTS.md) §1 passed on every changed screen, tests,
    merged by Babin, PROGRESS logged. A screen that only *looks* finished is not done (Law 16).

---

## §7 Risks

| Risk | Watch for | Response |
|---|---|---|
| Agents collide in one checkout | Receipts "source changed during verification" | §6.1 lanes and worktrees; ledger for migration numbers |
| Nepali approval volume (~4,400+ strings) | Babin approvals fall behind the waves | Glossary first; highest-traffic screens first; ~2 h/day of approvals for three weeks |
| eSewa / Khalti onboarding is slow | No sandbox credentials by M3 | Apply in week 1; go live with Fonepay; add wallets after X |
| 19+ migrations onto a live database with real data | Staging failures, rename mismatches | Backup + restore drill, staging first, three small live batches, rollback notes |
| Double booking during the change-over | OS does not see open Booqable rentals | T9-02 imports Booqable holds daily until the last one ends |
| Photo storage growth | Storage quota warnings | Compress on device (⭐ long edge 1600 px); monthly size check |
| One person approves everything | Owner actions slip | [`BABIN_ACTIONS.md`](docs/plans/BABIN_ACTIONS.md) has dated owner tasks |
| Scope creep | New ideas land in go-live tracks | Anything not in §1 goes to T10 |
| CI runs only on one desktop and is often red | A merge breaks `main` unnoticed, or a stale green run is trusted | Local gates before every merge (§6.4); a complete CI run on the **same head** where it is available ([`docs/AGENT_WORKFLOW.md`](docs/AGENT_WORKFLOW.md) §5); Claude re-runs the fast checks on `main` twice a day and reports red at once |
| Automatic client emails go wrong | Wrong time, wrong client, an amount before approval | Server-built emails only (never browser text); one send per booking + event; the T5-06 register and its test; staging dry run with test clients |
| ~283 agent sessions open (31 Oct count), ~68 of them slips first | A lane falls behind its weekly pace (about 5–6 core sessions); lane C merged ≈ 3 sessions of cards in the week to 31 Oct against ≈ 106 open | Slips-first cards move after day X first (B56), then [soon] cards; Claude reports each lane's pace at the check-ins and flags a lane more than a week behind; if one stays behind for two check-ins, Babin decides what else moves to T10 |
| Five cards change availability (downtime, time between rentals, overbooking, temporary stock, day start) | Two cards edit the same availability code; a booking slips through | One lane owns the stock changes (K1); each such card has a design note and lifecycle steps; the double-booking guard is never bypassed (K4) |
| Offer emails to every client (B34) | Complaints, spam reports, an unsubscribe ignored | Unsubscribe link and header in every email, opted-out never sent, test send first, paced sending (K6, T5-12) |
| The rental day start becomes a setting (B24) | Old bookings re-priced by accident | Each booking keeps its own day start (K3); design note first; financial-integrity test in the gate |

---

## §8 Old PLAN.md citations

Code comments and older docs cite sections of the previous PLAN.md (§0, §4.0b, §4.2, §4.12, §4.16,
§4.23, §4.26, §4.29, §4.31, §4.34, §4.38a/b, §4.49–§4.65, "Phase 6", "Phase 9"). That file is not
in the repository. Read such a citation as **historical**; do not guess what the old section said.
The ones that matter now:

| Old citation | Current home |
|---|---|
| §0 (laws) | `docs/PRODUCT_RULES.md`; this file §0 |
| §4 (open decisions) | this file §4 and `docs/OPEN_DECISIONS.md` |
| §4.12 (TDS) | D25 → T8-08 |
| §4.26 (Nepali coverage gate) | `src/lib/i18n.ts` `canEnable()`; T6 |
| §4.31 (one photo per booking at Pack and Handover) | Still in force (S5); upload built in T2-01 |
| §4.34 (BS table) | `src/lib/bs.ts` covers BS 2078–2095 (to April 2039 AD) |
| §4.38a (breakpoints 768 / 1280) | `PRODUCT_RULES.md` Law 14 |
| §4.49 (consumables) | `OPEN_DECISIONS.md` §4 — resolved, Option A |
| §4.64 (a)–(e) | D9, D10, D8, D7, D17 |
| §4.65 (a)–(c) | D5, D2, D1 |
| Phase 6 (five screen states) | §6.8 here; T10 for the remaining secondary screens |
| Phase 9 (offline) | T2-10, T2-11 |

# Babin Rentals OS — Open Decisions Register

## 25 December 2026 — UAT-02 Consolidated Approved Owner Decisions (12/12 APPROVED — Local RC25 Verified, Hosted Staging Pending)

**Record:** [`RULINGS-2026-12-25.md`](../RULINGS-2026-12-25.md) (`R-1225.1`–`R-1225.12`) and [`docs/uat/UAT-02-APPROVED-OWNER-DECISIONS.md`](uat/UAT-02-APPROVED-OWNER-DECISIONS.md). Existing stricter controls remain on hosted environments until staging migration acceptance and verification pass. Production remains **HOLD**.

- **`DEC-UAT2-1` (A):** `payment.record` = Owner · Admin · Manager · Coordinator · Accounts (does not grant reversal/release).
- **`DEC-UAT2-2` (A):** Preserve `R-06` soft handover gate (warning + named reason + audit; zero money to floor).
- **`DEC-UAT2-3` (B):** Delegated per-tx limits for payment reversal & deposit release — Owner Unlimited, Admin `50,000`, Manager `25,000`, Accounts `10,000`, Coordinator `5,000` (NPR, inclusive); no self-approval (incl. Owner). Implemented locally in RC25 (`0382`/`0384`/`0388`); **hosted stays Owner-only until verified**.
- **`DEC-UAT2-4` (A):** `purchase.approve` Manager `< NPR 50,000` (`5,000,000` paisa), Owner `≥ NPR 50,000`, Admin excluded, sole-active-Owner purchase self-approval preserved (`0380`; not reversals/deposits).
- **`DEC-UAT2-5` (A):** Per-key `set_setting()` authorization (`0381`); Admin limited to `operationalDayStart` & `rentalIntelligenceEnabled`; sensitive/unclassified keys fail closed to Owner-only.
- **`DEC-UAT2-6` (A+A):** `audit_settings_update` Owner-only (`Accounts` stays excluded from audit viewing, `R-1212.14`) + DB-enforced `approved_by` actor identity & server timestamps (`0381`).
- **`DEC-UAT2-7` (A):** Block direct `security_deposits` balance edits; enforce via authorized workflows honoring `DEC-UAT2-3` (`0384`/`0388`; **hosted stays Owner-only until verified**).
- **`DEC-UAT2-8` (Approved):** **8 chars**, upper+lower+digit+symbol, **no periodic expiry**, 5 failed attempts → 30-min server-enforced lockout (`supabase/config.toml` reconciled to `8`, superseding `DOC-OD-12`'s 12-char min; `auth-login-gate` implemented locally; hosted Auth & GoTrue closure separately controlled).
- **`DEC-UAT2-9` (B):** Canonical landing routes — Staff `/today`, `Driver` `/operations`, `Client` `/rentals`.
- **`DEC-UAT2-10` (A):** Conditional staging migration authorization (13 prerequisites; exact reconciled manifest only; no production).
- **`O-87` (A):** Cancellation fee billed on existing Draft invoice (`"Cancellation fee"` line + VAT); advance reconciled; issued invoices immutable (`0385`).
- **`O-88` (A):** Universal server-side pricing engine in Postgres matching `pricingStructures.ts`; zero money leak to floor roles (`0386`/`0387`).

## 22 December 2026 — Purchase approval: lowering the price first (ANSWERED 22 Dec: Owner only, O-98)

**O-98 (PUR-1) — may a Manager lower an open purchase request below Rs 50,000 and then approve it?** Migration 0334 refuses this when both changes are in one write. In two writes it still works: a Manager may price an open request, and the audit log records both changes. Options: (a) leave it and rely on the audit log; (b) once a request has been priced at Rs 50,000 or more, only the Owner may lower it or approve it. ⭐ (b), the stricter reading (B-1). ANSWERED 22 Dec: (b), see `RULINGS-2026-12-22-purchase.md`. Built in 0334. Numbered O-98 because O-89 to O-97 are used on PR #687.

## 19 December 2026 — Rental Intelligence pilot after the #666 revert (ANSWERED 19 Dec: O-73 to O-76)

**O-73 (RI-3) — should the Today "Fleet Intelligence" entry come back?** ANSWERED 19 Dec: left out (option a, R-1219.7). PR #666 added a "Fleet Intelligence" item to the Today overflow menu, gated like the booking item. The revert removed it, and the gate PR (R-1219.4) does not restore it. Options: (a) leave it out until the booking-menu pilot has been used; (b) restore it with the same gate, as #666 had it. Today: left out. The registry alias "fleet intelligence" was removed with the gate; it returns with the entry.

**O-74 (RI-4) — where does the Owner switch the pilot on, and must the value come from the server?** ANSWERED 19 Dec: a Settings row, read from the server only (option a, R-1219.6). A standalone control in Settings ▸ System, because Edit mode is Owner-only. No device fallback, not even before the server answers. R-1218.4 says the Owner turns the pilot on in Settings. Before this answer, no Settings row for `rentalIntelligenceEnabled` existed on `main` or on the gate branch, so the switch could not be reached in the app. Before this answer, the key was not server-read, so when the server has no row the store reads a device-saved value; a device-saved On would enable the pilot on that device. Options: (a) add a Settings row, Owner only (see O-75), and read the value from the server only; (b) add the row and keep the device fallback; (c) leave the switch out until the pilot is ready. Before this answer: no row. The PERMISSIONS.md capability row for the pilot waited for this decision.

**O-75 (RI-5) — may Admin switch the pilot on?** ANSWERED 19 Dec: Owner and Admin (R-1219.5). Babin chose option (b), not the recommended (a); it reverses the Owner-only check that R-1219.4 added. R-1218.4 names the Owner. Migration 0297 let Owner and Admin write every setting, so R-1219.4 adds an Owner-only check for this key under B-1 (stricter wins). Options: (a) Owner only, as now; (b) Owner and Admin. Before this answer: Owner only.

**O-76 (RI-6) — which drawer does the pilot return with?** ANSWERED 19 Dec: the pre-#666 drawer, as built (option a, R-1219.8). The gate restores the pre-#666 drawer that the revert brought back. PR #666 changed the drawer: it added `resolveSupportHardware` (the support-hardware check in `safetyValidator.ts`), an initial checklist stage, and an add-suggestion action. The gate PR restores none of them. Options: (a) the pre-#666 drawer, as in this PR; (b) `main`'s drawer with its safety context and wiring, after review; (c) wait for a reviewed fix. Today: (a).
## 20 December 2026 — Centralized administration: configuration envelope and approval figures (ANSWERED 20 Dec: defaults accepted, O-82 to O-86; see `RULINGS-2026-12-20.md`, R-1220.1 to R-1220.5)

Renumbered on 20 Dec 2026 from O-73 to O-77: those numbers are PR 668's questions on the consolidation branch. The questions below are the same.

## 20 December 2026 — Backend security patch: four decisions the patch leaves open (registered 20 Dec; open)

Source: the backend security patch (`RULINGS-2026-12-20-backend-security.md`). Nothing below is decided by this entry. Each item keeps the default shown until Babin answers.

**O-78 (SEC-P1) — Password complexity class. SUPERSEDED 25 Dec 2026 by `DEC-UAT2-8` (`R-1225.8`, `RULINGS-2026-12-25.md`): minimum 8 characters, uppercase + lowercase + digits + symbols, no periodic expiry, 5 failed attempts → 30-minute server-enforced lockout (supersedes `DOC-OD-12`'s 24 Dec 2026 12-character minimum and `R-1222.19`). Config: `supabase/config.toml` `minimum_password_length = 8`, `password_requirements = "lower_upper_letters_digits_symbols"`. Hosted Supabase Auth setting: Owner changes it in the dashboard (HOLD; not changed here).** Earlier history follows. RE-CLOSED 24 Dec 2026 by OWNER DECISION (strong password policy approved): uppercase letters, lowercase letters, digits and symbols. The minimum length recorded at this entry (8) is SUPERSEDED by DOC-OD-12 (approved, RC24-06, 24 Dec 2026): minimum 12 characters. The 5-attempt and 30-minute lockout are unchanged. Supersedes R-1222.19 (letters and digits) below. Config: `supabase/config.toml` `password_requirements = "lower_upper_letters_digits_symbols"`. Hosted Supabase Auth setting: Owner changes it in the dashboard (HOLD; not changed here).** Earlier history follows. CLOSED 22 Dec by R-1222.19 (Babin's RC-20 answer, the newest): 8 characters with a letter and a number, plus the 30-minute lockout before public launch. This supersedes the (b) answer below and the 12-character minimum.** Earlier text: ANSWERED 22 Dec: (b) lower and upper case, digits and symbols. The minimum length is 12 (`supabase/config.toml`; `docs/PERMISSIONS.md` Security row: "password policy (12 chars, 5 attempts, 30-min lockout)"). The complexity class is left empty because two sources differ: audit SEC-08 option A (letters and digits) and `System.tsx:272` (lower and upper case, digits and symbols). The 90-day expiry and the 5-attempt, 30-minute lockout are not configured anywhere and need app or SQL work. Options: (a) letters and digits; (b) lower and upper case, digits and symbols. ⭐ (b), the stricter reading (B-1), once the password generator is checked to emit symbols.

**O-79 (SEC-P2) — Where does the unsubscribe link point? ANSWERED 22 Dec: (a) `/unsubscribe`, which calls `client-unsubscribe`.** The public page `/unsubscribe` (`src/App.tsx:188`) calls `client-unsubscribe`, which returns JSON. No email carries a working link yet: `queue_offer_campaign` generates the raw token and discards it (`0224:429-430`), so any link producer needs a new migration. Options: (a) ⭐ the link goes to `/unsubscribe`, which calls `client-unsubscribe`; (b) the link goes straight to `client-unsubscribe`, and the reader sees JSON. Also open: an RFC 8058 one-click POST with a form body is refused today (`client-unsubscribe` accepts a JSON body or a `?token=` query).

**O-80 (SEC-P3) — Should finance's direct INSERT into `credit_notes` stay? ANSWERED 22 Dec: (a) keep the direct insert until an issue-credit-note RPC exists.** The policy `credit_notes_insert` (`0117`, finance or admin) is the only way a credit note exists before a paid invoice is voided (`gate.invoice.void_paid`, `0117:148`). The void RPCs (`0121`, `0150`) insert credit notes only inside a void, and no RPC issues one on its own. Lifecycle test L16 uses the direct path. Options: (a) ⭐ keep the direct insert until an issue-credit-note RPC exists; (b) build that RPC, then revoke direct insert in a later migration (one grant line to revert). The backend patch (`0329`, renumbered from `0325`) does not revoke it. The plan called `credit_notes` RPC-only; that is not true today.

**O-81 (SEC-P4) — Should `rider-link` accept the token in the query string? ANSWERED 22 Dec: (a) remove query-string acceptance.** `rider-link` accepts `?token=` as well as the JSON body (`supabase/functions/rider-link/index.ts`, the token line). No caller in `src/` uses the query string. A token in a URL reaches logs and browser history. Options: (a) ⭐ remove query-string acceptance (stricter, B-1); (b) keep it for links already printed or sent. The patch leaves it unchanged.

## 20 December 2026 — Centralized administration: configuration envelope and approval figures (ANSWERED 20 Dec: defaults accepted, O-82 to O-86; see `RULINGS-2026-12-20.md`, R-1220.1 to R-1220.5)

Source: owner direction of 20 Dec 2026 (staff, roles, permissions, approval limits and business policy to be configured in the app). Audit: [`docs/plans/CFG_IMPLEMENTATION_ROADMAP.md`](plans/CFG_IMPLEMENTATION_ROADMAP.md) §0. Nothing below is built or decided by this entry.

**O-82 (ADM-1) — How far may configurable roles and overrides reach?** The owner asked for custom roles and individual overrides. PERMISSIONS §0 and P9 fix the nine enum roles, and §11 calls the matrix a release, not a setting. The binding limits in CFG roadmap §0.2 (money-blind roles, Owner-only list, no delete, audit, last Owner) hold whatever is configured. Options: (a) custom roles and overrides may add any capability that is not on those limits; (b) custom roles and overrides may only add capabilities within the branch scope of the role they are based on, and may never add a capability that a system role of higher rank holds. ⭐ (b), the stricter reading (B-1). Nothing is built until answered.

**O-83 (ADM-2) — Which security role do the job titles "Assistant Manager" and "Senior Coordinator" take?** The owner's default list names eleven roles. The system has nine enum roles and none of these two titles. Titles are kept separate from security roles. Options: (a) map each title to a security role and grant extras through a custom role; (b) create two new enum roles (blocked by N-6 and P9 without a ruling). ⭐ (a) with Assistant Manager mapped to `Coordinator` and Senior Coordinator mapped to `Coordinator` (the lower rung, B-1). The mapping is an owner choice and is shown in the staff directory once answered.

**O-84 (ADM-3) — Discount thresholds against Law 10.** The owner's list includes approval limits for discount percentage and amount. Law 10 and `gate.discount.general` keep discounts ungated (31 Aug 2026; W68). Options: (a) keep discounts ungated and offer no threshold; (b) provide an optional threshold, off by default, that the owner may switch on. ⭐ (a) for the Babin preset: the threshold code can be built later, but it ships Off and no discount is gated until the owner switches it on. This also settles CFG-D3.

**O-85 (ADM-4) — Confirm the seeded approval figures.** PERMISSIONS §6.1 and §13 hold these figures, each marked ⭐ (provisional): expense Rs 25,000 (Manager, Admin, Accounts, with Owner above); purchase request Rs 50,000 (Manager under, Admin and Owner above); maintenance cost Rs 25,000; damage or case charge Rs 25,000 and write-off Rs 25,000 (Owner at and above). ⭐ seed these exact values, shown as provisional in the app until the owner confirms them.

**O-86 (ADM-5) — Figures for approval types that have no approved value.** Credit limit, refund amount, late fee waiver, damage charge waiver, deposit release and booking cancellation override have no approved figure anywhere in the register or PERMISSIONS. Per B-5 the build must not invent one. ⭐ No figure is set, so each of these is Owner-only until the owner sets a figure per role. The owner supplies the figures; the app enforces them.

## 19 December 2026 — Coordinator limit override (OPEN, O-74)
## 19 December 2026 — Coordinator limit override and ID document reads (ANSWERED 19 Dec, O-74 and O-75)

Context: found while implementing R-1219.6 (O-73). PERMISSIONS C5 says a credit-limit override is Manager and above, and `credit.override` (M+) covers a limit above the membership default. The database lets a Coordinator write `clients.approved_credit_limit` with a plain UPDATE: the money guard in 0321 and 0322 covers only the money-blind roles, and Coordinator is money-visible. Found on 19 Dec and not changed.

- **O-74 (LAW6-LIMIT) — may a Coordinator change a client's approved credit limit by a direct update?** Options: (a) no: Manager and above only, enforced in the database the same way as O-73 (a trigger on `approved_credit_limit`); (b) yes: keep today's behaviour and amend C5 and `credit.override`. **ANSWERED 19 Dec: (b), yes: a Coordinator may set the approved credit limit by a direct update; PERMISSIONS C5 and credit.override amended and `canOverrideCreditLimit` aligned (R-1219.15).**
- **O-75 (SEC-3) — who may read a client's ID document?** Today Warehouse and Technician can read the row (the number shows masked to them). W10 says Warehouse sees no ID documents, and PERMISSIONS §10 keeps client identity documents from Floor and Driver. Options: (a) Owner, Admin, Manager, Coordinator and Accounts only; the floor sees no document; (b) keep today's read, masked for Warehouse and Technician. **ANSWERED 19 Dec: (a), only Owner, Admin, Manager, Coordinator and Accounts read a document; the floor learns only that one is on file (R-1219.16).** The recording rule is O-72, already answered (R-1219.11).

## 19 December 2026 — Coordinator raw credit override (ANSWERED 19 Dec, O-73)

**ANSWERED 19 Dec: (a), store credit is Owner, Admin or Manager only (R-1219.6; migration 0322).** The approved credit limit is not covered by this answer and is still open: PERMISSIONS C5 and `credit.override` also put a limit override at Manager and above.

Context: PERMISSIONS C5 puts credit overrides at Manager and above. In the database a Coordinator can still change a client's store credit (`account_credit_paisa`, and the rupee `account_credit`) with a plain UPDATE, because the Law 6 guard covers only the money-blind roles. Lifecycle L145 pins the current behaviour ("Coordinator can set store credit"). Found in the review of PR #666 on 19 Dec and not changed.

- **O-73 (LAW6-CRED) — may a Coordinator set a client's store credit by a direct update?** Options: (a) no: Manager and above only, enforced in the database by a trigger on the credit columns, with the membership RPCs keeping their own role checks; (b) yes: keep today's behaviour and amend C5. ⭐ (a), the stricter reading (B-1). Answered 19 Dec (above); the Coordinator assertion in L145 now asserts a refusal.

## 18 December 2026 — Rental Intelligence pilot: which roles (ANSWERED 19 Dec, O-70)

**O-70 (RI-1) — ANSWERED 19 Dec: the system role Coordinator is included too (option a, R-1219.1).** Owner, Admin, Manager and Coordinator see the pilot; the crew role "Rental Coordinator" is dropped from the gate. The switch still ships Off. Implemented in `src/modules/today/Today.tsx` and `src/modules/rentals/BookingDetail.tsx` on PR #666's branch; logged as R-1219.1 in `RULINGS-2026-12-19.md`.

## 19 December 2026 — OS-03 money rules: two billing gaps (OPEN, O-87 and O-88; renumbered 20 Dec from O-73 and O-74, which are #668's questions)

Context: OS-03 compared the app's price engine (`calculatePricingPipeline`) with the database (`booking_estimate_total`, `create_invoice`) on seven bookings (plain gear, manual 10%, a lone 40%, a 7.5% odd-rounding case, crew with overtime and delivery, 0% VAT, and a 15% + 15% stack). Totals, discounts, VAT and rounding matched to the rupee, and the database refuses a stack above 25% as the engine caps it. Two gaps need a decision because they decide how money is booked.

- **O-71 (SEC-1) — cost estimate on a purchase request drafted by the floor.** W9 lets Warehouse and Technician draft a purchase request, and the draft form shows a unit cost field to every role, but Law 6 says these roles see no money; the database lets them write `purchase_requests.estimated_unit_cost` and `total_estimated_cost` today. Options: (a) the floor drafts without a cost and a money role fills it in; (b) the floor may enter an estimate it cannot read back (submit-only, like a fuel claim). ⭐ (a), the stricter reading (B-1). Nothing changes until Babin answers.
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md.
- **O-72 (SEC-2) — who may record a client's ID document.** W10 says Warehouse sees no ID documents; the database and `recordIdDocument` let every staff role except Driver record one (the number shows masked to Warehouse and Technician). Options: (a) booking desk and Manager+ only (Owner, Admin, Manager, Coordinator); (b) keep the floor able to record one at the counter, masked as today. ⭐ (a), the stricter reading (B-1). Nothing changes until Babin answers.
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md.
- **O-87 (MR-1) — the cancellation fee is worked out but never billed. ANSWERED 25 Dec 2026: Option (a) (`R-1225.11`, implemented locally in `0385_cancellation_fee_billing_o87.sql`).** Option A (2 Nov) sets the tiers and R-24.8 (24 Nov) makes the fee a taxable service at 13% VAT, but `cancelRental` only writes the fee into the cancel reason text: no invoice line, no VAT, no ledger row, and any advance stays on the booking. Options: (a) on cancel with a fee, the server voids the Draft invoice's rental lines and adds one "Cancellation fee" service line (VAT at the booking rate), so the Draft carries only the fee and the existing payment and refund steps settle the advance; (b) a separate cancellation-fee invoice; (c) keep it as text for the trial and bill by hand. ⭐ (a): one invoice per rental (R-03), no new document type, and payments stay immutable (Law 4).
- **O-88 (MR-2) — a booking made by floor staff ignores tiered prices. ANSWERED 25 Dec 2026: Option (a) (`R-1225.12`, implemented locally in `0386_universal_pricing_engine_o88.sql` + `0387_o88_booking_pricing_integration.sql`).** For a money-blind caller `create_booking` prices each line at the product's daily rate × days, because the server has no copy of the pricing-structure engine (`pricingStructures.ts`, 0160/0168). A Coordinator's booking of the same tiered product is quoted by the engine. A 7-day Warehouse booking can therefore cost more, or less with a free pickup or return day rule, than the desk would charge. Options: (a) port the structure engine into the database so every caller gets the same price; (b) refuse, for a money-blind caller, a line whose product has a pricing structure or rules, so the desk books it; (c) let it save and flag the booking for the desk to re-quote before confirming. Approved: (a) universal server-side pricing engine in Postgres with zero price leakage to money-blind roles.

Late fees are in the same state as the cancellation fee: `LateFeePanel` keeps "applied" only on screen and `late_fee_findings` has no writer, so a late fee reaches the invoice only through a deposit application, which O-66 already covers. Answering O-66 answers late fees too.

## 18 December 2026 — OS-02 security audit: two access questions (ANSWERED 19 Dec, O-71 and O-72)

Context (0321 is removed from `main` by R-1219.3 and returns with its own PR): 0321 (R-1218.5, stricter wins) stopped money-blind roles from writing money figures on ten tables and stopped the Client portal from writing its own ID documents. Two cases were left as they are because the rules point both ways.

- **O-71 (SEC-1) — cost estimate on a purchase request drafted by the floor. ANSWERED 19 Dec: (a), the floor drafts without a cost and a money role enters it (R-1219.10; 0321 section 1 and the draft form). The screen where a money role enters the estimate is not built yet.** W9 lets Warehouse and Technician draft a purchase request, and the draft form shows a unit cost field to every role, but Law 6 says these roles see no money; the database lets them write `purchase_requests.estimated_unit_cost` and `total_estimated_cost` today. Options: (a) the floor drafts without a cost and a money role fills it in; (b) the floor may enter an estimate it cannot read back (submit-only, like a fuel claim). ⭐ (a), the stricter reading (B-1). Answered 19 Dec (above).
- **O-72 (SEC-2) — who may record a client's ID document. ANSWERED 19 Dec: (a), the booking desk and Manager and above only (R-1219.11; 0321 section 2 and the app gate). Who may read ID documents is not decided here.** W10 says Warehouse sees no ID documents; the database and `recordIdDocument` let every staff role except Driver record one (the number shows masked to Warehouse and Technician). Options: (a) booking desk and Manager+ only (Owner, Admin, Manager, Coordinator); (b) keep the floor able to record one at the counter, masked as today. ⭐ (a), the stricter reading (B-1). Answered 19 Dec (above).

## 18 December 2026 — Live batch 2: what to apply (PARTLY ANSWERED 19 Dec: O-58, O-61, O-64; O-59, O-60, O-62, O-63 still open)
## 18 December 2026 — OS-02 security audit: two access questions (ANSWERED 19 Dec, O-71 and O-72; build pending in its own PR)

Context (0321 is removed from `main` by R-1219.3 and returns with its own PR): 0321 (R-1218.5, stricter wins) stopped money-blind roles from writing money figures on ten tables and stopped the Client portal from writing its own ID documents. Two cases were left as they are because the rules point both ways.

- **O-71 (SEC-1) — cost estimate on a purchase request drafted by the floor.** W9 lets Warehouse and Technician draft a purchase request, and the draft form shows a unit cost field to every role, but Law 6 says these roles see no money; the database lets them write `purchase_requests.estimated_unit_cost` and `total_estimated_cost` today. Options: (a) the floor drafts without a cost and a money role fills it in; (b) the floor may enter an estimate it cannot read back (submit-only, like a fuel claim). ⭐ (a), the stricter reading (B-1). ANSWERED 19 Dec: (a), the floor drafts without a cost; a money role adds it (R-1219.9). Build pending.
- **O-72 (SEC-2) — who may record a client's ID document.** W10 says Warehouse sees no ID documents; the database and `recordIdDocument` let every staff role except Driver record one (the number shows masked to Warehouse and Technician). Options: (a) booking desk and Manager+ only (Owner, Admin, Manager, Coordinator); (b) keep the floor able to record one at the counter, masked as today. ⭐ (a), the stricter reading (B-1). ANSWERED 19 Dec: (a), the booking desk and Manager and above (R-1219.10). Build pending.

## 18 December 2026 — Live batch 2: what to apply (ANSWERED 19 Dec, O-59 to O-64; O-58 earlier)

Context: ten migrations on `main` (0291, 0293, 0294, 0296, 0297, 0298, 0300, 0301, 0302, 0303) are not on live. Nothing was applied. Full plan, evidence and revert text: [`docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`](live/APPLY_PLAN_BATCH_2_2026-12-18.md). All items below were answered on 19 Dec (O-58 to O-64); the ⭐ marks show the defaults that were offered.

- **O-58 (B2-1) — 0298 and the payment hold. ANSWERED 19 Dec: seed Off, keep later changes (option a).** 0298 now inserts `paymentHoldEnabled = false` and does nothing if a row exists, so the Off answer survives the batch. Writing Off before the batch alone would not hold, because the old seed overwrote it. Logged as R-1219.2 in `RULINGS-2026-12-19.md`.
- **O-59 (B2-2) — 0302 public QR resolver.** The file header says not to apply without owner approval. The resolver is callable by anyone, and no code creates tokens yet. Options: (a) include; (b) leave out until tokens can be created. ⭐ (b).
  - ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md.
- **O-60 (B2-3) — 0291 on live.** Live already has the same trigger logic and the same grants (function bodies hash-identical to the repo file once carriage returns are removed, 18 Dec). 0291 would add two comments and recreate two identical triggers (a short lock on `inventory_reservations` and `external_holds`). If applied it must go before #661's 0312. Options: (a) apply in the batch, in a quiet window; (b) leave live as it is and note it in the ledger; (c) decide later. ⭐ (b).
  - ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md.
- **O-61 (B2-4) — no Revert in 0298, 0300 and 0301.** Options: (a) Claude writes a revert for each, for Babin to review; (b) apply without one; (c) leave them out of batch 2. ⭐ (a), and none applies without one. Batch 3 has the same gap in 0315, 0316 and 0319 (checked 18 Dec); the same options apply to them.
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md.

- **O-59 and O-60 answered 19 Dec (carried from the #671 branch).** O-59: leave 0302 out of batch 2 (R-1219.14 there). O-60: leave live as it is and note it in the ledger (R-1219.15 there). Both IDs also name other rulings on this branch; see the note in RULINGS-2026-12-19.md.
- **O-61 (B2-4) — no Revert in 0298, 0300 and 0301. ANSWERED 19 Dec for batch 2: (a), approved (R-1219.7). The batch-3 reverts for 0315, 0316 and 0319 are still to be written.** Options: (a) Claude writes a revert for each, for Babin to review; (b) apply without one; (c) leave them out of batch 2. ⭐ (a), and none applies without one. Batch 3 has the same gap in 0315, 0316 and 0319 (checked 18 Dec); the same options apply to them.
- **O-62 (B2-5) — six number gaps on live (0059, 0060, 0069, 0073, 0081, 0082).** Staging has rows for them; live has none under those numbers. Options: (a) Claude runs a read-only catalog check of each effect; (b) Babin checks in the SQL editor; (c) treat them as applied under other numbers. ⭐ (a).
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Check prepared (`docs/live/batch-2/LEGACY_GAP_CATALOGUE_CHECK_2026-12-20.sql`), not run.
- **O-63 (B2-6) — staging catch-up of 0260 and 0261** (live has them since 22 Nov; staging does not). Options: (a) Babin applies them to staging before the rehearsal; (b) rehearse batch 2 only. ⭐ (a).
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md.
- **O-64 (B2-7) — 0305 early.** `authenticated` can execute `process_due_client_message_events(integer)` on both staging and live today (read-only grant check, 18 Dec); its twin `process_due_payment_reminders` is service-role only. 0305 (in the integration PR, so not on `main` until that is merged) fixes it in two statements. Per 0305's header the public booking page signs up anyone who types an email; not checked here. Options: (a) apply 0305 alone, staging then live, soon after a backup; (b) apply it with batch 3; (c) decide later. ⭐ (b) until answered; the grant is live today.
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md. Preparation only (`docs/live/hotfix-0305/`); not applied (N-5).
- **O-64 (B2-7) — 0305 early. ANSWERED 19 Dec: (a), apply 0305 alone, staging then live after a backup (R-1219.8). Staging is done; live waits for Babin's backup confirmation (N-5).** `authenticated` can execute `process_due_client_message_events(integer)` on both staging and live today (read-only grant check, 18 Dec); its twin `process_due_payment_reminders` is service-role only. 0305 (in the integration PR, so not on `main` until that is merged) fixes it in two statements. Per 0305's header the public booking page signs up anyone who types an email; not checked here. Options: (a) apply 0305 alone, staging then live, soon after a backup; (b) apply it with batch 3; (c) decide later. ⭐ (b) until answered; the grant is live today.
- **O-59 (B2-2) — 0302 public QR resolver. ANSWERED 19 Dec: leave it out (R-1219.14).** The file header says not to apply without owner approval. The resolver is callable by anyone, and no code creates tokens yet. Options: (a) include; (b) leave out until tokens can be created. ⭐ (b).
- **O-60 (B2-3) — 0291 on live. ANSWERED 19 Dec: leave live as it is, and note it in the ledger (R-1219.15).** Live already has the same trigger logic and the same grants (function bodies hash-identical to the repo file once carriage returns are removed, 18 Dec). 0291 would add two comments and recreate two identical triggers (a short lock on `inventory_reservations` and `external_holds`). If applied it must go before #661's 0312. Options: (a) apply in the batch, in a quiet window; (b) leave live as it is and note it in the ledger; (c) decide later. ⭐ (b).
- **O-61 (B2-4) — no Revert in 0298, 0300 and 0301. ANSWERED 19 Dec: Claude writes the reverts for Babin to review; none applies without one (R-1219.16).** Options: (a) Claude writes a revert for each, for Babin to review; (b) apply without one; (c) leave them out of batch 2. ⭐ (a), and none applies without one. Batch 3 has the same gap in 0315, 0316 and 0319 (checked 18 Dec); the same options apply to them.
- **O-62 (B2-5) — six number gaps on live (0059, 0060, 0069, 0073, 0081, 0082). ANSWERED 19 Dec: Claude checks read-only (R-1219.17).** Staging has rows for them; live has none under those numbers. Options: (a) Claude runs a read-only catalog check of each effect; (b) Babin checks in the SQL editor; (c) treat them as applied under other numbers. ⭐ (a).
- **O-63 (B2-6) — staging catch-up of 0260 and 0261. ANSWERED 19 Dec: Babin applies them to staging first (R-1219.18).** (live has them since 22 Nov; staging does not). Options: (a) Babin applies them to staging before the rehearsal; (b) rehearse batch 2 only. ⭐ (a).
- **O-64 (B2-7) — 0305 early. ANSWERED 19 Dec: apply alone, staging then live, after a fresh backup (R-1219.11). Babin applies it.** `authenticated` can execute `process_due_client_message_events(integer)` on both staging and live today (read-only grant check, 18 Dec); its twin `process_due_payment_reminders` is service-role only. 0305 fixes it in two statements. Correction (19 Dec): 0305 is on `main` from commit c5a210abd (the 18 Dec bug-review merge), not from the integration PR, and the revert keeps it. Per 0305's header the public booking page signs up anyone who types an email; not checked here. Options: (a) apply 0305 alone, staging then live, soon after a backup; (b) apply it with batch 3; (c) decide later. Answered 19 Dec: (a). The grant is live today.

## 18 December 2026 — Bug-review follow-ups: what is still unruled (PARTLY ANSWERED 19 Dec: O-65 and O-69; O-66 to O-68 still open)

Context: the 15 Dec bug review left five questions as `TODO(decision)` in the code. They were in the code but not in this register or in `PLAN.md` §4.2; they are indexed here (18 Dec, integration of #661 and #662). Nothing below changes behaviour: each marker says what the code does today. None invents a figure (B-5).

- **O-65 (BR-1) — caps, rate limit and bot protection on public booking requests (bug-review #31). ANSWERED 19 Dec: no caps before launch (R-1219.14). Nothing is built.** `submit_booking_request` (0306, 0307) now takes catalogue items only and a portal-bound client, but has no cap on lines per request, no cap on quantity per line, no per-sender rate limit, and no bot protection (a Turnstile check needs keys). Options: (a) Babin names the numbers (lines per request, quantity per line, requests per sender per hour) and Claude builds them; (b) launch as it is and watch for abuse; (c) also put a Turnstile-checking Edge Function in front (needs keys, Babin's action). No ⭐: any default would be an invented figure. Today: no cap.
- **O-66 (BR-2) — a deposit shortfall, and income taken from a deposit (bug-review #7).** `BookingDetail.tsx` shows the part of a damage or late charge that the deposit does not cover (`summary.balanceDuePaisa`) as owed, but it is not added to the invoice, and an `Applied` deposit movement writes no invoice line, so income taken from a deposit reaches neither revenue nor VAT. R-03 appends damage and late fees to the Draft invoice; nothing rules how a deposit application meets that line. Law 4 applies (a deposit never touches Rental Total or Outstanding). Options: (a) the shortfall becomes a charge on the Draft invoice and an Applied movement creates an invoice line; (b) the shortfall only; (c) neither, as built (shown for information). No ⭐. Today: (c).
  - ANSWERED 20 Dec 2026: option (c), per RULINGS-2026-12-20.md.
- **O-67 (BR-3) — per-day services in the late day rate (bug-review #8).** `src/lib/lateFee.ts` builds the late day rate from equipment, crew and transport, because the 12 Aug ruling names only those three. Services, and consumables (stored as services), are left out. Options: (a) a per-day service recurs in the late day rate; (b) keep equipment, crew and transport only. ⭐ (b), which is today's behaviour and the 12 Aug ruling.
  - ANSWERED 20 Dec 2026: option (b), per RULINGS-2026-12-20.md.
- **O-68 (BR-4) — which share a discount cap trims (bug-review #6).** 0316 recomputes a member discount from the current gear. When the Law 10 stacking cap is reached (25 for a stack of discount rows, 100 for a lone row), it trims the member share and leaves the other rows, which are fixed stored figures. At booking time this equals the quote, which already allocated the cap. Options: (a) trim the member share, as built; (b) trim all rows in proportion; (c) trim the other rows first. ⭐ (a).
  - ANSWERED 20 Dec 2026: option (a), per RULINGS-2026-12-20.md.
- **O-69 (BR-5) — a client reading their own reminder and charge rows (0319, Law 6).** 0319 keeps two policies that let a client read their own rows: `client_message_events` (through the booking's client; a `damage_charge` payload carries `approved_amount`) and `payment_reminders` (`outstanding_amount`). Its header states this as intended. `CLAUDE.md` N-1 names Client together with Warehouse, Technician and Driver. Floor roles are already kept out of both. Options: (a) keep: a client may see amounts about their own booking; (b) hide the amounts from the client role (a masked view); (c) remove the client read. No ⭐: B-1 (stricter wins) points to (b) or (c), and the file header says (a).
- **O-69 (BR-5) — a client reading their own reminder and charge rows (0319, Law 6). ANSWERED 19 Dec: (b), hide the amounts from clients (R-1219.12; 0319 views). No client screen reads these tables yet.** 0319 keeps two policies that let a client read their own rows: `client_message_events` (through the booking's client; a `damage_charge` payload carries `approved_amount`) and `payment_reminders` (`outstanding_amount`). Its header states this as intended. `CLAUDE.md` N-1 names Client together with Warehouse, Technician and Driver. Floor roles are already kept out of both. Options: (a) keep: a client may see amounts about their own booking; (b) hide the amounts from the client role (a masked view); (c) remove the client read. No ⭐: B-1 (stricter wins) points to (b) or (c), and the file header says (a).

## 13 December 2026 — Stage 2.1 decision sheet (ANSWERED)

- Babin: "Keep all four". A client block needs a reason, also in the database (R-1213.1); deactivating a client needs a reason of 10+ characters (R-1213.2); Record Payment keeps the seven method buttons, closing O-21 (R-1213.3); the five floor defaults O-23 to O-27 stay for launch (R-1213.4). Migration 0289 enforces the first two. Ruling: [RULINGS-2026-12-13.md](../RULINGS-2026-12-13.md).

## 12 December 2026 — validate_mfa_provider_proof (ANSWERED)

- **O-34 (production-only MFA proof function):** Babin answered "Do both" on 12 Dec 2026: drop `public.validate_mfa_provider_proof(text, text)`. Its production body returned valid for any 6-character code and nothing calls it; EXECUTE was already revoked on production on 10 Dec. Migration `0279_drop_validate_mfa_provider_proof.sql`. The same answer applied the repository `0277` to production.

## 12 December 2026 — Launch dates and Settings scope (ANSWERED)

Answered by Babin in chat on 12 Dec 2026 ("Use all picks"). Recorded in [RULINGS-2026-12-12.md](../RULINGS-2026-12-12.md).

- **D-08g → R-1212.1:** the 31 Dec internal launch happens; the one-month test runs 31 Dec 2026 to 31 Jan 2027.
- **D-08i → R-1212.2:** Day X may slip once, to 14 Feb 2027 at the latest.
- **D-08j → R-1212.3:** the Booqable notice-terms check is due 15 Jan 2027.
- **D-08d → R-1212.4:** plan for Booqable access to end on 18 Feb 2027; open Booqable rentals closed or moved by 17 Feb.
- **D-08c → R-1212.5:** Booqable wins until Day X, the OS wins from Day X; differences fixed at the 20:00 reconcile.
- **D-08f → R-1212.6:** the company website stays on babinrentals.com; only booking links redirect.
- **D-08h → R-1212.7:** "online booking is live" moves to the 18 Feb launch.
- **D-08k → R-1212.8:** device day is 10 Jan 2027.
- **S-1a → R-1212.9:** General and People & Access follow the PERMISSIONS §3 grid. Built.
- **S-1b → R-1212.10:** branch directory closed to every ✕ role; Warehouse management at Inventory ▸ More ▸ Warehouses. Built.
- **S-1c, S-1g, S-2(b) → R-1212.11:** close in the database too. **Ruled and written**, merged in #610 as 0286, 0287 and 0290; on staging 13 Dec, live applied by Babin per N-5.
- **S-1e → R-1212.12:** restricted tabs hidden; Settings opens on System. Built.
- **S-1f → R-1212.13:** header buttons follow the role. Built.
- **S-2(a), S-2(c) → R-1212.14:** Accounts stays out of the audit log; PERMISSIONS §3 Accounts cell is ✕.
- **S-1d → R-1212.15:** the staff roster stays Owner-only.

## 11 December 2026 — 0277 migration source of truth (ANSWERED)

- **O-33 (0277 canonical source):** the hardened repository `0277_capture_production_only_functions.sql` is the forward source of truth. `docs/live/0277_production_apply.sql` remains the exact historical record of the SQL applied to production on 10 December 2026. It is evidence only; it does not replace the repository migration. Ruling: [RULINGS-2026-12-11.md](../RULINGS-2026-12-11.md) R-12.1.

## 8 December 2026 — Booqable run-off model and Warehouse branch access (ANSWERED IN PART)

Answered in chat by Babin on 8 Dec 2026. Recorded in [RULINGS-2026-12-08.md](../RULINGS-2026-12-08.md).

- **R-08.1 (answered):** Booqable is not cut over. Both apps run for a few months. The 10 Mar 2027 cancellation date no longer applies.
- **R-08.2 (answered):** Warehouse loses the branch directory, its CSV, Add Branch and the rail. Warehouse keeps the Warehouse management view.
- **R-08.3 (answered):** Both apps run for one month, as a test. This replaces "a few months" in R-08.1.
- **R-08.4 (answered as typed):** Day X is 31 Jan 2027 (17 Magh 2083). New rentals go into the OS only from then. This replaces Mon 1 Feb 2027 in the plan.
- **R-08.5 (answered):** Booqable keeps running after Day X for the run-off, and is not renewed on 18 Feb 2027. This answers D-08b. Switch-off is non-renewal, not cancellation.
- **R-08.6 (answered):** Booqable and the OS sync both ways while both run. Babin is building the sync. The conflict rule is open (D-08c).
- **Confirmed:** R-08.4 to R-08.6 by "Yes all" in chat, 8 Dec 2026.
- **R-08.7 (answered):** Public online booking, the client portal and the company website go live with the coordinated launch on Thu 18 Feb 2027, not at Day X. Read from "In feb we will plan 18". Day X moves only the staff side.
- **R-08.8 (answered, "Feb 18 live"):** Booqable's online booking stops at Day X (31 Jan 2027) and stays off until the public site goes live on 18 Feb 2027. This closes D-08e.

**Answered 12 Dec 2026 (see the 12 December entry above and RULINGS-2026-12-12.md):**
- **D-08c (sync conflict rule; R-08.6).** When Booqable and the OS disagree about a booking, which record wins, and how are differences reconciled? R-25.2 (the 20:00 daily reconcile) and R-25.7 (freeze after 14 days of zero discrepancies) are unchanged.
- **D-08d (access end date; new from R-08.5).** Does Booqable's access end on 18 Feb 2027, or at the end of the paid period? Check Account & billing for the notice terms and the end date. If access ends on 18 Feb, open Booqable rentals must be closed or moved before then; T9-06's target of 1 Mar 2027 falls after that date. The 22 Nov ruling (O-32, R-22.7) assumed no Booqable rentals open on Day X, which the run-off does not match; reconcile.

- **D-08f (root domain from the launch; new from R-08.7).** T9-05 and O-1 (B5, 27 Oct) redirect the whole `babinrentals.com` to the booking site. The 12 Nov owner update (UL-01) and the Day X runbook keep the company website on `babinrentals.com`, with scoped redirects only. My reading is that the 12 Nov update governs; Babin confirms.

- **D-08g (31 Dec 2026 internal launch and the start of the test; new).** R-24.1 (24 Nov) started the one-month test in December. The PLAN trial runs 11–31 Jan (21 days). The 31 Dec 2026 launch documents still describe Day X on 31 Dec, and they now carry banners. Does the 31 Dec internal launch still happen, and does the one-month test start then?
- **D-08h (PLAN §1 G7; new).** G7 makes "online booking is live" a condition of go-live. R-08.7 and R-08.8 put public online booking at the 18 Feb 2027 launch, not at Day X. Move G7 to that launch? The T7 card is already updated.
- **D-08i (slip rule; new).** The PLAN slack rule lets X slip to 15 Feb (3 Falgun), with a 10 Mar deadline that R-08.1 withdrew. R-08.4 fixes X at 31 Jan. Does the slip rule stay, and what deadline replaces 10 Mar? The same wording appears in T9_CUTOVER and the T9-04 prompt.
- **D-08j (notice-terms check; new).** The Booqable notice-terms check is due by 1 Feb (BABIN_ACTIONS, T9-08 and its prompt). That is after Day X (31 Jan). Should it be done before Day X?
- **D-08k (device day; pre-existing).** PLAN and the T9-09 prompt put the device day on 10 Jan. T9_CUTOVER moves the physical iPad and scanner day to Phase 2, after go-live. Which one?

**Not decided here:** the sync conflict rule (D-08c), the access end date and open rentals (D-08d), the root domain (D-08f), and D-08g to D-08k above. Each is a product decision and waits for Babin.

---

## 7 December 2026 — Settings scope for floor and desk roles (S-1, ANSWERED 12 Dec 2026 — see R-1212.9 to R-1212.15)

**Question.** [`PERMISSIONS.md`](PERMISSIONS.md) §3 marks several staff roles ✕ on Settings rows, but the app does not yet enforce all of them. The change in commit `24d045f2` closes Settings ▸ General and ▸ People & Access to **Warehouse only**, as approved in chat on 7 Dec 2026. The rest is open:

- **S-1a (roles).** Should Technician and Driver also lose General and People; should Coordinator and Accounts lose People (§3 ✕; the code still shows the tab)? The route already refuses Client, and PERMISSIONS §3 marks Client ✕ on General, People and Branches. From 8 Dec 2026 the predicates deny Client on those three too, enforcing those ✕ cells (B-1). Babin to confirm the Client cells.
- **S-1b (Branches; Warehouse closed 8 Dec, R-08.2).** §3 marks Settings ▸ Branches ✕ for Warehouse, Coordinator, Technician, Accounts, Driver and Client. The branch directory still shows manager, phone, staff and warehouse counts, and the branch CSV (`branchCsvRows`, `BranchesWarehouses.tsx:106-113`) carries them to any staff role. The Warehouses view lives under this tab (`App.tsx:401-404`), and §3 has no Warehouses row. Where should that view live for the floor, and should the directory and its CSV close now?
- **S-1c (database).** The `settings` table lets any staff role read non-money rows (`0158_settings_table.sql`, `settings_select`), and the app hydrates them at every sign-in (`settingsSync.ts`). Organisation name, VAT number, business phone and owner WhatsApp number therefore reach every staff session. The client-side gate hides them; the database does not. Should these keys be restricted in the database (a migration, not yet written, not applied per N-5), or does the all-staff read stand as a ruling?
- **S-1d (roster).** `OPEN_DECISIONS` §7 (resolved 3 Oct) says all staff may read `staff_directory_v`. §3 marks People & Access ✕ for Warehouse. The UI roster is Owner-only today. Which governs?
- **S-1e (landing).** Restricted tabs stay visible for Warehouse, and bare `/settings` lands on the restricted Business tab, which the P0 spec asserts (`operations-p0-acceptance.spec.ts:366`). The alternative hides the tabs and lands on System, which would need that assertion changed. Which?
- **S-1f (header).** "View audit log" and "Add Branch" show to every role in the Settings header. §3 marks Audit Log ✕ for Warehouse and others.

- **S-1g (branch rows read by Warehouse; 8 Dec 2026).** `branches_select` is `auth_is_staff()` (0022:56-59), and the grant at 0093:98 covers every column. So a Warehouse session can read every branch row through the API, including phone, address, email and PAN/VAT number. The 8 Dec change hides the directory in the UI only. Closing it is a migration in one of two shapes: (a) a row deny for Warehouse, or (b) a column revoke with role-gated readers. First, `reconcileStockCheck.ts` must stop reading branches for its fallback (a separate bug, logged in PROGRESS). Babin chooses the shape. Nothing is written or applied here.

**Default in the build.** Warehouse closed on General, People & Access, and on the Branches directory, its CSV, Add Branch and the rail (R-08.2, 8 Dec). Client and a missing role are denied on all three. Nothing else changed. Do not widen or narrow further without a ruling.

**Index.** Also listed in [PLAN.md](../PLAN.md) §4.2 as S-1.

## 25 November 2026 — Dual-entry execution, physical GiST precedence, recovery On-Stop & cutover criteria (ANSWERED)

The latest owner operational decisions are recorded in [RULINGS-2026-11-25.md](../RULINGS-2026-11-25.md):
- **R-25.1 (Dual-entry scope):** Full parallel dual-entry from Day 1 — 100% of counter walk-ins, phone reservations, and quotes entered into both Booqable and Babin Rentals OS simultaneously.
- **R-25.2 (Daily financial reconciliation):** Shift-end reconciliation at 20:00 NPT comparing physical cash, Fonepay QR, and bank slips against Babin Rentals OS `/finance/closing` and Booqable register totals, archiving zero-variance slips.
- **R-25.3 (Physical conflict precedence):** Fail-closed Babin Rentals OS GiST reservation rules prevent physical double-booking. If a conflict occurs, staff resolve the schedule/serial before dispatch and log the incident in the cutover sheet.
- **R-25.4 (Recovery On-Stop automation):** Automatic "On Stop" at Stage 2 (24 hours overdue without approved extension), blocking new checkouts unless overridden with an audited Manager/Owner reason.
- **R-25.5 (Deposit return rail):** Same-rail instant refund with damage deduction — cash returned from cash deposit drawer, digital via bank/eSewa to client account, net refund signed off on receipt.
- **R-25.6 (Rental intelligence deployment):** PR #397 approved to merge as an advisory-only assistant for Owner and Coordinator roles, non-blocking sidebars without autonomous state changes.
- **R-25.7 (Booqable freeze Day X exit trigger):** Booqable frozen to read-only archive mode only after **14 consecutive days of zero financial & inventory discrepancies** between systems.

---

## 24 November 2026 — Launch alignment, VAT invoice timing, recovery SOP & fee grid rulings (ANSWERED)

The latest owner decisions are recorded in [RULINGS-2026-11-24.md](../RULINGS-2026-11-24.md):
- **R-24.1 (Cutover Transition):** 1-month parallel dual-entry run alongside Booqable starting in December, verifying zero discrepancy before Booqable is frozen to read-only ahead of the 18 February 2027 renewal.
- **R-24.2 (O-17 VAT invoice issuance timing):** Official pre-printed IRD paper VAT invoices are written and registered into the OS at **Final Return Settlement** once all extensions, damages, and final charges are known. Active rentals receive non-tax supporting confirmation/quote PDFs.
- **R-24.3 (Recovery SOP / PR #402):** 3-Stage graded escalation: Day 1 (0–24h) friendly check-in by Coordinator, Day 2–3 (24–72h) formal written demand with replacement value warning by Manager, Day 7+ formal legal demand letter & police loss report filing by Owner.
- **R-24.4 (O-13 Security deposits):** Per-product default deposit (e.g. Rs 10,000 for FX6/Komodo), waivable for verified repeat clients / VIPs with an audited reason. Deposits remain balance sheet liabilities held in trust (Law 5).
- **R-24.5 (O-20 Elite tier):** Invite-only for top production houses with the annual fee waived upon achieving NPR 5,00,000 in annual spend.
- **R-24.6 (Public portal rollout):** Controlled internal OS launch on December 31; public online booking portal at `book.babinrentals.com` opened in January after staff operational confidence.
- **R-24.7 (O-15 / O-30 Delivery fee grid):** E-Van / 4-Wheeler: NPR 2,000 inside Ring Road, NPR 3,000 outside Ring Road (Valley); outside valley quoted per trip. Scooter: NPR 150 inside / NPR 250 outside.
- **R-24.8 (O-7 / O-10 Cancellation VAT):** Cancellation fees are classified as taxable service charges with 13% Nepal VAT applied.

---

## 20 November 2026 — Phase 1 launch scope + accountant owner decisions (ANSWERED)

**Physical peripherals are post-launch:** Babin explicitly deferred all physical iPad, Bluetooth/barcode scanner, camera barcode, label/shop printer and native hardware share-sheet verification/purchases to **Phase 2 after live**. Do not treat these as pre-live launch blockers; preserve software/emulation tests and keep physical acceptance statuses pending. For Phase 1, use counter PC/desktop and manual item lookup with working staged Pack/Handover/Return/Reset, security, payments, availability and audit. See `docs/plans/T1_RELEASE.md`, `T2_FLOOR.md`, `T3_BOOKING_MONEY.md`, `T9_CUTOVER.md`.
- **T3-31 Counter sale device deferral confirmed (20 Nov 2026):** Babin ruled: *"WE DONT NEED DEVICE WE WILL USE DEFICE FUCTION AFTER LIVE SO NO NEED"*. Physical device/scanner testing for counter sales is formally deferred post-live. Software verification (PR #234 core, PR #240 daily closing, invoice numbering, actor spoofing guards) is fully merged to `main` with 86/86 PGlite lifecycle and CI green. T3-31 is closed as done.

**Eight owner accounting rulings already finalized — do not ask again:** (1) official pre-printed paper VAT invoices, with OS documents as supporting/non-tax PDFs; (2) enter actual paper invoice numbers with duplicate checks and audit; (3) TDS suggestion requires manager/authorized confirmation and verified rate/legal basis; (4) issued corrections preserve the original with linked approval/credit note; (5) refundable deposits in a separate liability ledger; (6) daily reports plus monthly accountant package; (7) dedicated Accountant role with read/review/export but no destructive financial/settings edits; (8) isolated/staged implementation, external accountant sign-off, then separate owner approval before production activation. Product choices are final. **External statutory tax confirmation, sample accountant sign-off and hosted staging are NOT deemed completed** by this entry. No production changes approved.

**Staging location (read-only verified 20 Nov 2026):** Supabase project `babin-staging` (`klhmsrunqrdxjudyhnkm`) is `ACTIVE_HEALTHY` in Singapore, but `public` currently contains **zero application tables**. T1-02 remains open for reviewed staging schema/fixtures and role tests. Do not create another Supabase project, run production writes, copy personal client data casually, or claim staging acceptance yet.

---

## 18 November 2026 — Delivery fee grid follow-ups (R-9.18, R-9.20)

Babin ruled the grid (9 Nov 2026): zone × vehicle, twelve Settings values, outside valley quoted per trip. Built as migration 0244 and the 'not set' helper. Three product questions are not answered and are NOT decided by the build:

- **O-28 (Q-1), ANSWERED 18 Nov 2026: the grid replaces the per-zone fee.** Dispatch moves to the grid; the per-zone fee on delivery_zones is retired. Built: dispatch reads the grid (migration 0246); the booking form fills the charge from the grid cell and the Settings zone form no longer takes a per-zone fee (migration 0247 makes the column nullable and the fee optional on create). Neither booking nor dispatch reads delivery_zones.fee_paisa any more. The column is KEPT, not dropped (nothing is deleted); dropping it is a later step. Local gates only; not applied (N-5). The mock fixture at src/actions/delivery/createDeliveryJob.ts:57 is not a fee source in the real path and was left as is.
- **O-29 (Q-2), ANSWERED 18 Nov 2026: Manager and Owner may type grid amounts.** Built in migration 0244 (set RPC allows Owner and Manager). The quoted flag stays Owner-only. Who may type grid amounts: Owner only (built, stricter under B-1) or Manager and up (the 0189 zone-fee rule)?
- **O-30 (Q-3), ANSWERED 18 Nov 2026: staff pick the zone at booking; delivery jobs inherit it.** Built: `bookings.delivery_zone_id` and `set_booking_delivery_zone()` (migration 0246); the New Rental form picks the zone and saves it on the booking; jobs inherit it through their booking. The job's vehicle class is chosen on the delivery assign sheet (`set_delivery_job_vehicle_class`). Interpretation to confirm with Babin: the booking's delivery charge now fills from the grid by zone and the vehicle class chosen on the form (the replacement for the per-zone fee that used to fill it); staff can still type over it.
- **O-30 (original question):** How does a delivery job get its zone (Inside Ring Road, Outside Ring Road, Far valley, Outside valley)? Set at booking, at dispatch, or from the address? Not ruled.

---

## 5 November 2026 — Glossary editing in Settings (O-22)

Babin requested glossary changes from Settings during the conflict repair. **Answered 5 Nov 2026:** editing is **Owner only** and **approved term changes apply throughout the app immediately**. The glossary's existing 1 Nov approval remains recorded; automatic OK statuses from the faulty wave exporter are not review evidence. T0-12 implements an explicit Owner approval action, append-only shared revisions and immediate text refresh. Whole-app Nepali activation remains gated independently. No hosted write path is enabled until Babin applies the locally verified migration (N-5).

## 2 November 2026 — Owner replies, implementation and tax checks still pending

The latest owner decisions are recorded in [RULINGS-2026-11-02-OWNER.md](../RULINGS-2026-11-02-OWNER.md). This is a **docs-only record**; no financial rule has been shipped or verified in the app.

**Answered in business terms:** O-4 digest 05:30 NPT; O-12 excess membership credit remains account credit; O-14 new separate invoice for additional charges once the original is issued, while unissued drafts are updated in place; O-20 Elite has a **fixed** (amount not yet supplied) annual fee; O-15 scooter inside/outside fees NPR 150/250 and vehicle-zone prices configurable in Settings; Booqable renewal **18 February 2027**; staged launch and A/B/C development lanes approved in principle.

**Owner answers requiring compliance checks:** O-5 owner specified 1.5% withholding on services (accountant to verify); O-6 owner believes IRD-certified e-billing is not needed (requires statutory verification); O-7 expressly non-VAT bills do not charge VAT (classification and returns need accountant check); O-11 agreement approach approved but final terms text missing; O-16 printer/scanner purchase approved in principle, models not chosen; O-20 Elite fixed fee, amount missing.

**O-10 cancellation policy — ANSWERED via approved Option A:** A confirmed, not-yet-started booking cancelled **more than 48 hours** before scheduled start is free. Cancellation **more than 24 and up to 48 hours** before start is **50% of pre-VAT rental subtotal for bookings longer than 2 rental days**, else free. Cancellation **within the final 24 hours** costs **one rental day's charge for a 1–2-day booking**, or **the higher of one rental day's charge and 50% of pre-VAT rental subtotal** for a booking longer than 2 days. Drafts/unconfirmed free. Staff override requires authorized role, reason and audit. This supersedes historical incomplete O-10 entries below. Full test cases in [RULINGS-2026-11-02-OWNER.md](../RULINGS-2026-11-02-OWNER.md). **Not implemented**; tax treatment is a compliance check, not a pending cancellation-rate decision.

**Answered on 24 Nov 2026:** O-17 (VAT invoice issued at final return settlement), O-20 (Elite membership invite-only with fee waived at NPR 5,00,000 spend), O-15/O-30 (van zone rates NPR 2,000 inside / 3,000 outside), O-10 (cancellation fee 13% VAT applied), and unreturned gear 3-stage escalation (PR #402).

**Still unanswered / Phase 2:** Physical scanner/printer hardware model selection (deferred post-live by Babin 20 Nov 2026); external statutory tax certification.

**Safety:** Retain the P0 release HOLD. Do not alter issued invoices in place, assume tax compliance, deploy, or create paid staging without explicit approvals. Treat the above dated ruling as newer than the historic entries below.

---

## 28 October 2026: switch-user PIN length (T1-15) — ANSWERED 1 Nov: 4 digits (O-18)

**Answered 1 Nov 2026 by Babin ("4 pin"): the switch-user PIN is 4 digits.** T1-15 carries the migration
that moves `0066` from 6 to 4; see `RULINGS-2026-11-01.md` (R-1). Below: what the migration does, then the original
question, kept for the record.

**What the migration does:**
- Babin answered **"4 pin"** on 28 Oct 2026. The shipped 6-digit parameter in migration `0066` is
  relaxed by his explicit instruction — migration **`0208_staff_pin_four_digits.sql`** (claimed in
  the MIGRATION_LEDGER, written on `lane-a/T1-15-switch-user-with-name-plus-pin`): `set_staff_pin`
  enforces exactly 4 from now on; `verify_staff_pin` accepts 4 **or** 6 during the transition so
  hashes enrolled before the ruling keep verifying until their owners rotate them.
- Follow-up (not a decision, a scheduled tightening): once the live roster has rotated, a later
  migration narrows verify to 4-only.
- The honest cost is stated in the migration header: the space drops to 10^4; the 5-try/15-minute
  lockout makes an even-odds continuous attack take ~10.4 days of uninterrupted tries.


- The T1-15 card and ruling W53 say "tap name + **4-digit** PIN"; the shipped security
  parameter in migration `0066` enforces `^[0-9]{6}$` (6 digits, 5-try lockout).
- B-1 (stricter wins) recommends **keeping 6** and amending the card's wording; relaxing
  a shipped security parameter is Babin's explicit word, not an agent's edit.
- Context: `docs/verification/T1-15_DESIGN.md` (the card's design note, awaiting the
  Claude check-in review). Either answer unblocks the code sessions.
- Indexed as **O-18** in `PLAN.md` §4.2 on 31 Oct (⭐ keep 6 digits until Babin answers). Commit
  `ddda296` (29 Oct) says "staff PIN is 4 digits (Babin 28 Oct)", but its files are equipment-preview
  code and no ruling file records that answer, so the question stays open until Babin confirms.

## 31 October 2026: who may write team notes (T4-04) — ANSWERED 1 Nov: every staff member (O-19)

**Answered 1 Nov 2026 by Babin ("all staff yes"): every staff member may write team notes.**
`rbac.canCreateTeamNote` now allows every staff role and the red test is green; see
`RULINGS-2026-11-01.md` (R-2). The text below is the original question, kept for the record.

- The T4-04 card and migration `0185` let **every staff member** write a team note (`auth_is_staff()`);
  `src/lib/rbac.ts` `canCreateTeamNote` allows **Coordinator and above** only, so Warehouse, Technician
  and Driver cannot write one in the app; `src/actions/notes/__tests__/createTeamNote.test.ts` expects
  every staff member and is red on `main` `9e219db`.
- ⭐ Until Babin answers, the app's narrower rule stands (CLAUDE.md B-1: a conflict is never resolved by
  widening). Indexed as **O-19** in `PLAN.md` §4.2. Either answer is one line in `rbac.ts` (or the
  policy in `0185`) plus the test.

## 27 October 2026: the Booqable round

Babin answered 56 questions on what to take from his Booqable study:
[`RULINGS-2026-10-27-booqable.md`](../RULINGS-2026-10-27-booqable.md) (B1–B56, Claude's resolutions
K1–K7). It closed:
- **O-1** — `babinrentals.com` redirects to `book.babinrentals.com` from day X; a full company website
  comes after go-live (B5).
- **O-2** — when a paid booking cannot go ahead: sub-rent, then the nearest similar item, then a full
  refund or account credit, the client's choice (B39).
- **O-3** — no security deposit online; it is taken at handover (B38).
- **§4 below (consumables)** — Option A stays, with a stock count (B14); 0141/0142 are kept.

Nothing new is open: every answer had a ruling or a stated reading. PLAN.md §4.2 keeps O-4 … O-17.

## 26 October 2026 (afternoon): the workflow round

Babin answered a second round (~100 questions) on the daily workflow and how the build runs:
[`RULINGS-2026-10-26-workflow.md`](../RULINGS-2026-10-26-workflow.md) (W1–W91, Claude's resolutions
L1–L12). It also settled these earlier ⭐ items: daily volume (10–20 pickups and returns, W3); a fully
booked item offers both a similar owned item and a sub-rent (W10); overdue escalation = everyone at
once (W39); the cleaner may QC their own work when alone (W43); damage found after the client left is
claimed from the client by default (W44).

New open items, each with a ⭐ default in [`PLAN.md` §4.2](../PLAN.md):
- **O-14** — a fully paid (numbered) invoice that later changes: second invoice or credit note? The
  accountant decides; until then the app blocks such a change with a clear message (T3-14).
- **O-15** — the fee for each delivery zone (T4-07); ⭐ Rs 3,500 per valley zone.
- **O-16** — label printer and Bluetooth scanner models (replaces O-8); Claude proposes, Babin buys.
- **O-17** — VAT timing: may the tax invoice wait until full payment (W16)? [VAT Act 2052 §6](https://nepallaws.com/Laws/value-added-tax-act-2052/section-6-place-and-time-of-supply/) sets the
  time of a supply at the earliest of the invoice, the service or the payment, and has its own rule for
  part payments — so an advance or the handover may already require the invoice. The accountant decides;
  if needed the numbering moment becomes one setting, and T3-14's numbering step ships only after the answer.
- **O-20** — what fee is on a custom-fee plan such as Elite (D22 implementation, T8-03 review). The
  plans Babin sent leave Elite's annual fee blank: the price is negotiated per client. Until the plan
  table answers it, the app refuses the change (`GATE:membership.custom_fee`) so an unpriced term can
  never silently cost Rs 0 or credit the whole old fee; a negotiated fee typed into the dialog is
  recorded on the membership row and prices any later change out of it (a renewal carries the recorded
  fee onto the new term). A membership whose fee was never recorded and whose plan lists none is
  likewise refused (`GATE:membership.fee_unknown`) — the unused days cannot be priced and Babin
  decides the fee before the change can be sent. `TODO(decision)`: Babin sets Elite's pricing basis
  (a listed fee, or per-client negotiation kept as is). *(Numbered O-20: main's O-18 is the
  switch-user PIN length, O-19 the team-notes authority.)*

## 26 October 2026: Babin's ruling round — what it closed, what is still open

Babin answered every open owner decision in one session (54 questions). Full wording, readings and
reverts: [`RULINGS-2026-10-26.md`](../RULINGS-2026-10-26.md). Index of what remains open, each with
a ⭐ default: [`PLAN.md` §4.2](../PLAN.md) (O-1 … O-13). Entries below this section are kept as
history; where one is closed here, the ruling id is given.

| Entry below | Closed by |
|---|---|
| 24 Oct — authoritative physical-clearance record after repair | **D4** — closing the Maintenance (repair) job with a note → T2-06 |
| 20 Oct — P0-B Technician excluded from Handover | **D3** — Technician may Pack, Hand over, Return, Reset → T2-05 |
| 20 Oct — P0-B location scoping | **D27** — one site (Boudha) for now; automatic staff grant |
| 17 Oct / §14 — legacy Storage objects | **D33** — quarantine (kept, no access) → T1-06 |
| §11 D-2 — Booqable seasonal rulesets | **D20** — import with end dates → T9-01 |
| §11 G3 — structure-priced invoices | engineering → T3-09 |
| §12 / §4.64(a) duplicate / re-book | **D9** → T3-01 |
| §12 / §4.64(b) VAT-inclusive rates | **D10** — no |
| §12 / §4.64(c) delivery rescheduling | **D8** — driver job only + WhatsApp draft → T4-02 |
| §12 / §4.64(d) late/night charge | **D7** — staff add a service line → T3-10 |
| §12 / §4.64(e) depreciation lives | **D17** — per category ⭐ → T10 |
| §12 / §4.65(a) Reset next-unit priority | **D5** — badge + sort, 4 h ⭐ → T2-07 |
| §12 / §4.65(b) Handover gate 1 override | **D2** — any handover-capable staff with a reason → T2-04 |
| §12 / §4.65(c) ID document as deposit | **D1** — yes, instead of cash → T2-03 |
| §13 per-unit revenue attribution | **D16** — by days out → T10 |
| §13 cancellation fee policy | **D12** — tiers by notice, set by Babin → T3-03 |
| §13 bank / cash balance | **D15** — via daily closing → T3-07 |
| §14 unattributed offline work | **D28** — exported to a file per device, never auto-assigned → T4-06 |
| §15 VAT classification | **D13** — zero-VAT invoices are non-VAT bills → T3-04 |
| §16 production model | **D26** — groups bookings (after go-live) |
| §16 legacy local-record ownership | **D28** → T4-06 |
| §17 Technician Pack authority | **D3** |
| §18 crew overtime and hourly pay | **D24** — day rate + staff-added half/full overtime days, billed and paid → T8-06 |
| §19 equipment navigation | **D19** — one page, seven sections → T3-08 |
| §20 membership term on change | **D22** — new term, unused days credited → T8-03 |
| §20 lapsed renewal | **D23** → T8-04 |
| §20 plans themselves | **D32** — Babin sends the table → T8-01 |
| §20 two write paths | engineering → T8-03 (stricter rule set wins) |
| §5 BS calendar beyond 2083 | not a decision: `src/lib/bs.ts` already covers BS 2078–2095 |

Still open as engineering, not owner decisions: §17 branch attribution of **historical**
report cohorts, and the original-revision capture for legacy offline updates (§17 last bullet).

## 24 October 2026: Return reservation contract — engineering scope pending

- Owner availability policy is settled by Booking Operations v1.1 and `RULINGS-2026-10-24.md`: pending cleanup alone is not a hold. This is not an open product-policy question.
- `TODO(decision)`: the brief also says no migration. A disposable PGlite probe confirms that partial Return leaves A's original reservation active while B remains out; GiST rejects A's new overlapping reservation (`23P01`). Clarification is pending on authoring/verifying a narrow local-only database correction. No hosted apply, release-by-query workaround or migration is authorized by this entry.
- `TODO(decision)`: identify the authoritative physical-clearance record for a genuine damage/QC finding after repair. Financial approval/disposition is not proof of physical repair. Current availability remains conservative on non-voided findings and recorded defects; do not auto-clear them based on Reset, payment or case finance.
- Probe and UI evidence are under `artifacts/booking-operations-20261024/` and `docs/verification/booking-operations-20261024/`.

## 24 October 2026: guarded 0171 + 0172 integration — APPROVED

Babin explicitly chose **“Integrate the guarded pair”**, including the explained pristine/global, history/scoped, revoke-last/deny-all and Owner/Admin superior/self-target rules. Shared-source integration and permanent security/CI wiring are authorized and being verified. This resolves the model/canonical-source choice below, not N-5 hosted application or production readiness. Unbooked Reset uses the unit's current warehouse branch, as already selected. New current evidence will be recorded in `verification/OPERATIONS_BRANCH_INTEGRATION_2026-10-24.md`.

Available physical devices are iPhone 17 Pro and M4 iPad Pro. Device acceptance has not yet run; no external scanner model/interface was identified. Isolated staging credentials/role fixtures and owner-controlled backup/cutover remain required. The unrelated Technician/Handover and legacy Storage decisions below are not changed by this approval.

## 23 October 2026: pending 0171 / canonical checkout — HISTORICAL, resolved above

- A draft operations-branch migration appeared locally and was repeatedly removed by external checkout/cleanup activity. Its guarded recovery candidate closes the existing Admin superior/self-target bypass and passes 169 migration / 31 lifecycle / 18 security-group local checks. Candidate and original are preserved at C:/Users/use/AppData/Local/Temp/babin-current-main-20261023-173608; this is not approval of the draft's location model or administration policy.
- Active migration present at reconciliation: false. Current application verification remains incomplete. User choice is pending between pausing other writers and restoring pending fixes, or keeping current main with the draft in recovery. No answer or product ruling is inferred from file changes or source comments.
- The pre-existing P0-B location-scoping decision remains OPEN. Confirm the authoritative site model, permitted grant administration and Reset enforcement/integration before treating the feature as delivered. No live migration, role expansion or deletion is proposed by this record.

### Pinned verification follow-up — Reset branch enforcement

- Commit `14dbbe3a` contains 0171 and 169 migration files. A disposable PGlite probe allowed a synthetic Warehouse actor only on branch A and correctly refused the explicit Reset assertion for branch B, yet that actor still updated one branch B `cleaning_queue_entries` assignment through the API role. `floorVerb.ts` does not invoke the early assertion described in 0171. This is a locally reproduced enforcement gap, not a hosted test or a completed feature. Evidence: `artifacts/release-checkpoint/checkpoint-14dbbe3a/reset-branch-probe.json`.
- **RESOLVED / RESET-BRANCH-0171, Babin 23 October:** “Use the unit’s current warehouse branch.” Unbooked items resolve `product_units.warehouse_id → warehouses.branch_id`; linked items retain booking branch. No fallback to the actor's or unit's separate branch. The broader P0-B model/admin approval above remains open.
- Candidate engineering is isolated in the attached `verified-release-checkpoint` worktree: 0172 restrictive queue/task policies cover old and new scope; floor actions call the early assertion; positive/negative tests cover revoke, transfer, reparenting, unknown/inactive identities and existing role limits. Its fixed-source pipeline, full suite/coverage (5,339/5,339), 170 migrations and 31 lifecycle steps pass. Candidate integration and permanent CI wiring remain pending; no production application is authorized.
- Contributor governance gap: `AGENTS.md` and `CLAUDE.md` reference root `PLAN.md`, which is absent in this checkout. This decision is logged here instead of inventing a replacement roadmap.

## 20 October 2026: per-operation grant matrix (P0-B) — ACTIVE, one open cell

- The four global operations now carry **one grant each** (Booqable adoption spec P0-B: Booqable's 13 flat grants cover no operational action, so the granularity is net-new). `lib/rbac.ts` exposes `canPack` / `canHandover` / `canReturn` / `canReset` + `canPerformOp(role, op)`; `actions/core.ts` resolves `operations.pack|handover|return|reset`; the four rental actions declare their specific grant instead of the coarse `operations.perform` (kept as a dispatcher case for compatibility).
- Matrix as shipped: **Pack / Return / Reset** = Owner · Admin · Manager · Warehouse · Technician (identical to the old coarse set — no behaviour change). **Handover** = Owner · Admin · Manager · Warehouse — Technician excluded, matching the committed UI wiring (`BookingOperationsMenu`, `BookingDetail` primary action) that already gates the Handover control per-op.
- Consequence: a Technician can no longer complete a handover through any path (UI hides it, dispatcher now denies it). This closes the UI-stricter-than-engine divergence but is a real product change.
- **TODO(decision):** confirm Babin wants Technician excluded from Handover (client-facing handoff). Veto = point `canHandover` at `canPerformOperations` in `src/lib/rbac.ts` — one line, no migration, the dispatcher and UI follow automatically.
- **Still open (the other half of P0-B):** location scoping — a grant is meaningless without a site. Needs a grant table + RLS (migration under N-5: write, verify `check:pglite` + `check:lifecycle`, Babin applies).

## 17 October 2026: legacy Storage object mapping — ANSWERED 26 Oct (D33: quarantine, kept with no access)

- Live `documents`/`evidence` object SELECT/INSERT/UPDATE policies currently test authenticated bucket membership only. Existing PERMISSIONS.md §3/§5 requires client ownership, money omission and identity-document restrictions. Private buckets alone do not enforce that matrix.
- Engineering work required: bind stored paths to authoritative document/evidence records and apply those records' role/ownership rules when creating signed URLs or reading/updating objects. Existing exports use several path formats, and some uploads are signed before metadata registration.
- **TODO(decision):** determine the disposition of legacy/unregistered paths during the scoped-access migration (inventory and quarantine vs an approved remapping process). Do not silently expose orphan files or invent a cross-client fallback. No broader read or write permission is proposed.
- Keep production release blocked on a tested policy/storage-client migration and real Client A/Client B plus staff-role Storage API acceptance. No live policies were changed by this audit. Root PLAN.md is absent from the current checkout; this record is the active decision reference.


**Status:** Authoritative Active Decision Register  
**Last Reconciled:** 3 October 2026

*Note: All decisions resolved by rulings R-00 through R-43 or verified in `PROGRESS.md` (e.g. damage resolution, fail-closed transitions, atomic booking creation, same-day rentals, 13% VAT) have been removed from this register.*

---

## 1. Bundle Component Removal / Deactivation (§4.52) — RESOLVED
- **Decision:** Implemented soft-deactivation obeying Law 3 (no physical `DELETE`).
- **Implementation:** Migration 0134 (`is_active`, `deactivated_at`, `deactivated_by`), `updateBundle` line deactivation action, query filtering in `bundles.ts`, and UI component removal with non-empty bundle validation in `EditBundle.tsx`.
- **Status:** Resolved (25 September 2026).

---

## 2. Closing Zero-Value Rentals Without Billing (§4.51) — RESOLVED
- **Decision:** Implemented explicit Owner/Admin override action with mandatory audit reason (minimum 10 characters).
- **Implementation:** Migration 0135 (updates `apply_booking_stage_transition()` to accept override and record `'CloseOverride'` in `audit_events`), `closeRental` action with permission checks, and `BookingDetail.tsx` zero-value close trigger modal.
- **Status:** Resolved (25 September 2026).

---

## 3. Purchase Request Approval Scope (§4.29) — RESOLVED
- **Decision:** Narrowed `purchase.approve` strictly to `Owner · Manager` in both database RLS and application RBAC.
- **Implementation:** Migration 0064 & 0069 (`auth_can_approve_purchase()`), `src/lib/rbac.ts` (`canApprovePurchase`), and `src/actions/inventory/approvePurchaseRequest.ts`.
- **Status:** Resolved (Migrations 0064, 0069).

---

## 4. Consumable Inventory Tracking Semantics (§4.49)
- **Question:** How should consumable items (tape, gels, batteries) be handled across the Return and Reset workspaces?
- **Context:** Serialized assets require physical check-in and damage evaluation. Consumables are consumed during the rental.
- **Proposed Options:**
  - Option A: Treat consumables as non-returnable expense lines that auto-resolve upon Handover.
  - Option B: Track returned unused bulk quantity and credit the difference.
- **Current Status:** Confirmed by Babin on 27 Oct 2026 (B14: consumables with a stock count — Option A stays). Resolved as Option A (29 Sep 2026, spec addendum Trial 13 gaps #3/#5): Consumable-tracked lines are exempt from the Return receipt gate (0141, verb + workspace agree) and deplete `products.total_quantity` automatically at Handover into append-only `consumable_stock_movements` (0142). WRITTEN + VERIFIED locally, NOT APPLIED to production — Babin may still flip to Option B before the production apply, which would replace 0141/0142.

---

## 5. Official Bikram Sambat Calendar Expansion (§4.34)
- **Question:** Provision of official month lengths for BS 2084 and beyond.
- **Context:** *(corrected 26 Oct 2026)* `src/lib/bs.ts` carries month lengths for **BS 2078–2095** (`BS_MAX_YEAR = 2095`, i.e. to April 2039 AD). The earlier wording "anchors BS 2083" was stale. Extending beyond 2095 needs the official publication of the Nepal Calendar Determination Committee.
- **Current Status:** Not blocking; revisit before 2038.

---

## 6. Non-physical floor transitions and completion (§4.59) — RESOLVED
- **Decision:** Non-physical lines (`Service`, `Sub-rental`, `Manual item`) are exempt from Pack and Handover physical gates (matching the 0139 Return gate). Services are displayed as informational lines without requiring barcode scans, fake movements, or checklist ticks. Service-only bookings advance via a dedicated `fulfillServiceRental` action (`Booked -> Packed -> On Rent -> Returned`) without opening empty warehouse Pack/Return sessions or fabricating equipment movements.
- **Implementation:** Migration 0149 (`apply_booking_stage_transition()` with `v_has_physical_lines` and non-physical line exemption in Handover gate), `src/actions/rentals/fulfillServiceRental.ts`, `src/actions/rentals/floorVerb.ts`, `src/lib/rentalActions.ts` (`isServiceOnly`), `src/modules/rentals/HandoverWorkspace.tsx`, and `src/modules/rentals/BookingDetail.tsx`.
- **Status:** Resolved (3 October 2026, Migration 0149).

## 7. Who may read the staff roster (`staff_directory_v`) — RESOLVED
- **Decision:** Option (b) (All staff) — keep `auth_is_staff()` on `staff_directory_v`. All authenticated internal staff roles (Warehouse, Technician, Driver, Coordinator, Accounts, Manager, Admin, Owner) may view colleagues on shift and operational rosters. External clients and unauthenticated public/anon remain strictly blocked.
- **Implementation:** Migration `0148_view_anon_leak_closure.sql` (enforces `where auth_is_staff()` inline and revokes `anon` SELECT).
- **Status:** Resolved (3 October 2026, Babin ruling).

---

## 8. Payment Document Numbering Sequence — RESOLVED
- **Decision:** Option 2: Switch payment document sequence to short sequential format `PAY-94` (`padding: 1, include_year: false`), aligning new payment numbers with booking (`BK-1`) and invoice (`INV-1`) bare sequence conventions. Historical payments 1..93 remain immutable under Law 3 and Law 4 as `PAY-2026-0001` .. `PAY-2026-0093` (`trg_payments_reject_update`).
- **Implementation:** Migration `0151_payment_numbering_short_format.sql` (updates `number_sequences` for `payment` to `padding = 1, include_year = false`).
- **Status:** Resolved (3 October 2026, Babin ruling, Migration 0151).

---

## 9. Security Deposit Release and Settlement Authority (D1) — RESOLVED
- **Decision:** Authority is scoped strictly to `Owner · Admin · Manager · Accounts` (`M+ · Accounts`), matching capability `deposit.release` in `docs/PERMISSIONS.md` §4.6. Operations staff (`Warehouse`, `Technician`) and `Coordinator` inspect physical gear and flag missing/damaged items, but liability release and movement recording require management or financial authority.
- **Implementation:** Capability `deposit.release` enforced in `src/actions/core.ts`, `src/lib/rbac.ts` (`canReleaseDeposit`), and `src/actions/finance/settleDeposit.ts`.
- **Status:** Resolved (4 October 2026, Babin ruling).

---

## 10. Audit Reason for Security Deposit Penalty Application / Forfeiture (D2) — RESOLVED
- **Decision:** When any portion of a client's security deposit is applied to damages, late fees, or missing equipment penalties (`Applied` movement), an explicit audit reason of at least 10 characters is mandatory, matching the zero-value close override standard.
- **Implementation:** Validation in `src/actions/finance/settleDeposit.ts` (`appliedReason.trim().length >= 10`) and tested in `src/actions/finance/__tests__/settleDeposit.test.ts`.
- **Status:** Resolved (4 October 2026, Babin ruling).



---

## 11. Booqable adoption (7 October 2026) — what is still Babin's

Provisional rulings are in `RULINGS-2026-10-07.md`; these three are the ones that need a person.
- **D-1 (per-location settings)** — proposal adopted ⭐: only `operationalDayStart` may be overridden per location. Nothing reads a location yet (one site). Flip = widen `settings_location_overridable()` (0158).
- **D-2 (the 4 seasonal rulesets: SUMMER25, New year, Christmas ×2)** — **open.** Proposal: import, then let them expire on their end dates. `pricing_rulesets.valid_until` (0160) carries the date. Nothing is imported yet (the Booqable bridge code is not in this repository).
- **D-3 (who publishes a team saved view)** — proposal adopted ⭐: Manager and above (0159). Flip = `save_view()` and `canPublishTeamViews`, together.
- **G3 persistence (engineering, not a product call, but it blocks Stage 5 cutover)** — pricing structures price a **quote** today; an invoice cannot yet reproduce them. Needs `create_booking` to accept a line total plus a `price_breakdown` snapshot (a new migration, 0161+, with the R-35 gates). Until then a structure-priced product must be keyed with a flat rate on the booking.

---

## 12. The May page briefs (8 October 2026) — eight product calls, full text in MAY_BRIEF_DECISIONS.md

From checking `D:\proects\md` against `step1-foundation`. Fonepay, the live return countdown and Create & add another were built (PROGRESS.md, 8 Oct). These were not, because each one needs a person to decide.
- **§4.64 (a)–(e)** (filed as §4.61) — duplicate / re-book a rental · VAT-inclusive rates · rescheduling a delivery (the Delivery workspace also runs on `localStorage` seed rows) · a late/night charge at booking time · per-category useful lives for the Depreciation Reserve.
- **§4.65 (a)** (filed as §4.62) — show which units Reset needs next, worked out from the next booking's pickup time (`data/reset.ts:163`). Is it wanted, as a label or a sort, and inside what window?
- **§4.65 (b)** — a manager override for Handover gate 1 (receiver ID not verified): allowed at all, by whom, and where it is recorded (`HandoverWorkspace.tsx:89`, `OVERRIDE_UNAVAILABLE`).
- **§4.65 (c)** — holding a citizenship card, passport or licence as the deposit: whether to record it, as a non-money record kept apart from deposits (Law 5); whether it satisfies gate 4; its "returned to client" terminal action; and who may see the ID photo (PII).


## 16 October 2026 — Rental revert and archive scope (resolved)

- **Explicit answers:** Manager reversals before handover only; Archive only Closed/Cancelled bookings, retaining searchable history. Post-handover custody undo is excluded.
- **Implementation:** O16-3 in RULINGS-2026-10-16-operations-ui.md; migration 0167 adds the audited, idempotent writer. See PROGRESS.md for verification and application status.

## 13. Report figures with no source (16 October 2026, Law 16 pass) — answered 26 Oct except utilization (D16 per-unit revenue, D12 cancellation fee, D15 bank balance)

The Law 16 report pass (PROGRESS.md, 2026-10-16) replaced invented figures with "Not tracked yet". Each of these needs a person before it can be measured:
- **Per-unit revenue attribution** — how a booking line's value is split across the units that served it (Asset ROI revenue, margin, ROI, maintenance drag). `TODO(decision)` in `src/lib/queries/assetRoi.ts`.
- **Cancellation fee policy** — the Rentals report showed a 48 h / 24 h / 50 % fee schedule no ruling contains. Removed; is there a policy, and does it charge?
- **Bank / cash balance** — Cash Flow opening and closing cash, runway, Working Capital and the current ratio need a recorded bank balance; none exists.
- **Utilization and idle cost** — need unit state history over time (Equipment Performance, Inventory, Damage & Maintenance downtime).

## 14. ASTRA legacy storage and offline identity reconciliation (20 October 2026)

- **TODO(decision): legacy unregistered document/evidence objects.** Migration 0170 retains all bytes but refuses access without an authoritative document or operation-session link. Establish verified ownership and the permitted role before mapping old paths; do not reopen bucket-wide access to recover a link.
- **TODO(decision): unattributed offline work.** Earlier queue entries lack submitting-account/project identifiers. They remain on the device, including duplicate legacy payloads in the held-work store. A person must establish provenance before an explicit recovery workflow can adopt them; automatic reassignment or deletion is forbidden.
- Root `PLAN.md` is absent on current main. These questions are recorded here and in the active progress ledger rather than inventing a replacement plan or product policy.

## 15. VAT classification provenance (20 October 2026)

- **TODO(decision): distinguish exempt from zero-rated turnover.** The Sales/VAT report currently groups invoices with zero recorded VAT under a combined category. A zero tax amount alone does not establish an exemption. Identify the authoritative persisted classification and the intended register/export treatment before changing that classification; do not infer legal tax status from an amount. This is separate from the corrected register truncation and recorded-discount arithmetic.

## 16. Shared operational tools and existing local records (20 October 2026)

- **TODO(decision): production model and lifecycle.** Confirm the production-to-booking relationships, record ownership and approved lifecycle before introducing a shared production schema, as required by the audit roadmap's phase 2. The old browser prototype is unavailable in live mode.
- **TODO(decision): legacy local-record ownership.** Productions, staff shift records, warranties and team notes were not account-scoped. Their existing browser bytes are retained. Establish provenance before any shared import; neither the next login nor a matching name establishes ownership.
- Engineering work remains for authoritative staff-shift, warranty-claim and team-note persistence with the existing permission matrix enforced in the database. Until that work and its acceptance tests pass, live read/write APIs refuse and pages explain their unavailability. No shared-data model or permission grant is inferred from the old sample records.

## 17. ASTRA current permission-contract verification (21 October 2026)

- **TODO(decision / reconciliation): Technician Pack authority.** `PERMISSIONS.md` §2/§3 says Technician has view-only Packing access, while the 20 October per-operation note at the top of this file and current `rbac.canPack` permit completion. This task did not widen or replace those concurrent grants. Per the supplied authority order, the stricter permission contract governs; a green capability-dispatch test alone cannot certify this conflict. Reconcile the server write paths, UI predicate and role fixture together before release. This is an open authorization acceptance item, not evidence of a production breach.
- **TODO(decision / provenance): branch attribution for historical report/offline work.** Confirm how original branch/authorization context is captured and verified for held legacy queue entries, and how historical maintenance/damage/report cohorts relate to transfers/current unit location. Do not silently assign legacy work to the next session or present an unscoped aggregate as a branch total.
- `PLAN.md` remains absent; these questions are recorded here and in the active progress ledger. Existing safe unavailable states and preserved records remain in place.

- **Engineering acceptance: original offline update revision.** Legacy queued updates record device enqueue time, not the server revision originally seen by the form. Replay now refuses unreadable conflict state and compares the replay snapshot atomically, but that alone cannot establish an older edit baseline under clock skew. Capture authoritative observed revisions across supported edit paths and define recoverable review for ambiguous legacy updates; do not infer that baseline from a later read or a device timestamp.

## 18. Crew timesheet: overtime and hourly pay (20 October 2026) — ANSWERED 26 Oct (D24: day rate plus staff-added half/full overtime days)

The Crew timesheet page now reads recorded call/wrap times from `crew_shoot_days` (RULINGS-2026-10-20). It keeps two figures from the old standalone, both unruled, in one constant (`STANDARD_DAY_HOURS = 8` in `src/lib/queries/timesheet.ts`, `TODO(decision)`):
- **The overtime threshold** — hours in a day past which the page flags overtime. `crew_shoot_days.overtime_approved_by` exists, so overtime is a real concept; its threshold has never been ruled.
- **How a day rate becomes an hourly figure** — the page estimates pay as hours × day rate ÷ 8. Crew payouts on Crew Assist are days booked × day rate. Is crew pay by the day or by the hour, and does overtime pay differently? Until ruled, the page labels its figure "Estimated pay" and says so on screen.

## 19. Premium recovery: equipment navigation conflict (23 October 2026)

**TODO(decision / reconciliation):** the supplied recovery brief explicitly requires seven section anchors, without a five-step wizard. The newer local EquipmentRecordEditor retains seven anchors and also renders an optional five-stage mode. Babin has been asked which direction should govern this newer code; no response or reversal is inferred. Preserve existing data/write engines and record this acceptance conflict until reconciled. The all-Outfit theme is separately resolved by Babin’s explicit answer and is not pending.

## 20. Membership change: does it restart the term, and what about renewal? (22 October 2026) — ANSWERED 26 Oct (D22, D23, D32; two write paths: engineering, T8-03)

"Activate membership" is built (RULINGS-2026-10-22; migration 0174 written, not applied). A client with no live membership is put on a plan; a client with one is moved, by adding a new `client_memberships` row and superseding the old one. Two things it deliberately does not decide:
- **Does a change restart the term?** 0005 derives the renewal date from `join_date` plus the plan's `term_months`. The new row's `join_date` is today's Kathmandu day, so a change restarts the term. Alternatives: carry the original join date over, or let the person choose. Which is right when a member upgrades mid-year?
- **Renewing a lapsed membership.** The function refuses "already on this plan", so a lapsed member cannot be renewed here. Renewal needs a ruling on the fee, the new term dates, and who approves.
- **Plans themselves.** The mock has no plans, and there is no screen to create or retire one; `membership_plans` is data only an Owner, Admin or Manager can write. Until someone sets them up, "Activate Membership" says no plan is on file.
- **Two write paths.** `enroll_client_membership` (0173, the Membership page's "+ Add Membership") and `change_client_membership` (0174, the client page's Activate / Change Plan) both insert a `client_memberships` row and supersede the live one. They differ: 0174 refuses a retired plan, a deactivated client and a move to the plan the client is already on, and takes no fee; 0173 refuses none of those and accepts a fee and join date. Should there be one function? Until ruled both stay, and RULINGS-2026-10-22 row 10 says which screen uses which.

## 21. Payment method picker: seven labels or four buttons? (6 November 2026) — ANSWERED 13 Dec: keep seven (R-1213.3)

T3-15's card says Record Payment offers "four large one-tap method buttons (Cash · Bank transfer ·
Fonepay · eSewa/Khalti)". The picker that shipped keeps **seven** — Bank Transfer, Cash, Fonepay,
eSewa, Khalti, Card, Cheque — because each is a distinct label `recordPayment` writes into
`payments.notes` as `Method: <label>`:

- **eSewa and Khalti are separate wallets.** One "eSewa/Khalti" button cannot record which one the
  money arrived in, and a receipt that cannot say is the thing the label exists to prevent.
- **Card and Cheque have no home in the four.** They are real receipts at the desk; dropping them
  from the picker would force them to be recorded as something they are not.
- Every method is still **one tap** and all are on screen (no dropdown, R-39). The card's
  "tap count ≤ 4 from Booking Detail" holds either way: open, tap method, record.

**Answered 13 Dec 2026 (R-1213.3):** keep the seven distinct labels, each one tap.



## 22. Operations UX decisions D-UX-01 to D-UX-05 (registered 10 November 2026) — ANSWERED 13 Dec: keep all five ⭐ defaults for launch (R-1213.4)

Source: `docs/ui-ux/06_SIX_STAGE_OPERATIONS.md`, "Explicit decisions before engineering expansion".
Registered as O-23 to O-27 in `PLAN.md` §4.2. **Answered 13 Dec 2026 (R-1213.4):** the ⭐ default of
each stays for launch, to be looked at again after the test month.

- **O-23 (D-UX-01)** — Definition and ownership of reusable container IDs/cases, labels and
  responsibility after return. Blocks UX-P22. ⭐ No persistent case manifest; no case count shown.
- **O-24 (D-UX-02)** — Which sub-items are separately stock-tracked versus checklist-only, and which
  versions govern legacy rentals. Blocks UX-P21 and UX-P22. ⭐ Keep today's behaviour.
- **O-25 (D-UX-03)** — Whether Testing Bay occupancy needs persistence or is merely a local operator
  note, and how custody is represented. Blocks UX-P23. ⭐ Local note only; no custody change.
- **O-26 (D-UX-04)** — Category QC templates, approved handling of client media and configuration
  resets, and quick-shelve eligibility. Blocks UX-P26. ⭐ No templates; current Reset checklist.
- **O-27 (D-UX-05)** — Whether the future-availability policy should remain as ruled (24 October).
  Blocks UX-P26. ⭐ **Do not change.**


## 23. Delivery charging method and draft rates (19 November 2026) — method ruled, rates draft

**O-28b — answered 19 Nov 2026 (Babin): Hybrid.** Named delivery zones stay the unit staff pick. Each
zone also carries a road-distance band as a check (shortest practical driving route from Boudha, not
straight-line). Prices come from the zone × vehicle grid (0244), unchanged. Revert = treat the band as
a label only; no price depends on it.

**Draft rates, NOT entered and NOT approved** — proposed by Babin on 19 Nov 2026, per one-way delivery,
NPR, VAT exclusive. Babin said to test them on 10–20 real trips (vehicle return time, fuel, staff time,
outside van cost) before adopting. He enters the real amounts in Settings ▸ Financial ▸ Delivery fees.

| Zone | Road distance from Boudha | Bike / scooter (grid: Motorbike) | Small cargo van (grid: Van / larger vehicle) |
|---|---|---|---|
| Z1 Nearby | 0–3 km | 150 | 1,200 |
| Z2 Local | over 3–7 km | 250 | 1,500 |
| Z3 Central | over 7–12 km | 400 | 2,000 |
| Z4 Extended | over 12–18 km | 550 | 2,500 |
| Z5 Outer Valley | over 18–25 km | 750 | 3,200 |
| Z6 Special | over 25 km | custom | custom (quoted per trip) |

Draft rules from the same proposal (not built; each needs its own ruling before it is): delivery plus a
later collection is two trips, each priced on its own route; one vehicle charge when everything fits in
one trip; scooter only for small securely packed items; up to 10 minutes of handover waiting included,
longer waits charged; late-night or emergency delivery carries an extra charge shown before
confirmation; an outsourced vehicle needs its cost confirmed before booking, with an approved manual
quotation allowed.

**Answered by Babin, 19 Nov 2026 (interview):**
- **Zone names — both.** A zone reads like "Z3 Central (Baneshwor, Thamel)": the zone label plus the main areas it covers. This is data Babin enters in Settings, not code.
- **Delivery plus collection — staff choose.** One trip or two trips, chosen per booking. If two, each trip is priced from its own zone and vehicle. Not built.
- **Booking charge fills from the grid — yes.** As built (O-28). Staff can still type over it.
- **`delivery_zones.fee_paisa` — keep, unused.** Nothing is deleted. No drop migration.
- **Late-night or emergency delivery — flat amount set in Settings.** Staff tick it on the booking; it is added and shown before confirming. Babin types the amount in Settings; no number is invented. Not built.
- **Waiting beyond the included 10 minutes — staff add it after the trip** as its own line on the booking. Not priced at booking. Not built.
- **Car / pickup — leave unset.** Not set means no fee is filled and staff type the charge.
- **Outsourced vehicle — manual quote with an approval note.** Staff type the quoted charge and mark the vehicle outsourced; the booking records who approved it, in the audit log. Not built.

**Built since (19 Nov 2026):** two trips (collection fee fills from the grid), late-night flat charge (0249), outsourced vehicle quote (0250), waiting charge (0251, below).

**Waiting charge, answered 19 Nov (Babin):** who may add it: Owner, Admin, Manager, Coordinator. If the invoice is already issued: "separate invoice for the extra charge".

**ANSWERED 19 Nov (Babin, RULINGS-2026-11-19 S4 row 11): keep the refusal (option a); nothing to build.** *(Was: TODO(decision): separate invoice for a waiting charge after issue. NOT BUILT; it conflicts with R-03.)* What 0251 does: adds the flat Service line to the booking and appends it to the booking's DRAFT invoice (SPEC-P0-1 R-02/R-03: extra charges append to the one Draft), and when the invoice is already issued it REFUSES in words ("corrections after issue are Void + Credit Note"). Why the separate invoice is not built: R-03 is one invoice per rental (`create_invoice` refuses a second one), and the close gates read ONE invoice's outstanding amount, so an extra invoice could let a rental close with the extra charge unpaid. Re-invoicing is already an open ruling (MONEY-07 in `create_invoice`). Babin to confirm one of: (a) keep the refusal (void and reissue, as R-03 says); (b) amend R-03 and the close gates to sum every invoice on the booking, then build a separate extra-charge invoice. Reverting 0251 is independent of this.

---

## 24. Crew Payout TDS Withholding Rates (O-5) & Device Acceptance Certifications — ANSWERED 20 Nov 2026 (Babin)

Card: T8-08 (`docs/plans/T8_MEMBERSHIP_CREW.md`). Ruling record: `RULINGS-2026-11-20.md` (S5, S6).

**Ruled by Babin on 20 Nov 2026:**
1. **O-5 Crew Payout TDS Rates:**
   - **Internal Staff performing crew assignments:** **1.5%** TDS withholding rate.
   - **Freelance / External Crew contractors:** **15%** TDS withholding rate.
   - Payout figures (gross, TDS, net) snapshot immutably in `crew_bookings` via `record_crew_payout` RPC (Law 4). A subsequent rate change never alters past stored payout figures.
2. **Owner Physical Device Walkthrough Certifications ("2 ALL DONE"):**
   - **T3-17 (Extend booking in 2 taps):** Walkthrough on mobile/iPad approved.
   - **T3-24 (Quick expense with bill photo):** Walkthrough on iPhone approved.
   - **T6-04 – T6-09 (Nepali language waves 1–4, layout & user switch):** Whole-app review approved on physical iPad and phone. Language toggle readiness certified.
## 25. Admin entry points: Accounts on the audit log, and the numbering registry in the database (8 December 2026) — ANSWERED 12 Dec 2026 (R-1212.11, R-1212.14)

Found while hiding admin links from roles the PERMISSIONS §3 grid refuses. Nothing here widens access. The build follows the stricter reading until Babin rules (B-1).

**(a) Accounts and the audit log.** §3 "Tools — Admin: Audit Log" marks Accounts 👁. `audit_events_select` and `audit_settings_select` (0018) admit Owner, Admin and Manager only, and Activity Log reads `audit_events`. Build now: Accounts sees no audit link, and the audit screens show Access restricted. Question: should Accounts read the audit log (grid), or stay out (database)? ⭐ Stay out until ruled. Blocks: a 0018 policy change if the grid is chosen.

**(b) The numbering registry in the database.** §3 "Tools — Admin: Numbering" is ✕ for Coordinator, Warehouse, Technician, Driver and Client. Migration 0033 `number_sequences_select` (`auth_is_staff()`) still lets every staff role read `number_sequences`. The screen now follows the grid (`NUMBERING_READ_ROLES`, `canViewNumberingEntry`), so the registry is hidden in the UI but still readable through the API. Question: confirm the grid, and then a migration narrows the select policy. The write policy `number_sequences_all` is staff-wide and is how document numbers advance, so that migration needs a design check before it is written. Not written in this pass.

**(c) Audit Settings and Activity Log** have no grid row. They follow the audit log (Owner, Admin, Manager), because the database refuses other roles. ⭐ Same default as (a).

Indexed in PLAN §4.2 as S-2.

## 26. Configuration-first platform: CFG-D1 to CFG-D8 (registered 12 December 2026) — open

Raised by the CFG-01 audit ([`docs/audits/CONFIGURATION_COVERAGE.md`](audits/CONFIGURATION_COVERAGE.md)) against
Babin's configuration-first brief. Each question asks whether a rule may become a setting, or what an existing
setting means. None changes a figure. Until answered, the build keeps today's behaviour (the ⭐ default).
Recommendations and alternatives: [`docs/plans/CFG_IMPLEMENTATION_ROADMAP.md`](plans/CFG_IMPLEMENTATION_ROADMAP.md) §4.

| ID | PLAN §4.2 | Question | Sources that bear on it | ⭐ Default |
|---|---|---|---|---|
| CFG-D1 | O-45 | May the owner create custom roles or per-staff permission overrides beyond the nine fixed roles? | PERMISSIONS P9, N-6; stale branch `lane-c/settings-editable-permissions` | Nine fixed roles |
| CFG-D2 | O-46 | May Pack, Handover or Reset become optional stages? | `workflow.ts` "Stages may not be skipped"; 0094; R-42 | No skipping |
| CFG-D3 | O-47 | Should discounts above a configured size need approval? | Law 10 | Ungated |
| CFG-D4 | O-48 | ~~Approval routing key and default~~ **Answered by R-22.8 (22 Nov 2026):** `managerApprovalsToOwner`, default on. Implemented 12 Dec 2026 (`claude/cfg-fixes-20261212`). | 0266; R-22.8 | — (answered) |
| CFG-D5 | O-49 | Is the recommended deposit (25%, minimum Rs 10,000) still a rule, or replaced by the per-product default deposit? | `pricingPipeline.ts:470-482`; R-24.4 | Both as today |
| CFG-D6 | O-50 | Nine settings save but nothing reads them (coverage §4.1). Which to wire, which to remove from the screen? | Law 16 | Shown read-only, "not yet active" |
| CFG-D7 | O-51 | Are multi-currency or other calendars in scope? | Foundation product laws (NPR, BS + AD) | Not in scope |
| CFG-D8 | O-52 | Who may change money settings: Owner and Admin (B26), or Owner only for tax and advance? | B26; B-1 | Owner and Admin |
| CFG-D9 | O-53 | Who may choose a non-default rental-day start for one booking? `create_booking` accepts any quarter-hour value from any caller that can create a booking (0238:183). | 0238; B-1; contract §4 | Unchanged (any booking creator) |
| CFG-D10 | O-54 | May the public catalogue and online cart read the rental-day start, so their day count matches the booking the server creates? Anonymous visitors cannot read `settings` (0158) and 0163 closed anonymous business RPCs. | 0158, 0163; N-7. Same question now covers the booking limits (0296): the online cart cannot warn "book at least X hours ahead" before the client picks dates unless anonymous visitors may read those four numbers (a narrow read like `get_online_booking_away_status`, 0262). Until then the cart shows the server's refusal inline after sending. | Public pages count from 06:00; cart shows limits only on refusal |
| CFG-D11 | O-55 | Every product stores a "minimum rental days" value (`products.min_rental_days`, editable in Add Equipment and the record editor) that nothing enforces. Should bookings and online requests obey it? Turning it on could refuse bookings for products that already carry a value above 1. | `SectionPricing.tsx`, `EquipmentRecordEditor.tsx`; Law 16 | Not enforced (as today) |
| CFG-D12 | O-56 | When booking limits cover staff bookings, may any role override a limit for one booking (with a reason, audited)? Today no one can; staff choose "Online requests only" to avoid it. | 0296; CHEQROOM override permission (benchmark §2.2); B-1 | No override |
| CFG-D13 | O-57 | Must a settings change carry a written reason? The server now stores an optional reason with each change (0297). Requiring one, for every setting or only money, security and booking-limit settings, adds a field and a tap to each save (R-39 tap budget). | 0297; R-39; audit history | Optional; Settings shows no reason field yet |

---

## 27. Approval types with no record to approve (16 December 2026, card T12-07)

The Approvals inbox names six types. Two now save their decision: damage charges and purchase requests. The others are not built, because the database has nothing pending to decide:

| Type | What the database holds today |
|---|---|
| Late-fee waiver | Decided (R-7.13): waits for card T12-02's waiver record. Not a question. |
| Override (credit limit, membership limit) | `membership_limit_breaches` is an append-only log whose approver is set on insert. A breach never blocks a booking, so nothing waits. |
| Refund | A reversal row is written when the refund is made, with its approver. There is no "asked, not yet approved" state. |
| Write-off | No write-off request record. |

TODO(decision): should overrides, refunds and write-offs wait in the inbox for an approval before they happen? ⭐ Until ruled, nothing changes: live shows no such items, and deciding one is refused.

(§26 is claimed by PR #655.) Indexed in PLAN §4.2 as AP-1.

## 28. RC-19 release-candidate decisions (22 December 2026) — open

RC-19 repairs the release-blocking database defects found by the RC-13 probe on branch `rc19/security-remediation-20261222`. The questions below are owner decisions the repository cannot settle. Each keeps the branch's current behaviour until ruled. Evidence: `docs/release/RC-19-CANDIDATE-IDENTITY.md`, `RC-19-IDENTITY-PRIVACY.md`, `RC-19-EVIDENCE-SECURITY.md` and `RC-19-FINANCIAL-AUTHORITY.md`.

RC19-1 (**answered 22 Dec, R-1222.17**). Which line is the 31 December trial candidate? **Babin: "Make it the trial line" — the RC-21 candidate, branch `claude/project-thread-5div6q` (PR #691), which carries the integration line, the proposal line, RC-16 (R-1221.x) and RC-19.** RC-17 exists only on Babin's Windows machine and is not on GitHub.

TODO(decision): RC19-2. Are R-1221.x and the unpushed local commit `a379822b2` on the shared integration ref part of the candidate? ⭐ Until ruled: not included. The RC-19 branch already carries RC-16's migration `0330`, imported unchanged.

TODO(decision): RC19-3. May Warehouse read `id_doc_type` and the last four ID digits through `online_profiles_v`? The T7-03 spec allows a masked read. The O-75 ruling says floor roles read no client ID document row, and B-1 (stricter wins) points the same way. ⭐ Until ruled: the masked read stays. Under the stricter reading, these two fields are removed from Warehouse.

TODO(decision): RC19-4. May floor roles (Warehouse, Technician) link evidence only to bookings they are working on ("all staff on the job", PERMISSIONS.md), or to any booking in their branch? ⭐ Until ruled: the branch rule (migration 0332). Job-level linking needs a job-assignment model the schema does not have.

TODO(decision): RC19-5. Should evidence reads be limited by branch, including Driver reads (0049)? ⭐ Until ruled: no read restriction changed. The approved text found does not require one.

TODO(decision): RC19-6. Should online refund amounts be Owner-only under R-1220.5? `record_online_payment_refund` (0260) admits Owner, Admin, Manager and Accounts. ⭐ Until ruled: unchanged; recorded, not applied.

TODO(decision): RC19-7. Should expense approval fall back to Owner-only when no approver is configured? No approver configuration exists in the repository. ⭐ Until ruled: self-approval is refused (0333); no configured-approver rule is built.

TODO(decision): RC19-8. Approval thresholds and branch-level rules for money actions. None is invented (B-5). ⭐ Until ruled: no threshold is set and no branch rule is added. Deposit release is Owner-only under R-1220.5, implemented in 0333 and the application gate.

Indexed in PLAN §4.2 as RC19-1 to RC19-8.
---

## 29. Damaged quantity stock on a partial return (22 December 2026, O-99) — answered

R-1222.13 (22 Dec) rules that damaged quantity units count as returned and block closing the rental.
The build stopped because the database has no way to record that damage:

- `damage_findings.unit_id` is NOT NULL (`0003`), so a finding needs a serial unit.
- `writeDamageFindings` requires a `unitId`.
- `release_verified_return_holds` (`0177`) counts only Returned stock in Excellent, Good or Fair condition.

O-99 asked three questions. **ANSWERED 22 Dec 2026 by Babin ("Use my three picks"), ruled as R-1222.16:**

1. **How is damage on quantity stock recorded?** (a) A damage finding with no unit, carrying product and quantity (schema change).
2. **After Close, are damaged units kept out of availability?** (a) Yes, until repaired or written off.
3. **Who clears it?** (c) Both, chosen per case: repair returns the units to stock, write-off reduces stock.

Built in migration 0345 (`RULINGS-2026-12-22-owner-picks.md` R-1222.16). Indexed in PLAN §4.2 as O-99.
## 30. Booqable bridge audit, 22 December 2026 (O-89 to O-97, BQB-1 to BQB-9) — O-89 to O-96 answered 22 Dec (R-1222.5); O-97 open

Raised by the read-only bridge audit (`docs/bridge/BRIDGE_2026-12-22_AUDIT_REGISTER.md`). Booqable stays the authority until the cutover. Every default below is **nothing changes**: no balance is rewritten, no record is touched, and the code only reports.

| # | Question | ⭐ Default until ruled |
|---|---|---|
| O-89 (BQB-1) | Orders #1674 and #1476 show a due above total minus paid (+Rs 11,200 and +Rs 25,000). Does Booqable's due include a held security deposit or another charge that is not in the order total? Needs the source order's deposit and adjustment fields. | Unexplained. Shown as an exception, due left as Booqable has it. **ANSWERED 22 Dec (R-1222.5): approved. Investigate held deposits on #1674 and #1476; add deposit-field support to the bridge; no client balance changes until verified.** |
| O-90 (BQB-2) | Seven cancelled orders hold payments (Rs 96,345 in all), and one cancelled order (#713) still shows its full total as due. Is a refund owed, was it made outside Booqable, or is the money kept as a fee? | Listed as exceptions; nothing refunded or written off. **ANSWERED 22 Dec (R-1222.5): investigation only. Reconcile the seven cancelled orders and #713 one by one, #44 first, with transaction evidence and a recommended settlement each. No refund, transfer, waiver or cancellation revenue without Babin.** |
| O-91 (BQB-3) | Should the outstanding total net overpaid orders against money owed? Today three overpaid orders (Rs 1,516.90) lower the total. | Report both the netted figure and the owed-only figure. **ANSWERED 22 Dec (R-1222.5): approved. Report gross receivables separately from client credits, computed from the data each run, never typed.** |
| O-92 (BQB-4) | The nightly reconcile now shows a refund as its own negative line and keeps it out of the Payment total, as the app does (FI-03). Confirm. | As built (R-1222.2). **ANSWERED 22 Dec (R-1222.5): approved. Refunds stay separate transaction entries.** |
| O-93 (BQB-5) | When a Booqable order has two lines of one bulk product, the hold sync now refuses the batch unless the caller sends one summed line. Confirm the caller sums them. | As built (R-1222.1). **ANSWERED 22 Dec (R-1222.5): approved with change. Sum matching bulk lines into one hold while keeping each line ID, period and history, with no double count. 0329 now does this (R-1222.1 amended).** |
| O-94 (BQB-6) | The bridge workbook notes a client tab that anyone with the link can read. Should that link be closed? This is the owner's action in Google Sheets. | No change by an agent; owner to review. **ANSWERED 22 Dec (R-1222.5): approved. Restrict link sharing, keep authorised staff access. Drive showed the workbooks already owner-only; links and steps for Babin in the privacy doc.** |
| O-95 (BQB-7) | VAT, TDS and invoice tax stay unverified until Booqable invoice and tax lines are in the bridge. Should the bridge fetch them? | Shown as not verified. Nothing adds 13% to a tax-inclusive amount. **ANSWERED 22 Dec (R-1222.5): approved with change. Fetch and reconcile VAT and TDS now; where Booqable has no TDS, find the accounting source; never estimate a missing tax amount.** |
| O-96 (BQB-8) | Report labels: the dashboard tile "paid on this week's orders" is lifetime paid on orders created this week, not collections; the missing-client counts (97 and 102) use different filters. Rename the tiles to say so? | Labels unchanged in the live workbook; audit explains both. **ANSWERED 22 Dec (R-1222.5): approved. Rename both tiles to say what they count.** |
| O-97 (BQB-9) | How old may each bridge dataset be before its status turns STALE (Orders, line items, plannings, Data_Health, the daily office report)? The reference rule needs a number per dataset; the tests use 6 hours for syncs and 26 hours for the daily report as examples only. | No limit set; the bridge shows OK by run, not by age. |

Indexed in PLAN §4.2 as O-89 to O-97.

## 31. Security audit and quantity write-off, 22 December 2026 (O-100 to O-106) — open

Raised by the independent security audit of the RC-19 line (`SECURITY-VERIFICATION-agentB.md`, OD-1 to OD-7) and by the 0345 build. Sixteen defects that needed no decision were fixed in 0346 to 0349. Every default below is **nothing changes**: the system behaves as it does today.

| # | Question | ⭐ Default until ruled |
|---|---|---|
| O-100 (OD-1) | May Manager, Coordinator or Accounts post an `Applied` deposit movement (it takes the held balance to zero) with only a reason and no linked case or charge? | Allowed with a reason, as today. |
| O-101 (OD-2) | May a Manager approve a purchase request under Rs 50,000 that they drafted themselves? | Allowed, as today. T-10 covers expenses only. |
| O-102 (OD-3) | Does a price rise below Rs 50,000 after approval need a new approval? | No new approval, as today. Crossing Rs 50,000 is refused (0334). |
| O-103 (OD-4) | Is an approved expense's amount frozen? | Not frozen, as today. |
| O-104 (OD-6) | `record_crew_payout` takes any TDS rate from 0 to 100 from the caller. Should the rate come from Settings (as the R-1222.15 estimate rates do)? | Caller-supplied, as today. |
| O-105 (OD-7) | What role should an inactive `users` row resolve to? Today `auth_user_role()` returns Client. 0349 already stops it resolving to a client record. | Client, as today; no client record (0349). |
| O-106 (0345) | PERMISSIONS §4.4 and §13 F-e say a write-off above ⭐ Rs 25,000 needs the Owner, but this is coded nowhere. Does it apply to quantity write-offs, and on what value (quantity × replacement value)? | Owner, Admin or Manager may write off any amount, matching `adjust_stock` today. |

OD-5 (is a refund amount Owner-only) is the same question as RC19-6 in §28 and is not repeated. Indexed in PLAN §4.2 as O-100 to O-106.

## 32. Independent audit, 23 December 2026 (O-107 to O-114) — O-109 in part, O-112 and O-113 open

Raised by `docs/verification/INDEPENDENT_AUDIT_2026-12-23.md`. Every default is **nothing changes**.

| # | Question | ⭐ Default until ruled |
|---|---|---|
| O-107 | Where is a cash deposit recorded? No screen does it today, yet a rental that needs one cannot close. | **ANSWERED 23 Dec 2026 (R-1223.2):** Record Deposit on the booking page. |
| O-108 | Should cash payments count in Daily Closing without choosing a bank account, and should cash refunds and expenses be subtracted? Workaround: add a bank account named Cash drawer with channel Cash and choose it on each cash payment. | **ANSWERED 23 Dec 2026 (R-1223.5):** cash deposits and refunds count, apart from rental income; the method chosen counts when there is no account. Expenses are still not subtracted: they do not record how they were paid. |
| O-109 | Booqable during the parallel run: which changes must the nightly list report, may one hold take two units, when does a vanished hold stop blocking, and should a stale feed stop a booking from confirming (R-05.5)? | **PARTLY ANSWERED 23 Dec 2026:** Babin asked for prices, discounts, taxes and totals to be compared. The comparison is built and never says VERIFIED for a figure it could not compare. It needs a Booqable export with order lines, taxable amount, paid, due and deposit. Recommended for the rest: list every change to dates, equipment, client, money or bill status each night; one hold takes one unit; a vanished hold is released only after a complete sync lacks it; refuse to confirm on a stale feed, with an Owner override. Babin sets the age limit. |
| O-110 | Billing after a bill exists: how are later equipment, a date change, one-off items on an extension and a rental that shrank after payment billed and numbered? Should the VAT register's taxable figure be after discount? | **ANSWERED 23 Dec 2026 (R-1223.3):** an additional bill. Still as today: a rental that shrank after payment, and the VAT register's taxable figure. |
| O-111 | Who may clear a QC defect, and on which screen? Your 24 October ruling stands: finishing Reset cannot clear it. | **ANSWERED 23 Dec 2026 (R-1223.6):** Owner, Admin or Manager, on the equipment page, with a reason. |
| O-112 | May staff type an invoice's date, and how far back or forward? | Any date before issue, as today. **Recommended:** the system sets today's date when the bill is numbered and nobody types it, because the number and the date must run in the same order in the VAT register. |
| O-114 | PERMISSIONS §4.6 says a deposit is refunded only when the rental owes nothing. The app does not enforce it: the Owner can refund while a bill is unpaid. Should it be blocked, and what about correcting a deposit typed wrongly before the return? | **ANSWERED 23 Dec 2026 (R-1223.4):** blocked while the rental owes money, except by the Owner with a written reason, which also covers a deposit typed wrongly. |
| O-113 | When a booking's client changes after a bill or payment exists, do the bill and payments move to the new client? | Edit booking refuses once billed, as today. **Recommended:** allow the change while the bill is a Draft and nothing is paid, and the Draft follows the new client. Once a bill is numbered or money or a deposit is held, void or refund first, then change the client; a numbered bill never changes its client. |

Indexed in PLAN §4.2 as O-107 to O-114.

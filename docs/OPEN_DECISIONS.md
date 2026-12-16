# Babin Rentals OS — Open Decisions Register

## 16 December 2026 — Merge of main into the session branch: two plan dates need Babin (O-45)

Source: merge of `origin/main` (9a06308f) into `claude/coding-help-nontechnical-g7l9ie`, 16 Dec 2026. Both sides recorded answers dated 8 December 2026 that disagree. The merge keeps both records and decides nothing. The plan tables show main's dates until Babin answers.

### O-45 — Which plan dates stand?

- **(a) Day X, the go-live day.** Sunday 31 January 2027, as main records it (R-08.4, 8 Dec, "answered as typed"; the 12 Dec plan builds on it, including R-1212.2). Or Monday 1 February 2027, as the session branch records it (R-8.1 and O-40, 8 Dec: "Day X stays Monday 1 February 2027")? Both are 8 Dec answers, so the rule that the later ruling wins does not settle it.
- **(b) M3, features complete on staging.** 3 January 2027, as main's plan table says? Or before 31 December 2026, as the session branch's plan says? The branch's version follows from O-34a (R-7.1, 7 Dec: "Everything before launch"), and it leaves the day for Babin to set.

Answer in one line, for example: "(a) 31 January, (b) 3 January".

**Superseded by a later answer, shown as current. Please confirm:**

- **O-21, the payment picker:** keep the seven distinct buttons (R-1213.3, 13 Dec). This replaces five buttons with no Card button (R-8.13, 8 Dec), which also said "no card payments". T3-15b's five-button design is out of date; do not send it to a lane until this is confirmed.
- **Device day:** 10 January 2027 (R-1212.8, 12 Dec). This replaces "after go-live" (R-8.3, 8 Dec).
- **Booqable notice-terms check:** by 15 January 2027 (R-1212.3, 12 Dec). This replaces 1 February (T9-08, 8 Dec).
- **Last open Booqable rental closed or moved:** by 17 February 2027 (R-1212.4, 12 Dec). This replaces 1 March (milestone M6, session branch, 8 Dec).
- **Test window:** 31 December 2026 to 31 January 2027 (R-1212.1, 12 Dec). The trial sheet on main said 1 to 29 January; it is corrected to match.
- **The 14-day rule:** zero difference, as R-25.7 (25 Nov) states. The session branch's "no unexplained difference" wording is dropped.

**Still open, outside O-45:**

- **O-34d**, what gives way if the new screens are not ready by 31 December. The checkpoint was 14 December. Neither side records a decision.
- **O-43**, the day Booqable is cancelled. Open. Main's milestone table shows 8 February without saying it is a proposal; the merged table marks it as proposed.
- **O-44**, whether a repeat client's wallet is pre-selected. It may fall away if the picker keeps seven buttons, since eSewa and Khalti then have their own buttons.
- **O-26**, the client media and quick-shelve parts. Still `TODO(decision)`.
- **D65 and D66**. Still open, as on the session branch.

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


---

## 7 December 2026 — Bringing in the UI/UX skin and retiring the current screens (O-34) — O-34a, O-34b, O-34c and O-34e answered, frame decisions D58 to D64 answered, O-34d open until the 14 Dec checkpoint, D65 and D66 open

Source: [`SKIN_VS_OS_COMPARISON_2026-12-07.md`](SKIN_VS_OS_COMPARISON_2026-12-07.md) (comparison only:
nothing in the app or the skin repository was changed) and
[`RULINGS-2026-12-07.md`](../RULINGS-2026-12-07.md). Babin asked (7 Dec) how the skin
(`babindulal7/uiux-skin-bros`) connects to the back end and what removing the current screens
completely would mean. Indexed as O-34 in `PLAN.md` §4.2 (O-31 to O-33 were already used by the
22 Nov rulings).

- **What was found.** The skin (build r129-uxm-D26b, SHA-256 `8b621b37…`) is a compiled single-file
  prototype with fake data and no source code, so it cannot be plugged into the app. Connecting it
  means rebuilding each screen in the app's own React code on top of the existing read queries
  (`src/lib/queries`) and write actions (`src/actions`), which do not need to change. The skin covers
  31 of the app's 113 page addresses; 82 have no skin screen. Removing the current screens
  completely deletes 233,173 lines (about 60% of the app's code) and about 2,900 of the 8,330 tests.
  The rules layer and the 275 database migrations stay.
- **O-34a, when? ANSWERED 7 Dec 2026 (R-7.1): "Everything before launch."** Replace all screens
  before 31 December. Babin chose it over "After launch (Recommended)" and "Colours and fonts first",
  with the risk shown: the launch date probably moves, and the testing and the Nepali review must be
  repeated. It collides with `docs/plans/DECEMBER_31_LAUNCH_PLAN.md` (scope freeze since 24 Nov, UI
  and navigation freeze on 14 Dec) and with the acceptance evidence gathered on the current screens;
  R-7.1 is the owner approval for the skin work. Build plan: `docs/plans/T11_UI_SKIN.md`.
- **O-34b, Operations. ANSWERED 7 Dec 2026 (R-7.2): "Use the skin's cards."** The skin's Operations
  (cards) replaces the app's table queue. Babin first asked to see both (picture sent 7 Dec,
  `docs/images/skin-vs-os/compare_operations_desktop.jpg`), then chose the cards. Anything the old table
  does that the cards do not show (row checkboxes, overdue highlighting) is kept or listed as "needs a
  ruling" by card T11-06. (His 25 Nov answer in the skin repository, "Keep Operations unchanged", was
  about the skin's own screen.)
- **O-34c, the 82 pages the skin never designed** (Reports 23, Inventory 12, Finance 6, Rentals 6,
  Tools 6, Clients 5, Operations 4, Intelligence 3, and 17 single pages). **Answered 8 Dec (R-8.14): "New colours, type and frame, current layout (Recommended)".** They get the
  skin's colours, type and frame and keep their current layout; each moves to a skin design only when
  the skin repository supplies one.
- **O-34d, if the new screens are not all ready by 31 Dec.** **Open until checkpoint C-1 on 14 Dec, where Babin decides (R-8.15).** ⭐ 31 Dec stays the target;
  checkpoint on 14 Dec with a measured estimate (card T11-04 and T11-05 pilots); nothing is deleted
  until its replacement passes; no date change is assumed. At the checkpoint Babin chooses: move the
  launch (the Booqable renewal is 18 Feb 2027, and R-24.1 asks for one month of side-by-side running
  first), launch with today's screens where the new ones are not ready, or cut the amount of skin
  work.
- **O-34e, the Glass theme.** The app has Light, Dark and Glass; the skin has Light and Dark.
  **Answered 8 Dec (R-8.16): "Yes, all three use the new colours (Recommended)".** All three keep working on the new colours.
- **Skin decisions D58, D59, D60, D61, D63 and D64. ANSWERED 7 Dec 2026, second round (R-7.4 to
  R-7.9).** The skin's review (`sync/NAV_FILTERS_REVIEW_HANDOFF_2026-12-04.md` in the skin
  repository) recommended keeping what the older rulings say; in five of the six (D58, D59, D60, D61, D63)
  Babin chose the other option. In order: **D58** four menu groups, Work · Records · Money · Admin (R-7.4); **D59**
  New rental as a button above the menu, from his typed "All skin style recomended", read as the
  skin's design (R-7.5); **D60** Filters on their own row under the title on every list screen,
  Operations included (R-7.6); **D61** a visible Filters button on a phone, not inside More (R-7.7);
  **D63** the skin's four screen sizes, phone under 600, tablet 600 to 1023, laptop 1024 to 1439,
  desktop 1440 and up (R-7.8); **D64** at most three filters in the open (R-7.9, the one answer
  that matched the recommendation). They replace R-10.1, R-10.3, part of the 8, 13 and 15 Oct
  rulings and the two sizes in `src/lib/breakpoints.ts`: the table is in
  `RULINGS-2026-12-07.md`. Until the cards that build them merge, the code and the older rulings
  describe what runs. The frame cards are T11-03 and the new T11-03b (the shared list header).
- **D62, not asked.** Taken as the skin team's recommended (a): the four Finance money buttons move
  inside the Finance card (T11-09) after its money-blind check, the stricter reading (B-1). Babin can
  say (b).
- **D65 and D66 stay open and outside T11.** D65 (Today Mine / All and Branch) and D66 (filters
  remembered per person) need back-end features that do not exist. ⭐ Default: Today stays "counts and
  alerts only" (R-10.5); filters stay in the page address and are not remembered per person.
- **Never asked, ⭐ today's wording stays (S6):** the skin's "Crew & shifts" and sentence-case "New
  rental" against the app's "Crew Assist" and "New Rental". Technician and New rental (R-10.4 Q1
  against G-10, card 6) is still open.
- ⭐ **Default until answered (O-34d, D65, D66):** the defaults above. Nothing is deleted
  before its replacement passes. Revert: Babin names option A or B (RULINGS-2026-12-07.md R-7.1).

---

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

Babin ruled the grid (9 Nov 2026): zone × vehicle, twelve Settings values, outside valley quoted per trip. Built as migration 0245 and the 'not set' helper (corrected 8 Dec 2026: 0244 is the counter-sale migration, not the grid). Three product questions are not answered and are NOT decided by the build:

- **O-28 (Q-1), ANSWERED 18 Nov 2026: the grid replaces the per-zone fee.** Dispatch moves to the grid; the per-zone fee on delivery_zones is retired. Built: dispatch reads the grid (migration 0246); the booking form fills the charge from the grid cell and the Settings zone form no longer takes a per-zone fee (migration 0247 makes the column nullable and the fee optional on create). Neither booking nor dispatch reads delivery_zones.fee_paisa any more. The column is KEPT, not dropped (nothing is deleted); dropping it is a later step. Local gates only; not applied (N-5). The mock fixture at src/actions/delivery/createDeliveryJob.ts:57 is not a fee source in the real path and was left as is.
- **O-29 (Q-2), ANSWERED 18 Nov 2026: Manager and Owner may type grid amounts.** Built in migration 0245 (set RPC allows Owner and Manager). Number corrected 8 Dec 2026: the grid is 0245; 0244 is the counter-sale migration. The quoted flag stays Owner-only. Who may type grid amounts: Owner only (built, stricter under B-1) or Manager and up (the 0189 zone-fee rule)?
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
Fonepay · eSewa/Khalti)". The picker that shipped before 8 Dec kept **seven** — Bank Transfer, Cash, Fonepay,
eSewa, Khalti, Card, Cheque — because each is a distinct label `recordPayment` writes into
`payments.notes` as `Method: <label>`:

- **eSewa and Khalti are separate wallets.** One "eSewa/Khalti" button cannot record which one the
  money arrived in, and a receipt that cannot say is the thing the label exists to prevent.
- **Card and Cheque have no home in the four.** They are real receipts at the desk; dropping them
  from the picker would force them to be recorded as something they are not.
- Every method is still **one tap** and all are on screen (no dropdown, R-39). The card's
  "tap count ≤ 4 from Booking Detail" holds either way: open, tap method, record.

**Answered 13 Dec 2026 (R-1213.3):** keep the seven distinct labels, each one tap.

**Session branch record, superseded by R-1213.3 (13 Dec):**
**Answered 8 Dec 2026 (R-8.13).** Babin's answers in chat: "cut to four, plus Cheque"; for eSewa and Khalti, "one button, then a second tap to choose eSewa or Khalti"; and "no card payments". The picker now shows five large buttons, Cash · Bank transfer · Fonepay · eSewa/Khalti · Cheque, with no Card button. The labels written to `payments.notes` do not change. Card T3-15b (`docs/plans/T3_BOOKING_MONEY.md`) builds it. The text below is the record from before 8 Dec.

**O-44 — open (8 Dec).** When a repeat client's method is eSewa or Khalti, should the second question (which wallet) be pre-selected to the wallet they used last? T3-15 pre-selects the method only. Until Babin answers, card T3-15b asks the question and does not pre-select the wallet. Blocks nothing. The rule that a field which could be prefilled but is not is a defect (`CLAUDE.md`, "Defaults are doctrine") may bear on this; Babin decides.
_16 Dec: this may fall away if the picker keeps seven buttons, since eSewa and Khalti then have their own buttons. See O-45._



## 22. Operations UX decisions D-UX-01 to D-UX-05 (registered 10 November 2026) — ANSWERED 13 Dec: keep all five ⭐ defaults for launch (R-1213.4)

Source: `docs/ui-ux/06_SIX_STAGE_OPERATIONS.md`, "Explicit decisions before engineering expansion".
Registered as O-23 to O-27 in `PLAN.md` §4.2. **Answered 13 Dec 2026 (R-1213.4):** the ⭐ default of
each stays for launch, to be looked at again after the test month.

**Session branch record, 8 Dec 2026 (R-8.8 to R-8.12):** Babin's answers to O-23 to O-27 match the 13 Dec answers above. The client media and quick-shelve parts of O-26 are still `TODO(decision)`: the ⭐ defaults above do not cover them.

- **O-23 (D-UX-01)** — Definition and ownership of reusable container IDs/cases, labels and
  responsibility after return. Blocks UX-P22. **Answered 8 Dec (R-8.8): keep today's way.** No persistent case manifest; no case count shown. UX-P22 is parked.
- **O-24 (D-UX-02)** — Which sub-items are separately stock-tracked versus checklist-only, and which
  versions govern legacy rentals. Blocks UX-P21 and UX-P22. **Answered 8 Dec (R-8.9): keep today's rule.** Old rentals keep the rule they run under today.
- **O-25 (D-UX-03)** — Whether Testing Bay occupancy needs persistence or is merely a local operator
  note, and how custody is represented. Blocks UX-P23. **Answered 8 Dec (R-8.10): local note only.** No custody change; nothing is saved to the database.
- **O-26 (D-UX-04)** — Category QC templates, approved handling of client media and configuration
  resets, and quick-shelve eligibility. Blocks UX-P26. **Answered 8 Dec (R-8.11): keep the current Reset checklist; no templates.** Still `TODO(decision)`: approved handling of client media, and quick-shelve eligibility.
- **O-27 (D-UX-05)** — Whether the future-availability policy should remain as ruled (24 October).
  Blocks UX-P26. **Answered 8 Dec (R-8.12): do not change.**


## 23. Delivery charging method and draft rates (19 November 2026) — method ruled, rates draft

**O-28b — answered 19 Nov 2026 (Babin): Hybrid.** Named delivery zones stay the unit staff pick. Each
zone also carries a road-distance band as a check (shortest practical driving route from Boudha, not
straight-line). Prices come from the zone × vehicle grid (0245), unchanged. Revert = treat the band as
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

---

## 26. Open decisions set on 7 December 2026 — for Babin

Set by Claude (cloud chat, documents only) from the next-20 list, `docs/plans/NEXT_20_TASKS_2026-12-07.md`. Each needs Babin's answer. Babin answered O-35 to O-39 on 7 Dec (A on each; the line under each says what it means). O-40 to O-43 were answered on 8 Dec 2026, all A (R-8.1 to R-8.4). Until Babin answers an open one, the rule given under it applies. No default is assumed. Indexed in `PLAN.md` §4.2.

### O-35 — How serious is the writable-views hole (P0-08)?
- **Answered 7 Dec: A** (R-7.10). The Security row of the launch plan stays on HOLD until card T1-19 is built, applied after a backup, and the live read-only check is clean. Babin runs the live check; Claude does not.
- **In plain words:** some database views that should be read-only let signed-in staff change or delete records. In a test rebuild of the database (not the live one), a Warehouse user deleted a collateral record through a view; the same delete on the table was refused. In that rebuild, 19 of 49 views let any signed-in user write, and 10 of them pass writes straight to the table. The live database has not been checked: section 4 of the finding has a read-only check for Babin, and section 7 says what was tried on 7 Dec.
- **Options:** A) P0 — the launch stays on HOLD for security until the fix is built, applied after a backup, and the live check is clean. B) Fix soon — the launch does not wait; until the fix lands, the hole stays open. C) Decide after the live check.
- **Claude recommends:** A.
- **Until answered (before 7 Dec):** the Security row of the launch plan stays on HOLD (`docs/plans/DECEMBER_31_LAUNCH_PLAN.md` §5, note of 7 Dec).
- **Cards:** T1-19; finding `docs/security/VIEW_WRITE_GRANTS_2026-12-07.md`.

### O-36 — Delete each old screen as its new one passes, or keep them all until the side-by-side run is clean?
- **Answered 7 Dec: A** (R-7.11). Old screens stay in the code until the side-by-side run is clean; card T11-12 removes them then. Rule S1 is changed to match.
- **In plain words:** when a new skin screen passes its checks, do we delete the old screen at once (today's rule S1), or keep all old screens in the code until the Booqable side-by-side run is clean, then remove them together?
- **Options:** A) Keep all old screens until the side-by-side run is clean, then remove them together (card T11-12). B) Delete each old screen when its new one passes (rule S1 in `docs/plans/T11_UI_SKIN.md` §3).
- **Claude recommends:** A. If a new screen fails on the day, the old one is still in the code to go back to.
- **Until answered (before 7 Dec):** nothing is deleted before its replacement passes (`docs/plans/T11_UI_SKIN.md` §4).
- **Cards:** T11-04 to T11-11 (each applies rule S1); T11-12 (removes what is left).

### O-37 — When does the side-by-side run start, and how many clean days end it?
- **Answered 7 Dec: A** (R-7.12). The side-by-side run starts on launch day, 31 Dec 2026, and runs one month. Booqable is frozen only after 14 consecutive clean days, with written sign-off (R-25.7). The T9 cards, the trial sheet and the calendar are changed to match.
- **In plain words:** the rulings of 24 and 25 Nov say every job is entered in both systems from December, and Booqable is frozen only after 14 clean days in a row (R-24.1, R-25.1, R-25.7). The T9-03 card and the owner checklist say the trial runs 11–31 January, and that its last 5 trial days must reconcile.
- **Options:** A) Follow the rulings: start in December; Booqable is frozen after 14 clean days. B) Follow the cards: trial 11–31 January; the last 5 days must reconcile. C) Something else.
- **Claude recommends:** A, because the owner's rulings are the binding text. The cards and the checklist would then need to change to match.
- **Until answered (before 7 Dec):** the dates in T9-03, T9-04 and T9-05 are not changed, and a note on T9-03 points here.
- **Cards:** T9-03, T9-04, T9-05; `docs/plans/BABIN_ACTIONS.md`.

### O-38 — Where a late-fee waiver is recorded, and how its approver is enforced
- **Answered 7 Dec: A** (R-7.13). A late-fee waiver is recorded in a new table that only gets new rows, written through a secure database function. The approver is the signed-in person, set by the function. Card T12-02 (waiver part) and T12-07 (late-fee type) can now be built.
- **In plain words:** when a late fee is waived, the record must keep four things: who waived it, why, who approved it, and when (Babin's answer of 3 Dec, R-3.2). Not yet decided: which table keeps that record. The repository already holds a rule that makes the approver the signed-in person (migration `0058`, named `0058_late_fee_rank_and_approver_is_actor`). Its file says "not applied", and the live migration history lists a migration with that name. Whether the rule is live has not been checked.
- **Options:** A) A new record table that only ever gets new rows, written through a secure database function. B) A few new columns on the existing late-fee record (`late_fee_findings`, created by migration `0016`), which is less work.
- **Claude recommends:** A, because the record only ever gets new rows, so it cannot be changed after approval. That is the stricter choice.
- **Until answered (before 7 Dec):** the waiver part of T12-02 and the late-fee type in T12-07 wait. Damage settlement and the other approval types can go ahead.
- **Cards:** T12-02, T12-07; `docs/plans/T12_AUDIT_FIXES.md`.

### O-39 — May Admin charge a lost unit?
- **Answered 7 Dec: A** (R-7.14; the OS ruling on D28 is R-3.8). Admin cannot charge a lost unit. The damage-case approval applies: Manager below Rs 25,000, Owner at or above. Coordinator keeps Mark found, which is a post-launch card (O-41 answered A, R-8.2).
- **In plain words:** on 2 Dec you said Admin may charge a lost unit (D28: "Let Admin charge too", matched to the skin). On 3 Dec you took Admin out of damage approval (skin audit answer 7, which is D34(b)). In the app a lost-unit charge is a damage case, approved by Manager below Rs 25,000 and by Owner at or above (your 2 Dec answer on the charge threshold, D27). The two answers meet on the same charge, and the app cannot follow both.
- **Options:** A) No. Admin cannot charge a lost unit; the damage-case approval (Manager or Owner) applies, as for other damage. B) Yes. Admin may charge a lost unit, as you said on 2 Dec; Admin stays out of other damage approvals.
- **Claude recommends:** A. It is the stricter choice and your later answer. If you choose B, the ruling must say so in writing.
- **Until answered (before 7 Dec):** Admin stays out of damage approval (3 Dec). No lost-unit charge rule changes, and nothing is built for an Admin charge. The OS ruling that records D28 (R-3.8) is written after you answer.
- **Cards:** T12-08 (after launch; O-41 answered A on 8 Dec, R-8.2). R-3.8 is written. See `docs/plans/T12_AUDIT_FIXES.md`, "Not in this track".

### O-40 — Is Day X fixed at Monday 1 February 2027, or the day the 14 clean days are complete?
- **Answered 8 Dec 2026: A** (R-8.1). Day X stays Monday 1 February 2027. **Conflict (16 Dec): main's R-08.4, also 8 Dec, says Sunday 31 January 2027. Babin to decide, O-45(a).** The 14 clean days must be complete and signed off before the go/no-go on Friday 29 January.
- **In plain words:** your rule of 25 Nov says Booqable is frozen, and the OS becomes the only working system, only after 14 days in a row with zero difference. That rule's heading calls the switch "Day X". The plan puts Day X on Monday 1 February 2027. The two agree only if the 14 days are complete before 1 February.
- **Options:** A) Day X stays Monday 1 February. The 14 clean days must be complete and signed off before the go/no-go on Friday 29 January. B) Day X is the day the 14 clean days are complete, which can be before 1 February.
- **Claude recommends:** A. It keeps the date already in the plan, and Booqable stays the official tax ledger until the date (R-25.2). If the 14 days are not clean by 29 January, the existing rule moves Day X by a week (T9-04).
- **Until answered:** Day X is Monday 1 February. Nothing moves earlier.
- **Cards:** T9-04, T9-05.

### O-41 — Build the lost-unit flow (Mark found, charge settled) before launch?
- **Answered 8 Dec 2026: A** (R-8.2). Not before launch. A lost unit stays a damage finding, and card T12-08 is a post-launch card.
- **In plain words:** the skin shows a lost unit as its own case. It can be marked found, or its charge settled, and a booking with a lost unit stays "On rent" until one of those happens. The app has no such state. It records a lost unit as a damage finding and charges it through the damage approval (`src/actions/rentals/floorVerb.ts`, line 448). On 2 Dec you said Coordinator keeps Mark found. That only means something once the state exists.
- **Options:** A) Not before launch. A lost unit stays a damage finding, and Coordinator's Mark found waits for a later card. B) Build it before launch: size it first with a card, and build it only if it fits before 31 December.
- **Claude recommends:** A. This is a new back-end feature, not a permission change. Our T11 plan (rule S11) keeps the lost-unit flow out of the screens until you rule on it. It also changes the rental lifecycle, which the launch gates test, so it would need its own evidence before 31 December.
- **Until answered:** nothing changes. A lost unit stays a damage finding. Card T12-08 does not start.
- **Cards:** T12-08 (after launch; R-8.2).

### O-42 — Must the physical device day happen before the run starts?
- **Answered 8 Dec 2026: A** (R-8.3). After go-live, as the 20 November ruling says. Before the 31 December run, only desktop usability round 1 happens.
- **In plain words:** on 20 Nov you ruled that the physical device check (the iPhone, the iPad, the Bluetooth scanner and one night-shift return) comes after go-live, not before launch. On 7 Dec the calendar was moved to say it comes before 31 December. That was my reading, not your answer. Do you want the device check before the run starts on 31 December, or after go-live as you ruled?
- **Options:** A) After go-live, as your 20 Nov ruling says. Before the run, only the desktop usability round 1 (T9-09). B) Before the run starts on 31 December. The hardware must then be bought and tested in the weeks left.
- **Claude recommends:** A. It is your own ruling, and the run itself uses the devices staff normally use (T9-03).
- **Until answered:** the device check stays after go-live. Before 31 December only the desktop usability round 1 is planned.
- **Cards:** T2-11, T9-09; `docs/plans/BABIN_ACTIONS.md`; PLAN M4.

### O-43 — Which day is Booqable cancelled, given the 18 February renewal?
- **Answered 8 Dec 2026: A** (R-8.4). No cancel day yet. Read Booqable's notice and billing terms first (by 1 February 2027), then choose the option they allow.
- **In plain words:** Booqable renews on 18 February 2027, as your 2 November update said. The 20 March date in some documents is wrong. The run-off, which closes the last Booqable rentals, is planned to end on 1 March (T9-06). The documents still show two cancel dates: 8 February (the calendar, PLAN M7) and 10 March (T9-08). PLAN §5 also lets the last open rental run to 10 March. Your 2 November update said to check the contract notice terms and to reconcile open rentals before choosing the day. That has not been done.
- **Options:** A) Cancel before the 18 February renewal (the calendar proposes 8 February). Rentals still open must then close in Booqable after that day, so this works only if the notice terms allow it. B) Cancel after the run-off, by 10 March, and pay the renewal if the notice terms do not let us stop it in time. C) Another day, once the terms are known.
- **Claude recommends:** no day yet. Read Booqable's notice and billing terms first (T9-08 asks for this by 1 February). Then choose A or B, whichever the terms allow.
- **Until answered:** nothing is cancelled. The calendar keeps 8 February as the proposal (PLAN M7).
- **Cards:** T9-06, T9-08; PLAN M7; `docs/plans/BABIN_ACTIONS.md`.

# T11 — UI/UX skin: replace the screens with the skin's design

> **16 Dec 2026 (R-1216.2):** the skin build is now `uiux-skin-bros` commit `575e9ce336509e9d45f3d4fe35572124af087b6f` (skin PR #46), folder `ux1/build`. It replaces r129-uxm-D26b wherever this file names it.

**Ruling:** R-7.1 (Babin, 7 Dec 2026, [`RULINGS-2026-12-07.md`](../../RULINGS-2026-12-07.md)): replace all screens with the UI/UX skin **before launch**.
**Facts:** [`docs/SKIN_VS_OS_COMPARISON_2026-12-07.md`](../SKIN_VS_OS_COMPARISON_2026-12-07.md).
**Answered:** O-34a and O-34b (R-7.1, R-7.2), and the skin's frame decisions D58, D59, D60, D61, D63 and D64 (R-7.4 to R-7.9, second round on 7 Dec). On 8 Dec, O-34c (the 82 pages) gets the new colours, type and frame with the current layout (R-8.14), and O-34e (all three themes) keeps working on the new colours (R-8.16). **Still open:** O-34d, decided at checkpoint C-1 on 14 Dec (R-8.15). D65 and D66 stay outside T11 (no back end). ([`docs/OPEN_DECISIONS.md`](../OPEN_DECISIONS.md), 7 and 8 Dec).
**Status of this file:** a plan written on 7 Dec from a cloud chat (W74: Claude does not build). Every card is `todo`. Lanes are suggestions; Babin assigns.

## 1. What this track is, and is not

- **Is:** presentation. The new screens call the same queries (`src/lib/queries`), the same actions
  (`src/actions`) and the same engines. The database does not change.
- **Is not:** a rule change, a migration, a new back-end feature, or a change to who sees money.
  Nothing here may loosen a law, a permission or a named-action gate (B-1).
- **The skin is a drawing, not code.** It is one compiled file with fake data and no source, so screens
  are rebuilt in the app's React code (comparison §1 and §7). Build **r129-uxm-D26b**,
  SHA-256 `8b621b3730d4d7fb1d8e0fd0e2c3e10fa01898d0f45cd6e2f3a770c37de351da`, 1,992,499 bytes.
- **The skin never decides a product rule.** Where it differs from an existing ruling, the ruling
  stands until Babin answers (B-1, B-7). Write `TODO(decision)`, add it to the register, carry on.
- **Skin repository rules apply on its side:** it hands changes over as written `sync/` drafts and
  needs Babin's approval before each build. An OS agent applies a `sync/` draft only after Babin
  decides the question it names.

## 2. The size of the job (measured 7 Dec, except the last bullet)

- 113 page addresses in `src/App.tsx`. The skin has a screen at 31 of them and none at 82
  (comparison §3). The public site and portal are separate again (`src/booking`, `src/marketing`).
- Largest screen folders, tests included (`wc -l` over `.ts` and `.tsx`): `rentals` about 78,000 lines,
  `inventory` 33,000, `operations` 16,000, `reports` 15,000, `clients` 15,000, `settings` 14,000,
  `finance` 13,000, `today` 6,700, `calendar` 5,800. The comparison's 233,173 lines use a different cut:
  do not add the two. About 2,900 of the 8,330 tests belong to screens and leave with the old screens.
- **The frame grew on 7 Dec (answers R-7.4 to R-7.9):** four menu groups, a New rental button, a Filters
  row on every list screen and four screen sizes instead of three. 189 source files import the size
  helpers (`src/lib/breakpoints.ts` and friends) and 28 more hold their own media queries near 768 and
  1280 px (counted with `grep` on 7 Dec). A screen that is not rebuilt yet must keep behaving as it does
  today, so T11-03 has to list every use.
- **My size guess, not a measurement:** the cards below add up to about **60 to 75 agent sessions**
  (S ≤ 1, M 2–3, L 4–6, XL 7+; it was 55 to 70 before the frame answers, because T11-03 grew from M to
  L and T11-03b, M, is new), plus Babin's acceptance days. `PLAN.md` §7 (Risks) puts a lane's pace at
  about 5–6 sessions a week at best, and lane C merged about 3 in the week to 31 Oct. Three lanes
  doing nothing else for the 3.4 weeks to 31 Dec would manage about 30 to 60. So it is **at best very
  tight**, and the lanes also owe launch P0 work. Checkpoint C-1 replaces this guess with measured
  numbers.

## 3. Rules for every screen card (S1 to S11)

Cards T11-04 to T11-11 each pass all of these. Put the result of each in the card's PROGRESS entry.

1. **Recipe, in order.** Name the OS address and the skin screen. List the queries and actions it
   needs (most exist). Build it with the new look calling those. Run the gates. Compare a screenshot
   with the skin at 375, 820, 1152 and 1440 px (the skin's phone, tablet, laptop and desktop sizes,
   R-7.8). Layouts switch only at those sizes and read them through `src/lib/breakpoints.ts`; never
   hard-code a width in a screen. A list screen uses the shared list header from T11-03b (R-7.6, R-7.7,
   R-7.9); it does not build its own. Point the route at the new screen. **Keep the old screen and its tests in the code** until T11-12 (R-7.11). If the new screen fails on the day, the route can go back to the old one the same day.
2. **Logic stays out of screens (Law 1).** No new `.from()`, `.rpc()` or storage call in a screen.
   A direct call found in the old screen (43 reads on 27 tables, 13 function calls, 10 storage uses
   across the app on 7 Dec) moves into a query or an action (`createAction`, permission, `client_uuid`),
   named in the card, before the old screen is removed in T11-12.
3. **Behaviour parity.** Before a new screen passes, write its old screen's behaviour list (buttons, gates,
   empty, loading, error, restricted and offline states, keyboard, print, scan, camera, signature) and
   show each item in the new one. Tests port the behaviours, not the markup. The old screen is removed only in T11-12 (R-7.11).
4. **Money (Law 6).** Use `useCanViewMoney`. Drive the screen as Owner and as Warehouse (and Driver
   where it has a driver view). A money-blind role sees no amount in the DOM or in a payload.
5. **Tap budget (R-39).** No flow takes more taps than its budget in `RULINGS-2026-09-19.md`. Count
   before and after; write both numbers down. A defaulted field that the old screen filled in and the
   new one does not is a defect.
6. **Words.** No new wording without Babin's approval. Reuse string keys; new wording goes through
   T6. The Nepali review is repeated for every changed screen. "Client", never "customer".
7. **States.** Never colour alone. Errors inline, toasts for successes only. Loading, empty, error,
   restricted and offline each shown. Touch targets 44 px (56 px for floor verbs).
8. **Gates.** `npm run gates` green in the CI order (not `--quick` for the merge). Also `lint:shell`,
   `lint:ui-copy`, `check:contrast`, and `check:lifecycle` for any screen that writes.
9. **Rebuild, don't copy, what the skin only imitates:** camera photos, drawn signatures, printing,
   scanning, the share sheet, live updates. The app's own implementations stay.
10. **Leave out of the product:** the skin's Prototype controls bar, fake clock, Reset data, and Audit
    and Diagnostics.
11. **Skin features with no back end are not built here:** stock counts by stage, the lost-unit flow,
    Today "Mine / All" and Branch, filters remembered per person, the portal's quotes, requests and
    saved kits (comparison §6a). Show today's behaviour or leave the element out, and list each one in
    the PROGRESS entry as "needs a ruling". Rule N-7 (no portal write path before test D-5) holds.

## 4. Checkpoint C-1 — 14 December

Inputs: sessions spent on T11-02, T11-03, T11-04 and T11-05 (and T11-03b if it has started); screens
done and left; days left; blockers. Output: a one-page estimate for Babin with three plain choices
(O-34d, R-8.15): move the launch, launch with today's screens wherever the new ones are not ready, or cut the
amount of skin work. For the first choice, remember the outer limit: Booqable renews on 18 Feb 2027
and R-24.1 asks for one month of side-by-side running before it is frozen. Until the 14 Dec checkpoint,
31 Dec stays the target, and no old screen is removed before the side-by-side run is clean (R-7.11). Launch P0 safety work
outranks T11 when they compete for a lane (launch plan rule 6 is unchanged).

## 5. Cards

### T11-01 · Freeze the skin build and map every page            status: todo · size: M · lane C (was A until 7 Dec, so it starts beside T1-19; revert = change the letter back) · [go-live]
What     — Record the skin build above. Write `docs/ui-skin/SCREEN_MAP.md`: every address in `src/App.tsx` → its skin screen (31 match, 4 skin-only) or "no skin design" (82), and the card that owns it.
Why      — R-7.1; comparison §3 and §7.
Where    — `docs/ui-skin/SCREEN_MAP.md`; one test in `src/__tests__/`.
Database — none.
Done when — 1. every address in `src/App.tsx` is in the map exactly once; 2. the test fails when an address is added without a map row; 3. the fingerprint and how to verify it are written; 4. no product file changed.
Needs    — none.

### T11-02 · Colours and type                                      status: todo · size: M · lane B · [go-live]
What     — Map the skin's 86 colour and type variables onto the app's tokens so every page takes on the skin's colours, fonts, radii and shadows. No layout change.
Why      — R-7.1; comparison §7 step 2 (68% of the app's inline styles already read the variables; 34% also fix pixel sizes, so layout does not follow).
Where    — `packages/design-tokens`, `src/styles`.
Database — none.
Done when — 1. every skin variable maps to an app token or has a written reason; 2. `npm run check:contrast` passes in Light, Dark and Glass (O-34e answered 8 Dec, R-8.16: all three kept); 3. screenshots of Today, Rentals, Operations, Inventory and Finance at 375/820/1440 in each theme; 4. no layout class changed; 5. gates.
Needs    — T11-01.

### T11-03 · The frame                                             status: todo · size: L · lane B · [go-live]
What     — The menu, the New rental button, the global header, the page container and the screen-size helper, in the skin's design and as Babin ruled on 7 Dec: four menu groups (R-7.4), New rental as a button above the menu (R-7.5), the Filters control out of the global header (R-7.6), four screen sizes (R-7.8). The Prototype controls bar is not built.
Why      — R-7.1; R-7.4, R-7.5, R-7.6, R-7.8; comparison §7 step 3.
Where    — `src/components/shell`, `src/data/nav.ts`, `src/lib/breakpoints.ts`, the default Filters placement in `src/components/ui/FilterDrawer.tsx` (lines 606 to 616), `src/pages`.
Database — none.
Done when — 1. the menu has the four groups of R-7.4, in that order, and no other item: Work (Today, Operations, Calendar), Records (Rentals, Clients, Inventory), Money (Finance), Admin (Crew Assist, Tools, Settings); labels unchanged (S6); each role sees exactly the items the R-10.4 table in `RULINGS-2026-11-10.md` gives it, a group with no visible item is not shown, and the phone bar, the More sheet and the command palette read the same per-role list; the Driver's single item (Deliveries) has no group in the skin's design, so it keeps today's behaviour and is listed as "needs a ruling"; 2. "New rental" is a button above the menu, not a menu line, with today's wording; on a phone it is reachable in no more taps than today (R-39); the Technician still does not get it until card 6; 3. the Filters toggle is gone from the global header, and **no existing page loses its Filters control**: a page that is not rebuilt yet keeps a working toggle in its own body; 4. `src/lib/breakpoints.ts` holds the four sizes of R-7.8 (phone under 600, tablet 600–1023, laptop 1024–1439, desktop 1440 and up); every use of the old two sizes (189 files import the helpers and 28 hold their own media queries, counted 7 Dec) is listed in `docs/ui-skin/SIZE_MAP.md` with its new band; **a screen that is not rebuilt yet behaves as it does today at today's widths**, or the difference is listed as "needs a ruling"; 5. what UX §3.1 asks for beyond the recorded skin build (a tablet icon rail, a collapsible laptop sidebar, booking detail as a drawer) is not built: today's behaviour stays and each point is listed as "needs a ruling" (S11); the sidebar stays 256 px and 64 px (21 Oct); 6. every older rule keyed to the old sizes (for example `RULINGS-2026-10-15.md` line 96, "under 1280 px") is listed with its new band, and goes to Babin if the right band is not obvious; 7. a `// RULING 2026-12-07: R-7.x …` comment at each site (B-2); keyboard, focus, back and forward; money-blind roles see no money in the frame; S8.
Needs    — T11-02. The frame answers are in (R-7.4 to R-7.9).

### T11-03b · The shared list header                               status: todo · size: M · lane B · [go-live]
What     — The three-row header every list screen shares (UX §2.1): row 1 the title, the count and the main action; row 2 saved views as tabs with counts; row 3 search, at most three filters in the open, the one Filters control, the chips of what is applied, and Clear. On a phone the Filters control is a visible button on row 3.
Why      — R-7.6, R-7.7, R-7.9; the skin's UX §2.1 and §3.2 (which three filters each screen pins); D62 as recorded in `RULINGS-2026-12-07.md`.
Where    — `src/components/ui` (list header, Filters drawer and sheet). It reads the existing list queries and `src/lib/queries/useFilters.ts`; it adds none.
Database — none. If something the design asks for (a count beside each filter option) needs a query that does not exist, it is not built and is listed as "needs a ruling" (S11).
Done when — 1. one component used by Rentals, Operations, Calendar, Inventory, Clients, Finance and Crew; 2. at most three filters in the open at every size, the rest behind the one Filters control, and the three for each screen are the ones UX §3.2 names (where the app has no such filter, the gap is listed as "needs a ruling"); 3. applied filters show as removable chips with Clear, and filter state stays in the page address as `useFilters.ts` does today; 4. main buttons sit in row 1 and secondary ones behind ⋯, as the skin lists them; the four Finance money buttons move only inside T11-09, after its money-blind check (S4); 5. on a 1440 × 900 screen the height of the header above the first data row is measured and written down (the skin's own target is about 220 px); 6. S3 to S8 for the component, driven on Rentals as Owner and as Warehouse at 375, 820, 1152 and 1440 px.
Needs    — T11-03.

### T11-04 · Pilot 1: Today                                        status: todo · size: L · lane A · [go-live]
What     — Rebuild `/today` as the skin's Today with S1 to S11. "Mine / All" and Branch (D65) are not built. Record sessions spent for C-1.
Why      — R-7.1; a mostly read-only screen is the cheapest honest measure of the recipe.
Where    — `src/modules/today`.
Database — none.
Done when — S1 to S11; sessions spent written in the PROGRESS entry.
Needs    — T11-01, T11-02.

### T11-05 · Pilot 2: Rentals list and New Rental                 status: todo · size: XL · lane C · [go-live]
What     — Rebuild the Rentals list and the New Rental form. The form's draft, pricing and submit logic stays where it is (29 logic files in `src/modules` are saved first, comparison §8). Start with the form; the list uses the shared list header from T11-03b.
Why      — R-7.1; the busiest write flow, so the honest upper measure for C-1.
Where    — `src/modules/rentals` (list, New Rental).
Database — none.
Done when — S1 to S11; New Rental tap count not above R-39's budget (about 6–8 from Today for one item, ≤ 12 budget); `check:lifecycle` green; sessions spent written.
Needs    — T11-01, T11-02. The list part also waits for T11-03 and T11-03b.

### T11-06 · Operations and the floor pages                       status: todo · size: XL · lane A · [go-live]
What     — Operations queue (Pack, Hand over, Return, Reset, Delivery, Cases) and the per-booking floor pages (`/rentals/:bookingNo/pack`, `/handover`, `/return`, `/reset`, `/evidence`). Self-QC and delivery proof (photo or signature at the door) stay: the skin does not show them. Its Filters control and its three open filters (stage tabs, date, branch: UX §3.2) come from the shared list header (R-7.6, R-7.7, R-7.9).
Why      — R-7.1; R-7.2 (Babin chose the skin's cards for Operations).
Where    — `src/modules/operations`, the floor pages in `src/modules/rentals`.
Database — none.
Done when — S1 to S11; each floor verb still one tap from its row (R-39); camera, signature, scan and print features rebuilt, not copied; the soft-gate and audit behaviour unchanged; the old queue's row checkboxes and overdue highlighting are kept in the new design or listed as "needs a ruling" (S3, S11).
Needs    — T11-03 and T11-03b.

### T11-07 · Booking detail and its dialogs                       status: todo · size: XL · lane C · [go-live]
What     — Booking detail and the dialogs opened from it (record payment, refund, extend, cancel, documents).
Why      — R-7.1.
Where    — `src/modules/rentals`.
Database — none.
Done when — S1 to S11; payment, refund and reversal still use their actions with `client_uuid`; deposits still never touch Rental Total or Outstanding (Law 5); Warehouse sees no money.
Needs    — T11-05.

### T11-08 · Inventory, Calendar, Clients                         status: todo · size: XL · lane A · [go-live]
What     — The skin's screens at these addresses. Stock counts by stage and the lost-unit flow are not built (S11).
Why      — R-7.1.
Where    — `src/modules/inventory`, `src/modules/calendar`, `src/modules/clients`.
Database — none.
Done when — S1 to S11; availability still follows `src/lib/availability.ts` (excludes only Maintenance, Missing, Retired).
Needs    — T11-03 and T11-03b.

### T11-09 · Finance and documents                                status: todo · size: L · lane C · [go-live]
What     — Finance screens and `src/modules/documents`.
Why      — R-7.1.
Where    — `src/modules/finance`, `src/modules/documents`.
Database — none.
Done when — S1 to S11; Accountant, Owner and Coordinator views unchanged; money-blind roles see nothing; issued invoices still cannot be edited in place.
Needs    — T11-03 and T11-03b.

### T11-10 · The other pages: look only (O-34c answered 8 Dec, R-8.14)                   status: todo · size: XL · lane B · [go-live]
What     — The 82 pages the skin never designed, plus Settings, Tools, Crew, sign-in and the rest: they get the new colours, type and frame and keep their layout. A page moves to a skin design only when the skin repository supplies one.
Why      — R-7.1; R-8.14 (O-34c answered: new colours, type and frame, current layout).
Where    — `src/modules/reports`, `settings`, `tools`, `crew`, `auth`, `admin`, `notes`, `approvals`, `communication`, `sales`, `intelligence`.
Database — none.
Done when — S3 to S8 for every touched screen; a list of pages still awaiting a skin design, written into `docs/ui-skin/SCREEN_MAP.md`.
Needs    — T11-03.

### T11-11 · Public website, booking site and client portal       status: todo · size: L · lane C · [go-live]
What     — `src/marketing` and `src/booking` in the skin's design (its 12 website and 6 portal screens). Only screens whose back end exists. Publication stays a separate go or no-go (R-24.6); the portal write path stays closed until test D-5 passes (N-7).
Why      — R-7.1; comparison §3 and §6a.
Where    — `src/marketing`, `src/booking`, `marketing.html`, `booking.html`.
Database — none.
Done when — S1 to S11; the date-first picker and the Away switch behave as before; no public stock counts.
Needs    — T11-02.

### T11-12 · Retire the old screens                               status: todo · size: S · lane A · [go-live]
What     — Once the side-by-side run is clean (R-7.11), remove the old screens kept in the code, then the leftovers (dead style sheets, tests of deleted markup), and re-run everything.
Why      — R-7.1; R-7.11 (O-36 A); comparison §8.
Where    — whatever T11-04 to T11-11 left behind.
Database — none.
Done when — nothing in `src/` is unused by a route; `npm run gates` green; the screen checks (contrast, page shell, wording) point at the new screens.
Needs    — T11-04 to T11-11, and the side-by-side run clean for 14 consecutive days (R-25.7).

### T11-13 · Acceptance again                                     status: todo · size: XL · Babin + all · [go-live]
What     — Repeat the staff and device acceptance, the Nepali walkthrough of every changed screen, and the usability test round, on the new screens (the option Babin chose says all three must be repeated).
Why      — R-7.1; `docs/USABILITY_TESTS.md`; `docs/plans/DECEMBER_31_LAUNCH_PLAN.md` week 3.
Where    — people and devices; evidence under `docs/verification/`.
Database — none.
Done when — Babin signs off each group of screens; evidence filed.
Needs    — T11-12.

## 6. Risks to watch

- **A mixed look.** While waves land, staff see new and old screens side by side. Colours and the frame (T11-02, T11-03) go first so the look is at least consistent.
- **Staff learn twice.** The December side-by-side run with Booqable (R-24.1, R-25.1) happens on whatever screens exist that week. Say which screens staff are on.
- **Acceptance evidence is on today's screens.** It does not carry over to rebuilt ones (T11-13).
- **The skin changes under us.** Work from the recorded build only. A newer skin build is a new fingerprint and a new decision.
- **Lanes are shared.** The same three agents owe launch P0 work and the January online-booking work.
- **The frame and the sizes touch everything.** Every role and device uses the menu and the size helpers on every screen, so a late mistake in T11-03 hurts all of them at once. T11-03 goes straight after T11-02, and it is the first thing checkpoint C-1 looks at.

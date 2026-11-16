# Agent prompts — 10 November 2026: design direction and clean-up

Five cards. Each is one branch and one PR. Paste one card at a time to Codex or Gemini.
Facts below were read from `main` at `93bc916` on 10 Nov 2026. Line numbers move; re-find them.

**Order:** 1, 2 and 4 are independent and can run now. **3 must merge before 5** (ruling G-5).

**Suggested lanes (Babin decides):** 1, 3, 5 → Lane B (Gemini, tracks finished). 2 → Lane C
(owns booking). 4 → any lane, docs only.

**Every card starts with this:**

> Read `docs/00_READ_FIRST.md`, `CLAUDE.md`, `PLAN.md`, `PROGRESS.md`, `docs/UI_UX_RULES.md`
> and `RULINGS-2026-11-10-design.md`. Work in your lane's own worktree on a new branch from
> refreshed `main`. Do not change permissions, RLS, migrations, money rules or status meanings.
> Never apply anything to live Supabase. Do not merge; Babin merges.

**Every card ends with this:**

> Run and report exit codes: `npm run typecheck` · `npm run lint` ·
> `VITE_DATA_SOURCE=mock npm test` · `npm run lint:shell` · `npm run lint:ui-copy` ·
> `npm run check:contrast` · `npm run build`. Drive the changed screen in the app at 375, 820
> and 1440 px in light and dark and attach before/after screenshots. Update `PROGRESS.md`
> (Did / Ruled / Verified, then `## Completion` from `npm run completion` and `## Remaining`).

---

## Card 1 — Remove the duplicate Quick Actions card in Booking Detail

**Size:** S · **File:** `src/modules/rentals/BookingDetail.tsx`

**Found:** two `<Card title="Quick Actions">` blocks sit one after the other (near lines 2189
and 2201). Both render under the same condition, `canBookingMoney && showSegment('Money')`,
and both show Record Payment.

- First card: Record Payment, then Create Invoice **or View Invoice**.
- Second card: Record Payment, Create Invoice only when there is no invoice, plus the
  "Could not read invoices" message with **Retry**.

**Do:**
1. Keep one card. It must contain: Record Payment (`canTakePayment`), Create Invoice or View
   Invoice (`canRaiseInvoice`), and the invoice read-error line with Retry.
2. Delete the other card. Do not change `recordPaymentButton`, `createInvoiceButton`, their
   RBAC checks or the modal they open.
3. Add a test: for a money role, exactly one element titled "Quick Actions" and exactly one
   Record Payment button in the Money segment. For Warehouse, Technician and Driver, zero of
   both in the DOM.

**Done when:** one card on desktop and on the phone Money segment; View Invoice still opens
the invoice; Retry still works when the invoices read fails; the new test passes.

**Revert:** restore the deleted block.

---

## Card 2 — Booking conflict help in New Rental

**Size:** M · **Files:** `src/modules/rentals/NewRental.tsx`,
`src/modules/rentals/booking/BookingConflictModal.tsx`, `src/lib/availabilityEvaluation.ts`

**Found:**
- `BookingConflictModal.tsx` exists. It accepts `onReassignUnit`, `onSelectSubstitute`,
  `onAdjustDates`, `onRemoveItem`, `onSubRent` and `onKeepDraft`.
- It is mounted only in `BookingDetail.tsx`, and there only `onKeepDraft` is passed. The
  other five callbacks are not wired anywhere.
- `NewRental.tsx` does not import it. It computes `equipmentConflicts(...)` and shows the
  result as blocking notices with a Review button.

**Step 0 — confirm before building.** Drive New Rental with one line that is short for the
whole period. Write down what the user sees today and how many taps it takes to fix it. If a
working guided fix already exists, stop and report; do not build a second one.

**Do (if step 0 confirms the gap):**
1. Open `BookingConflictModal` from the New Rental conflict notice, fed by the same
   availability source New Rental already uses. Do not add a second availability calculation.
2. Wire the callbacks to New Rental's existing line and date state: another free unit ·
   similar owned item · shift dates · remove item · sub-rent request · keep draft.
3. Every choice changes the draft only. Confirm still goes through the existing server
   recheck. No choice may bypass a refusal from `confirmRental`.
4. A sent sub-rent request never clears the shortage. Only a received unit does.
5. Typed data is kept when the server refuses.

**Not in scope:** new statuses, new RPCs, new migrations, changing
`OverbookingOverrideModal`, or wiring the five callbacks in Booking Detail (report that gap;
it needs its own card under T3).

**Done when:** the shortage can be fixed from New Rental without leaving the page; tap count
before and after is recorded; a second operator confirming first produces a clear refusal and
the draft survives; tests cover each callback.

**If a product question appears** (for example, which items count as "similar"): add it to
`docs/OPEN_DECISIONS.md`, index it in `PLAN.md` §4.2, and ask Babin. Do not invent a default.

**Revert:** remove the modal mount and callbacks from `NewRental.tsx`.

---

## Card 3 — UI clean-up (must merge before card 5)

**Size:** M · **Ruling:** G-7, G-8

**Found:**
- `src/components/shadcn/` holds 58 components. No app screen imports them.
- `src/main.tsx` loads `shadcn-preset-pilot.css`, `shadcn-luma-ui.css` and
  `shadcn-rhea-ui.css` globally. Luma and Rhea style `.card`, `.data-table`, `.ui-input` and
  `.ui-button`, so removing them **may change how screens look**.
- `shiki` and `opencode-chromium` are in `dependencies`; nothing in `src` uses them.
- `lucide-react` is used by two app files: `src/modules/communication/UnsubscribePage.tsx`
  and `OfferCampaigns.tsx`. Everything else uses Tabler through `components/ui/Icon.tsx`.
- 69 transitions in `.tsx` files carry a typed-in duration. Tokens exist: `--dur-fast` 120 ms,
  `--dur` 180 ms, `--dur-theme` 200 ms, `--dur-drawer` 220 ms, `--ease`.

**Do, as four commits in this order:**
1. **Screenshots first.** Capture Today, Rentals, Booking Detail, New Rental, Packing,
   Inventory, Finance, one report and Settings at 375, 820 and 1440 px, light and dark.
2. **Dependencies.** Confirm `shiki` and `opencode-chromium` are unused across `src`,
   `electron`, `scripts` and config, then remove them. Move the two Lucide files to the
   existing `Icon` registry. Remove `lucide-react` only if nothing else needs it.
3. **shadcn layer.** Remove one CSS import at a time and re-capture. If a screen changes,
   move the rule that mattered into `theme.css` or `ui-v2.css` as a token-based rule, then
   continue. When all three imports are gone and the screenshots match, delete
   `src/components/shadcn/`, its tests, `components.json`, and the `cn` package if now unused.
4. **Durations.** Replace typed-in transition durations in `.tsx` and module CSS with the
   `--dur-*` tokens. Add a lint check that fails on a new literal `ms` or `s` in a
   `transition` outside `theme.css`.

**Not in scope:** changing any colour, radius, font or layout. This card must be invisible to
staff. No new UI or animation library.

**Done when:** screenshots before and after match; the bundle size before and after is
recorded from `npm run build`; `reports` screens that mention Rhea still render.

**Revert:** each commit reverts on its own.

---

## Card 4 — Register D-UX-01 to D-UX-05 and fix the docs-only line

**Size:** S · **Docs only** · From the Codex review on PR #112 (two P1 findings, still open)

**Found:** `docs/ui-ux/06_SIX_STAGE_OPERATIONS.md` lists five unanswered decisions that the
UX backlog depends on. They are not in `docs/OPEN_DECISIONS.md` or `PLAN.md` §4.2. The
highest existing ID is O-22 and the last numbered section in the register is 21.

**Do:**
1. Add to the `PLAN.md` §4.2 table:

| ID | Question | ⭐ Default until answered | Blocks |
|---|---|---|---|
| O-23 | Reusable cases and containers: what is a case ID, who labels it, who is responsible after return? (D-UX-01) | No persistent case manifest; no case count shown | UX-P22 |
| O-24 | Which sub-items are stock-tracked and which are checklist-only? Which version applies to old rentals? (D-UX-02) | Keep today's behaviour | UX-P21, UX-P22 |
| O-25 | Testing bay: saved in the database or a local note? How is custody shown? (D-UX-03) | Local note only; no custody change | UX-P23 |
| O-26 | QC templates per category, handling of client media and settings resets, quick-shelve eligibility. (D-UX-04) | No templates; current Reset checklist | UX-P26 |
| O-27 | Should the future-availability rule of 24 Oct change? (D-UX-05) | **Do not change** | UX-P26 |

2. Add section **22** to `docs/OPEN_DECISIONS.md` with the full question text for O-23 to
   O-27, each marked `TODO(decision)` and "open", citing `docs/ui-ux/06_SIX_STAGE_OPERATIONS.md`.
3. In `06_SIX_STAGE_OPERATIONS.md` and `10_ROADMAP_AND_BACKLOG.md`, put the O-number beside
   each D-UX id and replace "to be registered" with "registered as O-23 to O-27".
4. In `docs/ui-ux/09_USABILITY_AND_ACCEPTANCE.md`, remove the sentence that lets a docs-only
   PR use link and file audits instead of the local checks. `AGENTS.md` requires the checks
   for any change; the stricter source wins. Keep the sentence that docs do not prove runtime
   behaviour.

**Do not answer the five questions.** They are Babin's.

**Done when:** `grep -c "D-UX" docs/OPEN_DECISIONS.md PLAN.md` is above zero in both; links
resolve; `npm run lint:progress` passes.

---

## Card 5 — Graphite/Paper repaint and Glass removal (after card 3 is merged)

**Size:** L · **Rulings:** G-1, G-2, G-3, G-4 · **Design-note first**

**Found:**
- `src/styles/theme.css` sets `--primary: #2456d6` (light) and `#386af7` (dark), and the same
  values for `--btn-primary-bg`.
- **`--st-primary-bg` reads `var(--primary)`** (Booked, Reserved, Issued). So `--primary`
  must stay blue. Only the button tokens change.
- `src/styles/preset-black-light.css` overrides surfaces to zinc and sets `--nav-active-bg`
  to emerald (`#ecfdf5` light, `rgba(16,185,129,0.12)` dark) for
  `:not([data-style='glass'])`.
- Glass lives in `src/lib/theme.tsx` (`glass`, `glass-light` modes), a toggle in
  `src/components/shell/Sidebar.tsx`, Settings, `index.html`, and `[data-style='glass']`
  blocks in `theme.css`.
- `scripts/check-contrast.cjs` reads `theme.css` plus `preset-black-light.css` using the
  `:not([data-style='glass'])` selectors. It will break when those selectors change.
- `docs/UI_UX_RULES.md` line 27 lists `glass` and `glass-light` as supported modes.

**Step 0 — design note.** Before editing, write `docs/verification/GRAPHITE_REPAINT_DESIGN.md`:
every place that reads `--primary`, `--btn-primary-*` and `--nav-active-*`, and what each
will look like after. List anything that uses `--primary` as a fill that is not a status,
a link or a focus ring (checkboxes, tabs, toggles, progress bars, chart series). Send it to
Babin for a look before step 1.

**Target values (from the 30 Oct pack, adopted by G-1):**

| Role | Light | Dark |
|---|---|---|
| Canvas | `#F7F7F8` | `#090A0D` |
| Surface / card | `#FFFFFF` | `#17191D` |
| Nested surface | `#F1F2F4` | `#23262C` |
| Structural border | `#D8DBE0` | `#3A4049` |
| Input outline | `#7D8591` | `#858D99` |
| Primary text | `#17191D` | `#F7F8FA` |
| Secondary text | `#545C67` | `#B0B7C2` |
| Primary button fill | `#181A1F` | `#F3F4F6` |
| Primary button text | `#FFFFFF` | `#111215` |
| Focus ring / link | `#2456D6` | `#8DB7FF` |

Map these onto the **existing** token names. Do not add a second token set and do not type a
hex in any screen.

**Do:**
1. **Buttons (G-1, G-3).** Set `--btn-primary-bg` and its text token to the graphite values
   in light and dark. Leave `--primary` blue. Hover and pressed states step one surface
   deeper; the disabled state stays neutral with its reason.
2. **Surfaces and text (G-1).** Move canvas, surface, border and text tokens to the table.
   Fold what `preset-black-light.css` still needs into `theme.css`, then remove that file and
   its import so there is one colour authority.
3. **Sidebar (G-4).** `--nav-active-bg` becomes neutral grey in both themes, active label
   bold. Keep the contrast assertion against `--sidebar`.
4. **Status colours.** Do not change any `--st-*` meaning or key. Per Operational Color
   Rules v1, only re-check contrast of each status block on the new surfaces.
5. **Glass removal (G-2).** Remove `glass` and `glass-light` from `ThemeMode` and
   `ThemeChoice`, the sidebar toggle, the Settings option, `index.html` and every
   `[data-style='glass']` block. Migrate a saved `glass` to `dark` and `glass-light` to
   `light` on load, with a test. Leave `high-contrast` exactly as it is.
6. **Other fills.** For each non-status use of `--primary` found in step 0, follow Babin's
   answer on the design note. If he has not answered, leave it blue and list it under
   Remaining.
7. **Tooling and docs.** Update `scripts/check-contrast.cjs` to the new selectors. Update
   `docs/UI_UX_RULES.md` line 27, `docs/ui-ux/07_DESIGN_SYSTEM.md` and
   `packages/design-tokens` so no document still describes blue buttons or Glass.

**Not in scope:** fonts (Outfit, Source Sans 3 and JetBrains Mono stay), radius, spacing,
layout, motion, any new component.

**Done when:**
- `npm run check:contrast` passes in light and dark.
- Exactly one primary button per view, graphite in light and near-white in dark, on Today,
  Rentals, Booking Detail, New Rental, the four floor screens, Inventory, Finance and Settings.
- Booked/Reserved status is still blue; On Rent orange; Available green; nothing in the
  sidebar is green.
- No `glass` string remains in `src` outside the migration and its test.
- A user who had Glass saved opens the app in dark with no error.
- Screenshots at 375, 820 and 1440 px, both themes, attached for the screens above.

**Revert:** restore `theme.css`, `preset-black-light.css` and its import, `theme.tsx`,
`Sidebar.tsx` and the contrast script from the commit before this branch.

---

## Card 6 — Technician may create a booking (G-10) · design note first

**Size:** M · **Permission change** · **Needs a migration (written, not applied)**

**Found:**
- `docs/PERMISSIONS.md` §3, row **New Rental**: Warehouse is `◐ W1`, Technician is `✕`.
- Booking writes are gated in code by `canWriteBookingDesk` in `src/lib/rbac.ts` (the
  `BOOKING_DESK` set). That one set also covers cancel, extend, client update, reserve,
  document create and sub-rental create.
- The database enforces booking inserts through its own policies and RPCs. The next free
  migration number in `docs/plans/MIGRATION_LEDGER.md` was **0229** on 10 Nov; re-check it.

**Step 0 — design note, then stop for Babin.** Write
`docs/verification/TECHNICIAN_NEW_RENTAL_DESIGN.md` with:
1. Exactly how Warehouse's W1 limit is enforced today, in the UI and in Postgres.
2. Every other capability that adding Technician to `BOOKING_DESK` would also grant.
3. The smallest change that gives Technician **W1 and nothing more**.
4. The policies and functions the migration would touch.

Babin confirms the scope before any code. The assumed scope is: create a booking, no
discount line, no money in the DOM, no cancel or extend. Do not widen it yourself.

**Do (after Babin confirms):**
1. Claim the migration number in the ledger in the first commit. Write the migration. Do not
   apply it to any hosted project (N-5).
2. Change the rbac predicate so it is **never more permissive than the database** (N-3).
3. Technician stays money-blind (N-1): New Rental renders no price, total, discount or
   deposit amount for them, the same way it does for Warehouse.
4. Update `docs/PERMISSIONS.md` §3 and §3.1 and the T-1 fixture in the same commit (B-3).
5. Add New Rental to the Technician list from card E-1.
6. Add lifecycle steps: a Technician creates a booking; a Technician is refused a discount,
   a cancel and an extend.

**Done when:** `npm run check:pglite` and `npm run check:lifecycle` are both green in the
same run; the nine-role test shows no money for Technician; `npm run check:security` passes.

**Revert:** written in the migration header and in the ruling row (G-10).

---

## Amendment to card E-7 (G-12)

Replace the Documents redirect and the "Open question Q3" paragraph in E-7 with:

> Documents: add a **Documents** view to the Rentals list that shows documents across all
> bookings (reuse the existing documents list component and its query; do not rewrite it).
> Redirect `?tab=documents`, `/documents` and `/finance/documents` to that view. The
> per-role visibility of documents does not change (`PERMISSIONS.md` Finance — Documents row,
> including W11 and money-blind rules).

## Amendment to card E-1 (G-10, G-11)

- Coordinator: no Finance in the sidebar. Confirmed.
- Technician: keep New Rental out of the sidebar until card 6 is merged. Card 6 adds it.

---

## One order for both sets of cards (G-9)

**Now** (small, low risk; none blocks Lanes A or C):

| # | Card | Why this position |
|---|---|---|
| 1 | Put both RULINGS files in the repo root | Every card reads them |
| 2 | Card 4 — register D-UX decisions | Docs only |
| 3 | Card 1 — Quick Actions fix | Must land **before E-3**, which moves the same block |
| 4 | E-1 — sidebar per role | Biggest effect for the smallest change |
| 5 | Card 3 — clean-up | Must land **before** E-3 to E-6 and card 5, because its duration sweep touches the same large files |

**After the floor loop is on staging:**

| # | Card | Note |
|---|---|---|
| 6 | E-2 — Today = glance | |
| 7 | E-4 — floor screens | One screen per commit |
| 8 | E-3 — Booking Detail tabs | One at a time with E-4 and E-5 |
| 9 | E-5 — Delivery | |
| 10 | E-6 — Calendar | |
| 11 | E-7 — Finance tabs, with the G-12 amendment | After E-3 |
| 12 | Card 2 — conflict help in New Rental | Lane C |
| 13 | Card 6 — Technician New Rental | After Babin confirms scope |
| 14 | Card 5 — Graphite repaint and Glass removal | **Last**, so new layouts are painted once |

**Two overlaps to watch:**
- R-10.6 keeps Quick Actions above the tabs. After card 1 there is one money Quick Actions
  card; E-3 must keep it absent from the DOM for money-blind roles.
- Card 5 edits `Sidebar.tsx` (Glass toggle) and E-1 edits the nav list. Do not run them in
  parallel.

---

# Third round — organize the back-office modules (cards 7 to 10)

Rulings G-13 to G-17. All four are **layout only**: no permission, RLS, capability, business
rule, migration or route is changed, and no function is removed. They belong in the **later**
group (after the floor loop is on staging), after E-7.

## Card 7 — Reports in 5 groups with pinned reports (G-13)

**Size:** M · **Files:** `src/components/ui/ReportFamiliesNav.tsx`, `src/modules/reports/`

**Found:** `ReportFamiliesNav.tsx` renders 11 family tabs (Dashboard, Revenue, Rentals,
Inventory, Clients, Operations, Finance, Maintenance, Cases, Staff, Custom), each with a
`money` flag. There are 21 report routes under `/reports/`.

**Do:**
1. Replace the 11-tab strip with five groups: Money · Rentals · Equipment · Clients · Team,
   using the grouping table in `RULINGS-2026-11-10-design.md`. List every report inside its
   group. If a route is missing from the table, put it in the nearest group and report it.
2. Add **Pin** on each report. Pinned reports show first on the Reports landing. Store pins
   per user the same way saved views are stored today; if that needs a new table, stop and
   report (no migration in this card).
3. Keep the existing `money` gating: a money report is not in the DOM for a money-blind
   role, and a group with nothing visible is not rendered.
4. Keep every `/reports/...` URL. Forecasting keeps its honest empty state.

**Done when:** all 21 reports are reachable in at most 2 taps from Reports; a test lists the
visible reports per role and matches today's access exactly.

## Card 8 — Inventory and Clients: one More menu each (G-14, G-15)

**Size:** S · **Files:** `src/modules/inventory/Inventory.tsx`, `src/modules/clients/Clients.tsx`

**Found:**
- Inventory has 4 tabs. Cases (`/inventory/cases`), Warranty (`/inventory/warranty`), Labels
  (`/inventory/labels`) and Purchase Requests (`/inventory/purchase-requests`) are separate
  routes reached from different places.
- Clients has 2 tabs. Import (`?tab=import`), Duplicates (`?tab=duplicates`), Referrals
  (`?tab=referral`) and Coupons (`?tab=coupons`) are separate entries.

**Do:**
1. On Inventory, add one **More** menu in the existing header More slot with: Cases ·
   Warranty & RMA · QR & Barcode Labels · Purchase Requests. Each entry appears only for a
   role that may open that route today.
2. On Clients, do the same with: Import · Duplicates · Referrals · Coupons.
3. Remove other entry points to these eight tools that duplicate the menu, except links
   from a record (for example "Open case" on an equipment record stays).
4. Routes and `?tab=` links do not change.

**Done when:** each tool is one tap from its module's More menu; per-role tests show the
same access as before; tap counts before and after are reported.

## Card 9 — Search: page search everywhere, global by shortcut or icon (G-16)

**Size:** S · **Files:** `src/components/shell/Header.tsx`, `CommandPalette.tsx`,
`MobileHeaderSearch.tsx`

**Found:** the global search already exists as `CommandPalette` and opens on Ctrl/Cmd+K.
`Header.tsx` also calls `openCommandPalette()` from header controls and listens for the `/` key.

**Do:**
1. **Desktop (1280 px and wider):** no global search box in the header. Ctrl/Cmd+K opens the
   palette. Show a small `Ctrl K` hint (the existing `Kbd` component) so the shortcut can be
   discovered. Decide nothing else; keep the `/` key behaviour as it is and report what it does.
2. **Phone and iPad:** one 44 px search icon in the header opens the same palette.
3. Every list page keeps its own search for filtering that list. A page never shows two
   search inputs at once.
4. Results stay filtered by role before they render.

**Done when:** the header-slot tests in `src/components/shell/__tests__/` are updated and
pass; one search owner per page at 375, 820 and 1440 px; focus returns to where it was when
the palette closes.

## Card 10 — Settings: 4 sections + Admin group (G-17)

**Size:** S · **Files:** `src/modules/settings/Settings.tsx`, `src/data/nav.ts`

**Found:** Settings has four tabs (business, people, branches, system). Audit, Activity Log,
Numbering and Backup are separate `/admin/...` routes.

**Do:**
1. Settings navigation shows: Business & Tax · Staff · Branches · Preferences, then a
   divider and an **Admin** group: Audit Trail · Activity Log · Numbering · Backup & Restore.
2. The Admin group renders only for roles that may open those routes today (do not widen
   it; check `docs/PERMISSIONS.md`).
3. Personal settings (language, text size, theme) stay reachable for every role, per Q5 of
   `RULINGS-2026-11-10.md`.
4. All `/settings?tab=` and `/admin/...` URLs keep working.

**Done when:** per-role tests match today's access; no role sees an Admin entry it cannot open.

---

## Order update

Later group, after E-7: **Card 9 → Card 8 → Card 10 → Card 7**, then cards 2, 6 and 5 as
before. Card 9 edits `Header.tsx`; do not run it in parallel with card 5 or E-1.

**Card 6:** scope confirmed by G-18 (same as Warehouse). The design note is still required.

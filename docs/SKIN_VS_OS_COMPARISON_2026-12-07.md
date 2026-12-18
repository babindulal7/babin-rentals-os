# The UI/UX skin and the OS back end: how they connect, and what "remove the old UI" means

> **Status note, 18 Dec 2026.** A 7 Dec snapshot, carried to `main` from PR #569 because
> `RULINGS-2026-12-07.md`, `docs/plans/T11_UI_SKIN.md` and the T11 prompts link here. The facts
> below are as of 7 Dec. The skin build now in use is commit `575e9ce3` (R-1216.2); where this
> page and a later ruling differ, the later ruling wins.

**7 December 2026 · for Babin · comparison only.** No app code, nothing in the skin repository and
nothing on the live database was changed to produce this page. I only added this page and its
pictures, and updated the notes and decision lists in the docs folder.

I read your request as: *compare the skin with the OS back end, say how they connect, and say what
would go if the app's current screens were removed completely and replaced by the skin.* If you
meant something else, tell me.

Words used here: **back end** = the database and the rules layer that decide what is allowed.
**Screens** = what staff see and tap. **Skin** = the design prototype in the repository
`babindulal7/uiux-skin-bros`. **OS** = the real app in this repository.

---

## 1. The short answer

1. **The skin cannot be plugged in as it is.** It is one 2 MB compiled file with fake data built
   in. It has no source code, no build tools, and no link to the database. Nothing in it can read or
   save a real booking.
2. **The app has three layers, and the skin can replace only the top one.** Screens and their look
   are about 60% of the app's code, the rules layer is 33%, sample data for tests is 6%, and the
   database adds another 131,000 lines of SQL. The rules and database stay.
3. **The connection point is clean and already exists.** Screens read through 126 query files and
   write through 118 actions. No screen inserts, updates or deletes a table row directly. A new
   screen that calls the same queries and actions gets the permissions, the hidden money for floor
   roles and the protection against duplicate saves for free.
4. **So "connect" means rebuilding each skin screen inside the app**, using the skin as the design
   drawing. Copying the skin file in would give you good-looking screens with no real data.
5. **"Remove the old UI completely" means deleting about 233,000 lines (about 60% of the app's code)
   and about 2,900 screen tests.** That is safe only at the end, one screen at a time, after its
   replacement works. Delete first and the app has no screens.
6. **It collides with your own launch plan.** The plan freezes the main UI and navigation structure
   by 14 December and launches on 31 December. It lists cosmetic work as "not a launch blocker".
7. **My recommendation:** launch on the current screens. Bring the skin in after launch, screen by
   screen, starting with the public website and client portal in January. Close the back-end gaps in
   section 6 first. Section 9 gives the three options and the two questions I need you to answer.

---

## 2. What each side is

| | OS (the real app) | Skin (the design prototype) |
|---|---|---|
| What it is | A React and TypeScript app on a Supabase database | One compiled HTML file with its own fake data |
| Size | 390,897 lines of app code, plus 131,010 lines of database code in 275 migrations and 7 edge functions | 1,992,499 bytes: a 1.92 MB compiled script and 62 KB of styles |
| Source code | Yes, fully tested | None. The repository has no `package.json` and no `.tsx`, `.jsx` or `.ts` files. Changes are applied to the compiled file by 92 text-patch scripts |
| Data | Live database, or local mock data for development | Fake data held in memory; "Reset data" restores it |
| Rules (who may do what, money hidden, numbering, duplicate protection) | Enforced in the database and in the actions | Imitated on the page |
| Checks | 8,330 automatic tests and a 102-step booking-flow test | Browser check scripts kept as evidence; no automatic test suite |
| Screens | 113 page addresses (some are aliases of one screen) | 53 addresses in its own inventory (35 staff, 12 website, 6 portal), taken from build ux47 of 25 Nov; the current master is later |
| Look | 295 shared variables; 12,316 inline styles, 68% of which read those variables | 86 variables and 41 named classes, plus styles inside the compiled code |

Both apps ran in a browser today with no page errors on the five screens I opened (section 4).

---

## 3. Screen by screen: what matches

I compared the **page addresses**. A match means both sides have a screen at the same address.
It does not mean the two screens do the same things.

| | Count | Detail |
|---|---|---|
| Skin staff screens | 35 | 31 have a screen at the same address in the OS |
| Skin staff screens with no OS address | 4 | `#/clients/memberships/new`, `#/returns` and `#/payments` (old addresses kept as shortcuts), and `#/x/membership-plans` (internal) |
| OS screens with no skin address | 82 of 113 | Reports 23 · Inventory 12 · Finance 6 · Rentals 6 · Tools 6 · Clients 5 · Operations 4 · Intelligence 3 · and 17 single pages, including sign-in, password reset, approvals, notes, documents, the payment link, the rider link and unsubscribe |

How to read this:

- The skin does **show** most of those features. For example, it has Pack, Hand over, Return, Reset
  and Delivery as tabs inside Operations, where the OS has a full page per booking
  (`/rentals/:bookingNo/pack`, `/handover`, `/return`, `/reset`, `/evidence`). I did not compare
  them field by field.
- Two things the skin does not mention anywhere in its code: self-QC (a lone staff member checking
  their own work) and delivery proof (photo or signature at the door). I searched for several
  spellings of each. It does have a packing list.
- The skin has 12 public-website screens and 6 client-portal screens. In the OS the public booking
  site is `src/booking` and `src/marketing`, and the portal is a single "My bookings" window plus
  sign-in by email code.

---

## 4. Side by side (desktop 1440×900 and phone 390×844)

The OS ran with its local mock data, signed in as Owner. The skin ran from its master file
`index.html` (build r129-uxm-D26b). Both show fake data, so numbers and names differ because of
the data, not the design. What to look at is the layout.

**Today.** The OS has coloured summary cards and a pickup list with a Handover button on each row.
The skin is plainer: a banner for online requests, three small tiles and two lists. It shows no
pickups because there are none on its pretend date (14 November).

![Today](images/skin-vs-os/compare_today_desktop.jpg)

**Rentals.** The OS has summary cards, status tabs with counts, a Table, Cards and Timeline switch,
and saved views. The skin has one tab strip and one table.

![Rentals](images/skin-vs-os/compare_rentals_desktop.jpg)

**Operations.** The OS shows a table queue with one action button per row. The skin shows one card
per booking with a "Next: Finish packing" box. These are two different designs of the same job.

![Operations](images/skin-vs-os/compare_operations_desktop.jpg)

**Inventory.** The skin shows stock counts by stage (Available, Reserved, Packed, On rent,
Returned/inspection, Cleaning, Maintenance, Missing). The OS lists models and units.

![Inventory](images/skin-vs-os/compare_inventory_desktop.jpg)

**Finance.** The OS has a dashboard with tabs (Who owes, Invoices, Payments, Expenses, Documents,
Closing, Reports). The skin opens on the invoice list. Invoice labels differ too (the OS shows
`INV-91`, the skin shows `Invoice 2083 #12`).

![Finance](images/skin-vs-os/compare_finance_desktop.jpg)

**Phone (Today, Rentals, Operations).** Both have a bottom bar. The OS has a Scan button in the
middle.

![Phone](images/skin-vs-os/compare_phone.jpg)

The skin also has a "Prototype controls" bar at the top (role, screen width, loading, empty,
offline and error states, a fake clock, Reset data). That is a design tool. It would not be part of
the product.

---

## 5. How the two connect: what is already in place

```
 Screens (what staff see)
      │ read                         │ write
      ▼                              ▼
 126 query files                118 actions
      │                              │  each action checks permission, validates, adds a
      │                              │  duplicate-protection key, and returns a typed result
      ▼                              ▼
 Rules helpers: who may see money · who may do what · dates (AD and BS) · status words
      ▼
 Database (Supabase): row-level security, 275 migrations, 7 edge functions
```

A real example, **refunding a payment** (`src/actions/payments/refundPayment.ts`):

- The refund window in the screen (`RefundPaymentModal.tsx`) calls the function `refundPayment()`.
- That action requires the `payment.reverse` permission (Owner, Admin, Manager), demands a reason of
  at least 10 characters, takes the next number from the database (`next_document_number`) and saves
  with a duplicate-protection key.
- It never edits the original payment. It records a separate reversal.

A new refund window in the skin's design only has to call the same function. All of those rules come
with it.

What I measured in the screens:

| Check | Result |
|---|---|
| Screens that insert, update or delete a table row directly | **0** |
| Direct table reads still inside screens | 43 reads on 27 tables and views (most often `products_v` 6, `users` 4, `bookings` 4, `collateral_documents_v` 3) |
| Direct calls to a database function | 13: 8 in the deposit set-up screen (`bulk_update_products`), 1 in the delivery-fee grid, 4 in the public booking site's own data files |
| Direct use of file storage | 10 places (photos and documents) |
| Mock mode | `VITE_DATA_SOURCE=mock` runs the whole app on local data with no live database |

The 43 direct reads and 13 function calls are the loose ends. In a rebuild they move into query files
and actions.

---

## 6. What the back end still lacks, and open back-end problems

You said you want the back end finished first. This is the list that matters for the skin.

### 6a. Things the skin shows that the back end cannot supply yet

| # | What the skin shows | Back end today | Basis |
|---|---|---|---|
| 1 | Stock counts by stage in Inventory | The OS decides "available" for a rental window and excludes only Maintenance, Missing and Retired (`src/lib/availability.ts:127`, ruling of 24 Oct). I found no query that counts units by stage. The word "Available" also means different things (skin decision D41) | I checked the code |
| 2 | Lost-unit flow on returns: a booking stays "On rent" while a unit is lost; "Mark found"; a charge case for a lost unit | No lost state on a booking line. A "not returned" decision list exists (`not_returned_decision`, with Write off and Insurance claim, which your 2 Dec decision removes for lost units). It needs a database change, an action and role changes (Coordinator may mark found, Admin may charge: decided 2 Dec, not built) | The skin's audit (gaps G1 to G11); I confirmed the enum exists and no lost line state exists |
| 3 | Today "Mine / All" and Branch; filters remembered per person | Not stored anywhere. Needs a place to save them, with access rules | Skin decisions D65 and D66, unanswered |
| 4 | Six client-portal screens: dashboard, rentals, quotes, requests, saved kits, account | Portal today: sign-in by email code, profile, ID upload and `fetchMyBookings`. No reads for quotes, requests or saved kits. Rule N-7: no portal write path before test D-5 passes | I checked the code and `docs/PERMISSIONS.md` |
| 5 | Invoice and document labels (`Invoice 2083 #12`) and whole-rupee amounts | The database issues numbers (`next_document_number`) and stores money in paisa. The skin must follow the database's format, or the numbering setting must change | I compared the pictures and the action code |

### 6b. Problems already found in the OS back end

The skin repository audited the OS on 2 and 3 December (`sync/OS_HANDOFF_2026-12-02.md`) and found
these. The OS code has not changed since (`main` is still `9cc6cb9`). Fixes are written up as
handoffs, some held until live checks. I re-checked three claims against the current code:

| Finding | What I found today |
|---|---|
| Restocking consumables is open to any staff role (G15-01) | **Confirmed.** `restock_consumable` only checks "is staff" (`0239_…sql`). Your 3 Dec decision: Owner, Admin, Manager only |
| Temporary and partner stock allows every operation, including delete, with no branch check (G15-02, G15-03) | **Consistent with the code.** The policy `temporary_stock_modify` is `for all` for five roles with no branch condition (`0253_…sql`). Not tested on a live database |
| Migration `0272` (partner stock read view) is written but not applied | **Confirmed** in `docs/plans/MIGRATION_LEDGER.md`. Only you apply it, after verifying (rule N-5) |
| Deposit settlement: 8 findings, 5 high (G9) · Accounts can receive and return collateral, and a view grant lets signed-in users delete collateral rows (G12, 3 high) · payment recording details (G14) | **Not re-checked.** Reported by the skin's audit, reproduced there on a local database |

Most of this is engineering work for the build agents, with the product decisions already made. The
exceptions are the skin decisions D65 and D66 that are still unanswered.

---

## 7. How to connect: the recommended method

**Rebuild the skin's screens inside the app, one at a time. Keep the skin as the design drawing.**

1. **Pick one skin build and record its fingerprint.** Master is r129-uxm-D26b,
   SHA-256 `8b621b37…`. Do not change it during the work.
2. **Colours and type first.** Map the skin's 86 variables onto the OS's 295. 68% of the OS's inline
   styles already read those variables, so colours and fonts follow quickly. The layout does not:
   34% of the inline styles also fix pixel sizes.
3. **The frame next** (sidebar, header, page container). One place: `src/components/shell`. This is
   where your pending skin decisions D58 to D66 land (see section 9).
4. **Then each screen, with the same recipe:**
   1. Name the OS address and the skin screen.
   2. List the queries and actions it needs. Most already exist.
   3. Build it in the app with the new look, calling those queries and actions.
   4. Run the type check, the tests, the booking-flow test, the contrast check and the wording check.
   5. Compare a screenshot with the skin.
   6. Point the route to the new screen. **Keep the old screen and its tests in the code** until the side-by-side run is clean; card T11-12 removes them then (R-7.11).
5. **Rebuild, don't restyle, what the skin only imitates.** These work in the app today, in the
   screen folders: camera photos (9 files), drawn signatures (5), printing (9), scanning (2),
   the share sheet (2) and live updates (2). The offline queue is mostly in the rules layer (16
   files) and stays.
6. **Leave out of the product:** the Prototype controls bar, the fake clock, Reset data, Audit and
   Diagnostics.

What "add the skin repository to the app" would and would not do: copying the repository into the
app, or linking it as a git submodule, only stores its files next to the code. It does not change
what staff see. I recommend keeping it as the separate design repository it is, and tying each
build to its fingerprint, as its own rules already say.

The skin's own rules already set the working method: it never decides product rules, it needs your
approved review before each build, and it hands changes to the OS as written task cards in `sync/`.
That method fits the steps above.

---

## 8. What "remove the old UI completely" would delete, and what must be saved first

### Would be deleted

| Part | Where | Size |
|---|---|---|
| Staff screens | `src/modules` | 318 files, 178,474 lines |
| Shared screen parts | `src/components` | 163 files, 40,931 lines |
| Public booking site | `src/booking`, `booking.html` | 22 files, 6,536 lines |
| Public marketing site | `src/marketing`, `marketing.html` | 6 files, 2,182 lines |
| Look | `src/styles` (5 files) and `packages/design-tokens`. The other 40 style sheets sit inside the screen folders and are already counted above | 3,386 lines |
| Frame and error page | `App.tsx`, `main.tsx`, `src/pages` | 1,664 lines |
| **Total (code)** | | **233,173 lines, about 60% of the app's 390,897** |
| Screen tests | 348 test files in those folders (about 2,729 cases) and 17 end-to-end screen tests (about 156) | **about 2,900 of the 8,330 tests** |
| Screen checks | contrast check (97 pairs), page-shell check, wording check | would need to be pointed at the new screens |

Test counts come from searching for test blocks, so they are close, not exact.

### Must be saved or moved first (these live in the screen folders but are not just looks)

| What | Size |
|---|---|
| Logic files in `src/modules`, such as the New Rental form's draft, pricing and submit logic and the item catalogue | 29 files, 6,969 lines |
| Logic files in `src/components` | 17 files, 1,542 lines |
| The public site's data files (catalogue, sign-in, payment link) | 9 files, 1,551 lines |
| The 43 direct reads and 13 direct function calls from section 5 | move into queries and actions |
| Camera, signature, print, scanner and share features | rebuild |
| Nepali text: 801 entries in 16 files and a 265-term glossary (the four screen waves were approved by you on 19 November) | keyed by name, so a new screen reuses them where the wording is the same; new wording needs your approval again |
| Page addresses already out in the world | `/rider/:token`, `/pay/link/:token`, `/unsubscribe` must keep working |

Not UI, and kept: the mock and sample data in `src/data` (25,713 lines) that the tests and mock mode
use.

---

## 9. What stands in the way, and your options

### What stands in the way

- **Your launch plan** (`docs/plans/DECEMBER_31_LAUNCH_PLAN.md`): scope freeze since 24 November;
  major UI and navigation frozen by 14 December; "aesthetic enhancements are not launch blockers"
  (rule 6); a new item enters December only if it prevents a real launch failure and you approve it.
- **Evidence gathered on the current screens:** the staff and device acceptance run, your Nepali
  review on iPad and phone (19 and 20 November), and the Booqable dual-entry run that starts in
  December. A full swap would void or repeat all of it.
- **Operations.** Your 25 November answer in the skin repository was "Keep Operations unchanged".
  That was about the skin's own Operations screen. The skin's Operations (cards) and the OS's
  Operations (table queue) are different designs, so you must say which survives.
- **The skin has no source code.** After a swap, every later change means either keeping on patching
  a compiled file or rebuilding it in React. The plan above removes this problem screen by screen.
- **Your pending skin decisions D58 to D66** in the skin repository (sidebar groups, "New rental"
  as a button, where the Filters button sits, screen-size breakpoints, saved filters).

### Your options

| | Option | Risk | Effect on the launch |
|---|---|---|---|
| **A (recommended)** | Launch on the current screens. After launch, bring the skin in screen by screen. The public website and portal first in January, as already planned (ruling R-24.6). Delete each old screen when its replacement passes | Low | None |
| **B** | Look only: map the skin's colours and type onto the app now, on a branch you review. No screens removed. The layout stays the OS's | Low to medium. Every screen looks different while staff are being trained | Needs your OK, because it changes what staff see before launch |
| **C** | Replace everything before 31 December | Very high | Launch date moves; acceptance runs and the Nepali walkthrough are repeated |

**I have recorded this as open decision O-34** in `docs/OPEN_DECISIONS.md` and `PLAN.md` §4.2.
Until you answer, the default is: the current screens stay, and nothing is deleted.

**Two questions for you:**

1. **When?** Option A, B or C?
2. **Operations:** keep the app's table queue, or use the skin's cards?

---

## 10. How I checked, and what I did not

Checked by running or reading:

- Measured both repositories (file and line counts by folder; the skin's compiled script and styles).
- Matched the skin's 35 staff addresses against the 113 addresses in `src/App.tsx`.
- Searched the screens for direct database calls and device features.
- Ran both apps in a browser (OS in mock mode, skin from its master file), took five desktop and
  three phone screenshots of each, with no page errors.
- Read the skin's own audits and re-checked three of their claims against the current OS code.
- Used the project's own checks run on 6 December: type check clean, 8,330 of 8,330 tests, 275 of 275
  database steps, 102 of 102 booking-flow steps.

Not checked:

- Screens field by field. Only the page addresses and five screens by picture.
- The skin's current master routes. Its own inventory is from build ux47 (25 November).
- Most of the skin's audit findings (deposit settlement, collateral, payment recording).
- Anything on a live or staging database.
- How long a rebuild would take. I have no measured estimate. For scale, the screens being replaced
  are larger than all the rules code in the app combined.

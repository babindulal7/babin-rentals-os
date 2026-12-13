# `src/data/` — the older view-model and seed layer

This folder is the app's first data layer: TypeScript types, display helpers ("view-models") and,
in many files, hand-typed seed rows from the early build. Most live data now comes from the
database through [`src/lib/queries/`](../lib/queries/) and writes go through
[`src/actions/`](../actions/). `src/data/` was not removed, so a lot of the app still imports
types and helpers from it.

Read it as "shared shapes and presentation helpers, some of them backed by old seed data", not
as "where data comes from".

Counts at the time of writing (`git ls-files src/data`, which does not include this README): 67
tracked files = 62 source files, `nav.test.ts` beside `nav.ts`, and 4 tests in `__tests__/`.

## What is in it

| Group | Files | What they are |
|---|---:|---|
| `*Intel.ts` | 15 | Builders for the hover "Intel" cards (`clientIntel`, `bookingIntel`, `rackIntel`, ...). Imported by `src/lib/queries/*` and a few components. Field gating itself lives in `src/lib/fieldGating.ts`. |
| `*Reports.ts` | 6 | Display helpers for report screens (`clientReports`, `expenseReports`, `productReports`, `promotionsReports`, `staffReports`, `liquidityReports`). |
| Everything else | 41 | Per-area types and helpers (`clients`, `rentals`, `inventory`, `bundles`, `cases`, `today`, `numbering`, `settings`, ...), plus `nav.ts`. |

Two files you should know about:

- **`nav.ts`** is the sidebar and navigation map (`NAV_GROUPS`). It is live and imported widely
  (App, the shell components, `lib/queries`). [`RULINGS-2026-11-10.md`](../../RULINGS-2026-11-10.md)
  R-10.1 records that the 11-item sidebar was kept. Treat it as current, not legacy.
- **`rentals.ts`** is a good example of the layer's state. Its own header says its `ROWS` seed is
  *not* what the Rentals list draws, and that `RentalRow` (invented columns) and `RentalListRow`
  (real `bookings` columns) are different shapes that must not be merged. Read a file's header
  before trusting its data.

## How it relates to `src/lib/queries/`

`src/lib/queries/` reads the database. `src/data/` supplies the shapes and display helpers that
sit around those reads. Imports run both ways:

- 35 non-test files in `src/lib/queries/` import from `src/data/` (for example `bookings.ts` uses
  `data/bookingIntel`, `crew.ts` uses `data/crewIntel`).
- 7 non-test files in `src/data/` import from `src/lib/queries/` (for example `today.ts`).
- 12 non-test files in `src/modules/` import `../data/...` directly (single-line `from` imports).
- `data/maintenanceIntel.ts`, `data/newRentalEquipmentIntel.ts` and `data/supplierIntel.ts` import a
  type back from `src/modules/` (`inventory/Maintenance`, `rentals/booking/itemCatalogue`,
  `operations/SubRental`).

So the dependency runs both ways, which is worth knowing before you move or delete anything here.

## Orphan candidates — owner decision, not deleted

These files have no importer anywhere in the repo. Check method: `git grep` for
`from '…/<name>'`, `import '…'`, `import('…')`, `vi.mock('…')` and `require('…')` across the whole
repository (not just `src/`), excluding the file itself. The only hits for these names are in
comments, Markdown and unrelated strings (for example the route `/rentals/:bookingNo/handover`),
such as a header saying "see `data/auditLog.ts`".

Nothing here has been deleted or changed. Nothing is deleted in this product without a named
terminal action ([Law 3](../../docs/PRODUCT_RULES.md)), so whether to archive any of these is the
owner's call.

| File | Lines | Header says it is |
|---|---:|---|
| `auditLog.ts` | 199 | Audit log seed. The live audit screen reads from the database (`src/lib/queries/audit.ts`); `modules/admin/AuditLog.tsx` says the literals this file held are gone. |
| `broadcast.ts` | 142 | "Broadcast Center seed data" transcribed from a render |
| `businessHours.ts` | 829 | No header line. Builds business-hours figures from `settings`, `calendar` and `warehouse` in this folder; `data/calendar.ts` mentions it only in a comment. |
| `caseIntel.ts` | 284 | Case Intel card. Live code cites its line numbers in comments (`data/inventory.ts`, `modules/inventory/Inventory.tsx`, `modules/inventory/StockCheck.tsx`) but does not import it. |
| `communicationSettings.ts` | 634 | "Communication Settings seed", from the Communication Settings spec |
| `equipmentIntel.ts` | 185 | Equipment Intel card. `data/inventory.ts` has a comment about a "private copy" in this file. |
| `handover.ts` | 342 | "Handover Workspace seed data". The live screen is `modules/rentals/HandoverWorkspace.tsx`. |
| `inbox.ts` | 354 | Communication Center unified-inbox engine |
| `sms.ts` | 181 | "SMS Center seed data" transcribed from a render |
| `triggers.ts` | 138 | "Event Triggers seed data" transcribed from a render |

One more is nearly orphaned:

| File | Lines | Note |
|---|---:|---|
| `liquidityReports.ts` | 251 | Imported only by a test, `modules/reports/__tests__/payables.test.ts`. No production importer. |

Limits of this check, so you do not over-trust it:

- A string-built or computed import path would not show up in `git grep`.
- A file imported only by another orphan on this list would look "used"; none of the 10 above
  imports another, but I did not trace every other file's importers to the root.
- "No importer" is not "safe to delete". Several of these are read by people as a record of what
  a spec said (headers cite spec and ruling text). Ask before moving any of them.

To re-run the check for one file:

```bash
git grep -nE "from '[^']*/auditLog'" -- .
```

## Working in here

- Do not put business rules here. Rules live in the engines under `src/lib/`; pages and actions
  call them. This layer formats and shapes.
- Prefer not to extend a seed. Current screens read real rows through `src/lib/queries/`.
- Money uses the `Paisa` type from `src/lib/money`. Warehouse sees no money (Law 6); a few files
  here, such as `handover.ts`, say so in their headers.
- Status of the live database and what is verified: see
  [`PROGRESS.md`](../../PROGRESS.md) and [`docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md).

# `src/lib/intel/` — Smart Intel Cards support code (and a few strays)

The name is confusing because this repo has several things called "intelligence" or "intel".
This page says what lives here and how it differs from the others.

Layer overview: [`../../README.md`](../../README.md). Index of `lib/`: [`../README.md`](../README.md).

## What is in this folder

The file headers cite "Smart Intel Cards v1" and its spec sections. The headers cite spec section numbers (for example §33 and §34); the spec itself is not in this
repository's `docs/` folder.

| Group | Files | Used by |
|---|---|---|
| **Session store and contract** (the core of Smart Intel Cards) | `store.ts` — one global, module-level session store ("one card open at a time", the store header says adjacent cards switch with no delay once one has opened, but `timing.ts` now sets the adjacent delay to 300 ms, same as a first open, and `IntelCard.tsx` uses it, so trust the code over that header; not a React context so any trigger can join). `context.ts` — the controlled set of contexts (`dashboard`, `inventory`, `rental-detail`, `packing`, ...) and entity types (`equipment`, `client`, `rental`, `document`, `invoice`, `payment`). `timing.ts` — the shared delay constants (open 300 ms, close grace 300 ms, long-press 500 ms). `safeTriangle.ts` — pure geometry that keeps a card open while the pointer travels towards it | `components/ui/IntelCard.tsx` (store, timing, safeTriangle); `components/smart-hover/` (store); `components/intel/*`, `actions/intel/writeIntel.ts`, `data/linkedIntel.ts` and `lib/queries/intelExtras.ts` (context) |
| **Local statistics** | `selectors.ts` — pure functions over rental history (time utilisation, dollar utilisation, break-even, idle days, maintenance cost ratio, "often rented with", ...). Header: no network, no ML, nothing may be labelled "AI" | Imported only by its test (`__tests__/intel.test.ts`) at this commit |
| **Kit safety rules** | `kitSafetyRules.ts` — deterministic kit-compatibility, model-boundary, monsoon-mode and double-billing checks; its header says it was synced from the `rentals-intelligence` skill | Imported only by its test (`__tests__/kitSafetyRules.test.ts`) at this commit |
| **Report helpers (not cards)** | `revenueTrend.ts` — issued-invoice revenue by month (not cash collected). `reportPresentation.ts` — axis formatting (Rs, L, Cr, k) for report charts | `modules/reports/RevenueReport.tsx`, `components/ui/charts/InteractiveRevenueTrend.tsx`, `components/ui/reports/ReportChart.tsx`, `lib/queries/reportRevenueTrend.ts` |
| **Unused copies** | `movementIntel.ts`, `paymentIntel.ts` — see below | Nothing imports them |

So: the folder is *mostly* the Smart Intel Cards session store, but the revenue and report files
sit here for historical placement, not because they are cards.

## Duplicates and strays to be aware of

### `movementIntel.ts` and `paymentIntel.ts` — the imported ones are in `src/data/`

There are two copies of each:

| Copy | Imported by |
|---|---|
| `src/data/movementIntel.ts` | `src/modules/today/DashboardMovementPanel.tsx` |
| `src/data/paymentIntel.ts` | `src/modules/finance/Payments.tsx` |
| `src/lib/intel/movementIntel.ts` | nothing |
| `src/lib/intel/paymentIntel.ts` | nothing |

Checked with `git grep` for any import of either path. The two `paymentIntel.ts` files differ
only in import paths. The two `movementIntel.ts` files also differ in import paths and in two
lines in `movementDetail` (the `lib/intel` copy adds `tone: 'booking-date'` to the Pickup and
Return fields; the `src/data` copy does not). **Edit the `src/data/` versions** — those are the
ones the screens run. Removing or merging the unused `lib/intel/` copies is a separate decision
(project rule: nothing is deleted without a named terminal action), so they are left in place.

### Two `revenueTrend` test files

Both test `aggregateIssuedRevenue` from `revenueTrend.ts`:

| Test file | Size | Notes |
|---|---|---|
| `src/lib/intel/revenueTrend.test.ts` (beside the source) | 5 tests, 50 lines | Older style, compact |
| `src/lib/intel/__tests__/revenueTrend.test.ts` | 10 tests, 98 lines | Also tests `coverageNotes` and month-to-date wording |

They overlap (drafts and voids excluded, duplicates refused, out-of-window dates refused). The
project convention is `__tests__/` ([`../../README.md`](../../README.md)), so put new revenue
tests in `__tests__/revenueTrend.test.ts`. Merging the two is left as a follow-up, because
removing a test file loses coverage unless each case is first confirmed to exist in the other.

Also note three similarly named files: this folder's `revenueTrend.ts` (the engine),
`lib/queries/reportRevenueTrend.ts` (the one paginated reader), and `lib/queries/revenueTrend.ts`
(a short compatibility re-export of the reader).

## The other "intelligence" folders — not related to each other

| Where | What it is | Read by |
|---|---|---|
| `lib/intel/` (this folder) | Smart Intel Cards session store + a few report helpers | Hover/intel card components, reports |
| `lib/intelligence/` | **Training Center**: offline "golden case" evaluation, catalog quality scanner, data-feeding pipeline. Synthetic and pilot cases, graded without a network | `modules/intelligence/TrainingCenter.tsx` |
| `lib/rentalIntelligence/` | **Rental advisor engines**: kit recommender, safety validator, quote explainer, checklist generator, monsoon engine, morning report, idle-stock engine, ... Pure and role-safe | `modules/rentals/BookingDetail.tsx`, `modules/rentals/intelligence/RentalIntelligenceDrawer.tsx` |
| `lib/shadow/` | **Shadow evaluation**: read-only advisory candidates and their evaluators, plus `nepalTime.ts` (06:00–06:00 operating day) | `modules/intelligence/ShadowIntelligenceReview.tsx` |
| `lib/smartHover.ts`, `lib/smartHoverLoaders.ts` | Logic and preview loaders behind the hover cards | `components/smart-hover/`, `components/intel/IntelTabbedDetail.tsx`, `data/linkedIntel.ts` |
| `lib/smartEquipment.ts` | Equipment intelligence for the inventory screens | `data/addEquipment.ts`, `modules/inventory/components/SmartEquipmentPanel.tsx` |
| `src/data/*Intel.ts` (15 files) | Builders that turn a row into the glance/detail groups an intel card shows (`clientIntel.ts`, `equipmentIntel.ts`, `movementIntel.ts`, `paymentIntel.ts`, ...) | Screens in `modules/` |
| `components/ui/IntelCard.tsx`, `components/intel/`, `components/smart-hover/` | The card UI itself | Screens |
| `actions/intel/writeIntel.ts` | Actions that add intel notes (client, equipment) and configure intel fields | Intel cards that accept notes |
| `modules/intelligence/` | Two screens: Training Center and Shadow Intelligence Review | Routes in `App.tsx` |

Design-evidence documents for the intelligence work are under
[`../../../docs/intelligence/`](../../../docs/intelligence/). For what is switched on, in live
use or still being built, read [`../../../docs/CURRENT_STATE.md`](../../../docs/CURRENT_STATE.md) and
[`../../../PROGRESS.md`](../../../PROGRESS.md) — this page does not describe status.

Quick rule of thumb: a **card** that opens on hover → this folder, `components/intel`,
`components/smart-hover`, `data/*Intel.ts`. An **advisor** in the booking detail drawer →
`rentalIntelligence/`. An **evaluation/training screen** → `intelligence/` and `shadow/`.

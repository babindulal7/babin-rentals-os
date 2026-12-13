# `src/lib/queries/` — how the app reads data

One module per entity (bookings, clients, inventory, finance, ...), plus the small amount of
shared plumbing that turns a filter bar into a database query. This is step 2 of the read order
in [`../../README.md`](../../README.md): engines → **queries** → actions → modules.

Counted on this branch: 124 non-test `.ts` files, 89 files in `__tests__/`.

## The Single Query Rule

> "Single Query Rule. Every surface reads one booking query." — the project laws listed in
> [`../../../README.md`](../../../README.md), marked a hard acceptance gate there.

In plain words: **one place reads a given thing, and every screen uses it.** If Rentals,
Today and Operations each filter their own array or write their own `supabase.from(...)`, two
screens can show the same booking with different state or totals. One query removes that
possibility rather than the symptom.

How it is split for bookings:

| Query | File | Covers |
|---|---|---|
| The **list** query | `bookings.ts` (`listBookings`, and named filter sets) | The list that Rentals, Today and Operations all read |
| The **detail** query | [`../bookingQuery.ts`](../bookingQuery.ts) (one level up, in `lib/`) | One booking with its client, lines and unit state. Its header says it has not been run against a live database. At this commit only a test (`lib/__tests__/bookingQuery.test.ts`) imports it; `lib/__mocks__/engine.ts` mentions it in a comment |

Two things to know when reading the code comments:

- Code headers call this "Law 2". The current [`docs/PRODUCT_RULES.md`](../../../docs/PRODUCT_RULES.md)
  numbers Law 2 as "Store AD in UTC". Refer to the rule by name (Single Query Rule), not by
  number, and check `PRODUCT_RULES.md` before quoting a law number.
- The same idea is applied to other entities: `clients.ts`' header says the rule is "one query
  module per entity, consumed by every surface" and "a component may call these functions; it
  may not hand-roll its own `supabase.from(...)`".

The rule is not fully met today — a count of non-test files outside `queries/` that import
`lib/supabase` found 67 under `src/modules/` alone (see [`../../README.md`](../../README.md)).
When you touch such a screen, move the read here.

## Other rules these modules carry

- **Money-blind roles never get the figure.** Reads go through the database *views* that return
  money columns as `NULL` unless the caller may see money (for example `clients_v`, not
  `clients`; `booking_lines_v`). A hidden figure is absent, not blurred. See the header of
  `clients.ts`.
- **A list row carries no rental money.** Figures come from the detail screen, computed through
  the financial engine (`../money.ts`), so there is only one place that computes money
  (stated in the `bookings.ts` header).
- **Writes carry a `client_uuid`** so a retried submit cannot create a second row. New writes
  belong in `src/actions/`; a few modules here also export writers (see the counts below).

## Naming pattern, as practised

**Files** are `camelCase` and named for the entity or report: `bookings.ts`, `clients.ts`,
`inventory.ts`, `finance.ts`, `crew.ts`, `numbering.ts`. Report-style queries carry "Report" in the name
(13 files here do, e.g. `rentalReports.ts`, `staffReports.ts`, `expenseReports.ts`; a few such as
`problemReports.ts` are about problem reports rather than report screens). Hooks are `use*.ts`: `useList`, `useLoad`, `useFilters`, `useBundles`,
`useClients`, `useTimesheet`.

**Functions** start with a verb. Counted by the first word of every `export function` /
`export async function` in this folder (arrow-function exports and `const` exports are not
counted):

| Prefix | Count | Typical meaning | Example |
|---|---|---|---|
| `get` | 63 | One record or one summary; `null` when missing | `getClient(id)`, `getBundleRecord(...)` |
| `fetch` | 51 | A detail or sub-resource of a known id | `fetchFloorBooking(ref)`, `fetchInvoiceLines(invoiceId)` |
| `list` | 50 | A collection, usually filter-aware | `listBookings(opts)`, `listClients(opts)`, `listInvoices(opts)` |
| `use` | 16 | A React hook wrapping a query | `useList`, `useLoad` |
| `read` | 15 | Plain read helpers | |

The split between `get` and `fetch` is a habit, not an enforced rule — both appear for
"one record" depending on who wrote the module. Follow the nearest neighbour in the file you are
editing. Writers also exist here (counted: `set` 7, `create` 7, `save` 6, `record` 6, `update` 4,
`mark` 4); treat them as legacy placement and put new writes in `src/actions/`.

**List queries** take an options object (`BookingListOptions`-style) and return
`Promise<ListQueryResult<Row>>` — `{ rows, total? }` — which is exactly what `useList` consumes.
Some older ones return a bare array (`listClients`).

## Shared plumbing

| File | Role |
|---|---|
| `listQuery.ts` | `ListFilters` and `applyListFilters`: turns a filter-bar state into a server-side query (8 query modules import it: `audit`, `backup`, `bookings`, `finance`, `inventory`, `numbering`, `rentalViews`, `stockAudits`) |
| `filterParams.ts` | Filters <-> the URL query string, so refresh keeps filters and a filtered list is a link |
| `useFilters.ts` | Hook binding the filter state to the URL |
| `useList.ts` | The hook every converted list screen uses; reports a bare failure *reason*, and `PageBody` writes the sentence (21 non-test files under `modules/` use it) |
| `useLoad.ts` | One-shot read behind reports and settings panes, the same shape as `useList` (25 non-test files under `modules/` use it) |
| `facetCounts.ts` | The counts shown beside each filter option |
| `globalSearch.ts`, `entityLookup.ts` | Cross-entity search and ID lookup |

`today.ts` is thin: it re-exports from `src/data/today.ts` and adds operational-day helpers such as `operationalTodayAd`, so
queries and `data/` depend on each other in places.

## Writing a new query

1. Find the entity's module first; add to it rather than creating a sibling.
2. Import the client only as `import { supabase } from '../supabase'` — never create another.
3. Read through the view when a table has money or restricted columns.
4. List screens: accept `ListFilters`, run them through `applyListFilters`, return
   `ListQueryResult<Row>`.
5. Do not compute business figures here — call the engine in `../` (`money.ts`, `workflow.ts`,
   `availability.ts`, ...).
6. Test it in this folder's `__tests__/`. `__tests__/fakeSupabase.ts` is a table-keyed
   stand-in that records every call, so a test can assert the exact filter literal sent (3 test
   files use it); other tests mock `../supabase` directly.

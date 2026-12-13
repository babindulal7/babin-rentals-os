# `src/` — where things live

A map for someone opening the code for the first time. Facts here were checked against the
tree on the date of the branch (`chore/repo-organization-20261212`); if a folder moves, fix
this page in the same commit.

What the product *is* and which rules may never break live elsewhere — this page only says
where the code sits:

- Rules and laws: [`../docs/PRODUCT_RULES.md`](../docs/PRODUCT_RULES.md)
- Architecture overview: [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md)
- What is built and what is not (live DB, hosting, release state): [`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md) and [`../PROGRESS.md`](../PROGRESS.md)
- Roadmap: [`../PLAN.md`](../PLAN.md)

## Three apps, one `src/`

The repository builds three separate browser entry points. Each has its own HTML file at the
repo root and its own `main.tsx`.

| Entry | HTML file | Code | What it is |
|---|---|---|---|
| Staff app | `index.html` → `src/main.tsx` | `src/App.tsx` plus most folders below | The operations app used by staff |
| Online booking | `booking.html` → `src/booking/main.tsx` | `src/booking/` | Public client-facing booking site |
| Marketing site | `marketing.html` → `src/marketing/main.tsx` | `src/marketing/` | Public marketing pages |

`vite.config.ts` builds these as separate documents on purpose (so a first-time visitor to the
public site does not download the staff app). `npm run build:staff` and `npm run build:client`
build the staff app and the two public pages respectively; plain `npm run build` builds all
three.

`src/booking/` and `src/marketing/` still import shared engines from `src/lib/`.

## Layer map

| Folder | What lives here | Notes |
|---|---|---|
| [`lib/`](lib/README.md) | **Engines.** Pure business logic (money, dates, status, permissions, availability, pricing), plus the Supabase client, offline queue and sync. Also the `queries/` sub-folder. | Pages must not implement business logic; engines own it. Index: [`lib/README.md`](lib/README.md) |
| [`lib/queries/`](lib/queries/README.md) | **Reads.** One module per entity, plus the shared list/load hooks. | See [`lib/queries/README.md`](lib/queries/README.md) |
| [`actions/`](actions/) | **Writes.** One file per named action (`cancelRental`, `adjustStock`, ...). Each declares its permission, validation, the RPC or insert it performs, and the domain events it emits. | `core.ts` holds `createAction`, which refuses to run an action that is not marked `implemented`, and checks permission through `lib/rbac`. Folders are by area: `rentals`, `inventory`, `clients`, `delivery`, `deliveryZones`, `finance`, `notes`, `shifts`, `problemReports`, `cases`, `settings`, `sales`, `maintenance`, `documents`, `subrentals`, `payments`, `marketing`, `crew`, `intel` |
| [`modules/`](modules/) | **Screens.** One folder per area of the app (`rentals`, `inventory`, `clients`, `finance`, `reports`, `operations`, `settings`, `today`, `tools`, ...), mostly `.tsx` pages. | Biggest folders by `.ts`/`.tsx` file count: `rentals`, `inventory`, `reports`, `settings`, `operations`, `clients`. `Placeholder.tsx` sits at the top level |
| [`components/`](components/) | **Shared UI.** `ui/` (shared primitives: buttons, tables, pages, charts, cards), `shell/` (header, sidebar, bottom bar, command palette, error boundary, scanner button), `records/` (record editor forms), `intel/` and `smart-hover/` (hover/intel cards), `teamNotes/` | Components present data; they do not decide it |
| [`data/`](data/) | **Page-shaped data and presenters.** Navigation (`nav.ts`), row shapes and mappers for screens (`rentals.ts`, `inventory.ts`, `clients.ts`, `today.ts`), the `*Intel.ts` builders for intel cards, and seed data for a few settings screens (`numbering.ts`, `audit.ts`, `backup.ts` are transcribed from design renders; `reset.ts` is built from the Reset Workspace spec) | Several of these import from `lib/` and `lib/queries/` — it sits between engines and screens |
| [`events/`](events/) | In-app domain event bus (`eventBus.ts`, with a `BroadcastChannel` between tabs), the `useDomainEvent` hook, and `auditLogger.ts` | `main.tsx` starts `startAuditLogging()` only in dev builds. Actions emit events; some screens subscribe |
| [`booking/`](booking/) | The online-booking app: `App.tsx`, `components/`, `lib/` (catalogue, client auth APIs), `account/`, `pay/` | Separate entry point (see above) |
| [`marketing/`](marketing/) | The marketing site: `MarketingPage.tsx`, `PublicGearCatalogue.tsx`, its own CSS and design tokens | Separate entry point. Its stylesheet is kept apart from the staff app on purpose (see the comment in `vite.config.ts`) |
| [`i18n/`](i18n/) | English and Nepali strings. `en/` and `ne/` each hold the same 16 area files (`core.json`, `rentals.json`, `finance.json`, ...), plus `glossary.ne.json`, review/readiness JSON, and `catalogues.ts` | The loading machinery is `lib/i18n.ts`, not this folder |
| [`styles/`](styles/) | Global CSS: `theme.css`, `responsive.css`, `ui-v2.css`, `preset-black-light.css`, `reportChartTokens.css` | Most component CSS sits next to its component instead (45 `.css` files under `src/` in total) |
| [`types/`](types/) | `supabase.ts` (generated database row types — header says do not edit by hand), `database.ts` (hand-written domain types such as `SystemRole`), `today.ts` | |
| [`hooks/`](hooks/) | One file: `use-mobile.ts` | Nothing under `src/` imports it at the moment, so check before relying on it. The repo's real viewport/device logic is `lib/device.ts` and `lib/breakpoints.ts` |
| [`pages/`](pages/) | One file: `NotFound.tsx` (lazy-loaded by `App.tsx`) | Real screens are in `modules/`, not here |
| [`archive/`](archive/) | Screens and actions ruled out of the app but kept (nothing is deleted). 5 code and test files (plus a README): `actions/inspections/` and `tools/BundleQuickBuilder.tsx` | **Excluded** from `tsc` (`tsconfig.json`) and from vitest (`vitest.config.ts`), so they are neither compiled nor tested. Do not build on them |
| [`__tests__/`](__tests__/) | Cross-cutting tests that do not belong to one folder: `e2e/` (16 files, run under vitest, not Playwright) and `supabase-role-matrix.test.ts` | |

Top-level files: `App.tsx` (routes and shell, lazy-loaded screens), `main.tsx` (staff-app boot),
`vite-env.d.ts`.

## Read order: engines → queries → actions → modules

When you want to understand a feature, read the layers in this order. Each layer builds on
the one before it.

1. **Engines** — `lib/*.ts`. Start with the file named for the thing (`money.ts`, `workflow.ts`,
   `availability.ts`, `rbac.ts`). These hold the rules. They are mostly pure functions with no UI.
2. **Queries** — `lib/queries/*.ts`. How the data for that thing is read. See
   [`lib/queries/README.md`](lib/queries/README.md).
3. **Actions** — `actions/<area>/*.ts`. How the thing is changed: who may do it, what is checked,
   which database function runs, which events fire.
4. **Modules** — `modules/<area>/*.tsx`. How it is shown. A screen should call the layers above;
   it should not re-implement them.

**The layering is a direction to follow, not a perfect description of today's code.** A quick
count of non-test files: 67 files under `modules/` and 24 top-level files in `lib/` import from
`lib/supabase` (one of those 24 is a dynamic `import()`), and 80 files under `actions/` call `supabase.from`/`.rpc` (expected —
writes live there). If you find a screen that queries Supabase itself, that is the pattern to
move toward `lib/queries/`, not a pattern to copy.

## Import convention

- **Use relative imports** (`../../lib/money`). 1,591 of the 1,766 `.ts`/`.tsx` files under `src/`
  contain a relative import.
- An `@/` alias (`@/lib/...` → `src/lib/...`) *is* configured — in `tsconfig.json`, `vite.config.ts`
  and `vitest.config.ts` — but only 14 files use it, mostly under `src/booking/` (plus two in
  `src/actions/rentals/`, one in `src/lib/queries/` and one test in `src/modules/rentals/__tests__/`).
  Match the style of the folder you are editing; do not mix both in one file.
- Anything that needs the database goes through `lib/supabase.ts` (which switches to the mock
  client in `dev:mock` mode). Nothing else should create its own client.

## Test convention

- Tests are **colocated in a `__tests__/` folder next to the code they cover** —
  `src/lib/__tests__/money.test.ts` tests `src/lib/money.ts`. Files are `*.test.ts` / `*.test.tsx`
  and import `describe`, `it`, `expect` explicitly from `vitest` (no ambient globals).
- Counted on this branch: 763 test files under `src/`; 754 sit inside a `__tests__/` folder and
  9 sit beside their source file (for example `src/data/nav.test.ts`,
  `src/components/ui/FilterBar.test.tsx`). Prefer the `__tests__/` form for new tests.
- `npm run test` runs `scripts/run-tests.mjs`; `npm run test:watch` is plain vitest. Typecheck
  is `npm run typecheck`, lint is `npm run lint`.
- Mock helpers for the data layer live in `lib/__mocks__/` (the mock Supabase client used by
  `dev:mock`) and `lib/queries/__tests__/fakeSupabase.ts` (a table-keyed stand-in for query tests).

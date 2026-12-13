# `src/modules/` — the feature folders

Each folder here is one area of the app: its screens, its modals, its own styles and its own
tests. If you are looking for "the page for X", start here.

The counts below are tracked files (`git ls-files`, which does not include this README) at the time
of writing: 566 files across 19 module folders, plus one loose file (`Placeholder.tsx`). They will drift; re-count with
`git ls-files src/modules/<name> | wc -l`.

## What does *not* live here

Pages show things and collect input. They do not decide business rules.

| Looking for | Go to |
|---|---|
| Writes (create, cancel, pay, hand over...) | [`src/actions/`](../actions/) — `createAction` in `src/actions/core.ts` checks permission, validates, runs the write, then emits events |
| Reads and data access | [`src/lib/queries/`](../lib/queries/) |
| Rules, calculators, engines | [`src/lib/`](../lib/) |
| Shared UI pieces (buttons, page chrome, shell) | [`src/components/`](../components/) |
| Routes and the lazy-loaded page list | [`src/App.tsx`](../App.tsx) |
| The laws behind all of this | [`docs/PRODUCT_RULES.md`](../../docs/PRODUCT_RULES.md) |

## The modules

| Folder | Files | Of which tests | Sub-folders | Entry screens (examples) |
|---|---:|---:|---|---|
| `admin` | 11 | 4 | `__tests__` | `ActivityLog`, `AuditLog`, `BackupRestore`, `NumberingSequences` |
| `approvals` | 2 | 1 | `__tests__` | `ApprovalsInbox` |
| `auth` | 12 | 4 | `__tests__` | `Login`, `ForgotPassword`, `ResetPassword`, `ScreenLock` |
| `calendar` | 9 | 7 | `__tests__` | `Calendar` |
| `clients` | 40 | 18 | `modals`, `__tests__` | `Clients`, `ClientDetail`, `ImportCenter`, `Membership` |
| `communication` | 4 | 2 | `__tests__` | `OfferCampaigns`, `UnsubscribePage` |
| `crew` | 7 | 3 | `__tests__` | `CrewBooking`, `BookCrewFlow` |
| `documents` | 4 | 1 | `__tests__` | `Documents`, `CreateDocumentModal` |
| `finance` | 30 | 18 | `modals`, `__tests__` | `Finance`, `Payments`, `Expenses`, `DailyClosing` |
| `intelligence` | 4 | 2 | `__tests__` | `TrainingCenter`, `ShadowIntelligenceReview` |
| `inventory` | 68 | 23 | `components`, `modals`, `sections`, `__tests__` | `Inventory`, `AssetDetail`, `Bundles`, `Maintenance`, `PurchaseRequests` |
| `notes` | 8 | 3 | `__tests__` | `InternalNotesPage`, `InternalNotesDrawer` |
| `operations` | 49 | 20 | `components`, `modals`, `__tests__` | `OperationsQueues`, `DeliveryWorkspace`, `CasesWorkspace`, `SubRental` |
| `rentals` | 189 | 87 | `actions`, `booking`, `header`, `intelligence`, `modals`, `__tests__` | `RentalsList`, `BookingDetail`, `NewRental`, and the four floor workspaces (Packing, Handover, Return, Reset) plus Evidence |
| `reports` | 52 | 22 | `__tests__` | `ReportCatalog`, `Pulse`, `RevenueReport`, mostly one file per report |
| `sales` | 2 | 1 | `__tests__` | `CounterSaleModal` |
| `settings` | 48 | 21 | `sections`, `__tests__` | `Settings`, `Tools`, `LanguagePreference` |
| `today` | 18 | 9 | `__tests__` | `Today`, `AlertsPanel`, `RoleTaskCockpit` |
| `tools` | 8 | 2 | `__tests__` | `ToolsLanding`, `PricingCalculator`, `LateFeeCalculator` |

"Of which tests" counts `*.test.ts` and `*.test.tsx` files. The rest of each folder is source
(`.ts`/`.tsx`) plus `.css` (26 stylesheets across 13 modules).

`rentals` is the biggest by a wide margin (189 of 566 files); its `booking/` sub-folder alone
holds 90 files and is the New Booking client-selection and line-item stack.

`Placeholder.tsx` (loose, directly in `src/modules/`) is the stand-in `App.tsx` lazy-loads for a
nav destination whose screen is not built yet. It says "not built yet" plainly rather than
faking an empty dashboard.

## Layout convention inside a module

There is no generator or lint rule for this; it is the pattern the folders already follow.

```
src/modules/<name>/
  <Screen>.tsx          one file per screen, PascalCase; the route-level page
  <Something>Modal.tsx  small dialogs often sit next to the screen...
  modals/               ...or move here once a module has several
  components/           pieces shared by several screens in this module
  sections/             tab or card panes of one big screen (inventory, settings)
  actions/              header actions and dialogs (rentals only)
  <name>.css            styles for the module, imported by its screens
  __tests__/            unit and component tests (vitest)
```

- **Not every module has every folder.** Small modules are just a few `.tsx` files and a
  `__tests__/`.
- **Screens are default or named exports, imported by path.** `App.tsx` lazy-loads the screens it
  routes to (for example `./modules/rentals/BookingDetail`). There is no `index.ts` at module level.
- **Styles are per module**, imported with a relative path such as `import './clients.css'`.
  `admin` borrows `settings/settings.css`, and three inventory import centers reuse
  `clients/import-center.css`.
- **Tests sit in `__tests__/` beside the code.** One exception: `rentals/bookingPaymentGate.test.ts`
  sits next to `bookingPaymentGate.ts`.

## Barrels (`index.ts`)

Only four exist, all inside a module, none at module level:

| Barrel | Used by |
|---|---|
| `rentals/booking/index.ts` | `rentals/NewRental.tsx` and a test import `../booking` / `./booking` |
| `settings/sections/index.ts` | `settings/Settings.tsx` imports `./sections` |
| `rentals/actions/index.ts` | no importer found in `src/`; `BookingDetail` and `NewRental` import the files directly |
| `rentals/intelligence/index.ts` | no importer found in `src/`; `BookingDetail` imports the file directly |

Do not assume a barrel is the front door; check how the neighbouring screens import.

## Cross-module imports

Modules import each other by relative file path (`../operations/FloorAside`), and nothing in
`eslint.config.js` or `tsconfig.json` forbids it. They do happen, and they are concentrated:

- **`rentals` imports `operations` heavily.** The four floor workspaces (`PackingWorkspace`,
  `HandoverWorkspace`, `ReturnWorkspace`, `ResetWorkspace`) all pull the shared floor pieces from
  `operations/` (`FloorAside`, `StickyFloorBar`, `floorPanelContext`, `nextRequirement`,
  `operationWorkspaceActions`, `useOperationEvidence`, `OperationEvidenceStatus`). In the other
  direction, `operations` borrows a few modals and the "more actions" menu from `rentals`.
- **`rentals` also reaches** `finance/modals` (record payment, create invoice), `documents`,
  `clients/modals`, and `sales/CounterSaleModal`.
- **One-off links**, for example: `clients` -> `documents` and `tools`; `inventory` -> `operations`,
  `rentals/modals`, `tools`; `finance` <-> `documents`; `finance` -> `reports`; `crew` ->
  `rentals/modals`; `today` -> `operations`, `sales`; `settings/sections` -> `inventory`, `clients`.

Modules are also imported from outside `src/modules/`: `src/App.tsx` (routes), and a few shell and
shared pieces (`components/shell/Header.tsx` lazy-loads `auth/HandoverSheet` and
`notes/InternalNotesDrawer`; `components/shell/ScannerFab.tsx` uses `inventory/ItemCardSheet`;
`components/ui/creation/CreationContextProvider.tsx` lazy-loads `sales/CounterSaleModal`). And the
legacy `src/data/` layer imports three types back from modules (see [`../data/README.md`](../data/README.md)).

When adding code, prefer moving shared pieces down into `src/components/` or `src/lib/` over adding
a new module-to-module import, and keep the engines/actions as the owner of business logic.

## Where status lives

What is built, what is verified and what is blocked is in [`PROGRESS.md`](../../PROGRESS.md) and
[`docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md), not here. Start-of-session reading order is
in [`CLAUDE.md`](../../CLAUDE.md) and [`docs/00_READ_FIRST.md`](../../docs/00_READ_FIRST.md).

# src/components

Shared React components used by more than one screen. Screen-specific code lives in
[`../modules/`](../modules) (one folder per module) and [`../pages/`](../pages), not here.

Components present and collect. They never decide business rules: pricing, availability,
permissions and stage changes belong to the engines in [`../lib/`](../lib) and the write
paths in [`../actions/`](../actions) (see [`../actions/README.md`](../actions/README.md)).

## Subfolders

| Folder | What it holds |
|---|---|
| [`ui/`](ui) | The design-system building blocks: `Button`, `Card`, `Modal`, `Input`, `Select`, `DataTable`, `Toast`, `DateField`, `MoneyField`, filters, pagination, scanners and similar. `ui/index.ts` is the barrel. Its own subfolders: `charts/` (interactive chart), `creation/` (the global "add" menu, creation drawer and wizard), `header/` (page header and its action registry), `module-shell/` (the page frame every module screen sits in: sub-header, KPI strip, filter bar, table, status pill), `reports/` (report chart, KPI and table pieces). |
| [`shell/`](shell) | The application frame around every screen: `Header`, `Sidebar`, `BottomBar`, `MoreSheet`, `CommandPalette`, `NotificationsDrawer`, `QuickCreateMenu`, `ScannerFab`, `ErrorBoundary`, `Workspace`. `shellLayoutContract.ts` holds the shell dimensions and slot order that tests check. |
| [`records/`](records) | The shared record editor: `RecordForm`, `EquipmentRecordEditor`, the equipment draft preview and the per-section save status. |
| [`smart-hover/`](smart-hover) | Smart Hover cards: one card component for every surface, with `cards/` holding the per-entity versions (client, equipment, rental, payment, document, registry document). `index.ts` is its barrel. |
| [`intel/`](intel) | Smart Intel cards: `SmartIntelCard` binds an entity to the shared `ui/IntelCard` shell, and `IntelTrigger` marks the identifier that opens it. |
| [`teamNotes/`](teamNotes) | The team notes panel (`TeamNotesPanel`). |

## Conventions

- **Tests sit next to the code** in a `__tests__/` folder inside each subfolder
  (`ui`, `shell`, `records`, `smart-hover`, `teamNotes`, `ui/creation`, `ui/module-shell`,
  `ui/reports`). A few older tests still sit beside their component: three in `shell/`
  (`CommandPalette.accessibility`, `MobileHeaderSearch`, `QuickCreateMenu`) and two in `ui/`
  (`FilterBar`, `QuantityStepper`). Vitest picks up any `src/**/*.test.ts(x)`, so both places run.
- **Styles** are plain `.css` files next to the component that needs them (for example
  `shell/shell.css`, `ui/list-workspace.css`).
- **Layout components never branch on platform.** Responsive behaviour comes from the
  viewport helpers in `../lib`, not from "if iPad" checks inside a component.
- **Wording.** UI text says "client", never "customer". Errors show inline; toasts are for
  successes only. The short list is in [`../../CLAUDE.md`](../../CLAUDE.md); the full laws are in
  [`../../docs/PRODUCT_RULES.md`](../../docs/PRODUCT_RULES.md) (indexed from `PLAN.md` §0 in
  [`../../PLAN.md`](../../PLAN.md)).
- **Money.** Components receive already-gated figures. Hiding money from roles that must not
  see it is enforced in the database, not by hiding it in a component.

More on how the layers fit together: [`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md).

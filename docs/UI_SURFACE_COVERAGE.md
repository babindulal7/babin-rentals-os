# UI Surface Coverage Manifest

**Date:** 25 October 2026 (NPT) · **Branch:** `feat/all-surface-ui-coverage-20261024` (local only) · **Source baseline:** `02de99ce` (contains the audit's `d31499d7`; four commits newer)
**Scope source:** the 24 Oct "Missed Pages & Complete UI/UX Surface Audit", re-derived from current source, not copied.
**Authority:** this file is a **dated working record**, not a specification. Where it disagrees with `docs/PERMISSIONS.md`, a `RULINGS-*.md` or `docs/PRODUCT_RULES.md`, they win (`docs/00_READ_FIRST.md`).

## 0. What this pass did and did not do

Done: located and read the router; enumerated tabs, pseudo-tabs, dialogs and shell overlays; confirmed that every component the audit names exists; checked the audit's specific claims against source (§4); measured report parity by import (§5); recorded the decision sites that already exist in code (§6).

**Not done — every row below that says `not reviewed` is exactly that:**
- No screen was opened in a browser in this pass; no screenshot, no light/dark, no 1440 / ~1024 / ~390 check, no keyboard or focus walk, no Nepali-string check, no role walk (Owner / Accounts / Coordinator / Warehouse / Technician / Driver).
- No form was submitted (valid, invalid, cancel, rejected, retry) and no mutation was exercised.
- No screen was restyled. The only product-code change is the Settings profile-card identity fix (§7).
- Nothing was pushed, no PR opened, no migration written or applied, no hosted project touched.

### Status vocabulary (per audit row)

| Word | Meaning |
|---|---|
| `located` | The route or file exists and its path was confirmed in this pass. Says nothing about quality. |
| `read` | The relevant source was read in this pass and the finding is cited. |
| `changed` | A code change was made (§7). |
| `known-deferred` | Deliberately unwired by an existing ruling. Do not fabricate. |
| `needs-decision` | A `TODO(decision)` or ruling gap blocks behaviour changes; see §6. |
| `not reviewed` | No evidence either way. Never read as done. |

## 1. Route inventory (generated)

Regenerate with `node scripts/ui-surface-manifest.mjs --write`; `npm run check:ui-surface` fails if this block is stale. Hand-written notes live in the other sections.

<!-- BEGIN GENERATED ROUTES (scripts/ui-surface-manifest.mjs) -->

_98 registered `<Route>` entries in `src/App.tsx`: 55 screens in the shell, 3 outside the shell (auth), 38 redirects, 1 placeholder generator, 1 fallback._
_Guard column reads `MONEY_ROUTES` and `STAFF_ROUTES` in `src/data/nav.ts` by prefix, the same predicate the shell uses._

| # | Path | Kind | Screen / redirect target | Source | Crumb trail | Guard |
|---|---|---|---|---|---|---|
| 1 | `/login` | auth | `Login` | `src/modules/auth/Login` |  | — |
| 2 | `/forgot-password` | auth | `ForgotPassword` | `src/modules/auth/ForgotPassword` |  | — |
| 3 | `/reset-password` | auth | `ResetPassword` | `src/modules/auth/ResetPassword` |  | — |
| 4 | `/` | redirect | → `user ? "/today" : "/login"` |  |  | — |
| 5 | `/reports` | redirect | → `/reports/pulse` |  |  | money |
| 6 | `/admin` | redirect | → `/settings?tab=system` |  |  | money |
| 7 | `/tools/audit-log` | redirect | → `/admin/audit-log` |  |  | staff |
| 8 | `/tools/activity-log` | redirect | → `/admin/activity-log` |  |  | staff |
| 9 | `/tools/numbering` | redirect | → `/admin/numbering` |  |  | staff |
| 10 | `/tools/backup` | redirect | → `/admin/backup` |  |  | staff |
| 11 | `/clients` | screen | `Clients` | `src/modules/clients/Clients` | Clients › Directory & Membership | staff |
| 12 | `/clients/new` | redirect | → `/clients?tab=new` |  |  | staff |
| 13 | `/dashboard` | redirect | → `/today` |  |  | staff |
| 14 | `/today` | screen | `Today` | `src/modules/today/Today` | Today | staff |
| 15 | `/rentals` | screen | `RentalsList` | `src/modules/rentals/RentalsList` | (computed) | staff |
| 16 | `/rentals/productions` | screen | `ProductionsList` | `src/modules/rentals/ProductionsList` | Rentals › Productions Hub | staff |
| 17 | `/rentals/new` | redirect | → `/rentals?action=new` |  |  | staff |
| 18 | `/rentals/:bookingNo/packing` | screen | `PackingWorkspace` | `src/modules/rentals/PackingWorkspace` | Rentals › :bookingNo › Packing | staff, floor |
| 19 | `/rentals/:bookingNo/handover` | screen | `HandoverWorkspace` | `src/modules/rentals/HandoverWorkspace` | Rentals › :bookingNo › Handover | staff, floor |
| 20 | `/rentals/:bookingNo/return` | screen | `ReturnWorkspace` | `src/modules/rentals/ReturnWorkspace` | Rentals › :bookingNo › Return | staff, floor |
| 21 | `/rentals/:bookingNo/reset` | screen | `ResetWorkspace` | `src/modules/rentals/ResetWorkspace` | Rentals › :bookingNo › Reset | staff, floor |
| 22 | `/rentals/:bookingNo/evidence` | screen | `EvidenceWorkspace` | `src/modules/rentals/EvidenceWorkspace` | Rentals › :bookingNo › Evidence | staff, floor |
| 23 | `/rentals/:bookingNo` | screen | `BookingDetail` | `src/modules/rentals/BookingDetail` | Rentals › :bookingNo | staff |
| 24 | `/crew` | screen | `CrewBooking` | `src/modules/crew/CrewBooking` | Crew Assist | staff |
| 25 | `/crew/timesheet` | screen | `TimesheetTab` | `src/modules/crew/TimesheetTab` | Crew Assist › Timesheet | staff |
| 26 | `/inventory` | screen | `Inventory` | `src/modules/inventory/Inventory` | Inventory | staff |
| 27 | `/inventory/warranty` | screen | `WarrantyTracker` | `src/modules/inventory/WarrantyTracker` | Inventory › Warranty & RMA Tracker | staff |
| 28 | `/inventory/labels` | screen | `QrLabels` | `src/modules/inventory/QrLabels` | Inventory › QR & Barcode Labels | staff |
| 29 | `/inventory/new` | redirect | → `/inventory?tab=new` |  |  | staff |
| 30 | `/inventory/warehouses` | redirect | → `/settings?tab=branches&view=warehouses` |  |  | staff |
| 31 | `/inventory/stock-check` | redirect | → `/inventory?tab=stock-check` |  |  | staff |
| 32 | `/inventory/sub-rentals` | redirect | → `/inventory?tab=sub-rentals` |  |  | staff |
| 33 | `/inventory/sub-rental` | redirect | → `/inventory?tab=sub-rentals` |  |  | staff |
| 34 | `/inventory/purchase-requests` | screen | `PurchaseRequests` | `src/modules/inventory/PurchaseRequests` | Inventory › Purchase Requests | staff |
| 35 | `/inventory/:assetId` | screen | `AssetDetail` | `src/modules/inventory/AssetDetail` | Inventory › Asset | staff |
| 36 | `/inventory/bundles/new` | redirect | → `/inventory?tab=bundles&action=new` |  |  | staff |
| 37 | `/inventory/bundles/:bundleRef` | screen | `BundleDetail` | `src/modules/inventory/BundleDetail` | Inventory › Bundles › Bundle | staff |
| 38 | `/inventory/bundles/:bundleRef/edit` | redirect | → `/inventory/bundles/:bundleRef?action=edit` |  |  | staff |
| 39 | `/calendar` | screen | `Calendar` | `src/modules/calendar/Calendar` | Calendar | staff |
| 40 | `/documents` | redirect | → `/finance?tab=documents` |  |  | staff |
| 41 | `/operations` | screen | `OperationsQueues` | `src/modules/operations/OperationsQueues` | Operations | staff |
| 42 | `/inventory/cases` | screen | `CasesWorkspace` | `src/modules/operations/CasesWorkspace` | Inventory › Cases | staff |
| 43 | `/inventory/cases/:id` | screen | `CasesWorkspace` | `src/modules/operations/CasesWorkspace` | Inventory › Cases | staff |
| 44 | `/operations/cases` | redirect | → `/inventory/cases` |  |  | staff |
| 45 | `/operations/cases/:id` | redirect | → `/inventory/cases/:id` |  |  | staff |
| 46 | `/operations/crew` | redirect | → `/crew` |  |  | staff |
| 47 | `/operations/sub-rental` | screen | `SubRental` | `src/modules/operations/SubRental` | Operations › Sub Rental | staff |
| 48 | `/operations/delivery` | screen | `DeliveryWorkspace` | `src/modules/operations/DeliveryWorkspace` | Operations › Delivery & Logistics | staff |
| 49 | `/notes` | screen | `InternalNotesPage` | `src/modules/notes/InternalNotesPage` | Team Notes | staff |
| 50 | `/team/notes` | redirect | → `/notes` |  |  | staff |
| 51 | `/operations/notes` | redirect | → `/notes` |  |  | staff |
| 52 | `/finance` | screen | `Finance` | `src/modules/finance/Finance` | Finance | money |
| 53 | `/finance/closing` | redirect | → `/finance?tab=closing` |  |  | money |
| 54 | `/finance/invoices` | redirect | → `/finance?tab=invoices` |  |  | money |
| 55 | `/finance/payments` | redirect | → `/finance?tab=payments` |  |  | money |
| 56 | `/finance/expenses` | redirect | → `/finance?tab=expenses` |  |  | money |
| 57 | `/finance/documents` | redirect | → `/finance?tab=documents` |  |  | money |
| 58 | `/finance/reports` | redirect | → `/finance?tab=reports` |  |  | money |
| 59 | `/reports/pulse` | screen | `Pulse` | `src/modules/reports/Pulse` | Finance › Reports › Pulse | money |
| 60 | `/reports/expenses` | screen | `ExpenseReports` | `src/modules/reports/ExpenseReports` | Finance › Reports › Expense Reports | money |
| 61 | `/reports/clients` | screen | `ClientReports` | `src/modules/reports/ClientReports` | Finance › Reports › Client Ledger | money |
| 62 | `/reports/promotions` | screen | `PromotionsReports` | `src/modules/reports/PromotionsReports` | Finance › Reports › Promotions | money |
| 63 | `/reports/staff` | screen | `StaffReports` | `src/modules/reports/StaffReports` | Finance › Reports › Staff Performance | money |
| 64 | `/reports/inventory` | screen | `InventoryReports` | `src/modules/reports/InventoryReports` | Finance › Reports › Inventory Reports | money |
| 65 | `/reports/products` | screen | `ProductReports` | `src/modules/reports/ProductReports` | Finance › Reports › Product Reports | money |
| 66 | `/reports/equipment-performance` | screen | `EquipmentPerformance` | `src/modules/reports/EquipmentPerformance` | Finance › Reports › Equipment Performance | money |
| 67 | `/reports/asset-roi` | screen | `AssetRoiReport` | `src/modules/reports/AssetRoiReport` | Finance › Reports › Asset ROI | money |
| 68 | `/reports/forecasting` | screen | `ForecastingReports` | `src/modules/reports/ForecastingReports` | Finance › Reports › Forecasting & AI | money |
| 69 | `/reports/cash-flow` | screen | `CashFlowReport` | `src/modules/reports/CashFlowReport` | Finance › Reports › Cash Flow | money |
| 70 | `/reports/working-capital` | screen | `WorkingCapital` | `src/modules/reports/WorkingCapitalReport` | Finance › Reports › Working Capital | money |
| 71 | `/reports/rentals` | screen | `RentalReports` | `src/modules/reports/RentalReports` | Finance › Reports › Rental Reports | money |
| 72 | `/reports/operations` | screen | `OperationsReports` | `src/modules/reports/OperationsReports` | Finance › Reports › Operations Reports | money |
| 73 | `/reports/damage-maintenance` | screen | `DamageMaintenanceReports` | `src/modules/reports/DamageMaintenanceReports` | Finance › Reports › Damage & Maintenance | money |
| 74 | `/reports/sales` | screen | `SalesVatReports` | `src/modules/reports/SalesVatReports` | Finance › Reports › Sales Reports | money |
| 75 | `/reports/vat-tax` | screen | `SalesVatReports` | `src/modules/reports/SalesVatReports` | Finance › Reports › VAT / Tax Reports | money |
| 76 | `/reports/activity` | screen | `ActivityReports` | `src/modules/reports/ActivityReports` | Finance › Reports › Activity Reports | money |
| 77 | `/reports/revenue` | screen | `RevenueReport` | `src/modules/reports/RevenueReport` | Finance › Reports › Revenue Reports | money |
| 78 | `/reports/cases` | screen | `CasesReport` | `src/modules/reports/CasesReport` | Operations › Reports › Cases Reports | money |
| 79 | `/reports/custom` | screen | `CustomReport` | `src/modules/reports/CustomReport` | Finance › Reports › Custom Report Builder | money |
| 80 | `/clients/memberships` | redirect | → `/clients?tab=membership` |  |  | staff |
| 81 | `/clients/import` | redirect | → `/clients?tab=import` |  |  | staff |
| 82 | `/clients/duplicates` | redirect | → `/clients?tab=duplicates` |  |  | staff |
| 83 | `/clients/referral/new` | redirect | → `/clients?tab=referral` |  |  | staff |
| 84 | `/clients/:id` | screen | `ClientDetail` | `src/modules/clients/ClientDetail` | Clients › Client Profile | staff |
| 85 | `/settings` | screen | `Settings` | `src/modules/settings/Settings` | Settings | staff |
| 86 | `/admin/audit` | screen | `AuditSettings` | `src/modules/admin/AuditSettings` | Administration › Immutable Audit Trail | money |
| 87 | `/admin/audit-settings` | redirect | → `/admin/audit` |  |  | money |
| 88 | `/tools` | screen | `ToolsLanding` | `src/modules/tools/ToolsLanding` | Tools | staff |
| 89 | `/tools/depreciation` | redirect | → `/tools?tab=depreciation` |  |  | money, staff |
| 90 | `/tools/pricing` | redirect | → `/tools?tab=pricing` |  |  | money, staff |
| 91 | `/admin/audit-log` | screen | `AuditLog` | `src/modules/admin/AuditLog` | Settings › Audit Log | money |
| 92 | `/admin/activity-log` | screen | `ActivityLog` | `src/modules/admin/ActivityLog` | Settings › Activity Log | money |
| 93 | `/admin/numbering` | screen | `NumberingSequences` | `src/modules/admin/NumberingSequences` | Settings › Numbering Sequences | money |
| 94 | `/admin/backup` | screen | `BackupRestore` | `src/modules/admin/BackupRestore` | Settings › Backup & Restore | money |
| 95 | `/tools/cinematography` | redirect | → `/tools?tab=cinematography` |  |  | staff |
| 96 | `/settings/tools` | redirect | → `/tools?tab=cinematography` |  |  | staff |
| 97 | `(UNBUILT.map)` | placeholder | `Placeholder` | `src/modules/Placeholder` | NAV entries with no built screen (none today) | — |
| 98 | `*` | fallback | `NotFound` | `src/pages/NotFound` | 404 | — |

_Generated from `src/App.tsx` at `02de99ce`._

<!-- END GENERATED ROUTES -->

**Registered but absent from the audit's checklist:** `/today`, `/calendar` (both treated as "already modernised" by the audit, but still registered and un-walked here), the `/dashboard`, `/documents`, `/reports`, `/admin`, `/operations/crew`, `/team/notes`, `/operations/notes`, `/settings/tools` and `/tools/*` redirects, `/forgot-password`, `/reset-password`, and the `*` fallback. They stay in scope for the final pass.

## 2. Entry points that are not routes

### 2.1 `?tab=` / `?action=` / `?view=` states

| Page | State | Values (from source) | Evidence |
|---|---|---|---|
| `/inventory` | `tab` | `equipment` (default), `bundles`, `sub-rentals` (aliases `sub-rental`, `subrental`), `stock-check`, `maintenance`; pseudo-tabs `new` (Add Equipment) and `import` (Products Import Center) | `data/inventory.ts` `TAB_SLUG`, `Inventory.tsx:1267-1273` |
| `/inventory` | `action` | `new` (bundles), `edit` (bundle detail) | `App.tsx` redirects for `/inventory/bundles/new`, `…/:bundleRef/edit` |
| `/inventory` | `chip`, `q`, facets | filter state in the URL | `Inventory.tsx:1285-1290` |
| `/clients` | `tab` | `clients` (default), `new`, `membership`, `referral`, `coupons` (money), `credit` (money), `import`, `duplicates` | `Clients.tsx:39-58` |
| `/clients/:id` | `tab` | `overview`, `rentals`, `payments` (money), `documents`, `notes`, `activity` | `ClientDetail.tsx:89-103` |
| `/finance` | `tab` | `dashboard` (default), `invoices`, `payments`, `expenses`, `documents`, `closing`, `reports` | `SPEC_TABS['/finance']`, `Finance.tsx:261,577` |
| `/settings` | `tab` | `business`, `people`, `branches`, `system`; `branches` also takes `view=warehouses`; legacy keys map through `LEGACY_TAB` | `Settings.tsx:70-150` |
| `/tools` | `tab` | `overview` (default), `depreciation`, `pricing`, `cinematography`, `latefee`, `qr` (redirects to `/inventory/labels`), `bundle`, `coupons` | `ToolsLanding.tsx:26,116` |
| `/rentals` | `action=new`, `tab=new`, `draft` | New Rental form renders inside `RentalsList` | `RentalsList.tsx:926` |
| `/rentals/:bookingNo` | phone segments `Items` / `Money` / `Docs` (`Money` absent for money-blind roles) | `BookingDetail.tsx:530,1573` |
| `/operations` | stage tabs and chips | `OperationsQueues.tsx:474,992,1038` (chip set is unsettled, §6) |
| `/admin/audit-log` | `recordId` | `App.tsx` `AUDIT_LOG_PATH` route |

### 2.2 Dialogs and drawers (files found, none opened in this pass)

| Module | Files |
|---|---|
| rentals | `modals/`: AssignCrew, BarcodeLookup, CancelRental, CreateSubRental, ExtendRental, FastReturn, RentalSummary, ReturnSettlement, SignOnGlass · `booking/`: AddClientModal, BookingModals, ClientHistoryDrawer, DraftEmailModal, Drawer, OverbookingOverrideModal · `actions/RentalAuditDrawer` · `LateFeePanel` |
| operations | `modals/`: LogCase, ResolveCase · `DriverHandoverModal` · **pop-up host:** `OperationsWorkspaceContext` + `OperationsShell` (see §4 row 4) |
| inventory | `modals/`: AddUnits, CreatePurchaseRequest, LogMaintenance, RetireUnit · `AdjustStockModal` |
| clients | `modals/`: AdjustCreditLimit, EnrollMembership, UpgradeTier, VerifyKyc |
| finance | `modals/`: CreateInvoice, RecordPayment, RefundPayment, VoidInvoice · documents: `CreateDocumentModal` |
| notes | `InternalNotesDrawer`, `ShiftBriefModal`, `EntityIdSelectorModal` |
| admin | `SystemRestoreModal` |
| tools | `QrGeneratorModal` (also the body of `/inventory/labels`) |
| shared (`components/ui`) | `Modal`, `cossDrawer`, `ContextDrawer`, `FilterDrawer`, `BooqableRentalFilterDrawer`, `BarcodeScannerModal`, `CheckAvailabilityModal`, `ConflictResolutionModal`, `PrintLabelModal`, `creation/CreationDrawer` |

### 2.3 Shell-level overlays and states (outside any route's own file)

`CommandPalette`, `ScannerFab`, `WelcomeOnboarding` (first run, `localStorage` flag), `ScreenLock`, `OfflineBanner`, `SchemaGuardBanner`, `ConflictNotificationBanner`, `RestrictedState` (money / staff guard result), `LoadingSkeleton`, `ErrorBoundary`, `NotFound`. `MockBanner` is intentionally inert. Status: `located`, `not reviewed`.

## 3. Audit checklist cross-reference

Browser, form and role columns are `not reviewed` for every row unless stated. "Source" was confirmed to exist.

### A. Rental lifecycle — P0

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Rentals list | `/rentals` | `RentalsList.tsx` | located |
| New Rental | `/rentals?action=new`, `/rentals/new` (redirect) | `NewRental.tsx`, `new-rental-flow.css` | located |
| Booking detail | `/rentals/:bookingNo` | `BookingDetail.tsx` (4 `TODO(decision)`) | located · needs-decision |
| Operations pop-up | host in `App.tsx:124` | `OperationsWorkspaceContext.tsx`, `OperationsShell.tsx`, `BookingOperationsMenu.tsx`; referenced from Today, the Rentals header, `RentalsList`, Bundles, `OperationsQueues` and `BookingDetail` | read (existence + referencing files) — **keep, do not duplicate** |
| Packing / Handover / Return / Reset / Evidence | `/rentals/:bookingNo/{packing,handover,return,reset,evidence}` (kept as deep links) | `*Workspace.tsx` | located · needs-decision (Packing 3, Handover 7, Reset 2 `TODO(decision)` sites, §6) |
| Productions Hub | `/rentals/productions` | `ProductionsList.tsx` | located |
| Related dialogs | §2.2 | `rentals/modals/*`, `LateFeePanel.tsx` | located |
| **Return → availability invariant** | — | `RULINGS-2026-10-24.md`, `lib/availability.ts` | read — **already ruled; DB gap open (§4 row 11)** |

### B. Inventory — P0

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Catalogue table | `/inventory` | `Inventory.tsx` | located |
| Add equipment | `/inventory?tab=new`, `/inventory/new` | `AddEquipment.tsx` (uses `RecordForm`) | located |
| Asset detail | `/inventory/:assetId` | `AssetDetail.tsx` (uses `RecordForm`) | located |
| Add / retire units, adjust stock | modals | `AddUnitsModal`, `RetireUnitModal`, `AdjustStockModal`, `actions/inventory/manageStock` | located |
| Bundles list / create / detail / edit | `/inventory?tab=bundles`, `…&action=new`, `/inventory/bundles/:ref`, `?action=edit` | `Bundles`, `AddBundle`, `BundleDetail`, `EditBundle` | located |
| Stock Check | `/inventory?tab=stock-check` | `StockCheck.tsx` | located |
| Sub-Rentals (in tab) | `/inventory?tab=sub-rentals` | `Inventory.tsx` hosts; `operations/SubRental.tsx` is the separate route | located |
| Maintenance / Damage | `/inventory?tab=maintenance` | `Maintenance.tsx` embeds `DamageTab` (`Maintenance.tsx:855`) — **Damage is a section, not its own tab** | read |
| Warehouses | `/settings?tab=branches&view=warehouses` | redirect at `App.tsx:352`; `inventory/Warehouses.tsx` (4 `TODO(decision)`) and `settings/sections/BranchesWarehouses.tsx` | read — **do not add a second page** |
| Purchase requests | `/inventory/purchase-requests` | `PurchaseRequests.tsx`, `CreatePurchaseRequestModal` | located |
| Warranty / RMA | `/inventory/warranty` | `WarrantyTracker.tsx` | located |
| QR & barcode labels | `/inventory/labels` | `QrLabels.tsx` (27 lines) wrapping `tools/QrGeneratorModal` | read |
| Products import | `/inventory?tab=import` | `ProductsImportCenter.tsx` | located |
| Cases | `/inventory/cases[/:id]` | `operations/CasesWorkspace.tsx` | located |

### C. Clients — P1

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Directory, detail | `/clients`, `/clients/:id` | `Clients.tsx`, `ClientsDirectory.tsx`, `ClientDetail.tsx` | located |
| New client | `/clients?tab=new` | `AddClient.tsx` | located |
| Membership | `/clients?tab=membership` | `Membership.tsx`, `EnrollMembershipModal`, `UpgradeTierModal` | located (writers per `PROGRESS.md` 24 Oct: 0173 and 0174 are **not applied** to the live project) |
| KYC, credit | modals + `CreditPolicyCard` | `VerifyKycModal`, `AdjustCreditLimitModal` — **each states in its header that no action exists** (`TODO(decision)`) | read — needs-decision |
| **Coupons, Credit tabs** | `/clients?tab=coupons`, `?tab=credit` (money) | `Clients.tsx:55-56` | located — **missing from the audit** |
| Import / duplicates / referral | `?tab=import`, `?tab=duplicates`, `?tab=referral` | `ImportCenter`, `DuplicateCenter`, `GenerateReferralCode` | located |
| Create-in-context from New Rental | picker → `AddClientModal` | `rentals/booking/AddClientModal.tsx` | located · needs-decision (3 sites) |

### D. Finance and reports — P1

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Finance tabs and redirects | `/finance`, `/finance/{closing,invoices,payments,expenses,documents,reports}` | `Finance.tsx`, `DailyClosing`, `Expenses`, `Payments`, `Documents` | located · `Finance.tsx:388` `TODO(persistence)` (aggregate correctness) |
| Invoice / payment / refund / void | modals | `CreateInvoiceModal`, `RecordPaymentModal`, `RefundPaymentModal`, `VoidInvoiceModal` | located |
| Documents | `/finance?tab=documents` (`/documents` redirects) | `Documents.tsx`, `CreateDocumentModal` | located · needs-decision |
| 21 report routes | `/reports/*` | §5 | all 21 located; list matches the audit's |
| Forecasting | `/reports/forecasting` | `ForecastingReports.tsx` (29 lines) | read — **known-deferred** (RULING 2026-10-06, Law 16) |

### E. Operations and supporting — P1

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Operations queues | `/operations` | `OperationsQueues.tsx` | located · needs-decision (chip count, `:142`) |
| Cases | `/inventory/cases[/:id]` (+ legacy `/operations/cases*`) | `CasesWorkspace`, `LogCaseModal`, `ResolveCaseModal` | located |
| Delivery | `/operations/delivery` | `DeliveryWorkspace`, `DriverHandoverModal`, `LiveTransportPlans` | located |
| Sub-rental | `/operations/sub-rental` | `SubRental.tsx` | located · needs-decision (`:99`, `:165`) |
| Crew, timesheet | `/crew`, `/crew/timesheet` | `CrewBooking`, `BookCrewFlow`, `TimesheetTab` | located |
| Team notes | `/notes` | `InternalNotesPage`, `InternalNotesDrawer`, `ShiftBriefModal` | located |

### F. Settings, tools, administration — P2

| Audit item | Route / entry | Source | Pass status |
|---|---|---|---|
| Settings tabs | `/settings?tab={business,people,branches,system}` | `Settings.tsx`; sections `Organisation`, `Financial`, `StaffDirectory`, `UsersRoles`, `BranchesWarehouses`, `DevicePin`, `System` (all exist) | located |
| Settings identity fallback | `/settings` | `Settings.tsx:172,565,566` | read · **changed (§7)** |
| Tools | `/tools?tab=…` | `ToolsLanding.tsx`, `Tools.tsx` (3 `TODO(decision)`) | located |
| Admin | `/admin/{audit-log,activity-log,audit,numbering,backup}` | `AuditLog`, `ActivityLog`, `AuditSettings`, `NumberingSequences`, `BackupRestore` | located |
| Backup & Restore | `/admin/backup` | `BackupRestore.tsx` (1,034 lines) | read — **known-deferred**: restore renders `Unavailable` (`:229-230`), other cards seed-backed (`:175-182`) |
| Auth, lock, onboarding, 404, restricted, offline | §1 rows 1-3, 98; §2.3 | | located · not reviewed |

## 4. The audit's claims, checked against current source

| # | Audit claim | Finding | Verdict |
|---|---|---|---|
| 1 | Baseline is `d31499d7`. | `git merge-base --is-ancestor d31499d7 HEAD` is true; HEAD `02de99ce` is four commits newer (drawer removal, KPI tiles). | confirmed; this manifest is on the newer tip |
| 2 | `main.tsx` imports `preset-black-light.css` globally; the Rhea layer is scoped. | `main.tsx:53` and `:61`. `shadcn-preset-pilot.css:6,9,84-85` scope every rule to `.br-preset-pilot` / `[data-ui-preset="rhea"]`. Only `modules/reports/RevenueReport.tsx:103-104` sets the class. | confirmed — **1 of 21 report routes** opts in |
| 3 | `src/components/shadcn/Rhea*` exist. | They do (`RheaCard`, `RheaKpiCard`, `RheaChartContainer`) and **nothing imports them outside their own folder and tests.** | confirmed, sharpened: no production consumer |
| 4 | The operations pop-up already exists. | `OperationsWorkspaceProvider` is mounted at `App.tsx:124`. **But** the comment at `App.tsx:222` still says "operations are full-screen routes, never modals" — stale next to the pop-up. The five routes remain (rows 18-22), so deep links hold. | confirmed; one stale comment (not changed) |
| 5 | Settings falls back to "Babin Shrestha". | `Settings.tsx:172` (initials) and `:565` (profile name). **Also `:566` falls back the role badge to "Owner"** — not in the audit. `data/settings.ts:243` ("Babin Shrestha · Proprietor") and `data/damage.ts:89` also contain the name; those are data rows, not fallbacks, and were not touched. | confirmed + extended; fixed in §7. Driven in a mock build: a session with no staff row is treated as role `Client` and the shell blocks `/settings` outright ("Access restricted"), so the empty-name state is reachable only for a staff row with a blank `full_name`. The fix is defence in depth, not a visible regression fix. |
| 6 | Packing / Handover / Reset carry unresolved `TODO(decision)`. | Packing 3, Handover 7, Reset 2 (§6). | confirmed |
| 7 | `Finance.tsx` has `TODO(persistence)`. | `Finance.tsx:388`. | confirmed |
| 8 | `ForecastingReports` is a ~30-line honest empty state. | 29 lines; `EmptyState` "Not computed yet". | confirmed — leave as is |
| 9 | `BackupRestore` states restore is not implemented and cards are seed-backed. | `:156-160,175-182,229-230`. | confirmed — leave as is |
| 10 | `QrLabels` is a thin wrapper. | 27 lines around `tools/QrGeneratorModal`. | confirmed |
| 11 | "Once Return completes, equipment should become available; cleaning and QC stay separately trackable." | **Already ruled** in `RULINGS-2026-10-24.md` ("Committed Return and independent cleaning/QC/Reset tasks") and implemented read-side in `lib/availability.ts` (`DISQUALIFYING_UNIT_STATES` = Maintenance, Missing, Retired; Inspection and Cleaning "cannot be a hold"). **The same ruling records a gap:** the database still keeps the original unit hold after a *partial* Return, and no migration was authorised. | confirmed as ruled; **DB gap open, not for this pass** |
| 12 | (not in audit) `docs/WORKFLOWS.md` §2.4. | Line 64 says Reset "mak[es] units available for subsequent reservations" — contradicted by the newer ruling in row 11 (rulings outrank it, `00_READ_FIRST.md` §1). | stale doc; see §6 |
| 13 | Inventory has "Maintenance and Damage tabs". | `Maintenance.tsx:855` renders `DamageTab` inside Maintenance; `TAB_SLUG` has no damage tab. | corrected |
| 14 | Client tabs listed as membership / referral / import / duplicates / new. | Source also has `coupons` and `credit` (both money). | corrected |
| 15 | Warehouse page "now under Settings". | `App.tsx:352` redirect + `BranchesWarehouses` section. | confirmed |
| 16 | `PLAN.md` is required reading (`CLAUDE.md`). | **There is no `PLAN.md` in this checkout.** `docs/OPEN_DECISIONS.md` and `docs/REMAINING_WORK.md` stand in. | gap in the repo's own onboarding |

## 5. Report parity (20 components, 21 routes)

Measured by import / identifier presence in each file. Presence is **not** quality; a blank cell means the identifier is absent from the file, not that the report is wrong. `/reports/sales` and `/reports/vat-tax` mount the same component.

| Route | Component | `ReportToolbar` | `ReportFamiliesNav` | Shared `ReportChart` | Rhea CSS opt-in | Direct `useCanViewMoney` |
|---|---|---|---|---|---|---|
| `/reports/pulse` | Pulse | ✓ | | | | ✓ |
| `/reports/revenue` | RevenueReport | ✓ | ✓ | ✓ | ✓ | |
| `/reports/expenses` | ExpenseReports | ✓ | | | | ✓ |
| `/reports/clients` | ClientReports | ✓ | | | | ✓ |
| `/reports/inventory` | InventoryReports | ✓ | | ✓ | | ✓ |
| `/reports/products` | ProductReports | ✓ | | | | ✓ |
| `/reports/equipment-performance` | EquipmentPerformance | ✓ | | ✓ | | ✓ |
| `/reports/asset-roi` | AssetRoiReport | ✓ | | | | ✓ |
| `/reports/promotions` | PromotionsReports | ✓ | | | | ✓ |
| `/reports/staff` | StaffReports | ✓ | | | | ✓ |
| `/reports/forecasting` | ForecastingReports | | | | | |
| `/reports/cash-flow` | CashFlowReport | ✓ | | | | ✓ |
| `/reports/working-capital` | WorkingCapitalReport | ✓ | | | | ✓ |
| `/reports/rentals` | RentalReports | ✓ | | | | ✓ |
| `/reports/operations` | OperationsReports | ✓ | | | | |
| `/reports/damage-maintenance` | DamageMaintenanceReports | ✓ | | | | ✓ |
| `/reports/sales`, `/reports/vat-tax` | SalesVatReports | ✓ | | | | ✓ |
| `/reports/activity` | ActivityReports | ✓ | | | | |
| `/reports/cases` | CasesReport | ✓ | ✓ | | | ✓ |
| `/reports/custom` | CustomReport | ✓ | ✓ | | | ✓ |

Reading it: the toolbar is near-universal (19/20); the families nav is on 3; the shared chart on 3; the Rhea layer on 1. `RevenueReport`, `OperationsReports` and `ActivityReports` have no direct money-hook call, but all 21 routes sit under the `/reports` `MONEY_ROUTES` prefix, so the shell guard still refuses money-blind roles. Whether those three leak any figure through a query is `not reviewed`.

## 6. Decision register (existing, unruled — nothing invented here)

Every item is an existing `TODO(decision)` / `TODO(persistence)` in source. Behaviour in these places must not be widened until `docs/OPEN_DECISIONS.md` or a new `RULINGS-*.md` answers them.

| Surface | Sites | One-line subject |
|---|---|---|
| Packing | `PackingWorkspace.tsx:209, 335, 1097` | session notes at dispatch; shortfall wording; whether a packing column is real |
| Handover | `HandoverWorkspace.tsx:94, 140, 235, 439, 822, 1124, 1944` | approver; driver identity source; priced span; `applyOverride` stays refused; what a signature is; R-06 override reason |
| Reset | `ResetWorkspace.tsx:960, 1015` | genuine second-person confirmation needs a `users.id`-backed picker |
| Booking detail | `BookingDetail.tsx:940, 1317, 3058` | rental-day basis; staff id to name; the open decision recorded in `recordPayment.ts`. (`:2527` says a decision is *not* needed there — it is a build task.) |
| Extend | `modals/ExtendRentalModal.tsx:37` | where an extension's daily rate comes from |
| Overbooking | `booking/OverbookingOverrideModal.tsx:42` | approver FK is a schema question |
| Operations queues | `OperationsQueues.tsx:142` | spec draws five chips, four built |
| Sub-rental | `SubRental.tsx:99, 165` | capability `subrental.create`; "Active Records" has no ruled status set |
| Cases | `modals/LogCaseModal.tsx:69` | hold amount default |
| Inventory | `Warehouses.tsx` (4), `PurchaseRequests.tsx:570`, `Maintenance.tsx:64`, `DamageTab.tsx:179`, `reports/InventoryReports.tsx:202` | geocode, justification notes, approval action, category valuation basis |
| Clients | `Clients.tsx:448`, `ClientsDirectory.tsx:112`, `ClientDetail.tsx:562`, `VerifyKycModal.tsx:19`, `AdjustCreditLimitModal.tsx:23` | hard-zeroed figure; chip strip; nullable flag reason; **no KYC action; no credit-limit action** |
| Finance | `Finance.tsx:388` (persistence), `:1042`, `RecordPaymentModal.tsx:354`, `Payments.tsx:87`, `Documents.tsx:179` | server aggregate; list paging and what Export means (`:1042`); receipt over invoice; payment status persistence; document types |
| Settings / Tools | `BranchesWarehouses.tsx:72, 951`, `Tools.tsx:659, 707, 782` | whether "Bhaktapur Heavy Grip & Rigging" is a fourth branch or warehouse (Rulings §9.12); codec / bitrate on the item master; per-body vs manufacturer spec; what a quotation handoff carries |
| Calendar | `Calendar.tsx:463` | archived holiday rendering |
| Forecasting | `ForecastingReports.tsx:10` | which real figures first |
| **Return availability (DB)** | `RULINGS-2026-10-24.md` | ruled in product terms; database still holds the unit after a partial Return; migration authoring not permitted |
| **`docs/WORKFLOWS.md` §2.4** | `:64` | still says Reset frees units; needs a one-line correction to match the ruling (B-3: docs move with the ruling) |

## 7. Changes made in this pass

| File | Change | Why | Revert |
|---|---|---|---|
| `scripts/ui-surface-manifest.mjs` (new) | Generates §1 from `src/App.tsx`, `src/data/nav.ts`, `src/lib/routeTargets.ts`. `--check` (default), `--write`, `--print`. Read-only on `src/`. | The audit requires a manifest "generated from actual registered routes" so no route silently disappears. | delete the file and the `package.json` line |
| `package.json` | `check:ui-surface` script. **Not** added to CI. | Lets a later session run the drift check. | remove the line |
| `docs/UI_SURFACE_COVERAGE.md` (new) | This file. | Step 1 of the audit's work package. | delete |
| `src/modules/settings/Settings.tsx` | Removed the invented-person fallback on the profile card: empty name → "Signed-in user" and the brand initials `BR`; missing role → no badge. A whitespace-only name was also rendering blank and now takes the same path. | `lib/auth.tsx` returns `name: ''` for an authenticated user with no staff row *so that no screen stamps a name nobody has*; this card contradicted it. Not a product decision, so no ruling entry. | restore the two `\|\| 'Babin Shrestha'` fallbacks and `\|\| 'Owner'` |
| `src/modules/settings/__tests__/Settings.identity.test.tsx` (new) | 5 tests. Run against the old `Settings.tsx` they give 3 failures (empty name, whitespace name, missing role) and 2 passes (the "renders as before" guards). | Proves the fix, not just the new code. | delete |
| `docs/WORKFLOWS.md` §2.4 | One line: Reset no longer "makes units available"; it is an independent follow-up task, citing `RULINGS-2026-10-24.md` and its recorded partial-Return gap. | The ruling outranks this file (`00_READ_FIRST.md` §1); B-3 says docs move with the ruling. No behaviour changed. | restore the old line |

## 8. Next slices (in the audit's order; none started)

1. **P0 booking operations** — drive Packing → Handover → Return → Reset through the existing pop-up and the five deep-link routes as Owner, Coordinator, Warehouse, Technician; assert Return does not wait on Reset. Needs rulings for the §6 Packing / Handover / Reset rows before behaviour changes. The partial-Return hold is a database matter and needs Babin's migration-authoring go-ahead.
2. **P0 inventory forms** — add/edit symmetry for equipment and bundles; stock add / retire / adjust with serialised and non-serialised cases; `QrLabels` print layout.
3. **P1 clients and finance** — create-in-context from New Rental returns the saved client to the picker; KYC and credit-limit have no action (`TODO(decision)`), so the right UX is an honest `Unavailable`, not a form.
4. **P1 reports** — migrate in bounded increments only where a real metric exists; Forecasting stays empty.
5. **P1-P2 auxiliary and administrative routes**, then the **cross-device / role / theme pass**, then the screenshot matrix.

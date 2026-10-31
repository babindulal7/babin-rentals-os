# UI Surface Coverage Manifest

**Date:** 25 October 2026 (NPT) · **Branch:** `feat/all-surface-ui-coverage-20261024` (local only) · **Source baseline:** `02de99ce` (contains the audit's `d31499d7`; four commits newer)
**Scope source:** the 24 Oct "Missed Pages & Complete UI/UX Surface Audit", re-derived from current source, not copied.
**Authority:** this file is a **dated working record**, not a specification. Where it disagrees with `docs/PERMISSIONS.md`, a `RULINGS-*.md` or `docs/PRODUCT_RULES.md`, they win (`docs/00_READ_FIRST.md`).

## 0. What this pass did and did not do

Done: located and read the router; enumerated tabs, pseudo-tabs, dialogs and shell overlays; confirmed that every component the audit names exists; checked the audit's specific claims against source (§4); measured report parity by import (§5); recorded the decision sites that already exist in code (§6).

**Step 2 (25 Oct, later the same day) added a browser walk of the four rental operations only — §9.** Everything outside §9 is still as stated here.

**Not done — every row below that says `not reviewed` is exactly that:**
- Step 1 opened no screen in a browser. Step 2 opened Packing, Handover, Return, Reset, Evidence (route load only), the Operations queue, Booking Detail's launcher, Inventory asset `EQ000234`, Settings and `/finance` (as Warehouse) in a mock build. Nothing else has been opened: no other module, no keyboard-only or screen-reader pass, no Nepali-string check, no Technician / Driver / Accounts walk.
- Only the §9 operations were driven as mutations, in the mock. No other form was submitted (valid, invalid, cancel, rejected, retry).
- Product-code changes are listed in §7: the Settings profile-card identity fix (step 1) and four operations fixes (step 2).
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
| Packing / Handover / Return / Reset / Evidence | `/rentals/:bookingNo/{packing,handover,return,reset,evidence}` (kept as deep links) | `*Workspace.tsx` | **driven in the mock as Owner (all four steps), Warehouse and Coordinator (partial) — §9** · needs-decision (Packing 3, Handover 7, Reset 2 `TODO(decision)` sites, §6). Evidence: route load only. |
| Productions Hub | `/rentals/productions` | `ProductionsList.tsx` | located |
| Related dialogs | §2.2 | `rentals/modals/*`, `LateFeePanel.tsx` | located |
| **Return → availability invariant** | — | `RULINGS-2026-10-24.md`, `lib/availability.ts` | read, then driven in the mock (§9 OP-11): unit reads AVAILABLE after Return with Reset Waiting; Reset left the booking at Returned. **Already ruled; DB gap open (§4 row 11), not verified here** |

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
| `src/modules/operations/operationsShell.css` (step 2, OP-1) | Docked panel: `top: 0` and `max-height` / `min-height` of `100dvh − header − 2 × page-padding` (was `top: header + 12px`, `100dvh − header − 24px`). | The sticky offset is measured inside `#main-content`, which already starts under the header and has its own padding, so the header was counted twice and the panel's footer (Confirm) sat under the bottom of the screen at every height. | restore the two old values |
| `src/modules/rentals/modals/SignOnGlassModal.tsx` (step 2, OP-2) | Attestation heading and text use `--select-fg` instead of `--text` / `--text2`. | The box is `--select-bg`, dark in both themes; light-theme text measured 1.13:1. | restore the three colour values |
| `src/modules/rentals/PackingWorkspace.tsx`, `ReturnWorkspace.tsx` (step 2, OP-3) | "Start Fresh" on the restored-session strip: `color: var(--select-fg)` and underline. | Same dark strip; the ghost button measured 1.39:1 in light. | remove the two style keys |

Step 2 verification of these four (mock build, Owner, 1280×800, light and dark): panel pinned at 81–783 with Confirm 714–770 fully visible after a ≥145px scroll (before: panel 157–869, Confirm 869–925, off screen at any scroll short of the end of the list); attestation 1.13 → 14.63:1 light, 9.37:1 dark; "Start Fresh" 1.39 → 14.63:1. `tsc` 0 errors, eslint 0, `lint:shell` and `check:contrast` pass, `vitest` on `src/modules/operations` + `src/modules/rentals`: 63 files, 677 tests pass. No unit test was added — the measurements are layout and colour, which jsdom does not compute — so a later change can undo them silently.

## 8. Next slices (in the audit's order; none started)

1. **P0 booking operations — walked in step 2 (§9).** Still open: the decisions in §9 (OP-4, OP-5, OP-6, OP-8, OP-12), a Technician and Accounts pass, a real-keyboard focus pass (scripted clicks do not move focus), the Evidence workspace itself, the Today and Rentals-header launchers, a partial-Return run, and the partial-Return hold in the database (needs Babin's migration-authoring go-ahead).
2. **P0 inventory forms** — add/edit symmetry for equipment and bundles; stock add / retire / adjust with serialised and non-serialised cases; `QrLabels` print layout.
3. **P1 clients and finance** — create-in-context from New Rental returns the saved client to the picker; KYC and credit-limit have no action (`TODO(decision)`), so the right UX is an honest `Unavailable`, not a form.
4. **P1 reports** — migrate in bounded increments only where a real metric exists; Forecasting stays empty.
5. **P1-P2 auxiliary and administrative routes**, then the **cross-device / role / theme pass**, then the screenshot matrix.

## 9. Step 2 — the four rental operations, walked in the mock (25 Oct 2026)

**Method.** `VITE_DATA_SOURCE=mock VITE_MOCK_SEEDED=true vite build --mode mock` from this worktree (`dist-seeded`, scratch folder), served with `vite preview`; the built-in browser at 1280×800, 1024×768 and 375×812. Sign-in used the app's own one-click Owner / Warehouse buttons. **The mock has no Coordinator**, so one row (`primary_role: 'Coordinator'`) was added to the mock's own browser-side overlay (`babin.mock.overlay.v1`) and the session pointed at it; that role is therefore a test fixture, not seeded data. Several steps were driven with scripted clicks (they do not move keyboard focus, so focus order and restoration are **not** verified). Mock behaviour is not the database: nothing here proves a Postgres gate, RLS policy or trigger.

**Bookings used (seeded):** #716 (Booked → all four steps), #888 (Returned, Reset in the pop-up), #715 (Packed, Warehouse handover read), #864 and #876 (On Rent, routes / 1024 / phone), #818 (Booked, Coordinator).

### 9.1 What was driven, by role

| Step | Owner | Warehouse | Coordinator |
|---|---|---|---|
| **Pack** | #716 from the queue's docked panel: Quick Pack, Confirm → status Packed, panel advanced to Handover | route `/rentals/715/packing` on a Packed booking: clear out-of-stage message, no money | queue offers Pack on all 25 rows; pop-up fully active; Quick Pack then Confirm **refused** by the action layer (OP-6) |
| **Handover** | #716: Verify Both, Mark Ready Picked Up, Mark Cleared ×2, Take Photo, two drawn signatures → On Rent, panel advanced to Return | #715 pop-up read: gates show pass / fail with no amount; **no money string anywhere in the page or panel**; route loads, no overflow | not driven |
| **Return** | #716: Check In All, two signatures → Returned, panel advanced to Reset. #876 at 1024 (full-screen modal) and 375 (full-height sheet) | route `/rentals/864/return` loads, no money, no overflow | not driven |
| **Reset** | #716 on the route (Quick Reset All, Complete Reset → Booking Detail, booking still Returned); #888 in the pop-up (persisted, see OP-8) | not driven | not driven |
| **Evidence** | not driven | route `/rentals/864/evidence` loads, no money | not driven |
| **Launchers** | queue rows, Booking Detail menu (completed steps disabled with "already complete"), Booking Detail quick button at 375 | `/finance` typed URL → "Access restricted" | Booking Detail menu: all four disabled with the role reason |

Also confirmed: the stepper locks later steps ("Not open yet") until the booking reaches them; every disabled Confirm names the first unmet requirement beside it; the pop-up is `role="dialog" aria-modal` with an accessible name and focus inside on open; at 1024 and 375 the footer with Confirm is on screen and nothing overflows horizontally; the unsaved-work guard asks before closing and "Keep Editing" preserves the marks; Warehouse never sees an amount.

### 9.2 Findings

Severity is a judgement for ordering, not a measured score. **fixed** = changed in §7 and measured; **decision** = blocked on a ruling, not changed; **open** = not changed, no decision needed.

| ID | Sev | Finding | Evidence | Status |
|---|---|---|---|---|
| OP-1 | P0 | Docked panel's footer, and the Confirm button, was off the bottom of the screen at every height: the sticky offset counted the header twice. Reaching Confirm meant scrolling to the very end of a 25-row page. | Panel 157–869 vs viewport 800 (before); 81–783 (after). `operationsShell.css:19` | **fixed** |
| OP-2 | P1 | The legal attestation a signer is asked to accept was unreadable in the light theme (1.13:1). | `SignOnGlassModal.tsx:282-291`; 14.63:1 light / 9.37:1 dark after | **fixed** |
| OP-3 | P1 | "Start Fresh" on the restored-session strip was 1.39:1 in light (Packing and Return). | `PackingWorkspace.tsx`, `ReturnWorkspace.tsx`; 14.63:1 after | **fixed** |
| OP-4 | P0 | **The "mandatory photo" gate is a local counter.** Take Photo and Quick Pack each add one with no capture, upload or evidence row; Packing and Handover then show the gate passed. The source says so ("Local tally; no upload path exists here yet"). | `PackingWorkspace.tsx:568, 1042-1047, 2134`; Handover gate passed after a click on Take Photo | **decision** — should completion require a real `evidence_files` row, checked server-side? (Ruling §4.31 asks for a photo per booking.) |
| OP-5 | P0 | **The signature copy over-claims.** The modal says "Timestamp, IP telemetry, and sign-on-glass credentials are permanently associated with booking N" and "legally binding certification". The `signatures` row keeps signer name, time and device; `signature_evidence_file_id` stays null, so the drawn image is not stored; Return signatures go into `operation_sessions.notes` as text. The signer name is prefilled with the *client company* ("Sagarmatha Pictures Pvt. Ltd.") rather than a person. Whether IP is captured elsewhere (audit events carry `ip_address`) was not checked. | `SignOnGlassModal.tsx:527-544`; `HandoverWorkspace.tsx:1118-1126`; `0003_operations.sql:518-534` | **decided 26 Oct** — `RULINGS-2026-10-26.md` OP5-1…4: wording says only what is recorded; receiver / returning / staff names never default to the company or a role label; a *drawn* Handover image is saved as evidence, best-effort and reported; **Return and legal wording stay open** (see that file) |
| OP-6 | P1 | **Coordinator is offered all four operations in three places and refused at the end.** Queue rows, the pop-up and the five routes show active write controls; Booking Detail's menu disables all four with a reason. The refusal comes only at Confirm, inline: "Packing was not recorded — Your role (Coordinator) cannot perform "PACK_RENTAL" - it requires operations.pack." Enforcement is correct (no write happened). **Sources disagree:** `PERMISSIONS.md` §3 grid and §4 mark Coordinator ✅ on Pack / Handover / Return / Reset; `rbac.ts` (`canPerformOperations`, `canPerformOp`) and its own comment say the floor is Owner / Admin / Manager / Warehouse (+ Technician for three), mirroring the live write policy. | §9.1; `rbac.ts:71-92, 475-520`; `PERMISSIONS.md` §3 rows "Operations — Pack…Reset" | **decided 26 Oct — option A** (`RULINGS-2026-10-26.md` OP6-1…7): Coordinator is not on the floor; `PERMISSIONS.md` §3 / §3.1 C9 / §4.2 / V-8 and `WORKFLOWS.md` corrected; queue rows, pop-up, docked panel, the five routes and the Booking Detail menu now share one gate (`operationRoleGate`). **OP-6b (Technician on the floor) is still open — and wider than first written: `rbac` admits a Technician to Pack, Return and Reset, but the database refuses a Technician on all of them (verified 31 Oct; this row first said "code and DB allow it", which was wrong about the DB).** |
| OP-7 | P1 | "Discard Changes" closes the pop-up but the marks come back on reopen as "Restored in-progress return session from this device", with the 4/4 triage intact, so the dialog's promise ("discard") is not what happened. On a shared device the next operator inherits an abandoned session until they find "Start Fresh". | #876 at 1024, discarded, reopened at 375 | open |
| OP-8 | P1 | **No visible result after Confirm Reset in the pop-up.** It persisted (a fresh load of `/rentals/888/reset` reads "Reset job: Complete", Ready 2), but the modal stays open, the step still reads "Reset Open", Confirm stays enabled and no toast or status appeared. The route's "Complete Reset" also stays enabled once the job is Complete. Whether a second press records a second completion was not tested. | #888 | open |
| OP-9 | P1 | **Stale Reset state once, after an in-app redirect.** After Complete Reset on `/rentals/716/reset` redirected to Booking Detail, opening Cleaning & Reset there showed "0 / 3 Ready, 2 waiting" while the route (fresh load) read Complete. Seen once; not re-reproduced; cause not traced. | #716 | open — needs a trace of which read the pop-up uses |
| OP-10 | P2 | Copy contradicts the 24 Oct ruling: Reset labels its READY tile "Ready to rent" and its timeline "0 of 2 units restocked and ready for dispatch" while the unit is already AVAILABLE (OP-11). | `ResetWorkspace` text; `RULINGS-2026-10-24.md` | open — copy only, but it states the rule the ruling retired |
| OP-11 | info | **Return → availability, in the mock:** after Return was confirmed on #716 with Reset "Waiting 2", asset `EQ000234` read "1 Available" in Inventory and its unit `EQ000234-U01` read AVAILABLE; completing Reset left the booking at Returned. This matches `RULINGS-2026-10-24.md` at the read side. **The database is not checked here** (`check:lifecycle` not run) and the ruling itself records that the DB still holds the unit after a *partial* Return; no partial Return was run. | #716, `EQ000234` | information |
| OP-12 | P2 | Fast paths satisfy gates that describe physical checks: Quick Pack marks every unit packed, verifies all six cinema-kit dependencies and counts a photo; Check In All sets every condition to "Good" (so "every received item carries a condition" cannot fail); Quick Reset All marks Cleaning and QC done in one tap. The tap-budget doctrine (R-39) and the audit's "cleaning and QC separately trackable" pull in opposite directions here. | `PackingWorkspace.tsx:1042`; Return panel after Check In All; Reset after Quick Reset All | **decision** |
| OP-13 | P2 | The same workspace is worded differently in the pop-up and on its route: "Confirm Reset" / "Complete Reset", "Reset All" / "Quick Reset All", "Select All" / "Select All Visible"; at 1024 the Return button reads "Check In All Clean", at 1280 "Check In All". | §9.1 | open |
| OP-14 | P2 | Booking Detail (#888, Returned, balance due) draws two "Quick Actions" cards and two "Record Payment" buttons. | DOM count: 2 headings, 2 buttons | open |
| OP-15 | P3 | The signature modal's mode labels carry emoji ("✍️ Draw on Glass", "⌨️ Type Legal Signature"). No written rule bans them, but `RULINGS-2026-10-08.md` removed the 🔒 emoji from the stage tabs and the login screen's own comment says "zero emojis". | `SignOnGlassModal.tsx:400-401` | open |
| OP-16 | P3 | On a desktop open the docked panel starts at y=226 and its footer is still below the fold until the page is scrolled about 145px; only non-desktop widths scroll the panel into view. After OP-1 that is one short scroll instead of a scroll to the end. | `OperationsQueues.tsx:587` | open — a tap-budget item |
| OP-17 | P3 | The Evidence route for an *On Rent* booking offers "Switch to Packing Workspace" (packing is long complete). Not followed. | `/rentals/864/evidence` | open |

**Working as designed, worth keeping:** the honest "Override unavailable" and "this screen shows no amounts… do not tick a money gate you cannot certify" text on Handover (it states the open `TODO(decision)`s instead of faking a control); the "Still needed: … (Jump)" strip beside every disabled Confirm; the inline error for an empty signature; the unsaved-work guard; Warehouse seeing pass / fail with no figure.

### 9.3 Not driven in step 2

Partial Return and Not-Returned reasons; Damaged / Lost with description and photo; Handover with the payment or deposit gate unmet; Packing with a missing item and its reason length (`WORKFLOWS.md` §2.1 says ≥4 characters, the UI says ≥10; the UI is stricter and the code was not checked); scanner and camera paths; the Evidence workspace itself; the Today and Rentals-header launchers; Technician, Accounts and Driver; offline and reconnect; Nepali strings; a real keyboard (Tab order, Escape, focus return); light/dark beyond the three measured contrast cases; tablet portrait; any hosted or database behaviour.

### 9.4 OP-5 follow-through (26 Oct 2026) — the signature screen

Decided by Claude under `CLAUDE.md` §15 after Babin said "you decide"; logged in `RULINGS-2026-10-26.md` (OP5-1 … OP5-4). No migration, no role widened.

| File | Change |
|---|---|
| `modals/SignOnGlassModal.tsx` | Consent line now reads "I confirm the statement above and sign it with my own name. Your name and the time of signing are recorded against booking N." The "legally binding", "IP telemetry", "permanently associated" and "Digitally certified" wording is gone. The name never defaults to the client company or to "Warehouse Staff". |
| `HandoverWorkspace.tsx`, `ReturnWorkspace.tsx` | Receiver and Returning person start blank; Warehouse staff starts as the signed-in operator. Handover sends a **drawn** signature's image (a typed one sends none) and says in its success message when the image was not saved. |
| `actions/rentals/floorVerb.ts` | `writeSignatures` uploads a drawn image first (`Pickup / Delivery` evidence, stage `Pickup`, in the handover session) and links it through `signature_evidence_file_id`. Best-effort: the row is written either way; the result's `signatureImages`, a line in the session notes and the toast report a miss. `SIGNATURE_IMAGE_REQUIRED = false` is the one switch. |
| `lib/signatureImage.ts` (new) | Decodes the canvas PNG data URL; refuses anything that is not a PNG under 512 KB. |

**Verified.** `floorVerbs.test.ts`: 5 new cases, 4 fail against the old `floorVerb.ts`; `SignOnGlassModal.copy.test.tsx`: 7 cases, 6 fail against the old modal; `signatureImage.test.ts`: 4 cases. `tsc` 0 errors; eslint 0 on the eight touched files; `vitest` on `src/actions`, `src/modules/rentals`, `src/modules/operations`: 114 files, 1,614 tests pass. In the mock browser (Owner, 1280×800): the receiver modal opened blank with the new wording and no old claim; saving with no name was refused inline; after a drawn receiver and warehouse signature the handover completed to On Rent, the toast said "A drawn signature image was not saved; the signer's name and the time were recorded.", both `signatures` rows carried the typed names with no image link, and the session notes held "Signature image not stored (Receiver): Evidence upload requires an authenticated live backend" and the same for Warehouse staff.

**Not verified.** A real upload: the mock has no storage, so the success path (image saved, id linked, `evidence_files` and `evidence_references` rows written) is covered by unit tests with the upload mocked, not by a real bucket or a real database. Return was not driven after the default-name change (the modal tests cover the behaviour; the Return workspace edit is one expression). `check:pglite` and `check:lifecycle` were not run (no migration changed, and the lifecycle script does not exercise this TypeScript).

**Still open from OP-5:** Return signatures are text in the session notes (no row, no image); legal wording and image retention need counsel; IP and device capture need a server-side path; the consent checkbox is pre-ticked; there is no correction path for a wrong signature.

### 9.5 OP-6 follow-through (27 Oct 2026) — Coordinator is not on the floor

Chosen by Babin (option A) after the options and a recommendation; logged in `RULINGS-2026-10-26.md` (OP6-1 … OP6-7). No migration, no policy changed, no role widened.

| Where | Change |
|---|---|
| `docs/PERMISSIONS.md` | §3 grid: Coordinator "◐ C9" on the four operation rows; §3.1 new **C9**; §4.2 `rental.pack/pickup/return/reset` now "M+ · Warehouse / Floor" with Coordinator "no"; Coordinator role line; §16 **V-8** marked Coordinator-fixed, Technician-open. |
| `docs/WORKFLOWS.md`, `docs/pages/14_booking_detail.md`, `docs/pages/25_operations.md` | Handover row no longer names Coordinator; two catalogue notes that said the launcher had no role gate. |
| `lib/operationsShell.ts` | `operationRoleGate(role, surface)` — one question for the four operations and Evidence; reads `rbac`, adds no rule. |
| `operations/OperationRoleGate.tsx` (new) | `OperationRoleRefusal` (reason + "Open booking N") and `OperationRoleGate` (wraps a route). |
| `OperationsShell.tsx` | Pop-up, docked panel and every stepper step: refusal instead of the workspace (not mounted); Confirm disabled. |
| `OperationsQueues.tsx` | Rows show "Open booking" with the reason for a refused role, in the table and the phone cards; a one-line notice; `requestDock` is the single opening path, so J/K + Enter is covered. |
| `App.tsx` | The five floor routes wrapped in `OperationRoleGate`. |
| `BookingOperationsMenu.tsx` | Uses the same gate; no one-tap shortcut to a step the role cannot perform. |
| `scripts/ui-surface-manifest.mjs` | Treats `OperationRoleGate` as a wrapper so the route inventory still names the workspaces. |

**Verified.**
- Tests: new `operationRoleGate.test.ts` (9 roles × 5 screens), `permissionsDocFloor.test.ts` (reads the §3 grid and requires it to equal `rbac`), `floorRoutesGated.test.ts` (all five routes wrapped), 5 shell cases, 8 queue / route cases, 3 menu cases. Against the previous code and the previous `PERMISSIONS.md`, all five files fail (22 failures); the remaining cases are Warehouse / Owner guards that must pass either way. Two existing test files were corrected, not loosened: `OperationsShell.test.tsx` had no signed-in role at all, and `QuickOperationsPopUp.test.tsx` mocked `context/AuthContext`, a module that does not exist, so its role never reached the code.
- `tsc --noEmit` 0 errors; eslint 0 on the 13 touched files; `lint:shell`, `lint:ui-copy`, `check:contrast` (82/82), `check:ui-surface` (98 routes, current) pass. `vitest`: `src/modules/operations` 11 files / 163 tests; `src/modules/rentals`, `today`, `inventory/__tests__` and the rbac / gate / doc tests 72 files / 900 tests.
- Mock browser (seeded build, 1280×800; the mock has no Coordinator, so a row was added to its own overlay and removed after): as **Coordinator** the Operations queue showed 25 rows, each "Open booking" (102×44, reason in its title and accessible name), 0 verb buttons and the notice; clicking one went to `/rentals/818`; Booking Detail had no one-tap shortcut; all five floor routes showed "… is not available to your role" with the reason, "Open booking N" and "Back to Operations" and no workspace controls; Today's "Start Packing" opened the pop-up as a `role="dialog"` holding the refusal, no workspace controls and a disabled Confirm. As **Warehouse** the queue was unchanged (25 verb buttons, no links, no notice) and a row opened the docked panel with the workspace and Confirm.

**Not verified.** Owner and Technician were covered by tests, not by hand in the browser; Accounts and Driver by the gate matrix test only; a phone width and the dark theme for the new panel were not looked at; no hosted project, no real Coordinator account, no keyboard-only pass (scripted clicks do not move focus). The full suite was not re-run, and `check:pglite` / `check:lifecycle` were not run (no migration, no policy changed).

**Still open from OP-6:** **OP-6b** (Technician on the floor: `rbac` admits a Technician to Pack, Return and Reset; the database refuses all three, and the grid agrees with the database only on Pack — corrected 31 Oct, the first version said "code and DB allow it"; Pack is carried as the one known exception in `permissionsDocFloor.test.ts`); option C (front-desk Handover at the counter, needs a migration) and option D (read-only floor view) were not started; Evidence is closed to Coordinator with the other four, one wrapper to remove if a read-only evidence view is wanted.

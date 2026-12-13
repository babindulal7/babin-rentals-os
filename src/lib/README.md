# `src/lib/` — the engines

This is where business rules live: money, dates, booking status, permissions, availability,
pricing. Screens in `modules/` and actions in `actions/` call these; they should not
re-implement them. (Project rule: *pages never implement business logic — the engines own it.*
Rules in full: [`../../docs/PRODUCT_RULES.md`](../../docs/PRODUCT_RULES.md).)

Layer overview and read order: [`../README.md`](../README.md).

Most files are plain `.ts` with pure functions and a long header comment that explains why the
file exists and which ruling it follows. **Read the header first.** The index below is grouped
by theme; every one of the 155 top-level files in the folder (this README not counted) is listed (checked by
comparing this page with the directory listing).

## Sub-folders

| Folder | What it holds |
|---|---|
| [`queries/`](queries/README.md) | Database reads (one module per entity) and the `useList` / `useLoad` hooks |
| [`intel/`](intel/README.md) | Smart Intel Cards session store, timing, selectors, and the revenue-trend engine |
| `intelligence/` | Intelligence **Training Center**: offline golden-case evaluation, catalog quality scanner, data-feeding pipeline. Read only by `modules/intelligence/TrainingCenter.tsx` |
| `rentalIntelligence/` | Rental advisor engines (kit recommender, safety validator, quote explainer, checklist generator, monsoon rules, morning report, ...). Read by `BookingDetail.tsx` and `modules/rentals/intelligence/RentalIntelligenceDrawer.tsx`; `index.ts` re-exports the set |
| `shadow/` | "Shadow" advisory evaluators and fixtures plus `nepalTime.ts` (06:00–06:00 operating-day maths). Read by `modules/intelligence/ShadowIntelligenceReview.tsx` |
| `pdf/` | Hand-written PDF generator (`generatePdf.ts`), storage/export (`exportPdf.ts`), invoice PDF data mapping (`invoicePdfData.ts`) |
| `email/` | Transactional email client (`client.ts`, calls the `send-email` Edge Function; in-memory log in mock mode) and `templates.ts` |
| `edit/` | `useEditMode.ts` — inline edit hook |
| `__mocks__/` | The mock Supabase client and corpus used by `npm run dev:mock` (`client.ts`, `corpus.ts`, `storage.ts`, `engine.ts`, ...). `supabase.ts` imports it only in mock mode |
| `__tests__/` | Tests for the top-level files above (176 files) |

The three "intelligence" folders are **unrelated to each other** — see
[`intel/README.md`](intel/README.md) for what is what.

## Top-level files by theme

### Money, pricing and fees
| File | What it does |
|---|---|
| `money.ts` | The financial engine: integer paisa type, rounding, formatting, price breakdown |
| `moneyVisibility.ts` | Which roles may see money (the floor sees none) |
| `fieldGating.ts` | Field-level gating for cards and hover intel |
| `pricingPipeline.ts` | The canonical multi-step price calculation |
| `pricingStructures.ts`, `pricingStructureImport.ts` | Tiered/seasonal pricing structures and their CSV import |
| `rentalDraftPricing.ts` | Price persisted draft terms through the engine |
| `discount.ts`, `bookingDiscountRows.ts` | Discount engine and conversion of an applied discount into booking rows |
| `lateFee.ts` | Late-fee policy around the calculation in `money.ts` |
| `membershipCredit.ts` | Credit when a membership plan changes mid-term |
| `productDeposit.ts` | What a product itself asks as a deposit |
| `deliveryFeeGrid.ts`, `deliveryDistanceBand.ts` | Delivery fee grid (zone x vehicle class) and distance-band helpers |
| `kpiEngine.ts` | Shared KPI calculations so two screens do not show different totals |

### Dates and time
| File | What it does |
|---|---|
| `bs.ts` | The date engine: AD/BS conversion and formatting (BS is displayed, never stored) |
| `operationalDay.ts` | The operational "rental day" boundaries |
| `datePresets.ts`, `rentalDatePreset.ts` | Date-range presets and return-date choice using the billing engine |
| `rentalDays.ts` | Length of a booking in days |
| `rentalWindowParams.ts` | The availability window as URL parameters |
| `shortagePeriod.ts` | Day selection for shortage windows using the configured Nepal shift |
| `itemCountdown.ts`, `returnCountdown.ts` | Due-back countdown formatting |
| `format.ts` | Time-of-day and other display formatting |

### Booking and rental workflow
| File | What it does |
|---|---|
| `workflow.ts` | Status engine: stages, legality of moves, job names, flags |
| `status.ts` | Status colour/brand keys (colour tokens, never colour alone) |
| `gates.ts` | Gate registry and parser for gate errors raised by the database |
| `bookingTransition.ts` | Executor that applies a status transition |
| `bookingRules.ts` | Booking-rule settings such as the "allow overbooking" valve |
| `bookingQuery.ts` | The canonical single-booking detail query (see [`queries/README.md`](queries/README.md)) |
| `bookingLineTypes.ts` | Which booking lines are non-packable (service, sub-rental, manual) |
| `bookingTransportForm.ts` | Keep transport text readable when editing |
| `rentalActions.ts`, `rentalMoreActionsRegistry.ts`, `rentalOperationsWorkflow.ts` | Which action buttons a booking shows in each state |
| `rentalLifecycle.ts` | Which earlier stages a booking may be reverted to (the server rechecks stage, custody and branch) |
| `rebook.ts` | Re-book engine |
| `validation.ts` | Business validation across creation, gates and closure |
| `projectTypes.ts` | Project type, the single source of truth |
| `crewAssignment.ts` | Crew assignment rules (pay visibility) |
| `deliveryDispatchWorkflow.ts` | UI preview of the server-owned delivery transitions |
| `damage.ts` | Damage findings engine |
| `serviceDue.ts` | Preventive-service rule |
| `operationsShell.ts` | Shared item record engine and step gating for the Packing/Return popups |
| `evidenceStage.ts` | Mapping of evidence categories to operation stages |
| `recordEditor.ts` | Record editor engine (section-by-section saves) |

### Availability, stock and kits
| File | What it does |
|---|---|
| `availability.ts` | The availability engine |
| `availabilityEvaluation.ts` | Smart reservation and conflict evaluation |
| `bundleAvailability.ts`, `bundleCapacityView.ts` | Bundle availability by limiting component, and the sentence shown for it |
| `shortages.ts` | Over-committed products for a period |
| `externalHolds.ts` | External reservation holds during cutover |
| `kitBuildVerification.ts` | Outbound kit checklist and dependency guard |
| `smartEquipment.ts` | Equipment intelligence |
| `recommendations.ts` | Co-rented item recommendations |
| `productFamilies.ts` | Product family and variant grouping for the public catalogue |
| `inventoryViewPresets.ts` | Saved inventory views as a URL codec |

### Floor, scanning and printing
| File | What it does |
|---|---|
| `barcodeBurst.ts`, `scannerEvents.ts`, `scannerLookup.ts`, `scanToAddEquipment.ts` | Scanner input handling, events, lookup and "add by scanning" |
| `scannerFeedback.ts`, `acousticFeedback.ts`, `sound.ts`, `audioContext.ts` | Audio and haptic feedback |
| `floorPresence.ts`, `floorScanStorage.ts` | Multi-terminal presence and stored scan sessions |
| `labelPrinter.ts`, `printSlip.ts` | Thermal label and slip output |
| `gearListParser.ts` | Reads a pasted WhatsApp gear list into lines |

### Access, security and audit
| File | What it does |
|---|---|
| `rbac.ts` | Role capability checks (the engine behind `actions/core.ts`) |
| `auth.tsx` | Auth provider and session role |
| `mfaBoundary.ts` | MFA enforcement for money roles |
| `authAudit.ts`, `loginAudit.ts`, `audit.ts`, `exportAudit.ts` | Sign-in, new-device, general and export audit trails |
| `deviceSession.ts`, `staffSwitch.ts`, `devicePurge.ts`, `offlineIdentity.ts` | Name+PIN switching, purging device caches, offline identity |
| `secureStorage.ts` | Auth storage adapter for the Supabase client |
| `abuseProtection.ts` | Abuse protection for public endpoints |
| `devQuickLogins.ts` | Quick logins offered in `dev:mock` only |

### Data access, offline and sync
| File | What it does |
|---|---|
| `supabase.ts` | The one Supabase client (mock or live) |
| `dataAccess.ts` | Idempotent mutation wrapper (every write carries a client UUID) |
| `offlineQueue.ts`, `syncEngine.ts`, `syncContext.tsx`, `localStore.ts`, `network.ts` | Offline queue, sync loop, provider, IndexedDB cache, online status |
| `deterministicId.ts` | Same id for the same logical row on two offline devices |
| `schemaGuard.ts` | Boot-time schema-version guard |
| `safeStorage.ts` | Safe `localStorage` wrapper |
| `settingsStore.ts`, `settingsSync.ts` | Settings registry and its database side |
| `savedViews.ts` | Shared saved list views |
| `monitoring.ts` | Error reporting |
| `awayMode.ts` | Online-booking away mode |

### Imports, exports and seed data
| File | What it does |
|---|---|
| `csv.ts`, `zip.ts` | CSV parser and zero-dependency ZIP writer |
| `productImport.ts`, `clientImport.ts`, `clientImportRecovery.ts`, `bundleImport.ts` | CSV import validation and recovery |
| `cutoverReconciliation.ts`, `legacyUrlResolver.ts`, `legacyLocalExport.ts` | Cutover reconciliation, old-URL resolution, local legacy data export |
| `monthlyPack.ts` | Monthly accountant export pack |
| `seed.ts`, `seedCompact.ts` | Seed corpus generator (through the engines) and its compact SQL form |

### Client communication and documents
| File | What it does |
|---|---|
| `whatsapp.ts`, `whatsappActions.ts`, `whatsappTemplates.ts` | WhatsApp compose links (never an automatic send), what to offer, message templates |
| `clientMessageRegister.ts`, `push.ts` | Register of messages sent to clients; web push |
| `clientPortalEngine.ts`, `clientBookingsView.ts` | Client portal contracts and "my bookings" presentation |
| `documentShare.ts`, `documentStorage.ts`, `evidenceStorage.ts`, `expenseStorage.ts`, `imageCompression.ts` | Document sharing, private storage, photo upload |
| `phone.ts` | Phone number rule |
| `storeAnalytics.ts` | Privacy-compliant analytics for the public booking site only |

### Language
| File | What it does |
|---|---|
| `i18n.ts` | English / Nepali machinery |
| `glossaryStore.ts`, `glossarySync.ts`, `useSharedGlossary.ts` | Approved Nepali glossary edits and their sync |
| `languagePreferences.ts`, `languagePreferenceStore.ts`, `languageReadiness.ts` | Per-account language and readiness gate |

### Look and feel, layout and small UI helpers
| File | What it does |
|---|---|
| `breakpoints.ts`, `device.ts`, `textSize.ts`, `displayDensity.tsx`, `theme.tsx` | Breakpoints, capability detection, text size, density, theme |
| `headerRoom.ts`, `collapse.ts`, `menuFlip.ts`, `workspaceContext.tsx` | Header room check, remembered collapsed/expanded state, menu open-up/down rule, and the workspace context |
| `routePreload.ts`, `routeTargets.ts`, `inspectorNavigation.ts` | Route preloading and canonical paths; record traversal |
| `smartHover.ts`, `smartHoverLoaders.ts` | Smart Hover card logic and its preview loaders |
| `formForgiveness.ts` | Forms accept spaces and similar input slips |
| `cn.ts`, `utils.ts` | Class-name helpers (`cn.ts` has its own implementation; `utils.ts` wraps `clsx`) |
| `useFirstRun.ts`, `useNewRentalProgress.ts`, `usePwaInstall.ts` | Small hooks |
| `ProgressSummary.tsx`, `WelcomeOnboarding.tsx` | Two React components that live here rather than in `components/` |

## Adding a file

- Put a pure rule in the themed file closest to it; create a new top-level file only for a new
  concept. Give it a header comment saying what it owns and which ruling or spec it follows.
- Put the test in `src/lib/__tests__/` next to the others.
- If it reads the database, it probably belongs in [`queries/`](queries/README.md) instead.

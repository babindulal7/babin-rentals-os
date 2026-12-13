# Configuration coverage audit — CFG-01

**Dated audit, 12 Dec 2026.** This is a point-in-time measurement (`docs/00_READ_FIRST.md` Rule 3), not current
status after merge. Re-run the commands in §9 before repeating any count.

**Commit audited:** `main` at `bcc9b80` (merge of PR #585, 10 Dec 2026). **Method:** static reading of the code,
migrations and documents. Every finding cites file:line, and every consumer listed was opened, not only
matched by grep. **Not run:** typecheck, tests, `check:pglite`, `check:lifecycle`, browser. This session has no
`node_modules` and no package network, so no runtime claim is made here.

**Contract:** [`docs/architecture/CONFIGURATION_FIRST.md`](../architecture/CONFIGURATION_FIRST.md) ·
**Roadmap:** [`docs/plans/CFG_IMPLEMENTATION_ROADMAP.md`](../plans/CFG_IMPLEMENTATION_ROADMAP.md)

---

## 1. Headline

The platform is further along than a "hard-coded app". It already has a real settings table with append-only
history, money-hiding RLS and an idempotent write RPC (0158, 0238). It has database-enforced availability
settings (0240), a per-booking rental-day snapshot (0238) and several typed policy tables (pricing structures,
cancellation tiers, delivery grid, coupons). The gaps are of four kinds:

1. **Readers ignore the snapshot.** 16 call sites calculate rental days without the booking's stored day
   start, so a non-06:00 booking can show different Days on BookingDetail and on Packing, Return, Handover,
   Evidence, hover cards and reports (A001, §5).
2. **Settings that save but do nothing.** 9 of 32 registry keys have no consumer apart from the Settings
   screen. 6 of them carry a "Read by …" note naming a screen that does not read them (§4.1).
3. **UI and database disagree.** The approval-routing card writes a device-local key (`managerApprovalRouting`,
   default "standard"). The database enforces a different key (`managerApprovalsToOwner`, default on, 0266)
   (A032).
4. **Server not authoritative.** `set_setting` accepts any well-formed key and validates only
   `operationalDayStart`. VAT %, discount %, availability rule, deposit-skip and session timeout are validated
   or enforced only in the browser (F-1, A002, A005, A018, A025).

## 1a. Fix status — second pass, 12 Dec 2026 (branch `claude/cfg-fixes-20261212`)

The counts in §2 describe `main@bcc9b80` before these fixes. Rechecking each finding against
rulings changed three of them from "defect" to "as ruled".

| Finding | Result | Where |
|---|---|---|
| A001 rental-day snapshot ignored by 16 call sites | **Fixed.** 9 existing-booking readers use the stored start; 6 new-work readers use the current setting; a guard test blocks the bare form | commit "count existing bookings… (CFG A001)" |
| A032 approval-routing key mismatch | **Fixed** as ruled (R-22.8, default on). UI reads and writes `managerApprovalsToOwner` through `set_setting` | commit "approval routing… (CFG A032)" |
| §4.1 nine settings nothing reads | **Fixed.** `packingPhotosRequired` now drives the Packing gate; the other eight are read-only with the true reason; guard test added | commit "no control saves a value nothing reads" |
| F-5 device copy beats server default | **Fixed** for the four keys SQL reads itself; G1 rollout rule kept for the rest (RULING 2026-10-07) | commit "server-read keys follow the server default…" |
| F-6 rejected database rows silent | **Fixed:** reported | commit "server-read keys follow the server default…" |
| F-1 `set_setting` accepts any key, validates one | **Fixed in SQL, not applied:** `0293_settings_server_contract.sql` (N-5) | commit "set_setting accepts only registry keys…" |
| H001 advance rule in two places | **Guarded:** parity test; one policy table is still CFG-06 | commit "pin the TS and SQL advance rules together" |
| A005 deposit skip "client-only" | **As ruled, not a defect.** RULING 2026-10-06 / 0155: the toggle only offers the button; the database gate checks role and reason | — |
| A015 session timeout "client-only" | **As designed.** It is a per-device idle lock that never signs out, and the screen says so | — |
| H002 deposit "float multiply" | **Not a defect.** ×0.25 is exact in binary floating point and the result is rounded to a whole rupee | — |
| A001-d creation wizard built times in UTC | **Fixed:** `+05:45` and the current day start | commit "wizard counts days in Kathmandu time…" |
| N-1 change editor previewed VAT at a literal 13% | **Fixed in SQL, not applied:** 0294 returns `vat_rate`; the editor uses it | commit "change-booking read refuses Warehouse…" |
| **N-2 (new, Law 6)** `read_booking_for_change` admitted money-blind Warehouse and returned rates and charges | **Fixed in SQL, not applied:** 0294 admits the same four roles as `change_booking` | same commit |
| A002 VAT taken from the payload | **As ruled.** 0243 lets money-visible staff choose a booking's VAT rate; the rate is snapshotted | — |

**Still open after this pass**

| ID | What | Why not fixed here |
|---|---|---|
| A021 | `unitAvailabilityRule` is applied by the browser, not by the database reservation path | Needs a SQL design like 0240 and `check:lifecycle`; not safe without a database to test on |
| A001-b | `create_booking` accepts a caller-supplied `rental_day_start` without a role check (0238:183) | Permission question: CFG-D9 (O-53) |
| A001-c | Public cart and catalogue (`CartDrawer.tsx:96`, `publicCatalogueData.ts:221`) count days at 06:00 | Anonymous visitors cannot read `settings` (0158) and 0163 closed anonymous business RPCs: CFG-D10 (O-54) |
| H003–H021 | Hard-coded policies | Configurable by design in CFG-05 to CFG-14, not defects |

## 2. Counts

Counted from the matrix in §6, one count per matrix row. A row that groups keys (for example A018, A033) counts
once.

| Status | Meaning | Rows | Where |
|---|---|---|---|
| **Configurable end-to-end** | Persisted, validated, read by every consumer found | 17 | 11 in §6.1, 6 in §6.3 |
| **Partial** | Persisted, but a consumer, server validation or the snapshot is missing | 14 | 9 in §6.1, 4 in §6.3, H009 |
| **Unwired** | Persisted and editable, but nothing reads it | 8 (9 keys) | §6.1, list in §4.1 |
| **Conflict** | UI and database hold different keys for one rule | 1 | A032 |
| **Hard-coded policy** | A business choice living in code or SQL | 16 | §6.2 |
| **Duplicate** | A second copy of a value that has an owner elsewhere | 4 | H005, H006, H010, H018 |
| **Missing capability** | Asked for by the brief, not built | 16 | §6.4 |
| **Invariant** | Must not become a toggle | 12 | §7 |
| **Needs owner decision** | A conflict engineering may not resolve | 8 | CFG-D1 to CFG-D8 |

**Registry only** (`SettingKey` union, `src/lib/settingsStore.ts:36-83`): **32 keys**.

| Status | Keys | Count |
|---|---|---|
| Configurable | organisation name and description, VAT number, two contact numbers, pickup and return time, density, week start, language, turnaround, time between rentals, reset window | 13 |
| Partial | `operationalDayStart`, `vatRatePercent`, `staffDiscountPercent`, `lateNightDeliveryRupees`, `allowDepositSkipOnClose`, `overdueStopDays`, `crewPayoutTdsPercent`, `sessionTimeoutMinutes`, `unitAvailabilityRule` | 9 |
| Unwired | see §4.1 | 9 |
| Conflict | `managerApprovalRouting` | 1 |

The database also holds **4 keys outside the registry**: `managerApprovalsToOwner` (0266) and the three
`onlineBookingAway*` keys (0262).

## 3. Branch and PR reconciliation

| Item | Finding | Consequence for CFG |
|---|---|---|
| `main` | `bcc9b80`, 10 Dec 2026. Migrations `0001`–`0273` plus 4 timestamped files. Newest PROGRESS entry is dated 27 Nov | Base for CFG branches |
| `review/dec11-consolidated-release-20261211` | Ahead of main. Adds migrations 0274, 0278–0280, 0282, 0283 and Settings search (`settingsSearch.ts`). The ledger on that branch also claims 0275–0277 and 0281 | **Active release work.** CFG must not edit `src/modules/settings/sections/shared.tsx`, `System.tsx` or `BranchesWarehouses.tsx` until it merges. CFG migrations start at **0293 or later** |
| `review/dec11-reconciled-release-ui-sticker` | 2 commits on `bcc9b80`. Same migration set, plus Settings admin-entry tests | Same as above |
| `lane-c/settings-editable-permissions` (12 Nov) | "Editable role matrix and per-staff overrides (0233)". **Stale:** `main`'s 0233 is a different migration (`0233_extend_booking_and_resync_auth.sql`), and the branch diff removes about 17,000 lines that main has since added | **Do not base on it or cherry-pick it.** Read it as prior art for CFG-08 only. Its design (base role plus overrides) depends on decision CFG-D1 |
| PRs #594–#598 (named in the brief) | **Not verified.** The GitHub API returned 404 for this repository from this session, so open PRs could not be listed. The branches were read through git | Check their status before CFG-02 starts |
| `docs/plans/MIGRATION_LEDGER.md` on `main` | Claims stop at 0273. The release branch ledger goes to 0283 | Claim CFG numbers on top of the release ledger, not main's |

## 4. Settings infrastructure findings

| ID | Finding | Evidence | Risk | Fix (package) |
|---|---|---|---|---|
| F-1 | `set_setting` checks the key's *shape*, not membership. Any `^[A-Za-z][A-Za-z0-9]{0,63}$` key is stored. Only `operationalDayStart` is validated server-side | `0238_rental_day_start_setting.sql` (set_setting body, key and value checks) | An Admin session can store `vatRatePercent = 500`. The browser rejects it on read and silently falls back (F-6) | Server allowlist plus bounds generated from the registry (CFG-03) |
| F-2 | No revision or concurrency check. Two admins: last write wins | `set_setting` updates by key with no expected value | Silent overwrite | `expected_revision` parameter (CFG-03) |
| F-3 | No reason captured for money or security changes | `settings_history` columns (0158:62) | Weak audit for VAT and discount changes | Add `reason`, required by registry `sensitivity` (CFG-03) |
| F-4 | Values are scalar only (`settings_value_scalar` check) | 0158 table constraint | Correct for scalars. Rule lists need policy tables | Keep it. Rule tables per contract §3 |
| F-5 | A shared key with no database row falls back to *this device's old localStorage copy*, then to the code default | `settingsStore.ts:635-690` (`readSettings`, line 647) | Two devices can run different policies until someone saves the key | Read the server-resolved preset. Never take a shared value from localStorage (CFG-03, CFG-17) |
| F-6 | A remote row that fails validation is dropped silently, and the default is used | `settingsStore.ts:593` `applyRemoteSettings` → `coerce` | A tightened spec can loosen a policy with nobody told (the file's own comment describes the case) | "Needs attention" state; `failMode: block` for money and availability (CFG-03) |
| F-7 | The "Read by …" notes on the Settings screen are free text and untested. 6 are false (§4.1) | `sections/System.tsx:176-192`, `sections/Financial.tsx:78-152` | Owner believes a gate is on when it is not (Law 16) | Registry `consumers` plus a test that each consumer imports the key (CFG-02) |
| F-8 | One edit rule for every key: Owner or Admin | `set_setting` role check (0238, ruling B26) | No per-key edit permission; Admin can change VAT | Registry `editCapability` (CFG-03); decision CFG-D8 |
| F-9 | Location override is limited to `operationalDayStart` and hard-coded in SQL | `0158_settings_table.sql:91` | Correct as an opt-in. Not yet data-driven | Registry `scopes`, generated into SQL (CFG-02, CFG-03) |
| F-10 | Read access is sound: staff only, with money keys hidden from money-blind roles. History is Owner, Admin and Manager only | `0158_settings_table.sql:133-137` | — | Keep |

### 4.1 Registry keys with no consumer outside the Settings screen

Each was searched across `src/` and `supabase/` by key name and by helper function. Tests and mocks were
excluded.

| Key | What the screen claims | What actually happens |
|---|---|---|
| `packingPhotosRequired` | "Read by PackingWorkspace", "Zero turns the gate off" | PackingWorkspace never reads it. The evidence minimum is the constant `EVIDENCE_MIN_PHOTOS_PER_CASE = 1` (`src/data/handover.ts:342`) |
| `packingTreeGrouping` | "Read by PackingWorkspace" | Not read |
| `evidenceRetentionDays` | "Read by EvidenceWorkspace", "how long a photo file is kept" | Not read. No retention job exists |
| `paymentTermsDays` | "Read by Create Invoice's due date" | Not read. Due dates come from the per-client `clients.payment_terms` label (`src/lib/__mocks__/client.ts:1059` mirrors the live mapping) |
| `crewCoordinationFeeRupees` | "Read by Crew Assist's payout ledger" | Not read. Crew uses the constant `FEE_PER_CREW_DAY_PAISA = rupees(1000)` (`src/data/crew.ts:401`, imported by `src/lib/queries/crew.ts:11`) |
| `latePaymentPercentPerMonth` | "Interest on an overdue invoice" | Not read. No interest calculation exists |
| `passwordPolicy` | "Min 12 chars, mixed case, number, symbol. 90-day expiry" | Not read. Password rules live in Supabase Auth configuration, outside the app |
| `dateFormat` | "AD line under every BS line" | Not read |
| `decimalPlaces` | "Whole rupees unless an amount carries paise" | Not read. Formatting is fixed in `money.ts` |

## 5. Rental-day boundary: every call site (CFG-A001 evidence)

`rentalDaysBetween(pickup, return, startMinutes = 360)` (`src/lib/rentalDays.ts:116-131`) defaults to 06:00
when no boundary is passed. The database snapshots each booking's boundary (`bookings.rental_day_start`,
0238). `create_booking` resolves branch → org → 360 (0238:182-195).

| Call site | Passes boundary? | Context | Correct source |
|---|---|---|---|
| `modules/rentals/BookingDetail.tsx:1465, 2010, 2328, 4279` | ✓ `booking.rentalDayStart ?? 360` | Existing booking | Snapshot ✓ (fallback should not be a literal) |
| `modules/rentals/booking/useNewRentalPricing.ts:287` | ✓ setting | New booking | Setting ✓ |
| `modules/rentals/booking/newRentalUtils.ts:110` | ✓ setting | New booking | Setting ✓ |
| `modules/rentals/PackingWorkspace.tsx:468` | ✗ | Existing booking | Snapshot |
| `modules/rentals/ReturnWorkspace.tsx:482` | ✗ | Existing booking | Snapshot |
| `modules/rentals/HandoverWorkspace.tsx:771` | ✗ | Existing booking | Snapshot |
| `modules/rentals/EvidenceWorkspace.tsx:622` | ✗ | Existing booking | Snapshot |
| `lib/smartHoverLoaders.ts:226, 266` | ✗ | Existing booking (hover card) | Snapshot |
| `lib/queries/rentalReports.ts:154` | ✗ | Existing booking (reports) | Snapshot |
| `modules/crew/BookCrewFlow.tsx:101` | ✗ | Existing booking (crew days) | Snapshot |
| `modules/rentals/actions/DuplicateRentalDialog.tsx:96` | ✗ | New booking from old | Current setting |
| `components/ui/creation/CreationWizard.tsx:112` | ✗ | New work | Current setting |
| `booking/components/CartDrawer.tsx:96` | ✗ | Public booking cart | Current setting (public read path needed) |
| `marketing/publicCatalogueData.ts:221` | ✗ | Public price display | Current setting (public read path needed) |
| `lib/rentalDraftPricing.ts:15` | ✗ | Draft pricing | Current setting |
| `lib/rentalDatePreset.ts:15` | ✗ | Date preset | Current setting |
| `actions/crew/bookCrew.ts:67` | ✗ | Crew days from call and wrap times | Snapshot of the parent booking |
| `lib/queries/quoteEditor.ts:65` | ✗ | Crew-day fallback when editing an existing quote | Snapshot |

Duplicated 06:00 constants: `rentalDays.ts:96` (360), `operationalDay.ts:41,44`, `shadow/nepalTime.ts:11`
(`NEPAL_DAY_BOUNDARY_HOUR = 6`), and the `?? 360` literals in BookingDetail.

**Second finding:** `create_booking` accepts a caller-supplied `rental_day_start` with no role check (0238:183).
The value is constrained to quarter hours, but any caller that can create a booking can choose it. An override
should be an authorised, audited action (contract §4).

## 6. Coverage matrix

Columns follow the brief. "Hist." is historical treatment. Risk uses P0 to P3:

- **P0:** money, availability or permission, wrong today or one step from wrong.
- **P1:** a business rule unenforced, or a misleading control.
- **P2:** consistency or audit.
- **P3:** cosmetic.

### 6.1 Registry keys (`src/lib/settingsStore.ts`)

| ID | Setting | Current source & value | Status | Scope | Consumers | Hist. | Risk | Proposed action | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| CFG-A001 | Rental-day start `operationalDayStart` | `'06:00'`; 15-minute choices; server-validated; branch override allowed | Partial | Org, branch, booking snapshot | create_booking ✓, BookingDetail ✓, New Rental ✓; 16 sites ✗ (§5) | Snapshot `bookings.rental_day_start` ✓ | **P0 financial** | Thread snapshot into floor and report queries; ban the 2-argument call outside new-booking engines (lint + test); role-check caller override | `settingsStore.ts:313`; 0238:1-30, 182-195; §5 |
| CFG-A002 | VAT rate `vatRatePercent` | `13`; client 0–100 check; money key | Partial | Org | New Rental pricing, rail, summary, duplicate | Snapshot `bookings.vat_rate` ✓ | **P0 financial / legal** | Server bounds; `create_booking` verifies or derives the rate instead of trusting the payload (0243:175-213); remove the 13 duplicates (H005) | `settingsStore.ts:135`; 0249:21-28; 0243:175-213 |
| CFG-A003 | Staff discount `staffDiscountPercent` | `20`; money key | Partial | Org | `pricingPipeline.ts:281`, New Rental | Discount rows stored per booking | P1 | Server bounds; remove the `?? 20` literal | `settingsStore.ts:226`; `pricingPipeline.ts:281`; 0202 |
| CFG-A004 | Late-night delivery `lateNightDeliveryRupees` | `0` = not set; money key | Partial | Org | `LateNightDeliveryCharge.tsx:43` | Line on booking | P2 | Server bounds. 0249 is written, not applied (ledger) | `settingsStore.ts:172`; 0249 |
| CFG-A005 | Deposit skip on close `allowDepositSkipOnClose` | `'Off'`; money key | Partial | Org | `closeRental.ts:441` (client), BookingDetail | — | P1 (Law 5 flow) | Enforce in the close transition RPC, not only the action | `settingsStore.ts:249`; `closeRental.ts:435-441` |
| CFG-A006 | On-stop threshold `overdueStopDays` | `30` days; money key | Partial | Org | Clients directory, ClientDetail, `data/clients.ts:1079` | Derived live | P2 | Server-side derivation, shared with R-25.4 automation | `settingsStore.ts:212` |
| CFG-A007 | Payment terms `paymentTermsDays` | `14` | **Unwired** | Org | none (§4.1) | — | P1 misleading | CFG-D6: wire it as the default for new clients, or remove it | `settingsStore.ts:182`; `Financial.tsx:131` |
| CFG-A008 | Late payment interest `latePaymentPercentPerMonth` | `1.5` | **Unwired** | Org | none | — | P2 | CFG-D6; needs accountant | `settingsStore.ts:232` |
| CFG-A009 | Crew coordination fee `crewCoordinationFeeRupees` | default from `FEE_PER_CREW_DAY_PAISA` (Rs 1,000) | **Unwired** + duplicate | Org | none; crew reads the constant | Crew line | P1 | Point crew queries at the setting; snapshot it on the crew line | `settingsStore.ts:154`; `data/crew.ts:401`; `queries/crew.ts:11,39` |
| CFG-A010 | Crew TDS `crewPayoutTdsPercent` | blank = not set | Partial | Org | `CrewBooking.tsx:257`, `crewTdsReport.ts:73` | Not snapshotted | P2 legal | Server bounds; snapshot on the payout; accountant (O-5) | `settingsStore.ts:140` |
| CFG-A011 | Organisation name and description | `'Babin Rentals'`, description | Configurable | Org | invoice header, documents, WhatsApp, closing | Printed documents keep their text | P3 | Registry metadata only | `settingsStore.ts:114-119`; `queries/invoiceCompany.ts` |
| CFG-A012 | VAT/PAN number `vatNumber` | `'623587106'`; 9-digit check | Configurable | Org | invoice header | Posted invoices keep it | P2 legal | Server validation | `settingsStore.ts:120`; legacy correction at `settingsStore.ts` (readSettings) |
| CFG-A013 | Contact numbers `businessPhone`, `ownerWhatsappNumber` | blank | Configurable | Org | WhatsApp templates, digest, documents | — | P2 privacy (owner number readable by all staff) | `sensitivity: contact`; restrict reading the owner number | `settingsStore.ts:472, 490`; 0158:133 |
| CFG-A014 | Default pickup and return time | blank (HH:mm) | Configurable | Org | WhatsApp actions, BookingDetail, share | — | P3 | Branch override candidate | `settingsStore.ts:513-514` |
| CFG-A015 | Session timeout `sessionTimeoutMinutes` | `0` = off | Partial | Org | `lib/auth.tsx` (client timer) | — | P1 security | Server-side session lifetime, or label it "this device" | `settingsStore.ts:263`; `auth.tsx:908` |
| CFG-A016 | Password policy `passwordPolicy` | `'Strict'` | **Unwired** | Org | none | — | P1 misleading security claim | Read-only, showing the real Supabase Auth policy; CFG-D6 | `settingsStore.ts:275`; `System.tsx:230` |
| CFG-A017 | Density | `'Comfortable'` | Configurable (device) | Device | 20+ screens | — | — | Keep as a device preference | `settingsStore.ts:276, 563` |
| CFG-A018 | Date format, decimal places | `'D MMM YYYY'`, `'0 (2 when paise exist)'` | **Unwired** (2 keys) | Org | none | — | P3 | CFG-D6; decimal places probably invariant (money.ts) | `settingsStore.ts:277-278` |
| CFG-A019 | Week start `weekStarts` | `'Sunday'` | Configurable | Org | `data/today.ts:926`, CrewBooking | — | P3 | — | `settingsStore.ts:283` |
| CFG-A020 | Language | per user | Configurable (user) | User | i18n; separate store | — | — | Keep outside shared policy | `settingsStore.ts:292`; `languagePreferences.ts` |
| CFG-A021 | Unit availability `unitAvailabilityRule` | `'Condition only'` | Partial | Org | `availability.ts`, `queries/availability.ts`, `productAvailability.ts` (client) | Existing reservations untouched | **P0 availability** | The database reservation path does not read it. Enforce in SQL like 0240, or label it advisory | `settingsStore.ts:352`; no SQL reader |
| CFG-A022 | Turnaround `rentalTurnaround` | `'Same-instant handover allowed'` | Configurable | Org | client availability + 0240 SQL | Existing reservations unchanged (0240 header) | P2 | Registry metadata; parity test | `settingsStore.ts:371`; 0240:31-57 |
| CFG-A023 | Time between rentals `timeBetweenRentals` | `'Account-wide'`; per-product prep and cleaning minutes | Configurable | Org, product | 0240 `get_effective_rental_window` | Unchanged | P2 | — | `settingsStore.ts:383`; 0240 |
| CFG-A024 | Packing tree grouping | `'Bundle, then category'` | **Unwired** | Org | none | — | P2 | Wire into PackingWorkspace or remove | `settingsStore.ts:390` |
| CFG-A025 | Packing photos required | `1` | **Unwired** | Org | none; the constant `= 1` is used | — | P1 (claimed gate) | Wire into the Complete Packing gate, server-side | `settingsStore.ts:408`; `data/handover.ts:342` |
| CFG-A026 | Evidence retention days | `0` = keep | **Unwired** | Org | none | Evidence rows kept (Law 3) | P1 (claimed retention) | Needs a storage retention job; decision on legal hold | `settingsStore.ts:431` |
| CFG-A027 | Reset "Needed next" window | `4` h | Configurable | Org | `ResetWorkspace.tsx:519` | — | P3 | — | `settingsStore.ts:451` |
| CFG-A032 (fixed 12 Dec) | Manager approvals routing | **UI:** `managerApprovalRouting = 'standard'`, written to localStorage only. **DB:** `managerApprovalsToOwner = true` (0266) | **Conflict** | Org | UI: `modules/rentals/modals/ExtendRentalModal.tsx:62`, `modules/approvals/ApprovalsInbox.tsx:319` (via `readManagerApprovalRouting`, `settingsStore.ts:735`); `rbac.ts:220, 234` and `damage.ts:74` default to `standard`. DB: `auth_can_approve_damage`, `auth_can_approve_late_fee_waiver` | — | **P0 permission** (P3/N-3: UI may offer what the DB refuses) | CFG-D4. Then: one key, written through `set_setting`, read by both sides | `settingsStore.ts:515`; `ManagerApprovalRoutingCard.tsx:23,31`; 0266:20-80 |
| CFG-A033 | Online booking away mode (3 keys) | via `set_online_booking_away` | Configurable | Org | `submit_booking_request`, portal | — | P3 | Register in the registry as server-owned keys | 0262:12-140 |

### 6.2 Hard-coded business policy and duplicates

| ID | Rule | Current source & value | Status | Scope | Consumers | Hist. | Risk | Proposed action | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| CFG-H001 | Advance required | ≤ Rs 5,000: full · ≤ Rs 10,000: Rs 5,000 · above: 50%, whole rupee | Hard-coded **in two places** | Org | client `calculateAdvanceRequired`, pro-forma; server `calculate_advance_required` (payment intents) | Advance amount stored on the intent | **P0 financial** | Advance-policy table (tiers) read by both engines; parity fixture; snapshot the rule revision | `pricingPipeline.ts:165-182`; `0258_payment_intents_and_fonepay.sql:78-96` |
| CFG-H002 | Recommended deposit | max(Rs 10,000, 25% of gear), computed as a **float** multiply | Hard-coded | Org | `pricingPipeline.ts:532` | Deposit stored | P1 (also float in a money path) | CFG-D5 against per-product deposit (R-24.4); integer arithmetic | `pricingPipeline.ts:470-482` |
| CFG-H003 | Discount stacking cap | 25% when stacking | Hard-coded | Org | `applyDiscounts` | Discount rows stored | P1 | Policy value with preset 25 | `pricingPipeline.ts:23, 448` |
| CFG-H004 | Women DoP/director discount | 5% | Hard-coded | Org | pricing steps 6 | Stored | P2 | Discount-rule row in the CFG-05 rule table | `pricingPipeline.ts:25, 266, 394` |
| CFG-H005 | VAT default duplicates | `DEFAULT_VAT_RATE_PERCENT = 13`, `VAT_PERCENT = 13` | Duplicate | — | pipeline fallback, seed | — | P1 (a fallback can mask a missing setting) | Remove; read the registry; fail closed | `pricingPipeline.ts:24, 523`; `seed.ts:87` |
| CFG-H006 | Staff discount fallback | `?? 20` | Duplicate | — | pipeline | — | P2 | Remove | `pricingPipeline.ts:281` |
| CFG-H007 | Late-fee bands | ≤ 30 min grace: 0 · < 2 h: half day · ≥ 2 h: full days | Hard-coded (ruled "locked bands") | Org | `lateFee()` | Fee is a suggestion; applied or waived | P1 | Policy values (grace, half-day cut-off) with preset; keep "suggested, never auto-applied" | `money.ts:378-385`; `lateFee.ts:1-40` |
| CFG-H008 | Damage approval threshold | Rs 25,000 (numeric rupees literal in SQL) | Hard-coded | Org | `auth_can_approve_damage` | — | P1 | Threshold in a typed money setting; read by SQL | `0266_manager_approvals_to_owner.sql:57-66` |
| CFG-H009 | Cancellation fee matrix (Option A) | DB table `cancellation_fee_tiers` **and** a hard-coded `OPTION_A_ROWS` on the Settings card | Partial + duplicate | Org | `cancelRental.ts`, `queries/cancellationFeeTiers.ts`, card | Fee on the cancelled booking | P1 (two sources) | The card renders from the table; tier editor with effective dates | `0212_cancellation_fee_tiers.sql`; `CancellationFeeTiersCard.tsx:15, 98` |
| CFG-H010 | Rental-day 06:00 duplicates | 360 / `'06:00'` / hour 6 in four modules | Duplicate | — | see §5 | — | P0 (via A001) | One constant (the preset); readers use snapshot or setting | `rentalDays.ts:96`; `operationalDay.ts:41,44`; `shadow/nepalTime.ts:11` |
| CFG-H011 | Standard crew day | 8 hours (overtime basis) | Hard-coded | Org | timesheet | — | P2 | Crew policy; OPEN_DECISIONS §18 still open | `queries/timesheet.ts:35` |
| CFG-H012 | Evidence and damage photo minimums | 1 photo; damage description ≥ 10 chars | Hard-coded | Org | handover evidence, damage | — | P2 | Photo minimum → setting (merges with A025); description length stays invariant-like (P6) | `data/handover.ts:342`; `damage.ts:45, 48` |
| CFG-H013 | Document number formats | `B-`, `C-`, `INV-` …, padding, year flag | Hard-coded (migration only) | Org | `next_document_number()` | Issued numbers never change (Law 7) | P2 | Prefix/format editor for **future** numbers only; monotonic invariant kept | `0007_admin_security.sql:349`; `0055_ruled_identifier_formats.sql:68`; 0085; 0151 |
| CFG-H014 | Settings edit role | Owner and Admin for all keys | Hard-coded | Org | `set_setting` | — | P1 | Per-key edit capability (contract §3.1); CFG-D8 | 0238 set_setting role check |
| CFG-H015 | Money-key list, overridable-key list | SQL immutable functions | Hard-coded (correct pattern, wrong source) | — | `set_setting`, RLS | — | P2 | Generate from the registry; parity test | 0249:21-28; 0158:91 |
| CFG-H016 | Role arrays outside `rbac.ts` | 48 literal role arrays in 34 `src/` files; 77 migration files test `auth_user_role() in (…)` | Hard-coded permissions | Org | actions, queries, modules | — | P1 (drift between copies) | Route UI checks through `rbac.ts` capabilities; SQL through `auth_can_*` functions (CFG-08) | `rg "\['(Owner|Admin|Manager)', '" src` (§9) |
| CFG-H017 | Booking stages | Quote → Booked → Packed → On Rent → Returned → Closed; forward-only, no skipping | Hard-coded (currently a rule) | Org | `workflow.ts`, `apply_booking_stage_transition` | — | P1 | CFG-D2; optional stages only as supported transitions with the same inventory effects | `workflow.ts:38, 71`; `types/database.ts:116-122`; 0094 |
| CFG-H018 | Crew coordination fee constant | Rs 1,000 per crew-day | Duplicate of A009 | — | crew queries | — | P1 | Merge into A009 | `data/crew.ts:394-401` |
| CFG-H019 | Promotions date basis | Kathmandu calendar date | Hard-coded (correct) | — | pipeline | — | — | Keep; becomes timezone metadata if multi-region (CFG-D7) | `pricingPipeline.ts:27-38` |
| CFG-H020 | Monsoon fees (intelligence) | `MONSOON_STANDARD_FEES` | Hard-coded, advisory only | — | rental intelligence (advisory, R-25.6) | — | P3 | Leave; advisory module | `rentalIntelligence/monsoonEngine.ts:35` |
| CFG-H021 | Payment method list | seven labels (O-21 open) | Hard-coded | Org | payment entry | Method stored on payment | P2 | Method list as a policy table after O-21 | `docs/OPEN_DECISIONS.md` §21 |

### 6.3 Policy tables that already exist

| ID | Table | Built | Status | UI | Risk | Proposed action | Evidence |
|---|---|---|---|---|---|---|---|
| CFG-T001 | `pricing_structures`, `pricing_structure_tiles`, `pricing_rulesets`, `pricing_rules` | 0160 plus engine `pricingStructures.ts` | Partial: quote model and import target; **not wired** into booking amounts (`create_booking` takes the caller's per-day rate) | Import only | P1 | **Basis for CFG-05.** Wire through `price_breakdown`, as 0160's header plans. No new engine | `0160_pricing_structures.sql:1-40` |
| CFG-T002 | `cancellation_fee_tiers` | 0212 | Configurable in DB; card duplicates it | Read-only card | P1 | See H009 | 0212 |
| CFG-T003 | Delivery zones, vehicle fee grid, distance bands | 0189, 0245–0248 | Configurable (Owner and Manager write, O-29) | Settings cards | P2 | Registry entry; effective dates | ledger rows 0245–0251 |
| CFG-T004 | `coupons`, `coupon_redemptions` | 0006, 0037 | Configurable | Marketing | P2 | Join the discount rule table as one rule kind | 0006; `actions/marketing` |
| CFG-T005 | `membership_plans`, `client_memberships` | 0005 | Table exists; **no `src/` reader** (plans come from mock data) | none | P1 | CFG-10; plan content is O-9 | 0005; `data/membership.ts` |
| CFG-T006 | `notification_templates`, `automation_rules` | 0008 | Tables exist; no `src/` reader | none | P2 | CFG-12 | 0008 |
| CFG-T007 | `notification_preferences` | — | Configurable (per user) | `NotificationPreferencesControl.tsx` | P3 | Keep | `queries/notificationPreferences.ts` |
| CFG-T008 | Product `prep_time_minutes`, `cleaning_time_minutes`, overbooking flag | 0240, 0252 | Configurable, DB-enforced | Product form | — | Registry entry (product scope) | 0240, 0252 |
| CFG-T009 | `clients.approved_credit_limit`, `clients.payment_terms` | 0005, 0038 | Configurable per client, Owner/Admin/Accounts write | Client record | P2 | Org default plus client override resolver (A007) | 0005:162-164 |
| CFG-T010 | `intel_field_definitions` (custom fields) | 0143 | Configurable for intelligence notes only | Intel | P3 | Pattern for CFG-09/10 custom fields | 0143 |

### 6.4 Missing capabilities (asked for by the brief)

| ID | Capability | Status today | Package |
|---|---|---|---|
| CFG-M001 | Settings registry metadata (category, aliases, scope, consumers, capability) | Partial: search exists only on the release branch | CFG-02 |
| CFG-M002 | Server allowlist, bounds, revision, reason | Missing (F-1 to F-3) | CFG-03 |
| CFG-M003 | Draft, publish, effective date, rollback | Missing | CFG-15 |
| CFG-M004 | Policy revision ids on transactions | Missing (snapshots of values only) | CFG-15 |
| CFG-M005 | Hourly or calendar-day rental modes | Missing (day mode only; ≥ 1 day is Law 9) | CFG-04 (needs Law 9 decision if below 1 day) |
| CFG-M006 | Minimum duration, lead time, booking window, no-show rule | Missing | CFG-04, CFG-11 |
| CFG-M007 | Discount and price rule builder with simulator | Missing (engine pieces exist: T001) | CFG-05 |
| CFG-M008 | Advance, deposit and credit policy editor | Missing (H001, H002) | CFG-06 |
| CFG-M009 | Workflow templates and optional steps | Missing; conflicts with H017 | CFG-07 (after CFG-D2) |
| CFG-M010 | Permission matrix editor | Missing on main (stale branch only) | CFG-08 (after CFG-D1) |
| CFG-M011 | Module manager with server enforcement | Missing (only build flag `VITE_ENABLE_PROTOTYPE_CATALOGUE`) | CFG-13 |
| CFG-M012 | Business hours and holiday calendar | Missing (`data/businessHours.ts` is mock data; `HOLIDAYS = []` in `data/calendar.ts:704`) | CFG-09 |
| CFG-M013 | Tax profiles and inclusive/exclusive pricing | Missing (one VAT rate) | CFG-14 (accountant) |
| CFG-M014 | Document template versions and numbering editor | Missing (H013) | CFG-14 |
| CFG-M015 | Configuration import/export and Babin preset file | Missing | CFG-16 |
| CFG-M016 | Realtime settings fan-out and conflict handling | Partial: hydrate on load only | CFG-17 |

## 7. Invariants — must not become toggles

The full list with reasons is in the contract (§2.1). The code evidence for the twelve counted in §2:

| # | Invariant | Evidence |
|---|---|---|
| I-1 | Integer paisa, half-up rounding | `src/lib/money.ts` (§2.8 reference case asserted at module load) |
| I-2 | Discount 0–100% | `money.ts:189` |
| I-3 | Rental ≥ 1 day | `rentalDays.ts:93` |
| I-4 | Half-open intervals | `availability.ts:103` |
| I-5 | Payments immutable | `0046_law4_payment_and_audit_immutability_backstops.sql` |
| I-6 | Settings and audit history append-only | `0158_settings_table.sql:117-125` |
| I-7 | Money-blind roles | `0267_database_enforced_aal2_money_roles.sql:57`; `mfaBoundary.ts:92` |
| I-8 | Nine fixed system roles | `types/database.ts:154-163`; P9; N-6 |
| I-9 | Audited override reason ≥ 10 characters | `lateFee.ts:117`; `closeRental.ts:402` |
| I-10 | Monotonic numbering | `0089_next_document_number_never_truncates.sql` |
| I-11 | GiST reservation exclusion, fail-closed transitions | R-26, R-40; `apply_booking_stage_transition` |
| I-12 | Store AD UTC, render BS | `src/lib/bs.ts`; Law 2 |

## 8. Benchmark — Booqable and Rentman (official help pages, read 12 Dec 2026)

**Superseded** by the fuller three-vendor comparison (Booqable, Rentman, CHEQROOM) in
[`COMPETITOR_CONFIGURATION_BENCHMARK.md`](COMPETITOR_CONFIGURATION_BENCHMARK.md), 13 Dec 2026. Kept for history.

Observed capability only. "Gap" names the CFG package that would close it. None of these is a requirement to
copy UI.

| Capability | Booqable (observed) | Rentman (observed) | Babin OS today | Gap |
|---|---|---|---|---|
| Duration pricing | Pricing structures made of price tiles; a longer rental rounds up to the next tile; templates share one structure across products ([84968](https://help.booqable.com/en/articles/84968), [99366](https://help.booqable.com/en/articles/99366)) | Factor groups: a multiplier per number of days, edited under Configuration › Financial ([360013944139](https://support.rentman.io/hc/en-us/articles/360013944139)) | Tables and engine exist, not wired to booking totals (T001) | CFG-05 |
| Weekday, seasonal and charge-day rules | Advanced pricing rulesets: weekday, date range, time of day, non-charged pickup and return days ([3701999](https://help.booqable.com/en/articles/3701999)) | — | `pricing_rules` supports weekday and date range (0160) | CFG-05 |
| Existing orders after a price change | Prices already on orders do not change ([1264924](https://help.booqable.com/en/articles/1264924)) | — | Line rate and `price_breakdown` snapshot (0243) | Already aligned; extend to policy revisions (CFG-15) |
| Security deposit | None, per-product value, or a percentage of the order ([101604](https://help.booqable.com/en/articles/101604)) | — | Per-product default (R-24.4) plus a hard-coded recommendation (H002) | CFG-06 |
| Taxes | Tax profiles; prices entered inclusive or exclusive of tax ([681854](https://help.booqable.com/en/articles/681854)) | — | One VAT rate | CFG-14 |
| Client discounts | — | Per-contact discounts by category (crew, transport, rental, sales, total) and discount groups per equipment group ([360013886600](https://support.rentman.io/hc/en-us/articles/360013886600-Give-Discounts-to-Your-Contacts), [360013890780](https://support.rentman.io/hc/en-us/articles/360013890780)) | Membership discount, staff discount, coupons | CFG-05, CFG-10 |
| Team permissions | Per-member permissions, for example manage settings, exports, revert order status, cancel orders, invoice revisions. Plan-dependent ([team accounts](https://help.booqable.com/learn-more/team-accounts)) | Custom user roles with graded per-module rights (none, view, edit, delete; own vs all), a separate finance-visibility right, licensed "power users" ([360012611160](https://support.rentman.io/hc/en-us/articles/360012611160), [22185539659666](https://support.rentman.io/hc/en-us/articles/22185539659666)) | Nine fixed roles, database-enforced | CFG-08 (after CFG-D1) |
| Project or order statuses | — | Fixed project statuses that cannot be customised; custom *warehouse* statuses on packing lists ([360013587379](https://support.rentman.io/hc/en-us/articles/360013587379)) | Fixed stages | Supports keeping core stages fixed, with optional *operational* steps (CFG-07) |
| Buffers between rentals | Padding time between rentals ([blog](https://booqable.com/blog/why-padding-time-rentals)) | — | Account-wide or per-product prep and cleaning minutes, DB-enforced (0240) | Already aligned |
| Rental periods | Configurable rental period settings and default order times ([2003151](https://help.booqable.com/en/articles/2003151)) | — | Day boundary setting; no hourly mode | CFG-04 |

Not researched in this pass: Booqable and Rentman document templates, number series, notification automation
and the module/app marketplace. Status: **pending**. No claim is made about them.

## 9. How to reproduce the counts

```bash
# Registry keys and their consumers
sed -n '/^export type SettingKey =/,/^export type SettingValue/p' src/lib/settingsStore.ts | grep -oE "'[a-zA-Z]+'"
rg -l "\b<key>\b" src supabase/functions -g '!**/__tests__/**' -g '!*.test.*' -g '!**/__mocks__/**'
# Server readers of the settings table
rg -n "from (public\.)?settings\b" supabase/migrations
# Rental-day call sites
rg -n "rentalDaysBetween\(" src -g '!**/__tests__/**' -g '!*.test.*'
# Role arrays outside rbac.ts
rg -n "\[\s*'(Owner|Admin|Manager)'\s*,\s*'(Admin|Manager|Coordinator|Accounts)'" src -g '!src/lib/rbac.ts' -g '!**/__tests__/**' -g '!*.test.*'
```

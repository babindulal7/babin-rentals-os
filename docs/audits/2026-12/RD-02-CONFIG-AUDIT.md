# RD-02 — Configuration Audit: Hard-Coded Business Policies

Date: 2026-12-12
Branch: overnight/freebuff-functional-hardening-20261212 (PR #602); carried to fix/stage2-rd02-rental-day-start
Scope: Document only. No unrelated policy was changed by RD-02.

## 1. Rental-day start (addressed by RD-02)

- Locations:
  - `src/modules/rentals/booking/BookingDatesSection.tsx` (was hard-coded `06:00 → 06:00`).
  - `src/modules/rentals/booking/useNewRentalTiming.ts` (was `RENTAL_DAY_CLOCK = '06:00'`).
  - `src/components/ui/creation/CreationWizard.tsx` (was `'06:00'` defaults).
  - `src/lib/queries/quoteEditor.ts` (crew-days recalc defaulted to 360).
  - `supabase/migrations/0243_change_confirmed_booking.sql` (`change_booking` allowed `rental_day_start` in patch). Fixed by a new migration, 0288, which also fixes the edit audit insert (an applied migration is never edited).
- Status: made configurable via `operationalDayStart` setting; new bookings inherit; historical bookings preserve stored `rental_day_start`; edits no longer replace it.
- Risk: financial day-count drift if config changed without preserving stored values — mitigated by immutability.

## 2. Other hard-coded business policies (audit only)

### 2.1 Business hours / early-return sort (06:00)
- Location: `src/lib/roleTasks.ts` (early-return sort uses 06:00 cut).
- Risk: floor scheduling disagreement if operational day start differs.
- Dependency: operationalDayStart setting.
- Recommendation: derive from `getSetting('operationalDayStart')`; keep as read-only consumer.

### 2.2 VAT rate
- Location: `src/lib/seed.ts` (`VAT_PERCENT = 13`), `src/lib/queries/bookingQuery.ts` reads from Settings ▸ Finance.
- Status: already configurable via `vatRatePercent` setting.
- Risk: stale literal in seed; should be removed in favour of setting read.

### 2.3 Staff discount percent
- Location: `data/crew.ts` (`FEE_PER_CREW_DAY_PAISA`), settings `staffDiscountPercent` default 20.
- Status: configurable.
- Recommendation: no change; verify no other literals.

### 2.4 Payment terms / overdue stop days
- Location: settings `paymentTermsDays` (14), `overdueStopDays` (30); consumers `data/clients.ts`.
- Status: configurable.

### 2.5 Late-night delivery charge
- Location: settings `lateNightDeliveryRupees` (default 0 = not set).
- Status: configurable.

### 2.6 Packing photos required
- Location: settings `packingPhotosRequired` (default 1).
- Status: configurable.

### 2.7 Evidence retention days
- Location: settings `evidenceRetentionDays` (default 0 = keep).
- Status: configurable.

### 2.8 Reset needed-next hours
- Location: settings `resetNeededNextHours` (default 4).
- Status: configurable.

### 2.9 Crew payout TDS percent
- Location: settings `crewPayoutTdsPercent` (default blank).
- Status: configurable.

### 2.10 Locations / branch overrides
- Location: `operationalDayStart` supports per-location override via `getSettingForLocation`; other settings are org-wide.
- Risk: branch-specific policies (business hours, etc.) cannot vary by location yet.
- Recommendation: extend per-location override pattern only where a ruling requires it; do not blanket-override.

### 2.11 WhatsApp deep-link times
- Location: settings `defaultPickupTime`, `defaultReturnTime` (default blank).
- Status: configurable but blank by design.

### 2.12 Manager approval routing
- Location: settings `managerApprovalRouting` (default standard).
- Status: configurable.

## 3. Recommended settings architecture

- Keep the `settingsStore` localStorage + remote rows pattern (org → location → default).
- All new business policies should be added as `SettingKey` entries with a spec, default matching the ruled value, and a validator.
- Consumers must read via `getSetting`/`getSettingForLocation` per call (no module-level caching) so changes propagate.
- Historical records must store the resolved value at creation time (immutable), as done for `rental_day_start`.
- Edits must preserve stored values unless an explicit, audited override is intended.
- Avoid duplicating logic: centralise formatting in `lib/operationalDay.ts` and calculations in `lib/rentalDays.ts`.

## 4. Out of scope / not changed

- Role tasks 06:00 sort, business hours, locations, risks listed above are documented only per RD-02 restrictions.
- `check:rebuild` remains red at 0086/0096 (owner-held); untouched.
EOF
echo done
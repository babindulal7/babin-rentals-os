# T3-28 Design Note — Rental Day Start as a Setting

**Card:** T3-28 · Rental day start as a setting (`docs/plans/prompts/T3-28.md`)  
**Lane:** Codex-2 (Lane C) · Branch: `lane-c/T3-28-rental-day-start-as-a-setting`  
**Rulings:** B24, B25, B26, K3 (`RULINGS-2026-10-27-booqable.md`); W37, W38 (`RULINGS-2026-10-26-workflow.md`)  
**Status:** Design note for Babin / Claude review before code (Engine change).

---

## 1. Executive Summary & Core Rules
Currently, the rental day boundary is hardcoded at 06:00 NPT via `KATHMANDU_SHIFT_OFFSET_MS = 900_000` (15 minutes UTC) in `src/lib/rentalDays.ts`. Per ruling **B24**, the rental day boundary becomes a configurable operational setting in **quarter-hour increments** (default `06:00`).

To protect existing revenue and historical integrity:
1. **Immutable Booking Day-Start (B25, K3):** Every booking stores the exact rental day start it was created with (`bookings.rental_day_start`). Its priced days, line item totals, and extensions/changes never mutate retrospectively.
2. **Authority (B26):** Only **Owner** and **Admin** may change the setting. The database strictly enforces this; Manager attempts are rejected with `GATE:gate.settings.role`. Every change is audited with a trigger into `settings_history`.
3. **Cutover Timing (K3):** A changed setting applies to new bookings created after the change, taking effect from the next operational day start.
4. **Independent Rules Unchanged:** Late grace (W38, 30 min) and reminder triggers (W37) evaluate from each booking's own scheduled return time, not the rental day boundary.

---

## 2. Postgres Schema & RPC Changes

### Migration 0237: `supabase/migrations/0237_rental_day_start_setting.sql`

1. **Table `bookings` Column Addition:**
   ```sql
   alter table public.bookings
     add column rental_day_start integer not null default 360,
     add constraint bookings_rental_day_start_valid
       check (rental_day_start >= 0 and rental_day_start < 1440 and rental_day_start % 15 = 0);
   ```
   - Existing rows default to `360` (06:00 NPT = 360 minutes after midnight).
   - Comments state unit is integer minutes after Kathmandu midnight (+05:45).

2. **Settings Table Integration (`0158_settings_table.sql`):**
   - Setting key: `'operationalDayStart'` (already registered in `settings_location_overridable` from 0158).
   - Value: `"06:00"` (or quarter-hour string `"HH:mm"`), parsed into minutes `0..1439`.
   - Update `set_setting()` function:
     ```sql
     if auth_user_role() not in ('Owner', 'Admin') then
       raise exception 'GATE:gate.settings.role|Only Owner and Admin may change operational settings.' using errcode = 'P0001';
     end if;
     ```
   - Changes trigger `settings_write_history()` logging old value, new value, actor, and client_uuid.

3. **`create_booking(p_payload jsonb)` RPC:**
   - Resolves current operational day start from `settings` (org scope) or falls back to `360`.
   - Inserts resolved minutes into `bookings.rental_day_start`.

4. **`change_booking` and `extend_booking` RPCs:**
   - Always read and respect `target_booking.rental_day_start`. Recomputed lines or added days use the booking's own stored boundary.

---

## 3. TypeScript Engine Changes (`src/lib`)

1. **`src/lib/rentalDays.ts`:**
   - Parameterize `rentalDaysBetween`:
     ```ts
     export function rentalDaysBetween(
       pickupIso: string | null | undefined,
       returnIso: string | null | undefined,
       rentalDayStartMinutes: number = OPERATIONAL_DAY_START_DEFAULT_MINUTES, // 360
     ): number | null {
       if (!pickupIso || !returnIso) return null
       const p = Date.parse(pickupIso)
       const r = Date.parse(returnIso)
       if (!Number.isFinite(p) || !Number.isFinite(r) || r <= p) return null

       // NPT offset is +05:45 (+345 min). Local minute S aligns to UTC midnight at (S - 345) min.
       const shiftOffsetMs = (rentalDayStartMinutes - 345) * 60_000
       const pickupShift = Math.floor((p - shiftOffsetMs) / DAY_MS)
       const returnShift = Math.floor((r - 1 - shiftOffsetMs) / DAY_MS)
       return Math.max(RENTAL_DAYS_MIN, returnShift - pickupShift + 1)
     }
     ```
   - **Verification:** At `rentalDayStartMinutes = 360`, `(360 - 345) * 60_000 = 900_000 ms`, exactly preserving the §2.8 reference case.
   - At `rentalDayStartMinutes = 480` (08:00), `2026-09-20T08:00` to `2026-09-21T08:00` evaluates to **1 day** (whereas under 06:00 it crossed into shift 2 and was 2 days).

2. **`src/lib/operationalDay.ts`:**
   - Exposes `dayStartMinutesFrom()` and helper to resolve the next day-start cutover boundary.
   - Today queue queries pass the active setting to `operationalDayBounds(today, startMinutes)`.

3. **`src/lib/pricingPipeline.ts` (Shared file):**
   - Documented in report: line and draft pricing use the booking's `rentalDayStartMinutes`.

4. **`src/lib/rbac.ts` & `docs/PERMISSIONS.md` §4.10:**
   - `canManageSettings` / `canManageOperationsRules`: Owner and Admin.

---

## 4. Protection of Existing Bookings & Physical Reservations

1. **Historical Immutability (B25):**
   - Because `rental_day_start` is stored directly on `bookings`, existing bookings retain `360`. Any re-pricing, invoice generation, quotation PDF, or edit workspace preserves their original day count and financial totals.
2. **Physical Gear Reservations (`reservations` table):**
   - Reservations use exact GiST timestamps `tstzrange(reserved_from, reserved_to)`.
   - Changing the operational day start setting does not alter timestamp ranges of existing reservations or cause synthetic collisions.

---

## 5. Lifecycle Steps in `scripts/e2e-lifecycle.mjs`

- **Step L75 ("an existing booking's days and total are unchanged after the setting moves"):**
  1. Create Booking A with 06:00 start (pickup Day 1 08:00, return Day 2 08:00 → evaluated as 2 days under 06:00 start).
  2. Attempt to update setting as Manager → assert failure with `GATE:gate.settings.role`.
  3. Update setting to 08:00 (480 min) as Admin via `set_setting`.
  4. Query Booking A: assert `rental_day_start = 360`, days remain `2`, and line total is unchanged.
- **Step L76 ("a new booking uses the new start"):**
  1. Create Booking B with pickup Day 3 08:00, return Day 4 08:00 after cutover.
  2. Verify Booking B receives `rental_day_start = 480`.
  3. Verify Booking B calculates as **1 day**, matching the new 08:00 day start.

---

## 6. Review Checkpoint
Per card instructions: **Stop here.** This design note will be reviewed by Babin and Claude before implementation begins.

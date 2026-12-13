# Engineering resolutions — 12 December 2026 (CFG-01 fixes)

**Not owner rulings.** These are routine engineering resolutions made under `docs/PERMISSIONS.md`
§15 (B-1 stricter wins; B-2 three-place log; B-6 reversible). Each one implements an existing
ruling or makes the database and the screen agree. Babin can reverse any row by replying with its
number. Evidence: `docs/audits/CONFIGURATION_COVERAGE.md` §1a.

| # | Resolution | Sources that disagreed | Why | Changed where | Revert |
|---|---|---|---|---|---|
| E-1 | Approval routing uses `managerApprovalsToOwner`, default on | Settings card (device-local `managerApprovalRouting`, "standard") vs 0266 + R-22.8 (on) | R-22.8 already ruled it; B-1 DB over UI | `src/lib/settingsStore.ts`, `ManagerApprovalRoutingCard.tsx` | revert the "approval routing… (CFG A032)" commit |
| E-2 | Once the database answers, the 4 keys SQL reads itself use the server default when no row exists | G1 rollout rule (device copy wins) vs SQL defaults in 0238, 0240, 0266 | Otherwise the screen prices or gates under a value the server does not use (B-1) | `SERVER_READ_KEYS` in `settingsStore.ts` | empty the list |
| E-3 | `set_setting` accepts only registry keys within registry bounds (0293) | Client validation vs a server that stored any key | Contract §3.1; bounds copied, none invented (B-5) | `supabase/migrations/0293_settings_server_contract.sql` | header of 0293 |
| E-4 | `read_booking_for_change` refuses Warehouse (0294) | 0243 admitted Warehouse to a read that returns rates and charges vs Law 6, N-1, `rbac.canChangeBooking` (C+ only), `change_booking` (C+ only) | Stricter only; Warehouse could never save the result | `supabase/migrations/0294_read_booking_for_change_money_and_vat.sql` | re-run the 0243 definition |
| E-5 | Settings rows for keys nothing reads render read-only with the reason | Screen claimed "Read live by …" vs no reader in code | Law 16; wiring each is CFG-D6 | `sections/System.tsx`, `sections/Financial.tsx`, `sections/shared.tsx` | remove each `readOnlyWhy` |
| E-6 | Booking limits (minimum and maximum rental days, minimum notice for online requests, furthest-ahead start) and their scope are settings, enforced by triggers; every default is off | Benchmark (CHEQROOM, Booqable) vs no limits in Babin OS | Mechanism only; no limit chosen (B-5). Notice never applies to staff bookings; system and import writes are never refused | `supabase/migrations/0295_booking_rules.sql`, `src/lib/bookingLimits.ts`, Settings › Operations rules | drop the two triggers (0295 header) |

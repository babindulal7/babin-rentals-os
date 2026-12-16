# Definer views review — 13 Dec 2026

The Supabase security advisor flags 48 views in `public` as SECURITY DEFINER
(`security_definer_view`, level ERROR), on staging and on live. This file
checks each one: what it shows, who can read it, whether the app uses it, and
whether it is safe, fixed in `0292`, or needs Babin's call.

## Why most of them stay definer-rights

This is the masking design, not an accident. Base-table SELECT is revoked at
table level and handed back per column (0062, 0077). Each `_v` view puts back a
row filter (`auth_is_staff()`, `auth_user_role()`, `auth_client_id()`) and the
Law 6 money masks (`auth_can_view_money()`). Turning them all into
`security_invoker` would break the reads (see 0095's header,
`SUPABASE_SECURITY_ACCEPTANCE_2026-11-23.md`, `BACKEND_AUDIT_2026-12-10.md`).
So the advisor line stays for the safe ones; it is accepted, not fixed.

## How it was checked

- View definitions, grants and the base tables' RLS policies read from staging
  (`klhmsrunqrdxjudyhnkm`) and live (`sxguwvgoserhdolewibb`), read-only.
- Each view's row filter compared with its base table's policy.
- Staging probes in transactions that were rolled back, signed in as a new
  account, Client, Owner, Warehouse, Coordinator, Technician, Driver and
  Accounts.
- `src/` grep: every `.from('<x>_v')` is a read. No screen writes a view.
- Definitions match between staging and live except three:
  `external_holds_v` (live columns `start_at`/`end_at`, repo
  `start_date_utc`/`end_date_utc`), `staff_directory_v` and
  `vehicle_fuel_logs_v` (see A-4, A-5).

## Summary

| Result | Views |
|---|---|
| Fixed in 0292 | 13 |
| Safe as they are | 35 |
| Babin's call on who should see them | 4 (3 of them also in the fixed list) |

## Fixed in 0292 (13)

| View | Problem | Fix |
|---|---|---|
| booking_requests_v | No row filter. Any signed-in account, including a brand new sign-up, read every online request: name, email, phone, address, shoot location. Also writable: a new account could edit and delete requests (proved, rolled back). | Row filter added: staff, or the account that sent the request. Read-only. |
| external_holds_v | No row filter; base table is staff only. On live, anon (no sign-in) also had SELECT: Booqable order numbers, products, assets, dates. | `security_invoker`, so the table's staff-only rule decides. anon SELECT removed. |
| client_collectors_v | Writable through the view, past RLS. | Read-only. |
| client_id_documents_v | Writable (UPDATE, DELETE) past RLS. | Read-only. |
| collateral_documents_v | Writable past RLS. | Read-only. |
| consumable_restock_movements_v | Writable: a new account inserted a movement (proved, rolled back). | Read-only. Scope question A-2. |
| notification_preferences_v | Writable past RLS. | Read-only. |
| notifications_v | Writable: a new account inserted a notification the table refuses (proved, rolled back). | Read-only. |
| online_profiles_v | Writable past RLS. | Read-only. Scope question A-3. |
| problem_reports_v | Writable past RLS. | Read-only. |
| clients_v | Live only: writable past RLS. | Read-only. |
| products_v | Live only: writable past RLS. | Read-only. |
| client_directory_v | Live only: write grants to signed-in users. | Read-only. |

Why writes came back: 0095 (6 Sep) made every view read-only, and said every
later view is born writable by signed-in users unless its migration revokes it.
Views made or rebuilt after 0095 did not. 0292 revokes again for all views, and
`check:pglite` now has a view-write gate so a new view cannot bring it back.

## Safe as they are (35)

Row filter matches or is stricter than the base table; money columns masked
where the view has them; no write path (some had stray write grants on views
that cannot take writes; 0292 removes those too).

| View | Who can read | Note |
|---|---|---|
| accessories_v | staff, not Driver | money masked |
| audit_logs | Owner, Admin, Manager | stray write grant removed |
| booking_crew_lines_v | staff, not Driver | money masked |
| booking_lines_v | staff, not Driver | money masked |
| booking_transport_v | Owner, Admin, Coordinator, Warehouse | |
| bookings_deposit_v | staff, not Driver | money masked |
| bundles_v | staff, not Driver | |
| cases_v | staff, not Driver | |
| client_channel_identities_v | staff, not Driver | |
| client_memberships_v | staff, not Driver | |
| crew_assignments_v | staff | |
| crew_bookings_v | staff | |
| crew_members_v | staff, not Driver | |
| crew_profiles_v2_v | staff, not Driver | |
| daily_closings_v | staff, not Driver | money masked |
| damage_findings_v | staff | |
| delivery_transport_v | signed-in staff on live, open deliveries only | stray write grant removed |
| email_log_v | scoped by branch and recipient | |
| fulfillment_outcomes_v | staff, not Driver | stray write grant removed |
| late_fee_findings_v | staff, not Driver | money masked |
| maintenance_records_v | staff | |
| membership_limit_breaches_v | staff, not Driver | stray write grant removed |
| membership_plans_v | staff, not Driver | |
| partner_stock_read_v | named staff roles (0272) | |
| product_units_service_v | staff, not Driver | |
| product_units_v | staff, not Driver | |
| public_catalogue_v | everyone, including anon | meant to be public: published products only |
| public_product_family_options_v | everyone, including anon | meant to be public |
| purchase_requests_v | staff, not Driver | |
| push_subscriptions_v | own subscriptions; Owner, Admin all | stray write grant removed |
| return_accessory_checks_v | staff, not Driver | |
| shift_handovers_v | staff | stray write grant removed |
| staff_directory_v | see A-5 | live and main differ |
| temporary_stock_v | named staff roles | |
| vehicle_fuel_logs_v | see A-4 | |

## Babin's call

- **A-1 booking_requests_v, which staff see the online request queue.**
  The table allows Owner, Admin, Manager, Coordinator, Accounts. The Rentals
  screen and `check:lifecycle` let Warehouse read the queue too, and today the
  view also shows it to Technician and Driver. 0292 keeps every staff role as
  it is and only shuts out clients and new sign-ups.
- **A-2 consumable_restock_movements_v.** View: all staff. Table: Owner,
  Admin, Manager, Accounts. Used on the asset detail screen.
- **A-3 online_profiles_v.** View: the person themselves, or any staff. Table:
  the person, or Owner, Admin, Manager, Coordinator. PAN and ID numbers are
  masked either way.
- **A-4 vehicle_fuel_logs_v.** Staging/main: all staff except Driver
  (Technician and Accounts included). Live: Owner, Admin, Manager,
  Coordinator, Warehouse. Table: Owner, Admin, Manager, Coordinator,
  Warehouse, Driver.
- **A-5 staff_directory_v (drift, not a leak).** Live shows every staff row
  with masks; main shows Owner and Admin only. One of the two should win.

Following B-1 (stricter wins) would narrow A-1 to A-4 to the table's rule.
That changes who sees what on screens, so it waits for Babin.

## Decided in 0295 (13 Dec, follow-up PR)

Babin's standing rule for this build is that Claude chooses the next step.
Claude chose these; the merge and each database apply still need his yes. Rule used: the table's own RLS rule (B-1), widened only
where a screen or `check:lifecycle` needs it.

| Item | Decision |
|---|---|
| A-1 booking_requests_v | Owner, Admin, Manager, Coordinator, Accounts, Warehouse, plus the sender. Technician and Driver lose the queue. |
| A-2 consumable_restock_movements_v | Unchanged: all staff, cost masked. `check:lifecycle` asserts Warehouse reads it with cost NULL. |
| A-3 online_profiles_v | The person, or Owner, Admin, Manager, Coordinator, Warehouse (masked read kept for the T7-03 spec, lifecycle L95). No staff screen reads it. |
| A-4 vehicle_fuel_logs_v | Owner, Admin, Manager, Coordinator, Warehouse (live's rule). No screen reads it. |
| A-5 staff_directory_v | All active staff see names and roles (handover sheet, reset workspace); contact, PIN and sign-in columns Owner/Admin. The live `auth.users` join is replaced by `get_staff_auth_account_status(uuid)` (SEC-PATCH-01). Staging's Owner/Admin-only row filter is undone. |

Staging probe (rolled back): booking requests 2 rows for Owner, Admin,
Warehouse, Coordinator, Manager, Accounts; 0 for Technician, Driver, Client,
new sign-up. Portal profile seen by Owner, Admin, Coordinator, Manager and the
client; not by Warehouse, Accounts, Technician, Driver, another client. Fuel
log seen by Owner, Admin, Coordinator, Manager (cost shown) and Warehouse
(cost NULL); not by Accounts, Technician, Driver. Staff directory 18 rows for
every staff role, emails and sign-in status for Owner and Admin only; 0 for
clients.

## Not changed

- The other advisor findings (241 definer functions executable by signed-in
  users, leaked-password protection, 5 tables with RLS but no policy) are
  outside this review.
- 0292 is not applied to staging or live. Staging needs Babin's yes; live needs
  his yes (N-5).

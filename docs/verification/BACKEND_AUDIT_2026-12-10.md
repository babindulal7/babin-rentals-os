# Backend audit — 10 December 2026

**How:** Supabase linter (`get_issues`, severity ≥ warning) plus **read-only** SQL against both
projects. The only session-level write was `set local role anon` inside a transaction that was rolled
back. Nothing was applied, granted or changed on either project (N-5).

| Project | Ref | Bookings | Role here |
|---|---|---|---|
| babin-staging | `klhmsrunqrdxjudyhnkm` | 13 | built from repo; mostly current |
| babindulal7's Project | `sxguwvgoserhdolewibb` | 7 | older project; **drifted from the repo** |

> Docs elsewhere say the live database has 246 bookings. Neither project has that many. Babin
> should confirm which project is production before anything is applied.

---

## 1. Critical: on the older project, every signed-in user can call payment and email functions (fixed in repo, NOT applied)

On `sxguwvgoserhdolewibb`, `authenticated` can EXECUTE all of these:

| Function | Repo fix | Risk |
|---|---|---|
| `allocate_payment_intent(uuid,text,jsonb)` | 0271 | **No role check in its body.** A portal client could mark an intent paid and create a payment row. |
| `create_payment_intent`, `create_booking_payment_link` | 0271 | Issues payment links that are meant to be held (P0 #430). |
| `process_due_payment_reminders`, `build_email_payload`, `record_email_send`, `process_client_unsubscribe` | 0270 | Lets a caller trigger reminder runs and write `email_log` rows. |

Staging has the correct grants: `authenticated` cannot call these there.

**Babin's action:** after a backup, apply the missing repo migrations to that project in order:
0270, 0271, 0272, 0273, the three `20261124223*_backend_stabilization_*` files,
`20261125150654_cancellation_branch_boundary`, then 0274. `npm run db:plan` gives the exact
order.

## 2. High: `sync_external_holds` NULL bypass (fixed in repo by 0274)

0261's guard was `if v_actor is not null and v_role not in (…)`. Two ways past it:

- **No identity (anon).** The check is skipped. The older project grants anon EXECUTE, so anyone
  with the publishable key can write `external_holds` and block stock.
- **Signed in, no staff row.** This covers a portal client or a deactivated user. `v_role` is
  NULL and `NULL not in (…)` is NULL, so the raise never runs. **This bug is also on staging and in
  the repo.**

`scripts/test-external-holds-auth.mjs` reproduces it. Without 0274 the test fails on
"signed-in caller with no staff row is refused". With 0274 it passes 5/5. Coordinator and
service_role still work.

## 3. Medium: older project carries functions that are not in the repo

The unnamed migration rows `20261123000261…269` added objects that exist in no repository file. All
of these are anon-executable:

- `get_unreconciled_online_payments(integer)`: guarded, because `auth_user_role()` resolves anon to
  `Client`. Checked with a rolled-back `set local role anon`: it raised 42501.
- `record_online_payment_refund(uuid,text,text,text,text)`: a 5-argument overload next to the
  repo's 4-argument one. Its role check works the same way.
- `resolve_approval_target_role(text,uuid)`: unguarded. Leaks whether a user id is a Manager or
  Admin.
- `get_product_availability_with_holds(…)`: unguarded stock counts.

0274 revokes anon on all four if present. **Open for Babin:** adopt them into the repo or drop them.

## 4. Applied in repo, missing on the older project

| Finding | Repo migration |
|---|---|
| Duplicate indexes `idx_invoices_booking_id`, `idx_payments_booking_id` | `20261124223053` |
| 6 functions with mutable `search_path` | `20261124223021` |
| 10 missing FK indexes | `20261124223053` |
| `sign_in_events` immutability trigger | 0273 |
| `partner_stock_read_v` | 0272 (also missing on **staging**) |
| Cancelled-booking guards | `20261125150654` (also missing on **staging**) |

## 5. Known or by design (no change)

- **47 SECURITY DEFINER views (both projects).** This is the masking architecture: row predicates
  plus column masks (0148), and `check:pglite` proves no view is readable by anon. Moving to
  `security_invoker` would be a redesign.
- **`staff_directory_v` exposes auth.users (older project only).** It joins `auth.users`, but every
  auth column is masked to Owner/Admin and rows are gated. Accepted.
- **~235–246 definer functions callable by `authenticated`.** These are the RPC layer. Each one
  checks its own role, and `check:security` covers that.
- **Trigger functions show as anon-executable.** PostgREST cannot call a trigger function. This is
  noise.

## 6. Performance follow-ups (not done this session)

- **`auth_rls_initplan`:** 17 policies on staging, 26 on the older project. Wrapping `auth.uid()` /
  `current_setting()` in `(select …)` gives the same results. Candidates include
  `delivery_jobs_authenticated_read`, `delivery_zones_*`, `timesheets_*`, `rental_drafts_*` and
  `users_self_read`. This is cheap at today's row counts, so it can wait.
- **`multiple_permissive_policies`:** about 414 on the older project, mostly `*_manage` + `*_select`
  pairs. Combining them is a policy refactor that needs the role-matrix test.

## 7. Settings only Babin can change

- **Leaked-password protection** is disabled on both projects. Turn it on in Dashboard → Auth →
  Passwords.

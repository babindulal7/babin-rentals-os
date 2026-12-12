# Backend audit — 10 December 2026

**How:** Supabase linter (`get_issues`, severity ≥ warning) plus **read-only** SQL against both
projects. The only session-level write was `set local role anon` inside a transaction that was rolled
back. Nothing was applied, granted or changed on either project (N-5).

| Project | Ref | Bookings | Role here |
|---|---|---|---|
| babin-staging | `klhmsrunqrdxjudyhnkm` | 13 | built from repo; mostly current |
| babindulal7's Project | `sxguwvgoserhdolewibb` | 7 | **production** (T1-10, `P0_BLOCKER_LEDGER.md`); **drifted from the repo** |

> **Update (same day):** the repo's own docs name `sxguwvgoserhdolewibb` as production (T1-10: "Babin
> applied batches 1–3 to production sxguwvgoserhdolewibb"). The figure of 246 bookings in older docs
> is out of date. Read every "older project" below as **production**. The docs also claim
> "0 database drift". That is no longer true: see §8.
>
> **What to apply, and in what order:** [`PRODUCTION_APPLY_RUNBOOK_2026-12-10.md`](PRODUCTION_APPLY_RUNBOOK_2026-12-10.md).

---

## 1. Critical: on production, every signed-in user can call payment and email functions (fixed in repo, NOT applied)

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

## 8. Follow-up: the same class of bug in eight more functions (fixed in repo by 0275)

`scripts/check-null-role-guards.mjs` scans every SECURITY DEFINER function in the built chain for
a role variable that is filled from a SELECT and compared with `NOT IN` without a NULL guard. It
found eight more:

`create_calendar_feed_token`, `revoke_calendar_feed_token`, `create_rider_link`,
`revoke_rider_link`, `set_delivery_route_position`, `set_client_map_pin`,
`delivery_create_job`, `delivery_assign_driver`.

These functions read the caller's role directly from `users`, so for a portal client the role is
empty and both the role check and the branch check are skipped. Proven in PGlite: a non-staff
caller passed the guard of `revoke_calendar_feed_token`, so they could revoke anyone's calendar
feed token. They also passed the guard of `set_client_map_pin`.

The other ~30 role checks are safe: they use `auth_user_role()`, which resolves an unknown caller
to `Client`, never empty.

- **0275** rewrites the eight guards as `coalesce(v_role, '') not in (…)`. Nothing else changes.
- **`test:null-role-guards`** passes 9/9 with 0275 and fails without it.
- The checker and both tests are now part of **`check:security`**, so this pattern can't come
  back unnoticed.

## 9. Function-level drift on production (new tool)

`db:plan` compares migration *names*; production's nine unnamed rows defeat it. The new
`npm run db:function-drift` builds the repo chain, generates one read-only query, and the
database itself returns the differences.

Production result, 10 Dec (`docs/live/function_drift_sxguwvgoserhdolewibb_2026-12-10.json`):
**16 differences.**

- **9 grants differ.** Eight of them are the 0270/0271 functions plus `sync_external_holds`, all
  more open on production than in the repo. `auth_can_view_money` is stricter on production.
- **7 functions exist only on production:** `auth_is_aal2`, `log_sign_in_event`,
  `validate_mfa_provider_proof`, `get_unreconciled_online_payments`,
  `get_product_availability_with_holds`, `resolve_approval_target_role`, and the 5-argument
  `record_online_payment_refund`. Production's 0267–0269 are not the repo's versions. The
  runbook says to diff 0269 before applying it.

## 10. Performance (done: 0276)

The 17 `auth_rls_initplan` policies on the repo chain are rewritten with `(select auth.uid())` /
`(select current_setting(…))`. The rewrite is generated from `pg_policies`, its verify block
confirms no bare calls remain in those 17, and the predicates are unchanged. The
`multiple_permissive_policies` cleanup is still deferred until after go-live.

## 11. Applied to production (10 Dec 2026)

Babin instructed "apply fix to production". 0271, 0270, 0274, 0275 and 0276 are now live on
`sxguwvgoserhdolewibb`. The fixes in §1, §2 and §8 are therefore closed on production too, and
the §10 performance change is live. The log, the post-apply checks and what is still pending are
in `PRODUCTION_APPLY_RUNBOOK_2026-12-10.md` §6.

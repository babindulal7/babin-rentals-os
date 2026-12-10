# Migration drift: repo vs Supabase projects (11 Dec 2026)

Read-only comparison. Nothing was applied, changed or committed against either project.
Sources: `supabase/migrations/` (280 files) · `list_migrations` on `babin-staging` (`klhmsrunqrdxjudyhnkm`) and `babindulal7's Project` (`sxguwvgoserhdolewibb`).

Applying any migration to a live project is Babin's step (CLAUDE.md, N-5).

## 1. Repo files not applied on the live project

Matched by name, so treat as close but not exact.

| Repo file | Live status |
|---|---|
| `0278_notification_security_consolidated.sql` | not applied |
| `0279_transactional_email_requester_scope.sql` | not applied |
| `0280_transactional_email_audit_scope.sql` | not applied |
| `0282_email_active_recipient.sql` | not applied |
| `20261125150654_cancellation_branch_boundary.sql` | not applied |

## 2. Live applied versions with no matching repo file

These are the reverse direction. Live has them, the repo does not.

| Live version | Live name | Note |
|---|---|---|
| `0275` | `null_safe_staff_role_guards` | repo has no `0275_*` file |
| `0276` | `rls_initplan_wrap_auth_calls` | repo has no `0276_*` file |
| `0277` | `capture_production_only_functions` | repo has no `0277_*` file; the name suggests functions were captured from live, so the repo may be missing their source |

## 3. Name collisions: same number, different migration

| Number | Repo file | Live entry | Note |
|---|---|---|---|
| `0274` | `0274_morning_digest_service_only.sql` | `0274_close_external_hold_sync_bypass_and_drift_grants` | Live has a different migration under this number. Repo `0274` is not applied. |
| `0269` | `0269_mfa_provider_proof_and_session_safety.sql` | `o34_revoke_validate_mfa_provider_proof_from_authenticated` | Probably the same change under a typo'd name. Confirm before treating as applied. |
| `0272` | `0272_partner_stock_read_contract.sql` | no entry | Not applied on live. |
| `0150`, `0153`, `0155` | same numbers | `V1`, `V2`, `V3` | Probably applied under placeholder versions. Confirm contents. |

## 4. Duplicate version numbers on live

`0056`, `0057`, `0058` and `0076` each appear twice on live with different names. Live applied both sets, so this is history drift rather than a fault. Confirm each pair's contents before any reset.

## 5. Staging

Staging also has unnamed entries `20261123000260` through `20261123000269`, so it cannot be matched to repo files by name. By number, repo `0269` to `0274` and `0278` onward do not appear on staging, but this is not confirmed.

## 6. Next checks (read-only)

1. Compare the body of each file in section 2 with what the live project holds, starting with `0277`.
2. For `0274`, decide whether live's `close_external_hold_sync_bypass_and_drift_grants` belongs in the repo.
3. Confirm the `V1`–`V3` and `o34` entries against their repo files.
4. Run a named diff on staging once its unnamed entries are identified.

## 7. Decision needed

Live's `0275`–`0277` and `0274` are applied but not in the repo. Repo `0274` is not applied. Which should the repo follow? This is a product-data question for Babin; no change is proposed here.

## 8. Follow-up (11 Dec, read-only)

Live stores the migration number in the `name`, not the `version` (versions are timestamps), so section 2 and 3 matched on the wrong field. Corrected picture:

- Live `0270`, `0271`, `0273` match repo files by name. Live has no `0269` (it has `o34_revoke_validate_mfa_provider_proof_from_authenticated`) and no `0272`.
- Live `0274`, `0275`, `0276`, `0277` were applied on 10 Dec. Their source is **not lost**: it sits on `origin/claude/happy-einstein-o0ixwv`, not on `main`:
  - `1cd49246` adds `0274_close_external_hold_sync_bypass_and_drift_grants.sql`
  - `b265f893` adds `0275_null_safe_staff_role_guards.sql` and `0276_rls_initplan_wrap_auth_calls.sql`
  - `622f9491` adds `0277_capture_production_only_functions.sql`
- The live `0277` header says the 5-arg `record_online_payment_refund` was left out of the apply (O-33). So live is not byte-identical to that branch's `0277`.
- The repo's `0274_morning_digest_service_only.sql` (branch `lane-a/T0-morning-digest-rpc-0274`) takes the same number as live's `0274`. One of the two must be renumbered. Claim the new number in `MIGRATION_LEDGER.md` first.
- Staging is behind live: its newest named entry is `20261203172933 payment_allocation_service_only`, and it has none of the 10 Dec batch.

Open question for Babin: merge `claude/happy-einstein-o0ixwv` migrations into `main` as the record of what live holds, then renumber the morning-digest migration? Nothing was applied or changed on either project.

# RC-17.1 — Repository and Candidate Reconciliation

Date: 2026-12-22 (NPT)
Branch: `integrate/release-rc-20261221`
HEAD: `a379822b2` (ahead 1 of `origin/integrate/release-rc-20261221` at `1306fcad8`)

## 1. Branch & Worktree SHA Inventory

| Ref / Worktree | SHA | Notes |
| --- | --- | --- |
| `origin/main` / `review/release-readiness-95-20261221` | `343798ce5` | Verified main baseline |
| `integrate/release-rc-20261221` (local, primary cwd) | `a379822b2` | Ahead 1 of `origin/integrate/release-rc-20261221` (`Client views for 0319 and refuse PostgREST syntax in identifier lookups`) |
| `origin/integrate/release-rc-20261221` / `rc19/security-remediation-20261222` | `1306fcad8` | RC-16 staging & browser acceptance reports |
| `release/v1-internal-trial` (`babin-rentals-os-release-v1`) | `e0bb57b89` | Ahead 21 of `origin/release/v1-internal-trial` |
| `claude/completion-plan-phase1-on-main` (`babin-rentals-os-phase1-main`) | `fd87b5ed1` | Merged into `integrate/release-rc-20261221` at `165295fe3` |
| `claude/integration-os-20261220` (`babin-rentals-os-integration`) | `4bb9c0266` | Claude integration worktree |
| `proposal/release-rc-20261221` (`babin-rentals-release-proposal-20261221`) | `df0d3a7d5` | Includes migration 0330 in staging drift snapshot |
| `fix/rc18-lifecycle-l155-20261222` (`rc18-verify-1306fcad8`) | `3832c995b` | RC-18 security probe reconciliation |

## 2. PR #668–#675 & Consolidation Status

- PR #668 (`os01/law6-reverts-20261219`), PR #669 (`claude/os02-batch2`), PR #672 (`claude/os03-money-rules`), and PR #674 (`security/0322-collateral-row-scope`) are already reconciled into `integrate/release-rc-20261221` via `52fa0f806`, `3c1643000`, `24dec156d`, and `376339512`.
- RC-15 Windows Vitest worker repair (`e12ed86a3`: `fix(test): cap Windows Vitest workers to 2 to prevent onTaskUpdate RPC timeout`) is preserved on `integrate/release-rc-20261221`.

## 3. Migrations 0315–0329

All migrations `0315` through `0329` are present in `supabase/migrations/`:
- `0315_create_booking_included_parts_unpriced.sql`
- `0316_membership_discount_follows_current_gear.sql`
- `0317_confirm_booking_releases_surplus_units.sql`
- `0318_confirm_booking_capacity_uses_effective_window.sql`
- `0319_client_message_events_hardening.sql`
- `0321_law6_money_write_guard_and_id_verification.sql`
- `0322_law6_clients_credit_guard.sql`
- `0323_os02_invoice_numbering_server_owned.sql`
- `0324_os02_credit_note_numbers_and_client_identity_columns.sql`
- `0325_collateral_documents_row_scope.sql`
- `0326_os03_coordinator_delivery_booking.sql`
- `0327_sweep_2026_12_18_fixes.sql`
- `0328_law6_floor_cost_and_id_write_guards.sql`
- `0329_backend_security_hardening.sql`

## 4. Working Tree State

- `M package-lock.json`
- `?? Microsoft/`
- `?? dist-review-staging/`

# RC25 — Migration Map (Certified 2026-12-26)

- **Certified Code SHA:** `b678d480a267a05bb5e9337d6ef2299848abc2eb`
- **Total migrations:** **382 (`0001`..`0388`)**, **0 unapproved numeric collisions**
- **PGlite verification:** `382/382 applied, 0 failed` (`check:pglite`, exit 0)
- **PG17.12 verification:** `382` applied, full `0388..0380` rollback & `0380..0388` reapply passed (`test-rc25-uat-concurrency-and-rollback-pg17.mjs`, exit 0)
- **Hosted status:** **WRITTEN, NOT APPLIED to staging or live Supabase (N-5)**

| Number | File | Rollback | Primary Controls |
|---|---|---|---|
| 0380 | `0380_sole_owner_purchase_self_approval.sql` | `0380_revert.sql` | Purchase-only sole-owner exception (`>= NPR 50,000.00`), `count_active_owners_locked()` |
| 0381 | `0381_settings_and_audit_hardening.sql` | `0381_revert.sql` | Per-key `set_setting()`, Owner-only `audit_settings_update`, server-bound damage approver |
| 0382 | `0382_delegated_financial_approvals.sql` | `0382_revert.sql` | `financial_approval_requests`, role caps (5k/10k/25k/50k/unlimited), two-party RPCs |
| 0383 | `0383_auth_login_lockout.sql` | `0383_revert.sql` | `auth_login_attempts` (SHA-256 hash), `check_login_lockout`, `record_login_attempt` (`service_role` only) |
| 0384 | `0384_phase_d1_security_closure.sql` | `0384_revert.sql` | Atomic login upsert, two-party triggers + `app.financial_approval_verified` GUC, 5-arg `record_online_payment_refund`, `refund_security_deposit` revoke |
| 0385 | `0385_cancellation_fee_billing_o87.sql` | `0385_revert.sql` | O-87 `cancel_booking_with_fee()` |
| 0386 | `0386_universal_pricing_engine_o88.sql` | `0386_revert.sql` | O-88 `pricing_structure_total`, `pricing_quote_unit_price`, `pricing_quote_booking_line` |
| 0387 | `0387_o88_booking_pricing_integration.sql` | `0387_revert.sql` | O-88 server-authoritative pricing in `create_booking`, `extend_booking`, `change_booking` (aligned rule keys `action`, `from`, `to`, `HH24:MI`) |
| 0388 | `0388_audit_phase_f_consolidation.sql` | `0388_revert.sql` | Safe legacy 4-arg online refund revoke guard, RLS defense-in-depth, stricter B-1 branch scope (`Manager`/`Accounts`/`Coordinator`) & replay binding preserving GUC, damage rank trigger check, daily closing `FIN-05..08`, `INV-02`, `BRG-04` |

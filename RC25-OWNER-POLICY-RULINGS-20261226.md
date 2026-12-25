# RC25 — Owner Policy Rulings (Approved 2026-12-26)

- **Date:** 2026-12-26 (NPT)
- **Authority:** Explicit Owner approval, Canonical Draft PR #724
- **Candidate State:** Frozen during hosted CI — **no executable code or database configuration modified by this document.**
- **Restrictions:** No production deployment, hosted DB writes/migrations, merge, competing RC26 branch, destructive data changes, Booqable edits, or enabling online payments.

## Approved Decisions Register

| ID | Domain | Approved Policy Ruling | Supersedes / Confirms |
|---|---|---|---|
| **INV-04** | Inventory Freshness | Maximum permitted Booqable hold-feed age is **6 hours (360 minutes)**. Display stale-feed warnings and enforce availability safeguards; **never silently present stale availability as verified live availability**. | Confirms `0376` default (`p_max_age_minutes = 360` / `interval '6 hours'`) and `0388` `MISSING_SYNC_STATE` fail-safe. |
| **BRG-05** | Financial Reconciliation | Maximum permitted reconciliation tolerance is **NPR 0.01 (1 paisa)** using exact decimal or integer-paisa arithmetic. Report every difference exceeding the approved tolerance; **never silently adjust financial records to eliminate discrepancies**. | Aligns `scripts/reconcile-booqable-backup.mjs` (currently 0 paisa) and `0376` (`v_tol := 0.01`) onto one explicit **1-paisa max** rule. |
| **WH-04** | Collector ID Privacy | **Mask collector identification numbers by default.** Permit unmasked access only through explicitly authorized permissions, **enforced at the database/API level** (not only in UI), with audit logging of unmasked access/writes. | Builds on `0379` (`O-72` write scope) and `L39` read masking. |
| **RBAC** | Branch Scope | **`Manager` and `Accounts` access is limited to assigned branches.** Preserve approved `Owner` and `Admin` org-wide authority. Enforce across database RLS, RPCs, reports, exports, cached data, and cross-branch workflows. | Confirms stricter B-1 rule already implemented in `0388` for financial approvals, daily closing, and bridge reconciliation. |
| **EXP** | Structured Expense Payment Method | **Approve a structured `payment_method` field on `expenses`.** Define permitted values, update forms and daily cash reporting, and handle historical records safely **without inventing payment methods for historical transactions**. | Replaces the temporary `Method: Cash` text match in `0388` `compute_daily_closing_expected_cash()`. |

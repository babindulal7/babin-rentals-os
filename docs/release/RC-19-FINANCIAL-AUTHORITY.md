# RC-19.5 Financial authority

Migration `0333_rc19_financial_authority.sql` (revert `supabase/rollbacks/0333_revert.sql`), plus the application gate in `src/lib/rbac.ts` (`canReleaseDeposit`). Negative cases: `scripts/rc19-security-negatives.mjs`, section "financial authority (RC-19.5)".

## Rule applied

R-1220.5 (O-86, ADM-5), in `RULINGS-2026-12-20.md`: an approval type with no approved figure is Owner-only until the owner sets one. Deposit release is one of the listed types. The ruling states its effect: deposit release "is currently allowed to Accounts and Manager ... Under this ruling it becomes Owner-only until the owner sets a figure."

The owner-approval ruling and the rule files read for this pass set no approved figure for deposit release, so the Owner-only fallback applies. The search was limited to those files, not every document in the repository.

## Defects (baseline)

| Case | Result on base |
|---|---|
| D-DEP-1 Admin releases a deposit | allowed (1 row) |
| D-DEP-1 Manager releases a deposit | allowed (1 row) |
| D-DEP-1 Accounts releases a deposit | allowed (1 row) |
| D-DEP-1 Coordinator releases a deposit | allowed (1 row) |
| D-EXP-1 Accounts approves an expense it created | allowed (1 row) |
| D-EXP-2 Owner approves an expense it created | allowed (1 row) |

Warehouse was already refused by RLS on the base, so it is not a defect case.

## Fix

1. **Deposit release, database.** `deposit_movements_release_owner_only` (before insert) refuses a `Released` movement unless the caller is Owner. `Received` and `Applied` are unchanged; Accounts still records received deposits (A-DEP-2).
2. **Deposit release, application.** `canReleaseDeposit` returns true for Owner only. The unit test (`rbac.test.ts`) is updated to the new expectation. The two comments that described the old role list are updated.
3. **Expense self-approval.** `expenses_approval_guard` (before update of status) refuses a move to `Approved` when the acting user is the creator. On approval it records `approved_by` and `approved_at`, which the caller cannot set. Who may approve is unchanged: `expenses_update_finance` admits Owner, Admin, Manager and Accounts with money visibility (0267).

## Not decided here (owner decisions)

- **Approval thresholds.** Not invented. R-1220.5 says an approval type with no approved figure is Owner-only, and it lists "refund amount" among those types. Refund amounts are not gated here; the Owner-only fallback for refunds is recorded as a decision.
- **Owner-only fallback for expense approval when no approver is configured.** No approver configuration exists in the repository. The self-approval rule is implemented; the configured-approver rule needs the owner.
- **Online refunds.** `record_online_payment_refund` (0260) still admits Owner, Admin, Manager and Accounts. Under R-1220.5 this is the "refund amount" type, so it may also need the Owner-only fallback. Decision recorded; not changed.
- **Branch-level financial permissions.** Not changed. The work order asks for them, but the approved text found in the repository does not define a branch rule for money actions.

## Audit

Deposit release and expense approval write the actor's identity through the database (`handled_by`, `approved_by`). Both guards refuse before the row is written, so a refused action leaves no audit row. The refusal itself is an error the caller sees; no separate audit table was added in this pass.

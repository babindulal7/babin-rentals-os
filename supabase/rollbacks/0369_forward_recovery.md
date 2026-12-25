# 0369_manager_approvals_standard_default — forward recovery (no SQL revert)

**Decision.** A SQL revert of 0369 would restore the 0266 owner-only default (`managerApprovalsToOwner` on
when no row exists). That contradicts RULING 2026-12-23: standard routing is the approved default. So no
revert SQL is provided.

**Compatibility checked.** No migration after 0369 (0370–0376) references
`auth_manager_approvals_to_owner` or `managerApprovalsToOwner`. A revert would not break a later migration.
It would only reverse the approved policy.

**Supported way to change routing (no migration needed).**
- Owner-only routing is a settings choice: the Owner sets `managerApprovalsToOwner` to `true` in Settings.
  The stored value is a JSON boolean, validated on write by the settings RPC (0293, 0342).
- Any stored value other than `false` fails closed to owner-only in the database (0369 function).

**Hosted and governance steps.**
- Do not run any SQL against a hosted database to change this default. Hosted changes need the Owner's
  separate approval (N-5).
- Any change to the default is a new ruling recorded in `RULINGS-*.md` first (B-2), then implemented.

**Note on the header.** `0369_manager_approvals_standard_default.sql` still names its revert as
`supabase/rollbacks/0331_revert.sql` (the old name). That file was removed (see 0331_forward_recovery.md).
The header is not corrected here because migration contents are not changed to fit documentation.

# RC-19.4 Evidence isolation and immutability

Migration `0332_rc19_evidence_isolation.sql` (revert `supabase/rollbacks/0332_revert.sql`). Negative cases: `scripts/rc19-security-negatives.mjs`, section "evidence (RC-19.4)". Results: RC-19-VERIFICATION.md.

## Defects (baseline)

| Case | Result on base |
|---|---|
| D-EV-1 Warehouse links evidence to a booking in another branch | allowed (1 row) |
| D-EV-1 Technician links evidence to a booking in another branch | allowed (1 row) |
| D-EV-5 Owner reassigns the reference of a locked file to an open file | allowed (1 row) |
| D-EV-6 Owner soft-removes the reference of a locked file | allowed (1 row) |
| D-EV-8 Owner changes a locked file | allowed (1 row) |
| D-EV-9 Owner soft-removes a locked file | allowed (1 row) |

The lock rule is documented in 0003 (`evidence_files.locked_at`: "no additions, no removals, no reassignment" after Stage 11 Closed) and marked TRIGGER REQUIRED. No trigger existed in any migration (confirmed by inventory).

## Fix

1. **Branch-level linking.** `evidence_references_all` now lets Owner, Admin and Manager write as before. Warehouse and Technician may write only when the booking is in their own branch. The test runs in `evidence_booking_in_actor_branch`, a security-definer helper, so it does not depend on which bookings the caller can see through RLS. Anon has no execute on the helper.
2. **Lock triggers.** `evidence_lock_guard_references` refuses any insert, update or delete of a reference whose file is locked, and any reassignment away from a locked file. `evidence_lock_guard_files` refuses any update or delete of a locked file. Setting `locked_at` itself (null to a timestamp) is still allowed, so the booking-close step is unaffected. The triggers apply to every role, including Owner.

## Preserved

- Owner, Admin and Manager link evidence to any booking (A-EV-1).
- Warehouse and Technician link to their own branch (A-EV-2).
- An Owner may change an open file (A-EV-3).
- Evidence rows are never hard-deleted: the privilege was already revoked (D-EV-7 is refused by privilege).

## Role matrix for link writes (negative set)

| Role | Own branch | Other branch | Locked file |
|---|---|---|---|
| Owner, Admin, Manager | allowed | allowed | refused (lock trigger) |
| Warehouse, Technician | allowed | refused | refused (lock trigger) |
| Coordinator, Accounts, Driver, Client | refused (policy) | refused (policy) | refused (policy) |
| anon | refused (privilege) | refused (privilege) | refused (privilege) |

## Not done in this pass (owner decisions)

- **"Linking only to bookings they are working on."** PERMISSIONS.md says "evidence.capture: all staff on the job". Implementing it needs a job-assignment model, which the schema does not show. This pass implements the branch rule the work order also requires. The job-level rule is recorded as decision 4 in RC-19-CANDIDATE-IDENTITY.md.
- **Who reads evidence.** `evidence_files_select` and `evidence_references_select` admit every staff role across branches, including Driver (0049). The work order asks for branch-level access "where required by approved policies". The approved text I found does not require a read restriction for Driver, so no read policy was changed. Recorded as an owner decision.
- **Evidence file writes.** `evidence_files` has no booking or branch column, so the branch rule cannot apply to a file. Warehouse and Technician can still insert files; the link rule above is where the booking check applies.

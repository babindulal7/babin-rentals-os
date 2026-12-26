# RC-19.6 Migration reconciliation

Recorded 22 Dec 2026, branch `rc19/security-remediation-20261222`, base `origin/integrate/release-rc-20261221` at `1306fcad8`. No migration was applied to any connected database. Every change below is local and PGlite-tested.

## Numbering

| Number | File | Blob (`git hash-object`) | Status |
|---|---|---|---|
| 0330 | `0330_client_identity_suspended_and_role_gate.sql` (RC-16, imported unchanged from `e226b2471`) | `1f34fc348` | written, not applied |
| 0331 | `0331_rc19_client_write_and_identity_privacy.sql` | `61310339c` | written, not applied |
| 0332 | `0332_rc19_evidence_isolation.sql` | `49384cccc` | written, not applied |
| 0333 | `0333_rc19_financial_authority.sql` | `dc8d9cdcd` | written, not applied |

Rollbacks: `supabase/rollbacks/0330_revert.sql` (`ed8656ab0`), `0331_revert.sql` (`b29e41a25`), `0332_revert.sql` (`ae0c71128`), `0333_revert.sql` (`fa5a66b64`).

Rule followed: additive forward migrations; no existing migration was edited. `0330` is the RC-16 file, byte-identical to its commit, so a later merge of the RC-16 branch is a no-op for that file. The ledger (`docs/plans/MIGRATION_LEDGER.md`) has a row for each new migration.

## Inventory on the integration tip (328 files, from the RC-19.1 inventory)

| Pair | Status on the tip versus main |
|---|---|
| `0188` | two files share the number on every ref (`0188_smart_reservation_holds.sql` `15efbaf5`, `0188_staff_renting_gear.sql` `d4dc4b88`). Recorded in the ledger as a legacy exception. Not changed here. |
| `0298`, `0300`, `0301`, `0315`, `0316`, `0319`, `0327` | same name, different blob between main and the tip. Not changed here. The owner decides which version the trial ships. |
| `0328`, `0329` | on the tip only |
| `0320` | on the release branch only (`d35fea74`) |
| `0321`, `0325` | differ between the release branch and the tip |

Release branch (`171eafb6d`) has 326 migrations, lacks `0327` to `0329`, and carries `0320`. Its absence of `0327` to `0330` is the reason the release branch cannot run RC-19 without a merge decision.

## Upgrade path for the four RC-19 migrations

From the integration tip to the RC-19 branch, apply in order: `0330`, `0331`, `0332`, `0333`. Each file has its own transaction, and `0331`, `0332` and `0333` have post-conditions that fail the file rather than leave a gap.

Rollback order: `0333_revert`, `0332_revert`, `0331_revert`, `0330_revert`.

## What this does not reconcile

- Which of the differing `0298`, `0300`, `0301`, `0315`, `0316`, `0319`, `0327` versions is authoritative. Owner decision.
- The `0188` duplicate number. Owner decision on which file keeps the number before any further apply.
- Whether the release branch is brought up to the integration line. Not done here.

## Verification of this record

- The four migrations and their rollbacks were run from scratch on PGlite with the harness in `scripts/rc19-security-negatives.mjs`. The result is in RC-19-VERIFICATION.md.
- Forward replay was tested as a single from-scratch chain, not as a replay onto a database that already holds `0330`. The chain has no live state to replay onto.

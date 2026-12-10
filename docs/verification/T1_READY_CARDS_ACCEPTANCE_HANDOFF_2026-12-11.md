# T1 Ready Cards — Consolidated Acceptance Handoff

Date: 11 December 2026 (NPT). Status: PREPARATION ONLY — HOLD. Applies to isolated branch `fix/ready-card-backup-provisioning-20261211`. Evidence below refers to the inspected predecessor `26f34e9b1b49bbeadc08ec4df6b7f1f8635faf7f`; this handoff is documentation only. Verify the exact current candidate before execution.

## 1. Engineering gate (Mac CI only)

| ID | Check | Evidence required | State |
|---|---|---|---|
| ENG-01 | Exact head, clean branch and candidate diff | GitHub compare and commit SHA | Reviewed predecessor; recheck final head |
| ENG-02 | Backup unit and regression suite | All 30 tests from prior offline suite; current candidate CI must execute them | Prior offline receipt only |
| ENG-03 | Full existing Mac CI | Exact-head run URL, macOS ARM64 runner, all required steps green, backup regression step included | NOT RUN |
| ENG-04 | Independent reviewer | Separate reviewer receipt covering full diff and safety boundaries | PENDING |

Run only the existing CI workflow on this branch, using manual workflow_dispatch; no PR or deployment required. Keep all CI gates intact. No paid fallback. Recheck head after each change. Mac is CI-only; Windows is the designated acceptance machine.

## 2. T1-01 — Fresh backup and physical recovery

Operator: Owner exclusively for production source capture; Windows local disposable sandbox for restoration. Follow [backup checklist](../runbooks/OWNER_PRODUCTION_BACKUP_CHECKLIST.md) and [hardened recovery runbook](P0-01_RESTORE_DRILL_RUNBOOK.md); the latter supersedes older restore commands and claims of automatic certification. Do not restore raw production PII to hosted staging.

| ID | Required check | State |
|---|---|---|
| B01 | Fresh full SQL backup and structural validator | PENDING |
| B02 | Same-snapshot source manifest and SHA-256 provenance | PENDING |
| B03 | Secure off-device copy with matching digest | PENDING |
| B04 | Confirm disposable isolated local target, no outbound access | PENDING |
| B05 | Physical restore exit success; twelve counts and three exact financial sums match | PENDING |
| B06 | Independent restored schema, row integrity, financial separation, immutability and role/security checks | PENDING |
| B07 | Owner's dated sanitized receipt and sign-off | PENDING |

Historical CSV/dump receipts are not evidence of a fresh recoverable snapshot. No production credentials, database contents, private financial totals, or raw manifests in GitHub.

## 3. T1-13 — Real staff accounts

Follow [staff provisioning runbook](../runbooks/STAFF_PROVISIONING_AND_ROSTER_RUNBOOK.md). Owner must approve exact roster, identity and branch; actual provisioning, invitation and account changes require separate authorization. Do not deactivate by wildcard or guessed identity. No staff passwords or PINs in receipts.

| ID | Required check | State |
|---|---|---|
| S01 | Actual staff roster approved; least privilege roles and exact branch | PENDING |
| S02 | Individual authorized invitation/role binding, audited | PENDING |
| S03 | Each real staff member signs in on their own device | PENDING |
| S04 | All five money roles enroll in MFA; verify armed AAL2 policy | PENDING |
| S05 | Personal 4-digit switching PIN verified; no PIN recorded | PENDING |
| S06 | Obsolete accounts individually approved and deactivated; no deletion | PENDING |
| S07 | Owner confirms roster and role permissions, including floor money blindness | PENDING |

Private roster worksheet fields: staff identifier, role, branch, activation status, first-login witnessed, MFA result (if applicable), PIN setup witnessed, audit reference. Keep actual identities privately; only aggregate pass/fail and sanitized evidence IDs may appear in a shared receipt.

## 4. T1-11 — Live smoke

Follow [environment-separated smoke runbook](../live/SMOKE_TEST.md). Complete prior backup and role provisioning prerequisites and identify exact deployed candidate/migration state. No test writes on production without separate explicit owner authorization.

| ID | Required check | State |
|---|---|---|
| L01 | Exact deployed candidate, migration state, approved real-role sessions | PENDING |
| L02 | Owner, Coordinator, Warehouse, Accounts read-only smoke | PENDING |
| L03 | Admin, Manager, Technician, Driver, Client and anonymous/cross-client boundaries under approved security acceptance | PENDING |
| L04 | Synthetic staging/disposable lifecycle checks with privacy preflight and separate authorization for hosted writes | PENDING |
| L05 | Explicitly authorized production test quote created and cancelled with audit trail (T1-11 card requirement) | PENDING / NOT AUTHORIZED |
| L06 | Manual counter workflow and required usability checks; hardware deferred only per Phase 2 ruling | PENDING |
| L07 | Owner signs dated live acceptance receipt | PENDING |

## 5. Receipt template (repeat per check)

```text
Check ID:
Card:
Exact candidate SHA:
Environment and migration version (if applicable):
NPT timestamp:
Operator initials / independent reviewer:
Result: NOT RUN | BLOCKED | FAIL | PASS
Sanitized evidence reference:
Outstanding blocker:
Owner acceptance: PENDING | APPROVED (explicit decision reference)
```

A failed, blocked, skipped or missing check is not a pass. Never advance a card merely because its runbook is written or offline tests pass. Record receipt in PROGRESS.md with Completion and Remaining blocks when actual acceptance evidence exists, using existing completion tooling rather than inventing percentages.

## 6. Release decision

All three cards remain pending actual acceptance. No merges, deployments, production database changes, account invitations, paid services or outbound communications are authorized by this handoff. No new execution claims are made. Preserve all existing security and accounting release gates.

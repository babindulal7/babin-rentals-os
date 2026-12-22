# RC-21 Final release readiness

22 Dec 2026. Candidate branch `claude/project-thread-5div6q`. **Verdict: not ready for final owner acceptance yet.** The code candidate is consolidated and its local database checks are green, but the acceptance items below need access, a runner or a ruling.

A document cannot carry the gate result of its own commit. The 18-gate result for the final SHA is recorded in the pull request and in issue #676.

## Completion requirements (from the 22 Dec mission)

| Requirement | State | Evidence |
|---|---|---|
| Zero unresolved P0 defects | **Not met** | Browser acceptance (FX-16) not run. RC19-1 answered 22 Dec (R-1222.17): this branch is the trial line |
| Zero known critical security vulnerabilities | Met for what was audited | AGB-01 to AGB-16 fixed (`RC-21-SECURITY-VERIFICATION.md`). Provider signature checks must be built before online payments are switched on (FX-08) |
| Zero unresolved migration collisions | Met | `RC-21-MIGRATION-RECONCILIATION.md`; ledger next free 0350; 0336 reserved for PR #690 |
| Zero unexplained financial reconciliation differences | Not verified this round | Bridge report from PR #687 matched outstanding; not re-read against live |
| All 18 repository gates passing | See PR and #676 | `npm run gates` on the final SHA |
| All required CI workflows passing | Not run | `Standard CI` runs only on pushes to `main`; branch runs need a manual dispatch |
| Nine-role acceptance | **Not met** | Database level only (permission map, security negatives). No browser run (FX-16) |
| Critical rental workflows verified | Database level only | Lifecycle 160/160 on PGlite. No browser or staging walk |
| Booqable parallel-trial reconciliation | Not verified on live | Code fixes 0335, 0341, 0343, 0345; live bridge, Apps Script and Sheets untouched |
| Backup and recovery plan | Prepared | `RC-21-MIGRATION-RECONCILIATION.md`, staging plan. Recovery for files without a revert (FX-15) is restore from backup |
| 148 of 155 roadmap cards accepted | **Not met** | Card files show 132 cards `done` |

## What only Babin can do

1. ~~Rule RC19-1~~ Answered 22 Dec (R-1222.17): this branch is the trial line. Review and merge PR #691.
2. Confirm the 12-character password minimum (FX-13).
3. Answer O-97, O-100 to O-106 and RC19-2 to RC19-8, or keep the current behaviour for each.
4. Approve staging access for browser tests: one Cloudflare Access identity and nine staging role accounts.
5. Approve applying the migrations to staging, after the backup step.
6. Run the gates and coverage on the Windows runner to settle FX-14.
7. Merge, when satisfied.

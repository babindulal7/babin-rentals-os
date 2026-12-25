# Booqable bridge — repository reconciliation (BR-02)

Checked 22 Dec 2026 (about 05:00 NPT) after `git fetch origin`.

## Branch versus main

| Item | Result |
|---|---|
| `origin/main` | `343798ce` (PR #684), unchanged since the audit started |
| Audit branch | `claude/booqable-bridge-audit-59nd3i`, audit commit `e9d713b` = main + 1 commit; 0 commits behind |
| PR | #687, open, mergeable clean. It was opened ready for review, not as a draft; it stays as it is (no new PR needed). |
| Release fixes on main | All kept: the branch changes no file that main's last fixes (#684 revert sections, #686 migration 0327) depend on, except the inventory count test, which it extends |

## Open pull requests that touch the same files

| PR | Overlap | Conflict when both merge | What to do |
|---|---|---|---|
| #685 `claude/completion-plan-phase1-on-main` (adds 0328) | `docs/plans/MIGRATION_LEDGER.md` "Next free" line; `src/lib/__tests__/stagingInventory20261121.test.ts` (both set the count to 327 and add one line) | Text conflict in those two files only (`git merge-tree`). `PLAN.md`, `docs/OPEN_DECISIONS.md`, `PROGRESS.md` and `scripts/e2e-lifecycle.mjs` merge cleanly | Whichever merges second: count becomes **328**, list both `0328_…` and `0329_…`, ledger "Next free 0330" with both rows |
| #678 `fix/p0-trial-repair-20261220` (draft) | none with this branch beyond shared docs | conflicts with main already (21 files); based on an older main | none here |
| #679 `fix/os-bug-04-dashboard-unmeasured-20261220` (draft, stacked on #678) | same as #678 | conflicts with main already (14 files) | none here |

## Migration 0335

| Check | Result |
|---|---|
| Number on main | free (main ends at 0327) |
| Number in open PRs | #685 uses 0328; #678/#679 add 0322–0326, all already on main under those numbers. No other open PR uses 0335 |
| Live ledger (`docs/live/schema_migrations_*.txt`) | 0335 not present |
| Overlapping fix | `sync_external_holds` is defined in 0261, 0274, 0311 and now 0335. 0335 starts from the 0311 body. No open PR and no other `booqable` branch changes `sync_external_holds` (0328 does not touch it) |
| Order with 0328 | independent; either order applies cleanly |

## Decision ids

#685 uses O-56 to O-88 and R-1220.x. This branch uses O-89 to O-96 and R-1222.1 to R-1222.4. No clash.

## CLAUDE.md

The W74 line ("Claude in a cloud chat session is read-only on GitHub … never push, open or close PRs") no longer matched what Babin allows ("Allow branches and PRs", 12 Dec 2026). At his request (BR-02), `CLAUDE.md` and `docs/AGENT_WORKFLOW.md` §3 now say: Claude may push its own `claude/…` branch without force and open or update that branch's PR; merging, auto-merge, pushing `main`, touching another person's branch or PR, deploying and commenting unasked stay barred. Logged as R-1222.4 in `RULINGS-2026-12-22.md`. Revert: restore the 26 Oct W74 sentence in both files.

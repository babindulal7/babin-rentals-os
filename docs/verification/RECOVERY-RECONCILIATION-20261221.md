# Recovery reconciliation, 21 Dec 2026 (revised after peer verification)

**Scope:** read-only reconciliation of the 20 Dec recovery plan (Steps 2 to 9) against `origin`. Nothing was merged, pushed, migrated, deployed or force-pushed. No CI suite was run by this session.

**Evidence rule:** every SHA, blob ID and count below was produced by a command in this session. Migration identity uses **git blob IDs** (`git rev-parse <ref>:<path>`). An earlier revision used content digests and mislabelled them; those are corrected here. Items the peer session verified are marked **(peer-verified)**.

## 1. Reference heads

| Ref | Head | Relation |
|---|---|---|
| `origin/main` | `343798ce5` | base |
| `origin/integrate/release-rc-20261221` (RC tip) | `21f01a772` | **69 commits ahead of main, 0 behind**; contains main's head |
| RC-12 reference `376339512` | — | ancestor of the tip (verified) |
| `origin/release/v1-internal-trial` | `171eafb6d` | not contained in the RC tip; carries its own 0325 |
| `376d3632b` (PR #669 head, closed) | — | in RC and release; not on main |
| `origin/claude/completion-plan-phase1-on-main` (PR #685, open) | `fd87b5ed1` | 8 ahead, 1 behind main |
| `origin/claude/revert-666-gate-local-20261220` | `710e9a9e6` | contains `wt-gate`'s commits `e7adcdfe4` and `a676911d8` (verified) |

The plan's `195ce9cd0` is not present locally or on the remote and is excluded.

The RC tip moved during this session. The 20 Dec 21:xx checks in §3 were done against `376339512`; the tip has since advanced to `21f01a772` by RC-13 docs commits. Those commits change only `docs/release/RC-13-*.md` (peer-verified).

## 2. PR states (verified)

| PR | State | Notes |
|---|---|---|
| #669 | CLOSED, not merged | head `376d3632b`; in RC and release, not main |
| #681 | MERGED 18:46 UTC 20 Dec, `1fa58b65b` on main | consolidated #668, #669, #672, #674 |
| #685 | OPEN, not draft | completion plan Phase 1 |
| #672 | MERGED 10:32 UTC 20 Dec | OS-03 batch 1 |
| #674 | CLOSED, not merged | superseded by #681; its head is an ancestor of #681's head `3be2e77f0` (peer-verified) |
| #677, #668, #682 | CLOSED, not merged | superseded |
| #680, #671 | CLOSED by me / by owner | superseded by #681 |
| #683, #684, #686 | MERGED | PROGRESS record; 0315/0316/0319 reverts; bug sweep as 0327 |

## 3. Recovery matrix (Steps 2 to 9)

Key: DONE · SUPERSEDED · PARTIALLY DONE · MISSING · CONFLICTING · OWNER DECISION REQUIRED · NOT VERIFIED (no evidence collected).

| # | Plan item | Status | Evidence |
|---|---|---|---|
| 2 | Inspect PR #669 | **CONFLICTING** | #669's 0325 blob `4b4eb1a7` differs from main's `01a2ca3a` (§4) |
| 3a | PR #677 security corrections | SUPERSEDED | closed; content reached main via #681 |
| 3b | PR #672 policy and permissions | DONE (merge state) | merged 20 Dec; PERMISSIONS content not re-compared |
| 3c | PR #674 collateral row scope | SUPERSEDED | closed; main's and RC's 0325 both `01a2ca3a`; peer-verified that the collateral code matches `d4835fea2` |
| 3d | Backend transaction safeguards and idempotency | PARTIALLY DONE / NOT VERIFIED | security patch is on RC as `0329` (§4). Idempotency not checked. |
| 3e | P0 trial repairs `09d10e1a0` | PARTIALLY DONE | of 17 files, 12 identical to the commit's result on RC, 5 diverged; not on main |
| 3f | Phase A UI fixes `66f2075e8` | **MISSING** | commit not on RC or main; of its 75 files, 66 on RC still hold the pre-commit content, 0 the committed content, 9 diverged |
| 3g | Rental Intelligence pilot | DONE | Owner/Admin switch and Coordinator view on main via #681; RC inherits main |
| 4 | Migration conflicts | **CONFLICTING** | §4 |
| 5a | OS-BUG-01/02/03 | PARTIALLY DONE / NOT VERIFIED | RC commits `7d9a3d50c`, `e11cdc9d4`, `c481ad576` present; no test run |
| 5b | OS-BUG-04 | PARTIALLY DONE / NOT VERIFIED | `e11cdc9d4`, `756d640d0` on RC |
| 5c | OS-BUG-05 BookingOperationsMenu (9 regressions) | NOT VERIFIED | test file exists on RC; not run |
| 6 | Phase A integration | **MISSING** | see 3f |
| 7 | Full gates on one commit | PARTIALLY DONE / NOT VERIFIED on tip | `RC-13-VERIFICATION.md` (on RC): **full green 18/18, 328/328 PGlite, 130/130 lifecycle on `0ef98ad83`**, an ancestor of the tip but nine commits behind it. `37633951`: `test:coverage` FAIL, 14 steps not run. **No green run on the current tip.** |
| 8 | Browser functional audit | **MISSING** results | `docs/BROWSER_AUDIT_EXECUTION.md` is a plan; `docs/release/RC-13-BROWSER-ACCEPTANCE.md` exists on RC and was not reviewed here |
| 9 | Prepare PR #669 for review | SUPERSEDED | #669 closed; #681 merged |

## 4. Migration conflicts (git blob IDs)

Migration numbering: 328 files in `supabase/migrations/`, 374 `.sql` files repo-wide (peer-verified). Next free number: **0330**; highest is 0329.

| Number | main | RC tip (`21f01a772`) | release `171eafb6d` | Status |
|---|---|---|---|---|
| 0188 | two files share the prefix (`0188_smart_reservation_holds.sql`, `0188_staff_renting_gear.sql`) on every branch | same | same | **OWNER DECISION REQUIRED**: pre-existing duplicate; rename one before any apply |
| 0298 | `be9f6ccf` | `4da634a6` | `989ac9fe` | **CONFLICTING** |
| 0300 | `788e42f1` | `976242ea` | `c26215cb` | **CONFLICTING** |
| 0301 | `d8abf986` | `c1954f65` | `b56033b6` | **CONFLICTING** |
| 0315 | `f67613a1` | `f7f96033` | `d9827cb4` | **CONFLICTING** |
| 0316 | `c502dc56` | `109f22e3` | `268d16be` | **CONFLICTING** |
| 0319 | `8bb32023` | `d475da5a` | `70aa699c` | **CONFLICTING** (RC edited the revert block in `8ab4cab7b`) |
| 0320 | — | — | `d35fea74` | release only; main carries its sweep as 0327 |
| 0321 | `163452bb` | `163452bb` | `88618523` | release differs; RC = main |
| 0322 | `76f77d0f` | `76f77d0f` | `76f77d0f` | DONE, identical everywhere |
| 0323 | `5d8e60f0` | `5d8e60f0` | `5d8e60f0` | DONE |
| 0324 | `1b79b340` | `1b79b340` | `1b79b340` | DONE |
| 0325 | `01a2ca3a` | `01a2ca3a` | `4b4eb1a7` | main = RC; **release CONFLICTING**, and #669's blob equals the release blob |
| 0326 | `2aa69988` | `2aa69988` | `2aa69988` | DONE, identical everywhere (the plan's "duplicate 0326" is resolved) |
| 0327 | `48f2aa78` | `fd1e4ccc` | — | **CONFLICTING**: main has #686's sweep; RC has its own |
| 0328 | — | `6579c805` | — | RC only (O-71/O-72 guards) |
| 0329 | — | `7f150267` | — | RC only (security patch, from `aa8b8bb02` as 0325); differs from it only in number and labels (13 changed lines, all labels; verified earlier) |

Notes:
- Collateral migrations by file name on RC are 0181, 0201 and 0325 (peer-verified).
- Batch 2 (`docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md`) overlaps the CONFLICTING rows for 0298, 0300 and 0301. None is applied to live. Applying is Babin's action (N-5).

## 5. Remaining P0 defects

**P0-1. Main and RC disagree on seven migrations** (0298, 0300, 0301, 0315, 0316, 0319, 0327). A release built from main would not ship the RC-12 candidate's migrations.
- Files: the seven migrations; `docs/live/batch-2/STAGING_BUNDLE_2026-12-18.sql` (must match its migration files, R-1219.4).
- Impact: 0298 is payment-security RPC hardening; 0300 is identity document privacy; 0319 is client message and reminder hardening (Law 6). Divergent copies can leave a fix on one line and absent on the other.
- Resolution: RC as the single line, landed on main by a reviewed PR once the owner picks the winner per migration.
- Verification: `check:pglite` and `check:lifecycle` green in one run on the exact commit (R-35). Not yet on the RC tip.

**P0-2. The security patch (0329) is on RC only.** Not on main; the main ledger still shows the 0322 claim.
- Files: RC `supabase/migrations/0329_backend_security_hardening.sql`; original `aa8b8bb02:0325_…`. `origin/security/0322-collateral-row-scope` at `d4835fea2` is kept.
- Impact: TRUNCATE and direct DML grants, and the `opening_balances` insert path. High security impact.
- Verification: pglite and lifecycle together; the three POST-CONDITION checks in the migration must pass.

**P0-3. Phase A UI fixes missing** (`66f2075e8`, 75 files). Impact: inline errors and transition tokens; UI-level. Owner decides whether it lands for 31 Dec. If yes, rebase onto RC, not cherry-pick, because 9 files have since diverged.

**P0-4. Nine Phase A files diverged on RC** (`generateProForma.ts` and its test, `lib/queries/clients.ts`, `ClientDetail.tsx`, `HandoverWorkspace.tsx`, `PackingWorkspace.tsx`, `settings/sections/System.tsx`, `RoleTaskCockpit.tsx`, `PROGRESS.md`). `generateProForma` produces customer-facing documents (rule R-1218.3). Verify both sides with unit tests.

**P0-5. P0 trial repairs partly on RC** (`09d10e1a0`; 5 of 17 files diverged: `lib/queries/roleTasks.ts` and its test, `HandoverWorkspace.tsx`, `RoleTaskCockpit.tsx`, `PROGRESS.md`). Impact: Today cockpit and handover (OS-BUG-01 to 03). Confirm in one test run on the RC tip.

**P0-6. BookingOperationsMenu (OS-BUG-05) unconfirmed.** Nine tests not run here. Run `src/modules/rentals/__tests__/BookingOperationsMenu.test.tsx` once on the RC tip.

**P0-7. Release branch is stale and its 0325 differs.** `release/v1-internal-trial` carries 0320 (sweep), a different 0321 and a different 0325 (blob `4b4eb1a7`). It is not contained in the RC tip.

Peer comparison of the two 0325 versions (peer-verified; the release side was checked by me for the branch-check form only):
- The release version closes the base table to authenticated, keeps Warehouse, Technician and Driver out of `collateral_documents_v`, has the same RPC role gates, same-booking evidence check and held-check gate, the append-only return note, the TRUNCATE/REFERENCES/TRIGGER post-condition, and no direct write policies.
- It lacks three RC refinements:
  1. `collateral_documents_v` returns free-text notes unmasked, so Coordinator and Accounts can read them. Identity digits can be typed into notes.
  2. The return RPC does not return a database timestamp.
  3. The branch check uses `<>`, for example `v_branch <> public.auth_user_branch_id()` (release 0325, lines 148, 206, 262). RC uses `IS DISTINCT FROM`. Traced by the peer and confirmed by me at the line numbers: each release RPC runs the staff gate before the branch check (`auth_is_staff()` at lines 134, 195, 253, before the branch checks at 148, 206, 262). A caller with no active `users` row gets role `Client` from `auth_user_role()` (0120), so `auth_is_staff()` is false and the RPC raises first. `users.branch_id` is NOT NULL (0007) and no RC migration drops it. **Classification: defence-in-depth, not a live gap.** `IS DISTINCT FROM` should still be preferred for the stricter form. **Which branch the 31 Dec trial deploys from is not recorded in the material I reviewed — owner must state it** (§6). If the trial deploys from the release branch, the RC's 0325 is not what runs.

**P0-8. No green gate run on the current RC tip.** Best evidence: full green on `0ef98ad83` (nine commits behind); partial on `37633951` with `test:coverage` failing. One combined run on the exact tip is needed after P0-1 and P0-2 land.

**P0-9. Staff access to evidence and ID data (peer-verified, from migrations only, not tested against a database).**
1. `evidence_files_select` (0049): every non-Client role, including Driver, reads all `evidence_files` rows through `auth_is_staff`. No decision recorded.
2. Warehouse and Technician can insert `evidence_references` for any booking. The 0180 policy has no booking or branch check. Only `OPEN_DECISIONS.md` line 565 (a TODO) touches it.
3. Coordinator can read the unmasked `online_profiles.id_doc_number` through base-table policy `online_profiles_staff_select` (0257). O-75 covers document reads, not this.

   The `client_id_documents_v` view was excluded: its staff branch (0321) admits only Owner, Admin, Manager, Coordinator and Accounts, and Coordinator and Accounts see only the last four digits.

## 6. Owner decisions required

1. **Migration winners** for 0298, 0300, 0301, 0315, 0316, 0319 and 0327 (§4). Recommended: RC's version.
2. **Which branch the 31 Dec trial deploys from** (P0-7). Recommended: RC tip only; retire the release branch as a source.
3. **Duplicate `0188`**: which file keeps the number.
4. **Phase A UI (`66f2075e8`)**: include or defer. Recommended: defer, since the browser audit has not run.
5. **Which PR, if any, takes RC to main.** Recommended: one reviewed PR from RC, scoped to P0-1 and P0-2.
6. **Evidence and ID access (P0-9):** three items. Recommended: decide each; do not change access without a ruling.

Already answered on RC (not open): O-72 (who may record an ID) and O-75 (who may read one) are answered 19 Dec on `docs/OPEN_DECISIONS.md` (peer-verified; O-75 at line 9 of that file on RC).

## 7. Safe cleanup (Priority 3)

- **`wt-gate` removed.** Before removal: clean working tree, no untracked files, HEAD `a676911d8`, both commits ancestors of `origin/claude/revert-666-gate-local-20261220`. Removed with `rm -rf` then `git worktree remove` (no force, no prune). **Gitignored files were not listed before deletion** (for example `node_modules`, which was already broken, and any local env file). Git cannot recover them. The peer confirmed that the worktree registration is gone.
- **Stash list.** 43 entries, shared across worktrees; untouched.
- **`wt-recovery-docs` preserved** on `docs/wt-gate-inspection-20261220`, with this report and `WT_GATE_INSPECTION.md`, both uncommitted.
- **Remote branches.** None deleted. `origin/security/0322-collateral-row-scope` (`d4835fea2`) is kept.
- **Peer's local branch** `docs/rc12-record-674-superseded` (commits `26e590b17`, `7a753f662`) is unpushed and was not applied to RC by this session.

## 8. Handoff

- The plan names RC-13 as this report's recipient. No session titled RC-13 was found. The peer session confirmed it reads this as the RC-13 context, but the RC branch already has `docs/release/RC-13-*.md` files written by other work, which were not reviewed here.
- This report is uncommitted at `C:\Users\use\Desktop\wt-recovery-docs\docs\verification\RECOVERY-RECONCILIATION-20261221.md`.
- Not done in this session: no merge, no push, no migration applied, no CI run, no cherry-pick.

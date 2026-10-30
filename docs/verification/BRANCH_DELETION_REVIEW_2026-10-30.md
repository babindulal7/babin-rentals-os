# Old branch deletion review — 30 October 2026 (NPT)

> Follow-up: the six approved GitHub candidates were deleted after owner approval. See [the cleanup result and refreshed local list](BRANCH_CLEANUP_2026-10-30.md). The initial check below is a historical snapshot.

**Check only: no branches, tags, PRs or worktrees were deleted.**

Captured 157 local branches and 78 live GitHub branches. Local main `7279c92257852cff0a0af3e24dbf1567b7a0b0e1`; GitHub main `7279c92257852cff0a0af3e24dbf1567b7a0b0e1`.

A branch is an immediate deletion candidate only when its exact tip is reachable from both mains and it has no worktree, open-PR, live-lane, differing-tip or recovery hold. Age and a closed PR are not proof of integration. This conservative list does not depend on patch-equivalence guesses.

T0-04 requires explicit deletion approval. Unmerged work must first receive an archive tag and be recorded in `docs/archive/BRANCHES_2026-10.md`. No archive tags were created by this check. Existing tag evidence here is local only.

| Scope | Safe candidates | Keep | Wait for GitHub main | Archive first | Unverified |
|---|---:|---:|---:|---:|---:|
| local | 22 | 107 | 0 | 28 | 0 |
| github | 6 | 50 | 0 | 22 | 0 |

## Safe GitHub candidates

- `claude/app-design-wireframe-review-368e34` — `bbfa346aed6c`
- `claude/five-states-land` — `4532f3c3e51c`
- `lane-a/T0-06-archive-root-clutter` — `2010e592e2c0`
- `lane-a/T2-06-repair-job-closes-the-damage` — `a247ef4ba9cd`
- `lane-a/T2-14-scan-a-label-to-item-card` — `1188d2b4ee64`
- `lane-a/T2-16-photo-rules-w27` — `fc66511075c5`

## Safe local candidates

- `claude/app-design-wireframe-review-368e34` — `bbfa346aed6c`
- `claude/five-states-land` — `4532f3c3e51c`
- `claude/law16-land` — `bc2bea2da37a`
- `claude/membership-activate` — `d31499d7c7dd`
- `claude/remaining-task-port` — `bd707150879b`
- `claude/remote-control-a62d87` — `02de99cee6ea`
- `claude/reorg-step4` — `7b8d6f2da1bb`
- `claude/reorg-step5` — `9983808be664`
- `claude/sad-pasteur-8cac69` — `eac94cf0df47`
- `design/single-shell-desktop-workspace` — `2f468d7004b9`
- `feat/eng-checklist-20261024` — `5723af4f3dba`
- `feat/global-shell-phase1` — `7aa3af222fd6`
- `feat/page-workbars-phase2` — `662138cb1ec0`
- `lane-a/T0-06-archive-root-clutter` — `2010e592e2c0`
- `lane-a/T2-06-repair-job-closes-the-damage` — `a247ef4ba9cd`
- `lane-a/T2-12-client-collectors-and-id-on-file` — `d62b9a0f6612`
- `lane-a/T2-13-self-qc-when-alone` — `800b27297bc1`
- `lane-a/T2-14-scan-a-label-to-item-card` — `1188d2b4ee64`
- `lane-a/T2-16-photo-rules-w27` — `fc66511075c5`
- `local/shadcn-b1aJD8RZg-luma-full-ui` — `274b2074ea56`
- `local/shadcn-b1avaxO6a-black-light` — `26a4b85f75ed`
- `local/shadcn-b1avaxO6a-pilot` — `d8a436f35742`

## Protected and deferred branches

PR #31 merged during this check; its GitHub main commit was fetched into the local object cache and both mains were compared separately. The integration branch is still checked out, so it remains protected. Keep other open PR heads, all checked-out branches, live lane work and recovery/checkpoint references. Folder names do not reliably identify the branch checked out there.

The rows below include every captured branch. `Not on GH main` is the number of tip-reachable commits absent from the captured GitHub main; it does not mean the work is unwanted or unimplemented by another commit.

| Scope | Branch | Tip | Not on GH main | Decision | Reason |
|---|---|---|---:|---|---|
| github | `claude/booqable-followups-port` | `d664277ac2a1` | 6 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `claude/cool-wozniak-dtw1ps` | `d4bea96fdcc9` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `feat/2026-10-16-rentals-selection-header` | `b677e8688750` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `feat/interactive-kpi-charts` | `11ba2e2ab126` | 16 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/2026-10-14-unified-button-positions` | `73a001449b8f` | 29 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/2026-10-15-phase1-header-action-gates` | `a17a2cc6a631` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/2026-10-18-baseline-and-audit-repairs` | `6912d6d13b83` | 18 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/calendar-p0-resource-reschedule` | `584950bf40c6` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/clients-one-search` | `52e839e77a1d` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/offline-durability-2026-10-19` | `b9339b378f66` | 5 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `fix/rental-navigation-links-2026-10-14` | `cc78342e3684` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `pr-19` | `07ea699ee3a1` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `pr-6` | `9b61d6d10835` | 16 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| github | `claude/bookable-design-analysis-ecb81e` | `ba48b427472b` | 424 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `claude/glass-theme-babin-v2-60f98c` | `a09db7448bd6` | 412 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `claude/remaining-task-49862e` | `4224763b767e` | 431 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `claude/reorg-step1` | `9840ea1b355f` | 421 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `claude/reorg-step2` | `872bb635f0d1` | 422 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `claude/suspicious-wescoff-e2639e` | `57bd2cb142ce` | 31 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `feat/unified-crew-delivery-search` | `33de1a0c8038` | 308 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `fix/ci-mock-tests-and-baseline-2026-10-14` | `263cd363e233` | 428 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `merge/codex-into-main-2026-10-12` | `c43812512ac0` | 399 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| github | `audit/ip-independence-2026-10-18` | `f9f19e897b26` | 4 | KEEP | recovery/backup intent: preserve pending retention review |
| github | `backup/main-before-babin-rentals-os-sync` | `ba48b427472b` | 424 | KEEP | recovery/backup intent: preserve pending retention review |
| github | `claude/booqable-babin-adoption-spec-de72fa` | `4bf41a213f8d` | 352 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/extend-rental-labels` | `06cc22b2e47f` | 368 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/fix-main-test-failures` | `201b86b58555` | 2 | KEEP | checked out in a worktree |
| github | `claude/hungry-gauss-e46f5d` | `4f3309dda67a` | 425 | KEEP | local branch tip differs; reconcile both tips |
| github | `claude/intelligent-ptolemy-050b04` | `8847636fef39` | 433 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/main-branch-setup-5c3c4f` | `f04e855dbc7c` | 423 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/md-brief-gaps` | `1683d905e61b` | 371 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/modest-hypatia-b79e4e` | `622dba3ce178` | 437 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/modest-neumann-ccc071` | `57bd2cb142ce` | 31 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/nervous-swartz-57bbce` | `9fd36b537218` | 425 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/new-session-yrv8p9` | `97adcb300106` | 10 | KEEP | open PR #23 |
| github | `claude/peaceful-grothendieck-10d979` | `003527a26fbc` | 425 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/phase6-five-states` | `06abbc039192` | 2 | KEEP | checked out in a worktree |
| github | `claude/phase6-law16-reports` | `9fc857891da9` | 2 | KEEP | checked out in a worktree |
| github | `claude/rental-workspace-files-review-30ac3a` | `044df9382d94` | 0 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/unruffled-hugle-26ac0d` | `5756e7f63311` | 427 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/wizardly-mirzakhani-d66742` | `a5d8c812e519` | 2 | KEEP | checked out in a worktree |
| github | `claude/work-tree-feature-copy-2eb747` | `ec1f855b70fe` | 347 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `claude/zen-swartz-228eaa` | `7b270f821a7c` | 340 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `codex/recovery-before-astra-phase0-20261019` | `c9ea1297325f` | 4 | KEEP | recovery/backup intent: preserve pending retention review |
| github | `feature/today-smart-attention-option-a` | `1cb235bf481b` | 6 | KEEP | checked out in a worktree |
| github | `fix/2026-10-14-client-reports-live-only` | `f118927a9977` | 9 | KEEP | open PR #7 |
| github | `fix/p0-sales-vat-truth-20261018` | `f3f826255727` | 1 | KEEP | checked out in a worktree |
| github | `fix/session-evidence-fail-closed` | `1af5603a3b2c` | 6 | KEEP | open PR #26 |
| github | `lane-a/T1-15-switch-user-with-name-plus-pin` | `9e5bc9b9ab06` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T2-09-bluetooth-scanner-at-the-packing-bench` | `f3dcf0c3a530` | 0 | KEEP | live or incomplete lane card |
| github | `lane-a/T2-09-main-integration` | `9b84ed8b6c6a` | 0 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T2-15-damage-found-during-reset` | `4d1903d093d1` | 3 | KEEP | open PR #30; live or incomplete lane card |
| github | `lane-a/T8-01-load-babin-s-plans` | `4272d3c897df` | 8 | KEEP | live or incomplete lane card |
| github | `lane-a/T8-02-plans-admin-screen` | `19797dd7b4e9` | 9 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T8-03-change-plan-with-credit-for-unused` | `fd989abb2553` | 10 | KEEP | live or incomplete lane card |
| github | `lane-a/T8-04-renew-a-lapsed-membership` | `816b722d6ef0` | 12 | KEEP | live or incomplete lane card |
| github | `lane-a/T8-05-member-benefits-at-booking` | `4f35d4557ead` | 13 | KEEP | live or incomplete lane card |
| github | `lane-a/T8-06-crew-overtime-half-or-full-day` | `ed13f2b2cf5e` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T8-06-crew-overtime-ui` | `4113cdc83621` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T8-07-timesheet-by-the-day` | `825a4aefb1bf` | 3 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-a/T8-09-staff-renting-gear` | `85d08e411dd2` | 7 | KEEP | live or incomplete lane card; local branch tip differs; reconcile both tips |
| github | `lane-a/T8-09-staff-renting-gear-finish` | `fd08c9441d7a` | 8 | KEEP | checked out in a worktree; live or incomplete lane card |
| github | `lane-b/T4-04-team-notes` | `cde1034b7063` | 2 | KEEP | checked out in a worktree |
| github | `lane-b/T4-05-shift-handovers` | `fb57e8ba4cff` | 2 | KEEP | live or incomplete lane card |
| github | `main` | `7279c9225785` | 0 | KEEP | main; checked out in a worktree |
| github | `merge/codex-step1-into-main` | `e6af99b34bcc` | 431 | KEEP | checked out in a worktree; local branch tip differs; reconcile both tips |
| github | `pr-7` | `f118927a9977` | 9 | KEEP | open PR #7 |
| github | `rebase/pr-28` | `890c69dd40f4` | 5 | KEEP | local branch tip differs; reconcile both tips |
| github | `step1-foundation` | `ea9518f91201` | 371 | KEEP | checked out in a worktree |
| github | `upload/babin-rentals-os-2026-10-13` | `bdd66daaaf19` | 423 | KEEP | recovery/backup intent: preserve pending retention review |
| github | `wip/main-loose-2026-10-08` | `ef5faa91d233` | 29 | KEEP | recovery/backup intent: preserve pending retention review |
| github | `wip/main-phase9-offline-2026-10-08` | `1313bbc5e03e` | 35 | KEEP | checked out in a worktree; recovery/backup intent: preserve pending retention review; local branch tip differs; reconcile both tips |
| github | `claude/app-design-wireframe-review-368e34` | `bbfa346aed6c` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| github | `claude/five-states-land` | `4532f3c3e51c` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| github | `lane-a/T0-06-archive-root-clutter` | `2010e592e2c0` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| github | `lane-a/T2-06-repair-job-closes-the-damage` | `a247ef4ba9cd` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| github | `lane-a/T2-14-scan-a-label-to-item-card` | `1188d2b4ee64` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| github | `lane-a/T2-16-photo-rules-w27` | `fc66511075c5` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/booqable-followups-port` | `d664277ac2a1` | 6 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `docs/workflow-v3-merge` | `622ff11c5417` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `feat/calendar-workbar-alignment` | `14dbbe3aab08` | 4 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `feat/interactive-kpi-charts` | `11ba2e2ab126` | 16 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `feat/quick-operations-v1-2` | `14dbbe3aab08` | 4 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `feat/rentals-workbar-alignment` | `a3ee014f167d` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `fix/2026-10-18-baseline-and-audit-repairs` | `6912d6d13b83` | 18 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `fix/calendar-p0-resource-reschedule` | `584950bf40c6` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `fix/offline-durability-2026-10-19` | `b9339b378f66` | 5 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `lane-b/T4-04-team-notes-on-the-database` | `4f8114cf409b` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-17` | `f540fb9cac34` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-19` | `07ea699ee3a1` | 2 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-24` | `d4bea96fdcc9` | 1 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-25` | `b9339b378f66` | 5 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-28` | `8ea3ea1f866d` | 4 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `pr-6` | `9b61d6d10835` | 16 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `rebase/pr-28` | `3760314d9ee9` | 7 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `rebase/pr-6` | `9b61d6d10835` | 16 | ARCHIVE_FIRST_UNMERGED | commits absent from main; archive tag required by T0-04 |
| local | `claude/bookable-design-analysis-ecb81e` | `ba48b427472b` | 424 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/glass-theme-babin-v2-60f98c` | `a09db7448bd6` | 412 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/hungry-gauss-e46f5d` | `69fcd58c90aa` | 426 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/remaining-task-49862e` | `4224763b767e` | 431 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/reorg-step1` | `9840ea1b355f` | 421 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/reorg-step2` | `872bb635f0d1` | 422 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `claude/suspicious-wescoff-e2639e` | `57bd2cb142ce` | 31 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `feat/unified-crew-delivery-search` | `33de1a0c8038` | 308 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `fix/ci-mock-tests-and-baseline-2026-10-14` | `263cd363e233` | 428 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `merge/codex-into-main-2026-10-12` | `c43812512ac0` | 399 | ARCHIVE_FIRST_UNRELATED | unrelated history; archive and inspect before any deletion |
| local | `audit/ip-independence-2026-10-18` | `f9f19e897b26` | 4 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `backup/main-before-babin-rentals-os-sync` | `ba48b427472b` | 424 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `claude/babin-rentals-spec-review-8d330f` | `79b433b8d124` | 2 | KEEP | checked out in a worktree |
| local | `claude/booqable-babin-adoption-spec-de72fa` | `370bae9ae4b3` | 353 | KEEP | checked out in a worktree |
| local | `claude/extend-rental-labels` | `4fe4feaded18` | 369 | KEEP | checked out in a worktree |
| local | `claude/fix-main-test-failures` | `201b86b58555` | 2 | KEEP | checked out in a worktree |
| local | `claude/intelligent-ptolemy-050b04` | `d4db0dbe9766` | 434 | KEEP | checked out in a worktree |
| local | `claude/main-branch-setup-5c3c4f` | `f6d062c7c93e` | 424 | KEEP | checked out in a worktree |
| local | `claude/md-brief-gaps` | `f9441894b8bd` | 372 | KEEP | checked out in a worktree |
| local | `claude/modest-hypatia-b79e4e` | `3c774137e978` | 438 | KEEP | checked out in a worktree |
| local | `claude/modest-neumann-ccc071` | `9d436f0dd2ee` | 32 | KEEP | checked out in a worktree |
| local | `claude/nervous-swartz-57bbce` | `170e8b79a8d0` | 426 | KEEP | checked out in a worktree |
| local | `claude/peaceful-grothendieck-10d979` | `06b02be32dbe` | 426 | KEEP | checked out in a worktree |
| local | `claude/phase6-five-states` | `06abbc039192` | 2 | KEEP | checked out in a worktree |
| local | `claude/phase6-law16-reports` | `9fc857891da9` | 2 | KEEP | checked out in a worktree |
| local | `claude/remove-repetitive-buttons-b373cd` | `02de99cee6ea` | 0 | KEEP | checked out in a worktree |
| local | `claude/rental-workspace-files-review-30ac3a` | `9c10c62b0de5` | 1 | KEEP | checked out in a worktree |
| local | `claude/shadcn-ui-docs-9b86d4` | `b487afb7b5ed` | 0 | KEEP | checked out in a worktree |
| local | `claude/shadcn-ui-patterns-96cb4c` | `14a74e472efc` | 1 | KEEP | checked out in a worktree |
| local | `claude/top-ten-ui-ux-problems-e99d4d` | `3048fbb0f633` | 5 | KEEP | checked out in a worktree |
| local | `claude/unruffled-hugle-26ac0d` | `465406089e74` | 428 | KEEP | checked out in a worktree |
| local | `claude/wizardly-mirzakhani-d66742` | `a5d8c812e519` | 2 | KEEP | checked out in a worktree |
| local | `claude/work-tree-feature-copy-2eb747` | `7ad0fcfc8de4` | 348 | KEEP | checked out in a worktree |
| local | `claude/zen-swartz-228eaa` | `83e8adcee0ec` | 341 | KEEP | checked out in a worktree |
| local | `claude/zoom-audit-on-main` | `542733637524` | 0 | KEEP | checked out in a worktree |
| local | `codex/cadra-responsive-ui-20261026` | `34cce2dcd9b9` | 0 | KEEP | checked out in a worktree |
| local | `codex/recovery-before-astra-continue-20261020-b00b60e2` | `b00b60e28dcc` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-astra-gate-repair-20261021b` | `43dec886bb98` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-astra-main-20261020` | `dc6ccc0021f4` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-astra-phase0-20261019` | `c9ea1297325f` | 4 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-astra-verification-20261020-0ea16434` | `0ea16434c48a` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-availability-20261020` | `790ddc7a36b4` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-confirm-checkpoint-20261023-022510` | `619f3d227173` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-confirm-lines-20261021-232710` | `d870bf2aa930` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-confirmation-readback-20261021` | `5d26cf8d8a42` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-current-gate-fixes-20261021` | `43dec886bb98` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-current-gates-20261023-115936` | `c3d54fab1ffb` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-current-main-20261023-173608` | `a3ee014f167d` | 2 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-dashboard-today-footer-20261021` | `19506f5a4081` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-minimum-width-header-20261021` | `505ffa516445` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-offline-identity-capture-20261020` | `65c8a20bd206` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-overflow-touch-fix-20261021` | `43dec886bb98` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-planning-reads-20261020` | `ba2f80cb486c` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-profile-test-contract-20261021` | `505ffa516445` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-before-reset-staff-20261023-022853` | `619f3d227173` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `codex/recovery-guard-blocked-20261023-182504` | `279de0e37b3c` | 0 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `docs/may-brief-decisions` | `dc6ccc0021f4` | 0 | KEEP | checked out in a worktree |
| local | `feat/all-surface-ui-coverage-20261024` | `79e6f2ae612b` | 4 | KEEP | checked out in a worktree |
| local | `feat/coss-ui-modernization` | `637197f0a316` | 0 | KEEP | checked out in a worktree |
| local | `feat/inventory-workbar-alignment` | `bac6dcf79851` | 6 | KEEP | checked out in a worktree |
| local | `feat/operations-workbar-alignment` | `f40c962211da` | 8 | KEEP | checked out in a worktree |
| local | `feat/reports-shadcn-modernization` | `518b42d4a0b9` | 0 | KEEP | checked out in a worktree |
| local | `feat/unified-record-workspace-manage-stock` | `2aa83b435271` | 3 | KEEP | checked out in a worktree |
| local | `feature/today-smart-attention-option-a` | `1cb235bf481b` | 6 | KEEP | checked out in a worktree |
| local | `fix/p0-sales-vat-truth-20261018` | `f3f826255727` | 1 | KEEP | checked out in a worktree |
| local | `fix/session-evidence-fail-closed` | `1af5603a3b2c` | 6 | KEEP | open PR #26 |
| local | `lane-a/T0-03-open-pull-request-triage` | `a6bb8f69abae` | 1 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T0-04-branch-triage` | `7279c9225785` | 0 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T1-15-switch-user-with-name-plus-pin` | `9e5bc9b9ab06` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T2-09-bluetooth-scanner-at-the-packing-bench` | `f3dcf0c3a530` | 0 | KEEP | live or incomplete lane card |
| local | `lane-a/T2-09-main-integration` | `9b84ed8b6c6a` | 0 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T2-12-id-collectors-complete` | `3e23ce2fb549` | 0 | KEEP | checked out in a worktree |
| local | `lane-a/T2-12-id-collectors-review` | `6bc1ca8abcac` | 3 | KEEP | checked out in a worktree |
| local | `lane-a/T2-15-damage-found-during-reset` | `4d1903d093d1` | 3 | KEEP | open PR #30; live or incomplete lane card |
| local | `lane-a/T8-01-load-babin-s-plans` | `4272d3c897df` | 8 | KEEP | live or incomplete lane card |
| local | `lane-a/T8-02-plans-admin-screen` | `19797dd7b4e9` | 9 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T8-03-change-plan-with-credit-for-unused` | `fd989abb2553` | 10 | KEEP | live or incomplete lane card |
| local | `lane-a/T8-04-renew-a-lapsed-membership` | `816b722d6ef0` | 12 | KEEP | live or incomplete lane card |
| local | `lane-a/T8-05-member-benefits-at-booking` | `4f35d4557ead` | 13 | KEEP | live or incomplete lane card |
| local | `lane-a/T8-06-crew-overtime-half-or-full-day` | `ed13f2b2cf5e` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T8-06-crew-overtime-ui` | `4113cdc83621` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T8-07-timesheet-by-the-day` | `825a4aefb1bf` | 3 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-a/T8-09-staff-renting-gear` | `fd08c9441d7a` | 8 | KEEP | live or incomplete lane card |
| local | `lane-a/T8-09-staff-renting-gear-finish` | `fd08c9441d7a` | 8 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-b/T4-04-team-notes` | `cde1034b7063` | 2 | KEEP | checked out in a worktree |
| local | `lane-b/T4-04-team-notes-repair` | `2427be19c436` | 0 | KEEP | checked out in a worktree |
| local | `lane-b/T4-05-shift-handover-on-the-database` | `db98d26c6f32` | 4 | KEEP | live or incomplete lane card |
| local | `lane-b/T4-05-shift-handovers` | `fb57e8ba4cff` | 2 | KEEP | live or incomplete lane card |
| local | `lane-b/T4-06-export-old-browser-only-entries` | `df3c877fcd05` | 5 | KEEP | live or incomplete lane card |
| local | `lane-b/T4-07-delivery-zones` | `5e021a0a0abc` | 2 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-b/T4-07-delivery-zones-and-fees` | `57c78ef92330` | 6 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-01-notification-records` | `3ae4471096ed` | 8 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-02-notification-centre` | `24ee984f0d3e` | 10 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-03-email-sending-service` | `64d62120b821` | 11 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-04-morning-digest` | `6e3c0c86dede` | 12 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-05-notification-preferences` | `3419210d612e` | 15 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-06-client-message-register` | `be9b3d39f22b` | 19 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-07-automatic-client-emails` | `4f19adb55f44` | 17 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-08-payment-reminders` | `be9b3d39f22b` | 19 | KEEP | live or incomplete lane card |
| local | `lane-b/T5-09-phone-pop-ups` | `4dfc9711767b` | 20 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-c/T3-01-re-book` | `fc10acb9d8dd` | 1 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-c/T3-14a-invoice-write-hardening` | `b373433d0bde` | 3 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `lane-nemotron/nem-02-role-security` | `9b61d6d10835` | 16 | KEEP | live or incomplete lane card |
| local | `lane-nemotron/nem-03-request-perf` | `9b84ed8b6c6a` | 0 | KEEP | live or incomplete lane card |
| local | `lane-nemotron/nem-04-responsive-a11y` | `9b84ed8b6c6a` | 0 | KEEP | live or incomplete lane card |
| local | `lane-nemotron/nem-05-release-gates` | `9b84ed8b6c6a` | 0 | KEEP | live or incomplete lane card |
| local | `lane-nemotron/qa-lifecycle-gaps` | `4126767cf26b` | 0 | KEEP | checked out in a worktree; live or incomplete lane card |
| local | `main` | `7279c9225785` | 0 | KEEP | main; checked out in a worktree |
| local | `merge/codex-step1-into-main` | `309bef6ea45b` | 432 | KEEP | checked out in a worktree |
| local | `pr-23` | `97adcb300106` | 10 | KEEP | open PR #23 |
| local | `pr-26` | `1af5603a3b2c` | 6 | KEEP | open PR #26 |
| local | `pr-7` | `f118927a9977` | 9 | KEEP | open PR #7 |
| local | `rebase/pr-6-clean` | `4126767cf26b` | 0 | KEEP | checked out in a worktree |
| local | `step1-foundation` | `ea9518f91201` | 371 | KEEP | checked out in a worktree |
| local | `upload/babin-rentals-os-2026-10-13` | `bdd66daaaf19` | 423 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `wip/main-loose-2026-10-08` | `ef5faa91d233` | 29 | KEEP | recovery/backup intent: preserve pending retention review |
| local | `wip/main-phase9-offline-2026-10-08` | `6664dbfdbe35` | 36 | KEEP | checked out in a worktree; recovery/backup intent: preserve pending retention review |
| local | `claude/app-design-wireframe-review-368e34` | `bbfa346aed6c` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/five-states-land` | `4532f3c3e51c` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/law16-land` | `bc2bea2da37a` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/membership-activate` | `d31499d7c7dd` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/remaining-task-port` | `bd707150879b` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/remote-control-a62d87` | `02de99cee6ea` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/reorg-step4` | `7b8d6f2da1bb` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/reorg-step5` | `9983808be664` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `claude/sad-pasteur-8cac69` | `eac94cf0df47` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `design/single-shell-desktop-workspace` | `2f468d7004b9` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `feat/eng-checklist-20261024` | `5723af4f3dba` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `feat/global-shell-phase1` | `7aa3af222fd6` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `feat/page-workbars-phase2` | `662138cb1ec0` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T0-06-archive-root-clutter` | `2010e592e2c0` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T2-06-repair-job-closes-the-damage` | `a247ef4ba9cd` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T2-12-client-collectors-and-id-on-file` | `d62b9a0f6612` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T2-13-self-qc-when-alone` | `800b27297bc1` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T2-14-scan-a-label-to-item-card` | `1188d2b4ee64` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `lane-a/T2-16-photo-rules-w27` | `fc66511075c5` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `local/shadcn-b1aJD8RZg-luma-full-ui` | `274b2074ea56` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `local/shadcn-b1avaxO6a-black-light` | `26a4b85f75ed` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |
| local | `local/shadcn-b1avaxO6a-pilot` | `d8a436f35742` | 0 | SAFE_TO_DELETE | Tip reachable from both mains; no detected hold |

## Evidence and limits

- `BRANCH_DELETION_MANIFEST_2026-10-30.json` records exact expected tips for candidates; recheck them, worktrees and PR state before any deletion.
- `inventory.json` / `branches.csv` contain complete branch classifications; `unmerged-commits.json` lists the actual commits absent from GitHub main for each locally available tip.
- Live remote heads came from a read-only `git ls-remote --heads origin`; PR heads/states came from the GitHub connector. The PR search briefly returned #24 as open, but its direct detail response was closed without merge, so it is not counted as open.
- Active-use and recovery holds are conservative. This is a commit-retention check, not a claim that each branch feature works.
- No source tests were necessary: application source and schema were not changed.

## Independent verification

Native Git independently passed 28/28 ancestry checks, 22/22 exact local tip checks, 6/6 live-snapshot GitHub tip checks, and worktree/open-PR name and SHA exclusions. Local main stayed at the captured commit during verification. The 56 checked-out branch names were checked before and after, with no candidate intersection.

This is the audit phase of T0-04. Branch removal and archive-tag creation remain unperformed and require a later explicit instruction. No application source or schema was changed.

Raw evidence is retained locally at `C:\Users\use\.codex\visualizations\2026\10\27\01a17fa1-9706-72c1-b7fd-df0b2fe7adf7\branch-deletion-review-20261030` (`inventory.json`, `branches.csv`, `unmerged-commits.json`, live heads and PR snapshots).

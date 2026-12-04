# Remote branch inventory, 2026-12-04 (T0-04)

Read-only inventory of every head on `origin`. Nothing was deleted, pushed, tagged or changed on GitHub.

- Remote heads: **585**. Open pull requests: **107**. Trunk: `origin/main` at `9cc6cb9a8`.
- Method: `git ls-remote --heads origin`; after `git fetch origin`, `git rev-list --count` against `origin/main` for ahead and behind; `git worktree list` for checkouts; `gh pr list` (open, merged, closed) for pull requests. Every record is in the JSON file beside this one.
- Deletion needs the owner's approval of a specific list (T0-04). The batches below are proposals only.

## Summary

| Category | Heads | Meaning |
|---|---:|---|
| Protected: never delete | 3 | main, backup/*, archive/*, recovery/* |
| Open pull request: keep | 103 | an open PR uses this head |
| Checked out in a worktree: keep | 15 | a local worktree has this branch |
| Fully merged into main, no open PR | 116 | zero commits not in main; proposed deletion batch A |
| Merged PR, commits not in main | 132 | a PR for this head merged, but commits are not reachable from main (squash or rebase); owner review, then batch B |
| Unmerged work, no open PR | 216 | commits not in main and no open PR; owner decides keep or abandon |

## Verification of the classifications

Two read-only checks ran after the inventory.

- A workflow of four agents re-checked **108 of the 585 heads** with their own `git` and `gh` commands: 25 fully merged, 25 merged-PR heads with commits not in main, 25 unmerged, and all 33 heads in the keep groups (15 checked out, 15 with an open PR, 3 protected). **All 108 agreed** with the category in this file. No head had moved since the inventory.
- The sample is evidence, not proof for every head. Each deletion needs a per-branch check on the day it runs.
- Overlaps the checks found. None of them changes a category:
  - `feat/reference-shell-ui-20261112` and `fix/t3-17-fail-closed-extension-clash` are checked out and also have merged PRs (#150, #172).
  - `fix/demo-login-recovery-20261129` is detached at its open PR's commit, in a worktree.
  - `lane-a/T1-infra-wave-a-readiness` shares commit `90050a7f7` with the checked-out `windows_backup_migration_hygiene`.
  - Eight unmerged heads also have closed, unmerged PRs (#7, #45, #72, #75, #86, #89, #280, #402). They stay in the unmerged group.

## Protected: never delete (3)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `backup/main-before-babin-rentals-os-sync` | 424 | 1401 | 2026-10-15 | — |
| `backup/pr70-f0b72db1` | 0 | 806 | 2026-11-02 | — |
| `main` | 0 | 0 | 2026-11-27 | — |

## Open pull request: keep (103)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `audit/stage-2-browser-uat-reconciliation-20261124` | 1 | 117 | 2026-11-24 | open #407 |
| `bsec/p0-batch1-auth-pin-session` | 1 | 7 | 2026-11-27 | open #518 |
| `bsec/p0-batch2-db-integrity` | 1 | 7 | 2026-11-27 | open #519 |
| `bsec/p0-batch3-secrets-credentials` | 1 | 7 | 2026-11-27 | open #520 |
| `bsec/p0-batch4-api-security` | 1 | 7 | 2026-11-27 | open #521 |
| `bsec/p0-batch5-inventory-integrity` | 1 | 3 | 2026-11-27 | open #522 |
| `bsec/p1-batch10-vat-tds-accounting` | 2 | 3 | 2026-11-28 | open #528 |
| `bsec/p1-batch11-reports-analytics` | 2 | 3 | 2026-11-28 | open #529 |
| `bsec/p1-batch12-rental-lifecycle` | 1 | 3 | 2026-11-27 | open #530 |
| `bsec/p1-batch6-audit-logs` | 1 | 3 | 2026-11-27 | open #523 |
| `bsec/p1-batch7-nepal-datetime` | 1 | 3 | 2026-11-27 | open #524 |
| `bsec/p1-batch8-ai-intelligence` | 2 | 3 | 2026-11-27 | open #525 |
| `bsec/p1-batch9-offline-sync` | 1 | 3 | 2026-11-27 | open #527 |
| `docs/brs-enforcement-trace-20261126` | 2 | 114 | 2026-11-26 | open #478 |
| `docs/business-rules-simplification-20261125` | 3 | 114 | 2026-11-25 | open #460 |
| `docs/master-law-registry-20261125` | 7 | 114 | 2026-11-25 | open #433 |
| `docs/software-factory-v1-20261125` | 2 | 114 | 2026-11-25 | open #408 |
| `feat/canonical-expense-create-20261125` | 2 | 103 | 2026-11-24 | open #418 |
| `fix/cancellation-boundary-promotion-440` | 7 | 60 | 2026-11-25 | open #450 |
| `fix/cancellation-finance-truthfulness-445` | 0 | 45 | 2026-11-25 | open #482 |
| `fix/cancellation-settlement-truth-20261125` | 2 | 114 | 2026-11-25 | open #436 |
| `fix/cancelled-custody-stage-440` | 11 | 60 | 2026-11-25 | open #453 |
| `fix/cancelled-handover-session-440` | 8 | 54 | 2026-11-25 | open #464 |
| `fix/cancelled-serial-unit-pickup-440` | 16 | 54 | 2026-11-25 | open #471 |
| `fix/checkbox-multi-filters-20261125` | 2 | 114 | 2026-11-25 | open #425 |
| `fix/ci-law17-new-rental-submit-20261126` | 2 | 114 | 2026-11-25 | open #490 |
| `fix/cloudflare-workers-preview-spa-config-20261126` | 7 | 114 | 2026-11-26 | open #493 |
| `fix/compact-status-pills-20261125` | 1 | 114 | 2026-11-25 | open #424 |
| `fix/crew-mobile-roster-compact-20261203` | 32 | 0 | 2026-12-03 | open #549 |
| `fix/custody-reconciled-440-20261125` | 5 | 52 | 2026-11-25 | open #479 |
| `fix/demo-login-recovery-20261129` | 2 | 0 | 2026-11-28 | open #532 |
| `fix/disposable-operations-assertions-20261129` | 8 | 8 | 2026-11-28 | open #531 |
| `fix/email-rpc-least-privilege-mock-stop-20261126` | 4 | 108 | 2026-11-26 | open #497 |
| `fix/expired-push-device-guard-20261201` | 10 | 0 | 2026-11-30 | open #543 |
| `fix/handover-hydration-unsaved-navigation-443` | 6 | 57 | 2026-11-25 | open #459 |
| `fix/inventory-n7-status-pills-20261203` | 31 | 0 | 2026-12-03 | open #548 |
| `fix/inventory-responsive-selection-20261126` | 22 | 72 | 2026-11-25 | open #491 |
| `fix/law-cancel-fee-validation-20261125` | 2 | 114 | 2026-11-25 | open #435 |
| `fix/law-discount-nonfinite-20261125` | 5 | 114 | 2026-11-25 | open #434 |
| `fix/mobile-bookings-layout-20261125` | 14 | 72 | 2026-11-25 | open #452 |
| `fix/mobile-dispatch-preview-20261125` | 4 | 72 | 2026-11-25 | open #449 |
| `fix/notification-dispatch-guards-20261130` | 5 | 0 | 2026-11-30 | open #535, open #534 |
| `fix/notification-replay-guard-20261201` | 9 | 0 | 2026-11-30 | open #542, open #540 |
| `fix/offline-storage-status-20261202` | 30 | 0 | 2026-12-02 | open #547 |
| `fix/operations-cases-filter-isolation-20261125` | 2 | 63 | 2026-11-25 | open #441 |
| `fix/partner-stock-read-contract-20261125` | 4 | 105 | 2026-11-25 | open #415 |
| `fix/payment-hold-link-ui-20261125` | 4 | 85 | 2026-11-24 | open #421 |
| `fix/playwright-staging-safety-20261125` | 1 | 91 | 2026-11-25 | open #410 |
| `fix/push-rpc-least-privilege-20261130` | 6 | 0 | 2026-11-30 | open #537, open #536 |
| `fix/push-subscription-ownership-20261130` | 8 | 0 | 2026-11-30 | open #539, open #538 |
| `fix/rental-card-responsive-layout-20261125` | 1 | 114 | 2026-11-25 | open #426 |
| `fix/rentals-mobile-search-resize-20261203` | 32 | 0 | 2026-12-03 | open #550 |
| `fix/responsive-bulk-action-toolbar-20261125` | 1 | 114 | 2026-11-25 | open #427 |
| `fix/settings-responsive-navigation-20261125` | 1 | 114 | 2026-11-25 | open #423 |
| `fix/settings-responsive-navigation-20261126` | 18 | 72 | 2026-11-25 | open #489 |
| `fix/staging-inventory-cancellation-drift-20261125` | 1 | 57 | 2026-11-25 | open #456 |
| `integration/bsec-backend-12-batches-20261129` | 6 | 0 | 2026-11-30 | open #533 |
| `integration/custody-qc-signed-handover-20261126` | 7 | 47 | 2026-11-25 | open #481 |
| `integration/launch-law-repairs-20261125` | 1 | 65 | 2026-11-25 | open #439 |
| `integration/launch-rule-safeguards-20261125` | 1 | 65 | 2026-11-25 | open #438 |
| `integration/notification-security-consolidated-20261201` | 29 | 0 | 2026-12-02 | open #544 |
| `integration/payment-expense-verification-20261125` | 1 | 70 | 2026-11-25 | open #429 |
| `integration/responsive-ui-20261125` | 2 | 73 | 2026-11-25 | open #428 |
| `lane-a/T0-security-notification-runtime` | 9 | 0 | 2026-12-01 | open #541 |
| `lane-a/T0-vitest-security-20261201` | 4 | 0 | 2026-12-01 | open #545 |
| `test/cancellation-branch-boundary-440` | 8 | 63 | 2026-11-25 | open #442 |
| `test/cancellation-ledger-baseline-445` | 2 | 58 | 2026-11-25 | open #457 |
| `test/cancellation-serial-unit-boundary-440` | 12 | 54 | 2026-11-25 | open #467 |
| `test/cancellation-session-completion-boundary-440` | 5 | 54 | 2026-11-25 | open #463 |
| `test/cancellation-settlement-matrix-445` | 0 | 43 | 2026-11-25 | open #483 |
| `test/cancellation-two-session-440` | 13 | 60 | 2026-11-25 | open #454 |
| `test/cancelled-custody-stage-440` | 9 | 60 | 2026-11-25 | open #451 |
| `test/disposable-expense-persistence-20261125` | 5 | 88 | 2026-11-24 | open #419 |
| `test/disposable-rental-draft-20261125` | 2 | 88 | 2026-11-24 | open #420 |
| `test/floor-qc-truthful-verification-20261125` | 9 | 52 | 2026-11-25 | open #480 |
| `test/full-return-reset-close-20261126` | 9 | 47 | 2026-11-25 | open #488 |
| `test/operations-handover-acceptance-443` | 2 | 52 | 2026-11-25 | open #469 |
| `test/operations-popup-navigation-20261125` | 4 | 62 | 2026-11-25 | open #444 |
| `test/partial-pickup-second-session-443-20261126` | 14 | 47 | 2026-11-26 | open #487 |
| `test/payment-client-isolation-20261125` | 3 | 65 | 2026-11-25 | open #437 |
| `test/payment-hold-existing-links-430` | 1 | 54 | 2026-11-25 | open #465 |
| `test/physical-pickup-cancellation-race-440` | 5 | 58 | 2026-11-25 | open #455 |
| `test/playwright-e2e` | 7 | 98 | 2026-11-26 | open #411 |
| `test/whole-app-refinement-20261125` | 2 | 77 | 2026-11-25 | open #422 |
| `wip/app-audit-20261124-20261127` | 1 | 135 | 2026-11-27 | open #498 |
| `wip/babin-rentals-os-t2-17-20261127` | 1 | 780 | 2026-11-27 | open #499 |
| `wip/cadra-responsive-ui-20261127` | 1 | 1020 | 2026-11-27 | open #500 |
| `wip/codex-lane-side-todos-0dcf86-20261127` | 1 | 566 | 2026-11-27 | open #501 |
| `wip/guarded-branch-integration-20261024-20261127` | 1 | 1059 | 2026-11-27 | open #502 |
| `wip/partial-pickup-quantity-20261127` | 32 | 47 | 2026-11-27 | open #503 |
| `wip/t0-03-pr81-check-20261127` | 1 | 651 | 2026-11-27 | open #504 |
| `wip/t1-14-desktop-performance-20261127` | 2 | 226 | 2026-11-27 | open #505 |
| `wip/t2-12-id-collectors-20261127` | 1 | 995 | 2026-11-27 | open #506 |
| `wip/t2-22-turnaround-design-20261127` | 2 | 545 | 2026-11-27 | open #507 |
| `wip/t3-02-deposit-setup-20261127` | 2 | 792 | 2026-11-27 | open #508 |
| `wip/t3-13-truthful-subrent-20261127` | 2 | 505 | 2026-11-27 | open #509 |
| `wip/t3-14-draft-resync-integrity-20261127` | 4 | 505 | 2026-11-27 | open #510 |
| `wip/t3-18-security-repair-20261127` | 6 | 639 | 2026-11-27 | open #511 |
| `wip/t3-19-scan-unit-repair-20261127` | 2 | 505 | 2026-11-27 | open #512 |
| `wip/t7-10-backend-verification-20261127` | 1 | 8 | 2026-11-27 | open #513 |
| `wip/tds-rulings-20261127` | 15 | 545 | 2026-11-27 | open #514 |
| `wip/verified-release-checkpoint-20261127` | 5 | 1067 | 2026-11-27 | open #515 |
| `wip/windows_batch_product_variants-20261127` | 1 | 354 | 2026-11-27 | open #516 |

## Checked out in a worktree: keep (15)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `ci/route-pr-full-mac-main-windows-20261110` | 1 | 603 | 2026-11-10 | closed #124 |
| `feat/reference-shell-ui-20261112` | 11 | 566 | 2026-11-13 | merged #150 |
| `fix/ci-main-after-t5-13-20261108` | 2 | 658 | 2026-11-08 | — |
| `fix/t3-17-fail-closed-extension-clash` | 2 | 554 | 2026-11-15 | merged #172 |
| `fix/t9-02-db-external-holds-20261122` | 9 | 277 | 2026-11-22 | closed #323 |
| `lane-a/T1-14-first-load-p0-warehouse` | 8 | 8 | 2026-12-04 | — |
| `lane-a/T2-19-signature-at-return-when-flagged` | 1 | 554 | 2026-11-15 | — |
| `lane-a/T2-20-floor-adds-consumables-at-pack-and` | 3 | 554 | 2026-11-15 | — |
| `lane-c/141-secure-storage-ipc-sanitization` | 8 | 639 | 2026-11-13 | — |
| `lane-c/T3-07-expense-payment-authority` | 38 | 714 | 2026-11-06 | — |
| `lane-c/T3-20-who-owes` | 7 | 639 | 2026-11-16 | — |
| `playwright-disposable-20261127` | 3 | 8 | 2026-12-03 | — |
| `reconcile_t3_cards` | 3 | 505 | 2026-11-20 | — |
| `repaired/pr-225-rls-0241-least-privilege` | 5 | 505 | 2026-11-19 | — |
| `step1-foundation` | 371 | 1401 | 2026-10-12 | — |

## Fully merged into main, no open PR (116)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `a11y/jsx-lint-fixes` | 0 | 788 | 2026-11-02 | — |
| `audit/acceptance-status-evidence-20261122` | 0 | 280 | 2026-11-22 | merged #319 |
| `audit/eight-card-acceptance-verification-20261121` | 0 | 348 | 2026-11-21 | merged #287 |
| `audit/eight-card-acceptance-verify` | 0 | 352 | 2026-11-21 | merged #293 |
| `audit/windows-t1-02-staging-apply-draft-20261120` | 0 | 472 | 2026-11-20 | merged #252 |
| `ci/dual-full-ci-main` | 0 | 618 | 2026-11-10 | merged #120 |
| `ci/verify-contracts-fix` | 0 | 783 | 2026-11-02 | merged #70 |
| `ci/verify-fix-e111ca56` | 0 | 807 | 2026-11-02 | — |
| `claude/file-update-d4b7b1` | 0 | 856 | 2026-11-01 | — |
| `claude/rental-workspace-files-review-30ac3a` | 0 | 1202 | 2026-10-19 | — |
| `claude/revenue-coordinator-gate-2026-11-19` | 0 | 418 | 2026-11-20 | merged #246 |
| `docs/advance-remaining-acceptance-cards-20261120` | 0 | 426 | 2026-11-20 | merged #256 |
| `docs/ai01-api-discovery-20261126` | 0 | 112 | 2026-11-25 | merged #485 |
| `docs/counter-dual-entry-trial-runbook` | 0 | 146 | 2026-11-24 | merged #395 |
| `docs/reconcile-merged-cards-t1-t3-truth` | 0 | 405 | 2026-11-21 | merged #265 |
| `docs/sticker-station-universal-qr-20261126` | 0 | 112 | 2026-11-26 | merged #494 |
| `docs/supabase-staging-preflight-20261102` | 0 | 614 | 2026-11-10 | merged #68 |
| `docs/t0-09-ci-policy-reconcile-20261121` | 0 | 390 | 2026-11-21 | merged #264 |
| `docs/t0-09-green-ci-and-protection-gap-20261121` | 0 | 335 | 2026-11-21 | merged #300 |
| `docs/t1-02-staging-readonly-reconcile-20261121` | 0 | 408 | 2026-11-21 | merged #261 |
| `docs/t1-04-production-rpc-grants-audit-20261121` | 0 | 394 | 2026-11-21 | merged #272 |
| `docs/t7-01-t3-23-acceptance-reconcile-20261121` | 0 | 335 | 2026-11-21 | merged #301 |
| `feat/day-x-launch-runbook-and-ui-hardening` | 0 | 120 | 2026-11-24 | merged #405 |
| `feat/delivery-grid-and-nepali-reconciled` | 0 | 463 | 2026-11-20 | — |
| `feat/launch-migrations-2026-11-22` | 0 | 256 | 2026-11-23 | merged #329 |
| `feat/t7-14-away-switch-20261122` | 0 | 271 | 2026-11-23 | merged #325 |
| `feat/ui-kpi-captions-and-movement-counts` | 0 | 341 | 2026-11-21 | merged #298 |
| `feat/week4-cutover-dry-run-and-smoke-test-protocol` | 0 | 130 | 2026-11-24 | merged #400 |
| `feat/week5-release-candidate-manifest-and-disaster-recovery` | 0 | 126 | 2026-11-24 | merged #401 |
| `fix/booking-request-link-retry-20261125` | 0 | 103 | 2026-11-24 | merged #413 |
| `fix/ci-dedupe-and-parallel-runner-plan-20261106` | 0 | 640 | 2026-11-10 | merged #109 |
| `fix/ci-staging-inventory-258` | 0 | 355 | 2026-11-21 | merged #294 |
| `fix/contrast-theme-roadmap-status-truth` | 0 | 200 | 2026-11-23 | merged #359 |
| `fix/creation-no-false-success-20261125` | 0 | 103 | 2026-11-24 | merged #416 |
| `fix/docs-t109-resend-dns-provider-generated-20261121` | 0 | 383 | 2026-11-21 | merged #279 |
| `fix/handover-hydration-dirty-443` | 0 | 54 | 2026-11-25 | merged #458 |
| `fix/operations-submit-settlement-20261125` | 0 | 103 | 2026-11-24 | merged #414 |
| `fix/p0-restore-main-ci-rental-submit-law17` | 0 | 112 | 2026-11-26 | merged #495 |
| `fix/payment-database-hold-20261125` | 0 | 69 | 2026-11-25 | merged #431 |
| `fix/payment-fail-closed-20261125` | 0 | 103 | 2026-11-24 | merged #412 |
| `fix/pr-35-rider-crypto-failclosed` | 0 | 601 | 2026-11-10 | merged #125 |
| `fix/resend-staging-recipient-guard-20261126` | 0 | 106 | 2026-11-26 | merged #492 |
| `fix/security-public-availability-visibility-20261121` | 0 | 369 | 2026-11-21 | merged #277 |
| `fix/supabase-backend-stabilization-20261125` | 0 | 105 | 2026-11-25 | merged #409 |
| `fix/t1-03-migration-planner-fail-closed-20261121` | 0 | 399 | 2026-11-21 | merged #263 |
| `fix/T1-16-truthful-settings-toggles` | 0 | 836 | 2026-11-02 | merged #60 |
| `fix/T7-02-public-catalogue-availability-failclosed-20261123` | 0 | 244 | 2026-11-23 | merged #339 |
| `fix/t703-kyc-desk-role-hardening` | 0 | 348 | 2026-11-21 | merged #297 |
| `fix/week3-acceptance-typecheck` | 0 | 132 | 2026-11-24 | — |
| `integration/combined-launch-candidate-20261125` | 0 | 52 | 2026-11-25 | merged #432 |
| `integration/launch-consolidation-hold-20261125` | 0 | 63 | 2026-11-25 | — |
| `integration/launch-repair-20261125` | 0 | 72 | 2026-11-25 | merged #417 |
| `integration/physical-pickup-acceptance-440` | 0 | 53 | 2026-11-25 | — |
| `integration/verified-custody-qc-20261126` | 0 | 47 | 2026-11-25 | — |
| `lane-a/floor-and-consumables-acceptance` | 0 | 298 | 2026-11-22 | merged #314 |
| `lane-a/host-ops-verification-acceptance` | 0 | 278 | 2026-11-22 | merged #324 |
| `lane-a/T1-01-fresh-production-backup-plus-restore-drill` | 0 | 383 | 2026-11-21 | merged #274 |
| `lane-a/T1-02-staging-project` | 0 | 362 | 2026-11-21 | merged #292 |
| `lane-a/T1-02-T1-09-T9-01-reconcile-done` | 0 | 301 | 2026-11-22 | merged #313 |
| `lane-a/T1-04-batch-0-close-the-six-anonymous` | 0 | 396 | 2026-11-21 | merged #262 |
| `lane-a/T1-05-nine-role-seats-plus-read-only` | 0 | 325 | 2026-11-21 | merged #303 |
| `lane-a/T1-05-T2-20-staging-hosted-acceptance` | 0 | 314 | 2026-11-22 | merged #308 |
| `lane-a/T1-06-reconcile-release-documentation` | 0 | 319 | 2026-11-21 | merged #306 |
| `lane-a/T1-06-storage-scoping-accepted-on-staging` | 0 | 323 | 2026-11-21 | merged #305 |
| `lane-a/T1-06-T2-22-staging-acceptance` | 0 | 307 | 2026-11-22 | merged #311 |
| `lane-a/T1-07-cloudflare-isolated-site-builds-20261123` | 0 | 234 | 2026-11-23 | merged #338 |
| `lane-a/T1-09-email-evidence-verification` | 0 | 276 | 2026-11-22 | merged #331 |
| `lane-a/T1-09-email-from-babinrentals-com` | 0 | 373 | 2026-11-21 | merged #275 |
| `lane-a/T1-15-switch-user-with-name-plus-pin` | 0 | 795 | 2026-11-02 | — |
| `lane-a/T2-09-bluetooth-scanner-at-the-packing-bench` | 0 | 980 | 2026-10-28 | — |
| `lane-a/T2-09-main-integration` | 0 | 957 | 2026-10-30 | merged #31 |
| `lane-a/T2-13-T2-18-T7-04-staging-acceptance` | 0 | 309 | 2026-11-22 | merged #310 |
| `lane-a/T2-15-damage-found-during-reset` | 0 | 834 | 2026-11-02 | merged #30 |
| `lane-a/T2-24-partner-stock-0253` | 0 | 413 | 2026-11-20 | merged #257 |
| `lane-a/T2-25-current-main-printing` | 0 | 602 | 2026-11-10 | merged #130 |
| `lane-a/T2-staging-floor-loop-acceptance` | 0 | 317 | 2026-11-22 | merged #309 |
| `lane-a/T8-02-plans-admin-screen` | 0 | 974 | 2026-10-28 | — |
| `lane-a/T8-03-change-plan-with-credit-for-unused` | 0 | 973 | 2026-10-28 | — |
| `lane-a/T8-04-renew-a-lapsed-membership` | 0 | 821 | 2026-11-02 | — |
| `lane-a/T8-06-crew-overtime-half-or-full-day` | 0 | 802 | 2026-11-02 | — |
| `lane-a/T8-07-timesheet-by-the-day` | 0 | 800 | 2026-11-02 | — |
| `lane-a/T8-08-tds-on-crew-payouts` | 0 | 952 | 2026-10-31 | — |
| `lane-a/T8-09-staff-renting-gear` | 0 | 974 | 2026-10-29 | — |
| `lane-a/T8-09-staff-renting-gear-finish` | 0 | 974 | 2026-10-29 | — |
| `lane-a/T9-01-bring-the-catalogue-and-clients-across` | 0 | 354 | 2026-11-21 | merged #288 |
| `lane-b/card-5-graphite-repaint-glass-removal` | 0 | 566 | 2026-11-12 | — |
| `lane-b/T4-01-delivery-dispatch-on-the-database` | 0 | 948 | 2026-10-31 | — |
| `lane-b/T4-07-delivery-zones` | 0 | 968 | 2026-10-31 | — |
| `lane-b/T4-12-bulk-edit-products` | 0 | 708 | 2026-11-06 | — |
| `lane-b/T5-12-offer-emails-to-clients` | 0 | 712 | 2026-11-07 | — |
| `lane-b/T5-13-edit-email-and-document-texts` | 0 | 711 | 2026-11-08 | — |
| `lane-b/T6-02-string-catalogue-and-lint` | 0 | 742 | 2026-11-04 | — |
| `lane-b/T6-06-wave-3-back-office` | 0 | 730 | 2026-11-05 | merged #107 |
| `lane-c/acceptance-reconciliation-t3-06-t3-23` | 0 | 260 | 2026-11-23 | merged #337 |
| `lane-c/client-auth-and-cutover-holds-acceptance` | 0 | 293 | 2026-11-22 | merged #316 |
| `lane-c/T3-20-T3-23-accountant-acceptance` | 0 | 311 | 2026-11-22 | merged #307 |
| `lane-c/T3-deposits-agreements-subrent-acceptance` | 0 | 290 | 2026-11-22 | merged #317 |
| `lane-c/T3-smart-reservations` | 0 | 920 | 2026-10-31 | — |
| `lane-c/T7-07-refunds-and-reconciliation` | 0 | 357 | 2026-11-21 | merged #266 |
| `lane-c/T7-07-T7-10-reconcile-done` | 0 | 296 | 2026-11-22 | merged #315 |
| `lane-c/T7-10-security-review-the-n-7-gate` | 0 | 339 | 2026-11-21 | merged #299 |
| `lane-c/T7-11-launch` | 0 | 346 | 2026-11-21 | merged #271 |
| `lane-c/T7-online-booking-acceptance` | 0 | 305 | 2026-11-22 | merged #312 |
| `lane-nemotron/nem-03-request-perf` | 0 | 957 | 2026-10-30 | — |
| `lane-nemotron/nem-04-responsive-a11y` | 0 | 957 | 2026-10-30 | — |
| `lane-nemotron/nem-05-release-gates` | 0 | 957 | 2026-10-30 | — |
| `lane-nemotron/T4-11-report-problem-20261103` | 0 | 779 | 2026-11-03 | — |
| `preview/staff-verified-20261125` | 0 | 76 | 2026-11-24 | — |
| `reconcile_card_acceptance` | 0 | 430 | 2026-11-20 | merged #253 |
| `refactor/queries-cast-helpers` | 0 | 1 | 2026-11-27 | merged #526 |
| `refactor/todo-cleanups-1-to-7` | 0 | 5 | 2026-11-27 | merged #517 |
| `review/windows-priority-reconciliation-20261122` | 0 | 274 | 2026-11-22 | merged #335 |
| `security_acceptance_audit` | 0 | 201 | 2026-11-23 | merged #348 |
| `test/supabase-role-isolation-20261123` | 0 | 197 | 2026-11-23 | merged #354 |
| `test/t3-device-emulation-current-main-20261120` | 0 | 495 | 2026-11-20 | merged #238 |
| `test/week2-core-rental-hardening-matrix` | 0 | 138 | 2026-11-24 | merged #398, merged #396 |

## Merged PR, commits not in main (132)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `audit/47-acceptance-pending-register-20261120` | 1 | 474 | 2026-11-20 | merged #250 |
| `audit/mac-8-card-audit-20261119` | 8 | 497 | 2026-11-20 | merged #235 |
| `audit/mac-mini-ci-pr-reconcile-20261110` | 1 | 599 | 2026-11-10 | merged #132 |
| `audit/sec01-int02-post-cutover-verification` | 1 | 188 | 2026-11-23 | merged #358 |
| `audit/supabase-migration-drift-20261123` | 1 | 168 | 2026-11-23 | merged #352 |
| `audit/supabase-security-acceptance-20261123` | 1 | 169 | 2026-11-23 | merged #350 |
| `audit/t1-02-migration-blocker-classification-20261120` | 6 | 477 | 2026-11-20 | merged #248 |
| `audit/t1-02-staging-manifest-20261123` | 2 | 223 | 2026-11-23 | merged #340 |
| `chore/dependency-security-hardening` | 1 | 566 | 2026-11-12 | merged #151 |
| `chore/workstation-safe-sync-2026-11-09` | 11 | 619 | 2026-11-10 | merged #116 |
| `ci/mac-full-windows-light-20261110` | 5 | 616 | 2026-11-10 | merged #122 |
| `ci/route-full-pr-checks-to-mac-20261110` | 1 | 617 | 2026-11-10 | merged #121 |
| `docs/2026-11-01-recovery-current-main` | 2 | 854 | 2026-11-01 | merged #50 |
| `docs/2026-11-02-no-cloud-release-verification` | 2 | 845 | 2026-11-02 | merged #61 |
| `docs/ci-merge-gate-20261117` | 6 | 530 | 2026-11-18 | merged #193 |
| `docs/hosted-staging-rehearsal-20261112` | 3 | 569 | 2026-11-12 | merged #144 |
| `docs/mac-t4-08-security-audit-20261120` | 3 | 495 | 2026-11-20 | merged #237 |
| `docs/migration-content-hash-audit-20261112` | 3 | 568 | 2026-11-12 | merged #145 |
| `docs/migration-lexical-triage-20261112` | 3 | 567 | 2026-11-12 | merged #146 |
| `docs/owner-launch-scope-defer-hardware-20261120` | 5 | 488 | 2026-11-20 | merged #241 |
| `docs/owner-rulings-2026-11-02` | 17 | 619 | 2026-11-10 | merged #69 |
| `docs/owner-rulings-2026-11-09` | 10 | 514 | 2026-11-18 | merged #194 |
| `docs/p0-launch-blocker-ledger-20261123` | 1 | 161 | 2026-11-23 | merged #384 |
| `docs/reconcile-merged-t3-cards-20261115` | 8 | 545 | 2026-11-17 | merged #167 |
| `docs/reconcile-t3-merge-acceptance-20261120` | 1 | 498 | 2026-11-20 | merged #236 |
| `docs/reconcile-t3-merged-acceptance-20261117` | 1 | 532 | 2026-11-17 | merged #187 |
| `docs/rules-consolidation-20261104` | 10 | 619 | 2026-11-10 | merged #91 |
| `docs/rulings-2026-11-10-ease-of-use` | 2 | 566 | 2026-11-12 | merged #149 |
| `docs/staging-migration-readonly-preflight-20261112` | 1 | 572 | 2026-11-12 | merged #142 |
| `docs/staging-rehearsal-bundle-and-loop-hardening` | 1 | 162 | 2026-11-23 | merged #386 |
| `docs/staging-source-snapshot-20261120` | 5 | 485 | 2026-11-20 | merged #245 |
| `docs/t0-04-readonly-branch-inventory-20261121` | 5 | 387 | 2026-11-21 | merged #267 |
| `docs/t1-02-staging-safe-baseline-20261120` | 2 | 487 | 2026-11-20 | merged #243 |
| `docs/t1-04-live-anon-audit-20261120` | 1 | 487 | 2026-11-20 | merged #244 |
| `docs/t1-pr-review-status-20261116` | 4 | 507 | 2026-11-18 | merged #178 |
| `docs/ui-ux-reference-reconciliation-20261112` | 2 | 566 | 2026-11-12 | merged #148 |
| `docs/unified-launch-2026-11-12` | 5 | 566 | 2026-11-12 | merged #155 |
| `docs/ux-card4-register-dux` | 2 | 601 | 2026-11-10 | merged #127 |
| `docs/week-1-launch-progress-update` | 1 | 163 | 2026-11-23 | merged #385 |
| `docs/win-7-card-audit-20261119` | 1 | 505 | 2026-11-19 | merged #227 |
| `docs/win-b2-t9-07-staff-training` | 1 | 529 | 2026-11-18 | merged #199 |
| `docs/win-b3-t1-09-email-config` | 3 | 505 | 2026-11-18 | merged #217 |
| `docs/win-b3-t1-11-role-smoke-test` | 3 | 505 | 2026-11-18 | merged #218 |
| `docs/win-b3-t3-05-ird-ebilling` | 1 | 478 | 2026-11-20 | merged #219 |
| `docs/win-b3-t9-05-day-x-runbook` | 5 | 505 | 2026-11-20 | merged #221 |
| `docs/win-b3-t9-06-runoff-tracking` | 5 | 505 | 2026-11-20 | merged #222 |
| `docs/win-b3-t9-08-booqable-archive` | 5 | 505 | 2026-11-20 | merged #220 |
| `docs/win-cross-track-roadmap-reconciliation` | 1 | 497 | 2026-11-20 | merged #239 |
| `docs/win-t3-roadmap-reconciliation` | 1 | 505 | 2026-11-19 | merged #228 |
| `feat/intelligence-phase-t2-t3-children-and-guides` | 2 | 187 | 2026-11-23 | merged #361 |
| `feat/intelligence-real-data-pilot-acceptance` | 2 | 174 | 2026-11-23 | merged #366 |
| `feat/intelligence-shadow-evaluation` | 5 | 177 | 2026-11-23 | merged #364 |
| `feat/intelligence-smart-equipment-draft-entry` | 3 | 226 | 2026-11-23 | merged #346 |
| `feat/intelligence-training-center-eval-shell` | 7 | 226 | 2026-11-23 | merged #347 |
| `feat/launch-sprint-a-os-p0-audit` | 2 | 566 | 2026-11-14 | merged #158 |
| `feat/t2-23-product-overbooking-0245` | 1 | 429 | 2026-11-20 | merged #254 |
| `feat/t3-31-counter-sale-atomic` | 1 | 505 | 2026-11-19 | merged #234 |
| `feat/t7-13-option-picker-ui` | 1 | 229 | 2026-11-23 | merged #343 |
| `feat/win-b2-t7-12-recommendations` | 1 | 529 | 2026-11-17 | merged #196 |
| `feat/win-b2-t7-13-product-variants` | 1 | 529 | 2026-11-17 | merged #197 |
| `feat/win-b2-t7-14-away-mode` | 3 | 529 | 2026-11-18 | merged #200 |
| `feat/win-b2-t7-17-legacy-links` | 1 | 529 | 2026-11-18 | merged #198 |
| `feat/win-b2-t9-01-import-dryrun` | 3 | 529 | 2026-11-18 | merged #195 |
| `feat/win-b2-t9-02-external-holds` | 3 | 529 | 2026-11-18 | merged #202 |
| `feat/win-b3-t7-08-my-bookings-view` | 1 | 509 | 2026-11-18 | merged #215 |
| `feat/win-b3-t7-16-analytics` | 1 | 509 | 2026-11-18 | merged #212 |
| `fix/2026-10-14-unified-button-positions` | 29 | 1400 | 2026-10-14 | merged #4 |
| `fix/2026-11-01-driver-client-view-scope-0203` | 5 | 854 | 2026-11-01 | merged #52 |
| `fix/2026-11-01-equipment-preview-current-main` | 3 | 854 | 2026-11-02 | merged #51 |
| `fix/2026-11-02-ci-coverage-timeout-35min` | 1 | 849 | 2026-11-02 | merged #57 |
| `fix/ci-electron-local-guard-command-20261112` | 2 | 570 | 2026-11-12 | merged #143 |
| `fix/ci-mac-setup-node-cache-hang-20261117` | 1 | 533 | 2026-11-17 | merged #186 |
| `fix/ci-main-i18n-assertions-20261105` | 4 | 734 | 2026-11-05 | merged #106 |
| `fix/ci-main-required-check-on-mac-20261111` | 1 | 574 | 2026-11-11 | merged #139 |
| `fix/ci-main-template-capability-20261109` | 3 | 652 | 2026-11-09 | merged #111 |
| `fix/ci-windows-smoke-manual-20261112` | 1 | 573 | 2026-11-12 | merged #140 |
| `fix/p0-t3-29-refund-credit-authorization-20261120` | 5 | 487 | 2026-11-20 | merged #242 |
| `fix/rental-navigation-links-2026-10-14` | 2 | 1399 | 2026-10-14 | merged #2 |
| `fix/rls-0241-clash-at-risk-least-privilege` | 4 | 506 | 2026-11-18 | merged #225 |
| `fix/security-electron-safe-storage-ipc-20261112` | 12 | 571 | 2026-11-12 | merged #141 |
| `fix/security-verified-staff-switch-20261112` | 13 | 566 | 2026-11-12 | merged #147 |
| `fix/security-vite-ghsa-p4f5-76q4-ffq7` | 1 | 529 | 2026-11-18 | merged #192 |
| `fix/t0-09-ci-gate-drift-20261121` | 2 | 381 | 2026-11-21 | merged #289 |
| `fix/T0-10-mock-safe-tests-current-main` | 6 | 844 | 2026-11-02 | merged #64 |
| `fix/T0-11-current-main-local-gates` | 6 | 843 | 2026-11-02 | merged #65 |
| `fix/t1-08-hosted-acceptance-truth-20261123` | 4 | 164 | 2026-11-23 | merged #382 |
| `fix/t1-17-real-mfa-security-repair-20261123` | 2 | 228 | 2026-11-23 | merged #344 |
| `fix/t3-13-subrental-partner-validation` | 1 | 505 | 2026-11-19 | merged #231 |
| `fix/t3-19-scanner-burst-and-conflict` | 2 | 505 | 2026-11-19 | merged #230 |
| `fix/t3-20-receivables-aging-basis` | 1 | 505 | 2026-11-19 | merged #233 |
| `fix/t3-23-monthly-pack-bill-photos` | 1 | 505 | 2026-11-19 | merged #232 |
| `fix/t4-09-route-branch-hardening-0209` | 12 | 581 | 2026-11-11 | merged #71 |
| `fix/t9-01-fail-closed-reconcile-20261122` | 9 | 277 | 2026-11-22 | merged #332 |
| `lane-a/T0-03-open-pull-request-triage` | 3 | 554 | 2026-11-15 | merged #165 |
| `lane-a/T1-02-free-staging-preflight-20261116` | 1 | 486 | 2026-11-20 | merged #179 |
| `lane-a/T1-05-nine-role-staging-harness` | 1 | 554 | 2026-11-16 | merged #173 |
| `lane-a/T1-06-storage-privacy-isolation` | 1 | 554 | 2026-11-16 | merged #174 |
| `lane-a/T1-07-hosting-configuration` | 2 | 545 | 2026-11-16 | merged #175 |
| `lane-a/T1-08-safe-error-monitoring` | 5 | 545 | 2026-11-17 | merged #176 |
| `lane-a/T1-14-loading-route-performance` | 6 | 545 | 2026-11-17 | merged #177 |
| `lane-a/T1-18-sign-in-events-and-new-device` | 2 | 227 | 2026-11-23 | merged #345 |
| `lane-a/T2-17-unit-editor-permissions-preflight` | 24 | 619 | 2026-11-10 | merged #90 |
| `lane-a/T2-18-finish-evidence-capture-what-t2-16` | 33 | 583 | 2026-11-11 | merged #80 |
| `lane-a/T2-21-planned-downtime-with-a-reason` | 2 | 554 | 2026-11-15 | merged #170 |
| `lane-b/assigned-cards-verification` | 1 | 486 | 2026-11-20 | merged #160 |
| `lane-b/card-1-duplicate-quick-actions` | 2 | 599 | 2026-11-10 | merged #126 |
| `lane-b/card-3-ui-clean-up` | 5 | 599 | 2026-11-10 | merged #128 |
| `lane-c/card-2-booking-conflict-modal` | 2 | 599 | 2026-11-10 | merged #129 |
| `lane-c/T3-03-cancellation-fee-tiers` | 10 | 543 | 2026-11-17 | merged #168 |
| `lane-c/T3-06-invoice-and-agreement-documents` | 3 | 542 | 2026-11-17 | merged #169 |
| `lane-c/T3-19-scan-add-equipment` | 2 | 558 | 2026-11-15 | merged #163 |
| `lane-c/T3-24-quick-expense-bill-photo` | 3 | 545 | 2026-11-16 | merged #166 |
| `lane-c/T3-31-acceptance-checks` | 1 | 497 | 2026-11-20 | merged #240 |
| `mac/T2-20-floor-consumables` | 3 | 531 | 2026-11-17 | merged #189 |
| `mac/T3-10-after-hours-line` | 6 | 530 | 2026-11-17 | merged #188 |
| `perf/supabase-targeted-query-tuning-20261123` | 1 | 167 | 2026-11-23 | merged #355 |
| `rebase/ux-2026-11-03-filter-chip-touch-target-1100` | 1 | 742 | 2026-11-05 | merged #97 |
| `rebase/ux-2026-11-03-mobile-search-ime-0600` | 1 | 742 | 2026-11-05 | merged #102 |
| `rebase/ux-2026-11-03-quantity-stepper-ime` | 1 | 742 | 2026-11-05 | merged #98 |
| `rebase/ux-2026-11-03-service-warning-a11y` | 1 | 742 | 2026-11-05 | merged #100 |
| `repair/pr-53-invoice-extension-auth` | 1 | 584 | 2026-11-11 | merged #135 |
| `repair/pr-54-availability-fail-closed` | 2 | 574 | 2026-11-11 | merged #137 |
| `repair/pr-55-hold-auth` | 1 | 599 | 2026-11-10 | merged #133 |
| `repair/pr-59-driver-rls-regressions` | 2 | 574 | 2026-11-11 | merged #136 |
| `repair/pr-7-client-reports` | 8 | 603 | 2026-11-10 | merged #123 |
| `repair/team-notes-all-roles-reconcile` | 1 | 590 | 2026-11-11 | merged #134 |
| `security/win-b2-t1-17-money-role-mfa` | 2 | 529 | 2026-11-18 | merged #203 |
| `security/win-b2-t1-18-login-audit` | 2 | 529 | 2026-11-18 | merged #204 |
| `security/win-b2-t7-09-abuse-protection` | 1 | 529 | 2026-11-18 | merged #201 |
| `security/win-b3-t1-04-anon-rpcs` | 3 | 505 | 2026-11-18 | merged #216 |
| `test/2026-11-02-local-auth-postgrest-gate` | 7 | 844 | 2026-11-02 | merged #63 |
| `test/partial-quantity-pickup-443` | 7 | 47 | 2026-11-25 | merged #486 |

## Unmerged work, no open PR (216)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `audit/dependencies-exact-lock-20261203` | 31 | 0 | 2026-12-03 | — |
| `audit/git-all-workstreams-20261121` | 6 | 382 | 2026-11-21 | closed #278 |
| `audit/ip-independence-2026-10-18` | 4 | 1218 | 2026-10-18 | — |
| `audit/t1-02-windows-hosted-acceptance-plan-20261120` | 1 | 380 | 2026-11-21 | closed #255 |
| `audit/windows-t1-02-ledger-fingerprints-20261121` | 1 | 382 | 2026-11-21 | — |
| `backup_migration_ledger_windows` | 6 | 545 | 2026-11-16 | — |
| `cherrypick/astra-phase0` | 1 | 950 | 2026-10-31 | — |
| `ci/mac-pr-smoke-20261109` | 4 | 651 | 2026-11-09 | closed #117 |
| `ci/mac03-lightweight-probe-20261109` | 1 | 651 | 2026-11-09 | closed #118 |
| `ci/windows-self-hosted-runner` | 1 | 790 | 2026-11-02 | — |
| `claude/bookable-design-analysis-ecb81e` | 424 | 1401 | 2026-10-15 | — |
| `claude/booqable-babin-adoption-spec-de72fa` | 353 | 1401 | 2026-10-26 | — |
| `claude/booqable-followups-port` | 6 | 1234 | 2026-10-17 | — |
| `claude/cool-wozniak-dtw1ps` | 1 | 1218 | 2026-10-19 | closed #24 |
| `claude/equipment-draft-preview-rename-a5f063` | 3 | 842 | 2026-11-02 | — |
| `claude/extend-rental-labels` | 368 | 1401 | 2026-10-16 | — |
| `claude/fix-main-test-failures` | 2 | 1205 | 2026-10-19 | — |
| `claude/glass-theme-babin-v2-60f98c` | 412 | 1401 | 2026-10-13 | — |
| `claude/hungry-gauss-e46f5d` | 425 | 1401 | 2026-10-15 | — |
| `claude/intelligent-ptolemy-050b04` | 433 | 1401 | 2026-10-16 | — |
| `claude/main-branch-setup-5c3c4f` | 423 | 1401 | 2026-10-16 | — |
| `claude/md-brief-gaps` | 371 | 1401 | 2026-10-08 | — |
| `claude/modest-hypatia-b79e4e` | 437 | 1401 | 2026-10-16 | — |
| `claude/modest-neumann-ccc071` | 31 | 1401 | 2026-10-08 | — |
| `claude/nervous-swartz-57bbce` | 425 | 1401 | 2026-10-16 | — |
| `claude/new-session-yrv8p9` | 10 | 1218 | 2026-10-19 | closed #23, closed #16 |
| `claude/peaceful-grothendieck-10d979` | 425 | 1401 | 2026-10-16 | — |
| `claude/phase6-five-states` | 2 | 1255 | 2026-10-16 | — |
| `claude/phase6-law16-reports` | 2 | 1252 | 2026-10-17 | — |
| `claude/pr35-rider-link-security-8bf9b6` | 28 | 849 | 2026-11-02 | — |
| `claude/remaining-task-49862e` | 431 | 1401 | 2026-10-15 | — |
| `claude/reorg-step1` | 421 | 1401 | 2026-10-13 | — |
| `claude/reorg-step2` | 422 | 1401 | 2026-10-13 | — |
| `claude/scale-test-cards` | 1 | 566 | 2026-11-12 | — |
| `claude/suspicious-wescoff-e2639e` | 31 | 1401 | 2026-10-08 | — |
| `claude/unruffled-hugle-26ac0d` | 427 | 1401 | 2026-10-16 | — |
| `claude/wizardly-mirzakhani-d66742` | 2 | 1035 | 2026-10-25 | — |
| `claude/work-tree-feature-copy-2eb747` | 347 | 1401 | 2026-10-16 | — |
| `claude/zen-swartz-228eaa` | 340 | 1401 | 2026-10-16 | — |
| `codex/recovery-before-astra-phase0-20261019` | 4 | 1208 | 2026-10-19 | — |
| `copilot/release-hold-reconcile-migrations` | 5 | 619 | 2026-11-10 | closed #59 |
| `docs/2026-11-01-closed-pr-recovery-review` | 4 | 860 | 2026-11-01 | closed #47 |
| `docs/acceptance-register-2026-11-22` | 2 | 308 | 2026-11-22 | — |
| `docs/booqable-adoptions-verification-20261121` | 1 | 339 | 2026-11-21 | closed #302 |
| `docs/launch-plan-week4-certification` | 1 | 124 | 2026-11-24 | closed #404 |
| `docs/launch-rulings-2026-11-22` | 2 | 277 | 2026-11-22 | — |
| `docs/pr-ci-inventory-2026-11-10` | 1 | 619 | 2026-11-10 | — |
| `docs/rental-protection-sop-20261124` | 2 | 118 | 2026-11-24 | closed #402 |
| `docs/status-truth-t1-17-t1-18-t0-09-20261122` | 6 | 263 | 2026-11-23 | closed #330 |
| `feat/2026-10-16-rentals-selection-header` | 2 | 1347 | 2026-10-16 | closed #21 |
| `feat/interactive-kpi-charts` | 16 | 1218 | 2026-10-18 | — |
| `feat/launch-sprint-b-public-catalogue` | 1 | 486 | 2026-11-20 | closed #156 |
| `feat/launch-sprint-c-client-portal` | 1 | 486 | 2026-11-20 | closed #157 |
| `feat/manager-approvals-to-owner` | 3 | 277 | 2026-11-22 | — |
| `feat/t2-24-partner-stock` | 1 | 414 | 2026-11-21 | closed #268 |
| `feat/t7-13-family-schema` | 4 | 306 | 2026-11-22 | — |
| `feat/unified-crew-delivery-search` | 308 | 1401 | 2026-10-03 | — |
| `feat/win-b3-t7-07-refunds-model` | 3 | 509 | 2026-11-20 | closed #214 |
| `feat/win-b3-t7-15-payment-links` | 3 | 509 | 2026-11-20 | closed #213 |
| `feat/win-t7-02-booking-site-and-public-catalogue` | 1 | 505 | 2026-11-19 | — |
| `feat/win-t7-03-client-accounts-by-verified-email` | 3 | 505 | 2026-11-19 | — |
| `feat/win-t7-04-requests-and-staff-queue` | 2 | 505 | 2026-11-19 | — |
| `feat/windows-t2-23-product-overbooking` | 1 | 505 | 2026-11-18 | — |
| `feature/today-smart-attention-option-a` | 6 | 1218 | 2026-10-18 | — |
| `fix/2026-10-14-client-reports-live-only` | 9 | 1398 | 2026-10-14 | closed #7 |
| `fix/2026-10-15-phase1-header-action-gates` | 1 | 1350 | 2026-10-16 | closed #18 |
| `fix/2026-10-18-baseline-and-audit-repairs` | 18 | 1218 | 2026-10-19 | — |
| `fix/2026-11-01-ci-team-notes-delivery-tests` | 10 | 886 | 2026-11-01 | closed #36 |
| `fix/2026-11-01-driver-client-view-rls-regression` | 5 | 857 | 2026-11-01 | closed #49 |
| `fix/2026-11-01-extend-session-identity-branch` | 3 | 905 | 2026-11-01 | closed #44 |
| `fix/2026-11-01-invoice-resync-execute` | 2 | 905 | 2026-11-10 | closed #33 |
| `fix/2026-11-01-minimal-main-ci-repair` | 9 | 865 | 2026-11-01 | closed #40 |
| `fix/2026-11-01-reservation-fail-closed` | 7 | 905 | 2026-11-10 | closed #32 |
| `fix/2026-11-01-restore-equipment-unsaved-preview` | 2 | 860 | 2026-11-01 | closed #45 |
| `fix/2026-11-01-rider-crypto-and-regression-gates` | 9 | 897 | 2026-11-01 | closed #35 |
| `fix/2026-11-01-rider-l47-secure-issuance-test` | 30 | 886 | 2026-11-01 | closed #43 |
| `fix/2026-11-01-team-notes-all-internal-staff` | 14 | 886 | 2026-11-01 | closed #38 |
| `fix/2026-11-02-availability-fail-closed` | 24 | 841 | 2026-11-10 | closed #54 |
| `fix/2026-11-02-ecc-invoice-extension-auth` | 3 | 849 | 2026-11-02 | closed #53 |
| `fix/2026-11-02-hold-auth-0204` | 8 | 849 | 2026-11-02 | closed #55 |
| `fix/acceptance-citations-2026-11-22` | 1 | 306 | 2026-11-22 | — |
| `fix/booking-kathmandu-date-defaults-20261121` | 3 | 382 | 2026-11-21 | — |
| `fix/calendar-p0-resource-reschedule` | 1 | 1067 | 2026-10-23 | — |
| `fix/ci-jsx-duplicate-attributes-1005` | 4 | 780 | 2026-11-03 | closed #76 |
| `fix/ci-law17-client-copy-20261104` | 2 | 744 | 2026-11-04 | closed #92 |
| `fix/ci-localization-assertions-20261106` | 4 | 715 | 2026-11-07 | closed #108 |
| `fix/ci-mock-tests-and-baseline-2026-10-14` | 428 | 1401 | 2026-10-15 | — |
| `fix/ci-t104-doc-test-20261120` | 1 | 484 | 2026-11-20 | closed #247 |
| `fix/ci-t5-13-six-assertions-20261108` | 1 | 711 | 2026-11-08 | closed #110 |
| `fix/clients-one-search` | 1 | 1202 | 2026-10-19 | — |
| `fix/docs-t711-one-way-domain-cutover-20261121` | 23 | 505 | 2026-11-21 | closed #280 |
| `fix/email-rejection-fixture-20261202` | 29 | 0 | 2026-12-02 | — |
| `fix/email-runtime-test-boundary-20261202` | 23 | 0 | 2026-12-02 | — |
| `fix/integration-runtime-regressions-20261202` | 28 | 0 | 2026-12-02 | — |
| `fix/main-green-20261103` | 7 | 778 | 2026-11-03 | closed #83 |
| `fix/offline-durability-2026-10-19` | 5 | 1208 | 2026-10-19 | closed #25 |
| `fix/operations-shell-lifecycle-and-redirects` | 1 | 124 | 2026-11-24 | closed #403 |
| `fix/p0-sales-vat-truth-20261018` | 1 | 1218 | 2026-10-18 | — |
| `fix/restore-evidence-fail-closed-20261203` | 32 | 0 | 2026-12-03 | — |
| `fix/scoped-delivery-digest-20261201` | 16 | 0 | 2026-12-01 | — |
| `fix/screenlock-native-confirm-20261104` | 1 | 777 | 2026-11-04 | — |
| `fix/session-evidence-fail-closed` | 7 | 1208 | 2026-11-10 | closed #26 |
| `fix/shell-native-confirm` | 2 | 782 | 2026-11-02 | — |
| `fix/shell-native-confirm-current-main-20261103` | 1 | 780 | 2026-11-03 | closed #73 |
| `fix/staging-inventory-0255-digest` | 1 | 356 | 2026-11-21 | closed #295 |
| `fix/submit-request-paisa` | 11 | 300 | 2026-11-22 | — |
| `fix/t1-17-migration-0267-status-truth-20261123` | 3 | 258 | 2026-11-23 | closed #342 |
| `fix/t2-07-reset-needed-next-fail-closed` | 5 | 780 | 2026-11-03 | closed #74 |
| `fix/t2-08-real-qr-and-code128-labels` | 4 | 780 | 2026-11-03 | closed #75 |
| `fix/T4-07-delivery-zone-money-rls-0205` | 16 | 841 | 2026-11-02 | closed #58 |
| `fix/t7-payment-intent-owner-auth-20261121` | 9 | 382 | 2026-11-21 | closed #282 |
| `fix/t7-request-view-tenant-isolation-20261121` | 6 | 382 | 2026-11-21 | closed #281 |
| `fix/t703-private-id-document-permissions-20261121` | 89 | 505 | 2026-11-21 | closed #284 |
| `fix/t705-fonepay-verifier-fail-closed-20261121` | 28 | 505 | 2026-11-21 | closed #286 |
| `fix/t705-payment-allocation-service-only-20261121` | 20 | 505 | 2026-11-21 | closed #285 |
| `fix/t707-refunded-intent-terminal-20261121` | 20 | 505 | 2026-11-21 | closed #283 |
| `fix/t8-06-crew-overtime-actor-validation` | 4 | 780 | 2026-11-03 | closed #72 |
| `fix/t9-02-external-holds-repair-20261122` | 9 | 277 | 2026-11-22 | closed #333 |
| `fix/tablet-login-hit-test-20261129` | 1 | 0 | 2026-11-28 | — |
| `fix/transactional-email-security-batch-20261202` | 19 | 0 | 2026-12-02 | — |
| `fix/unit-tests-mock-env` | 2 | 639 | 2026-11-10 | — |
| `fix/ux-calendar-feed-url-20261106` | 2 | 729 | 2026-11-06 | — |
| `fix/ux-evidence-real-files-20261106` | 1 | 715 | 2026-11-06 | — |
| `fix/ux-filter-touch-targets-20261106` | 3 | 729 | 2026-11-06 | — |
| `fix/ux-freshness-timestamp-20261106` | 1 | 729 | 2026-11-06 | — |
| `fix/ux-push-subscription-truth-20261106` | 1 | 729 | 2026-11-06 | — |
| `fix/ux-real-qr-barcode-labels-20261106` | 1 | 729 | 2026-11-06 | — |
| `fix/ux-scanner-floor-outcome-20261106` | 1 | 715 | 2026-11-06 | — |
| `fix/week2-matrix-ts-unused-imports` | 3 | 142 | 2026-11-24 | — |
| `gh-pages` | 5 | 1401 | 2026-11-11 | — |
| `integration/handover-physical-pickup-verified-20261125` | 6 | 57 | 2026-11-25 | — |
| `integration/handover-verified-candidate-20261125` | 3 | 57 | 2026-11-25 | — |
| `integration/physical-pickup-after-handover-20261125` | 3 | 54 | 2026-11-25 | — |
| `lane-a/T0-04-remote-branch-triage-20261116` | 1 | 545 | 2026-11-16 | — |
| `lane-a/T0-10-safe-mock-test-runner` | 6 | 883 | 2026-11-01 | closed #41 |
| `lane-a/T0-11-local-gates` | 14 | 883 | 2026-11-01 | closed #42 |
| `lane-a/T1-01-backup-verification-20261116` | 1 | 545 | 2026-11-16 | — |
| `lane-a/T1-02-staging-readiness-20261116` | 1 | 545 | 2026-11-16 | — |
| `lane-a/T1-03-ledger-reconciliation-20261116` | 1 | 545 | 2026-11-16 | — |
| `lane-a/t1-09-email-evidence-20261122` | 8 | 277 | 2026-11-22 | closed #327 |
| `lane-a/T1-12-backups-and-recovery-as-a-routine` | 1 | 188 | 2026-11-23 | closed #373 |
| `lane-a/T1-12-routine-backup-recovery-20261116` | 1 | 545 | 2026-11-16 | — |
| `lane-a/T1-infra-wave-a-readiness` | 3 | 554 | 2026-11-16 | — |
| `lane-a/T8-01-load-babin-s-plans` | 2 | 977 | 2026-10-28 | — |
| `lane-a/T8-05-member-benefits-at-booking` | 2 | 971 | 2026-11-02 | — |
| `lane-a/T8-06-crew-overtime-ui` | 2 | 971 | 2026-10-29 | — |
| `lane-a/t9-01-booqable-migration-reconciliation-20261122` | 9 | 277 | 2026-11-22 | closed #326 |
| `lane-b/card-10-settings-admin-group` | 1 | 566 | 2026-11-13 | — |
| `lane-b/card-5-graphite-paper-repaint` | 2 | 566 | 2026-11-12 | — |
| `lane-b/card-6-technician-new-rental` | 1 | 566 | 2026-11-12 | — |
| `lane-b/card-7-reports-5-groups` | 1 | 566 | 2026-11-13 | — |
| `lane-b/card-8-inventory-clients-more` | 1 | 566 | 2026-11-12 | — |
| `lane-b/card-9-search-header-palette` | 1 | 566 | 2026-11-12 | — |
| `lane-b/card-e1-sidebar-per-role` | 1 | 566 | 2026-11-12 | — |
| `lane-b/card-e2-today-glance` | 2 | 560 | 2026-11-14 | — |
| `lane-b/card-e3-booking-detail-tabs` | 1 | 558 | 2026-11-15 | — |
| `lane-b/card-e4-floor-screens` | 1 | 560 | 2026-11-15 | — |
| `lane-b/card-e5-delivery-simplification` | 1 | 558 | 2026-11-15 | — |
| `lane-b/card-e6-calendar-simple-month` | 2 | 558 | 2026-11-15 | — |
| `lane-b/card-e7-finance-tabs` | 1 | 558 | 2026-11-15 | — |
| `lane-b/T4-04-team-notes` | 2 | 978 | 2026-10-29 | — |
| `lane-b/T4-05-shift-handovers` | 2 | 971 | 2026-10-29 | — |
| `lane-b/ux-polish-forgiveness-and-sync` | 2 | 651 | 2026-11-09 | — |
| `lane-c/acceptance-evidence-t7-t3-20261122` | 10 | 277 | 2026-11-22 | closed #328 |
| `lane-c/settings-editable-permissions` | 7 | 639 | 2026-11-12 | — |
| `lane-c/T3-31-counter-sale` | 3 | 505 | 2026-11-19 | closed #229 |
| `lane-c/T7-05-online-payment-fonepay-first` | 13 | 505 | 2026-11-20 | — |
| `lane-c/T7-06-esewa-and-khalti` | 17 | 505 | 2026-11-20 | — |
| `lane-c/T7-08-my-bookings` | 14 | 505 | 2026-11-20 | — |
| `lane-c/T7-09-bot-and-abuse-protection` | 5 | 505 | 2026-11-19 | — |
| `lane-c/T7-12-recommended-items` | 15 | 505 | 2026-11-20 | — |
| `lane-c/T7-13-products-with-options-on-one-page` | 11 | 505 | 2026-11-19 | — |
| `lane-c/T7-14-away-switch-for-online-booking` | 7 | 505 | 2026-11-19 | — |
| `lane-c/T7-15-payment-link-from-any-booking` | 87 | 505 | 2026-11-21 | closed #269 |
| `lane-c/T7-16-store-analytics-ga4-and-meta-pixel` | 13 | 470 | 2026-11-20 | closed #270 |
| `lane-c/T7-17-old-store-links-open-the-same` | 9 | 505 | 2026-11-19 | — |
| `lane-c/T7-full-stack-reconciliation` | 1 | 386 | 2026-11-21 | closed #290 |
| `lane-nemotron/nem-02-role-security` | 17 | 1398 | 2026-10-30 | — |
| `mac/T3-29-clashing-extensions` | 3 | 529 | 2026-11-18 | closed #207 |
| `merge/codex-into-main-2026-10-12` | 399 | 1401 | 2026-10-12 | — |
| `merge/codex-step1-into-main` | 431 | 1401 | 2026-10-13 | — |
| `perf/ci-one-run-per-pr-offline-install` | 3 | 780 | 2026-11-10 | closed #77 |
| `playwright-disposable-combined-20261202` | 30 | 0 | 2026-12-02 | — |
| `playwright-disposable-role-boundaries-20261203` | 31 | 0 | 2026-12-03 | — |
| `pr-19` | 2 | 1234 | 2026-10-17 | — |
| `pr-6` | 16 | 1398 | 2026-10-15 | — |
| `pr-7` | 9 | 1398 | 2026-10-14 | — |
| `rebase/pr-28` | 5 | 1161 | 2026-10-28 | — |
| `reconcile/T0-11-on-main-20261102` | 6 | 843 | 2026-11-02 | — |
| `reconcile/T4-07-delivery-money-current-main-20261102` | 16 | 841 | 2026-11-02 | — |
| `repair/pr-126-dedup-quick-actions` | 3 | 566 | 2026-11-12 | — |
| `repair/pr-129-booking-conflict-modal` | 3 | 566 | 2026-11-12 | — |
| `repair/pr-91-rules-consolidation` | 1 | 577 | 2026-11-11 | closed #138 |
| `repaired/pr-179-staging-preflight` | 19 | 505 | 2026-11-19 | — |
| `repaired/pr-219-ird-ebilling-paper-vat` | 4 | 505 | 2026-11-19 | — |
| `review/2026-11-01-staff-copy-and-default-time-tests` | 7 | 902 | 2026-11-01 | closed #34 |
| `security/2026-11-01-rider-token-issuance-idempotency` | 31 | 886 | 2026-11-01 | closed #39 |
| `security/2026-11-01-rider-token-privilege-lockdown` | 19 | 886 | 2026-11-01 | closed #37 |
| `security/win-t7-10-online-booking-n7-review` | 1 | 505 | 2026-11-19 | — |
| `test/bsec-nine-role-storage-20261129` | 2 | 0 | 2026-11-28 | — |
| `test/operations-custody-443` | 1 | 62 | 2026-11-25 | — |
| `test/p0-finance-custody-baseline-20261129` | 1 | 0 | 2026-11-28 | — |
| `upload/babin-rentals-os-2026-10-13` | 423 | 1401 | 2026-10-14 | — |
| `ux/2026-11-03-filter-chip-touch-target-1100` | 2 | 778 | 2026-11-03 | closed #89 |
| `ux/2026-11-03-filter-section-single-toggle-0500` | 2 | 780 | 2026-11-03 | closed #82 |
| `ux/2026-11-03-filterbar-inert-options` | 2 | 780 | 2026-11-03 | closed #87 |
| `ux/2026-11-03-freshness-invalid-timestamp` | 2 | 780 | 2026-11-03 | closed #79 |
| `ux/2026-11-03-inspector-keyboard-guard` | 2 | 780 | 2026-11-03 | closed #85 |
| `ux/2026-11-03-mobile-search-ime-0600` | 2 | 780 | 2026-11-03 | closed #84 |
| `ux/2026-11-03-quantity-stepper-ime` | 2 | 779 | 2026-11-03 | closed #88 |
| `ux/2026-11-03-search-ime-guard` | 2 | 780 | 2026-11-03 | closed #81 |
| `ux/2026-11-03-service-warning-a11y` | 2 | 780 | 2026-11-03 | closed #86 |
| `verify/handover-hydration-443` | 1 | 54 | 2026-11-25 | — |
| `verify/p0-npm-repair-20261203` | 31 | 0 | 2026-12-03 | — |
| `wip/main-loose-2026-10-08` | 29 | 1401 | 2026-10-08 | — |
| `wip/main-phase9-offline-2026-10-08` | 35 | 1401 | 2026-10-08 | — |


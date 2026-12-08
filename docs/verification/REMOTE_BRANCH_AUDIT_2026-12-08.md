# Remote branch inventory, 2026-12-08 (T0-04)

Read-only inventory of every head on `origin`. Nothing was deleted, pushed, tagged or changed on GitHub.

- Remote heads: **634**. Open pull requests: **105**. Trunk: `origin/main` at `9cc6cb9a8`.
- Method: `git ls-remote --heads origin`; after `git fetch origin`, `git rev-list --count` against `origin/main` for ahead and behind; `git worktree list` for checkouts; `gh pr list` (open, merged, closed) for pull requests. Every record is in the JSON file beside this one.
- Deletion needs the owner's approval of a specific list (T0-04). The batches below are proposals only.

## Summary

| Category | Heads | Meaning |
|---|---:|---|
| Protected: never delete | 3 | main, backup/*, archive/*, recovery/* |
| Open pull request: keep | 101 | an open PR uses this head |
| Checked out in a worktree: keep | 17 | a local worktree has this branch |
| Fully merged into main, no open PR | 1 | zero commits not in main; proposed deletion batch A |
| Merged PR, commits not in main | 133 | a PR for this head merged, but commits are not reachable from main (squash or rebase); owner review, then batch B |
| Unmerged work, no open PR | 379 | commits not in main and no open PR; owner decides keep or abandon |

## Protected: never delete (3)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `backup/main-before-babin-rentals-os-sync` | 424 | 1401 | 2026-10-15 | — |
| `backup/pr70-f0b72db1` | 0 | 806 | 2026-11-02 | — |
| `main` | 0 | 0 | 2026-11-27 | — |

## Open pull request: keep (101)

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
| `bsec/p1-batch13-pricing-discounts` | 1 | 0 | 2026-12-05 | open #566 |
| `bsec/p1-batch6-audit-logs` | 1 | 3 | 2026-11-27 | open #523 |
| `bsec/p1-batch7-nepal-datetime` | 1 | 3 | 2026-11-27 | open #524 |
| `bsec/p1-batch8-ai-intelligence` | 2 | 3 | 2026-11-27 | open #525 |
| `bsec/p1-batch9-offline-sync` | 1 | 3 | 2026-11-27 | open #527 |
| `claude/coding-help-nontechnical-g7l9ie` | 22 | 0 | 2026-12-08 | open #569 |
| `claude/loving-einstein-0p3ume` | 2 | 0 | 2026-12-05 | open #565 |
| `docs/brs-enforcement-trace-20261126` | 2 | 114 | 2026-11-26 | open #478 |
| `docs/business-rules-simplification-20261125` | 3 | 114 | 2026-11-25 | open #460 |
| `docs/master-law-registry-20261125` | 7 | 114 | 2026-11-25 | open #433 |
| `docs/software-factory-v1-20261125` | 2 | 114 | 2026-11-25 | open #408 |
| `docs/windows-execution-evidence-20261205` | 67 | 0 | 2026-12-05 | open #564 |
| `feat/canonical-expense-create-20261125` | 2 | 103 | 2026-11-24 | open #418 |
| `fix/booking-intake-guard-20261205` | 73 | 0 | 2026-12-08 | open #559 |
| `fix/booqable-calendar-refresh-20261205` | 73 | 0 | 2026-12-05 | open #562 |
| `fix/booqable-hold-boundary-20261205` | 67 | 0 | 2026-12-08 | open #560 |
| `fix/cancellation-settlement-truth-20261125` | 2 | 114 | 2026-11-25 | open #436 |
| `fix/cancelled-custody-stage-440` | 11 | 60 | 2026-11-25 | open #453 |
| `fix/checkbox-multi-filters-20261125` | 2 | 114 | 2026-11-25 | open #425 |
| `fix/ci-law17-new-rental-submit-20261126` | 2 | 114 | 2026-11-25 | open #490 |
| `fix/ci-required-check-docs-only-20261204` | 1 | 0 | 2026-12-08 | open #551 |
| `fix/cloudflare-workers-preview-spa-config-20261126` | 7 | 114 | 2026-11-26 | open #493 |
| `fix/compact-status-pills-20261125` | 1 | 114 | 2026-11-25 | open #424 |
| `fix/crew-mobile-roster-compact-20261203` | 32 | 0 | 2026-12-03 | open #549 |
| `fix/demo-login-recovery-20261129` | 2 | 0 | 2026-11-28 | open #532 |
| `fix/disposable-operations-assertions-20261129` | 8 | 8 | 2026-11-28 | open #531 |
| `fix/email-inactive-recipient-20261204` | 66 | 0 | 2026-12-08 | open #555 |
| `fix/email-rpc-least-privilege-mock-stop-20261126` | 4 | 108 | 2026-11-26 | open #497 |
| `fix/expired-push-device-guard-20261201` | 10 | 0 | 2026-11-30 | open #543 |
| `fix/inventory-n7-status-pills-20261203` | 31 | 0 | 2026-12-03 | open #548 |
| `fix/inventory-responsive-selection-20261126` | 22 | 72 | 2026-11-25 | open #491 |
| `fix/law-cancel-fee-validation-20261125` | 2 | 114 | 2026-11-25 | open #435 |
| `fix/law-discount-nonfinite-20261125` | 5 | 114 | 2026-11-25 | open #434 |
| `fix/mobile-bookings-layout-20261125` | 14 | 72 | 2026-11-25 | open #452 |
| `fix/notification-dispatch-guards-20261130` | 5 | 0 | 2026-11-30 | open #535, open #534 |
| `fix/notification-replay-guard-20261201` | 9 | 0 | 2026-11-30 | open #542, open #540 |
| `fix/offline-storage-status-20261202` | 30 | 0 | 2026-12-02 | open #547 |
| `fix/partner-stock-read-contract-20261125` | 4 | 105 | 2026-11-25 | open #415 |
| `fix/playwright-staging-safety-20261125` | 1 | 91 | 2026-11-25 | open #410 |
| `fix/push-rpc-least-privilege-20261130` | 6 | 0 | 2026-11-30 | open #537, open #536 |
| `fix/push-subscription-ownership-20261130` | 8 | 0 | 2026-11-30 | open #539, open #538 |
| `fix/rental-card-responsive-layout-20261125` | 1 | 114 | 2026-11-25 | open #426 |
| `fix/rentals-mobile-search-resize-20261203` | 32 | 0 | 2026-12-03 | open #550 |
| `fix/responsive-bulk-action-toolbar-20261125` | 1 | 114 | 2026-11-25 | open #427 |
| `fix/settings-responsive-navigation-20261125` | 1 | 114 | 2026-11-25 | open #423 |
| `fix/settings-responsive-navigation-20261126` | 18 | 72 | 2026-11-25 | open #489 |
| `fix/turnstile-durable-limits-20261205` | 68 | 0 | 2026-12-08 | open #558 |
| `fix/turnstile-siteverify-20261204` | 65 | 0 | 2026-12-08 | open #556 |
| `integration/bsec-backend-12-batches-20261129` | 6 | 0 | 2026-11-30 | open #533 |
| `integration/launch-law-repairs-20261125` | 1 | 65 | 2026-11-25 | open #439 |
| `integration/launch-rule-safeguards-20261125` | 1 | 65 | 2026-11-25 | open #438 |
| `integration/notification-security-consolidated-20261201` | 29 | 0 | 2026-12-02 | open #544 |
| `integration/payment-expense-verification-20261125` | 1 | 70 | 2026-11-25 | open #429 |
| `integration/responsive-ui-20261125` | 2 | 73 | 2026-11-25 | open #428 |
| `lane-a/T0-04-roadmap-infrastructure-20261203` | 3 | 0 | 2026-12-08 | open #553 |
| `lane-a/T0-booking-holds-reconcile-20261205` | 68 | 0 | 2026-12-06 | open #567 |
| `lane-a/T0-roadmap-95-integration-20261203` | 50 | 0 | 2026-12-03 | open #554 |
| `lane-a/T0-roadmap-release-blockers-20261204` | 66 | 0 | 2026-12-05 | open #552 |
| `lane-a/T0-security-notification-runtime` | 9 | 0 | 2026-12-01 | open #541 |
| `lane-a/T0-vitest-security-20261201` | 4 | 0 | 2026-12-01 | open #545 |
| `lane-a/T5-email-active-recipient-20261204` | 51 | 0 | 2026-12-08 | open #561 |
| `lane-a/T9-04-cutover-evidence-20261203` | 2 | 0 | 2026-12-03 | open #557 |
| `o-31-label-qr-record` | 1 | 0 | 2026-12-08 | open #571 |
| `playwright-disposable-20261127` | 10 | 0 | 2026-12-08 | open #570 |
| `review/booking-holds-consolidated-20261205` | 89 | 0 | 2026-12-08 | open #563 |
| `test/cancellation-branch-boundary-440` | 8 | 63 | 2026-11-25 | open #442 |
| `test/cancellation-settlement-matrix-445` | 0 | 43 | 2026-11-25 | open #483 |
| `test/cancellation-two-session-440` | 13 | 60 | 2026-11-25 | open #454 |
| `test/cancelled-custody-stage-440` | 9 | 60 | 2026-11-25 | open #451 |
| `test/floor-qc-truthful-verification-20261125` | 9 | 52 | 2026-11-25 | open #480 |
| `test/full-return-reset-close-20261126` | 9 | 47 | 2026-11-25 | open #488 |
| `test/partial-pickup-second-session-443-20261126` | 14 | 47 | 2026-11-26 | open #487 |
| `test/playwright-e2e` | 7 | 98 | 2026-11-26 | open #411 |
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

## Checked out in a worktree: keep (17)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `ci/route-pr-full-mac-main-windows-20261110` | 1 | 603 | 2026-11-10 | closed #124 |
| `feat/reference-shell-ui-20261112` | 11 | 566 | 2026-11-13 | merged #150 |
| `fix/ci-main-after-t5-13-20261108` | 2 | 658 | 2026-11-08 | — |
| `fix/t3-17-fail-closed-extension-clash` | 2 | 554 | 2026-11-15 | merged #172 |
| `fix/t9-02-db-external-holds-20261122` | 9 | 277 | 2026-11-22 | closed #323 |
| `lane-a/T0-04-branch-inventory-20261204` | 2 | 0 | 2026-12-08 | — |
| `lane-a/T1-14-first-load-p0-warehouse` | 8 | 8 | 2026-12-08 | — |
| `lane-a/T2-19-signature-at-return-when-flagged` | 1 | 554 | 2026-11-15 | — |
| `lane-a/T2-20-floor-adds-consumables-at-pack-and` | 3 | 554 | 2026-11-15 | — |
| `lane-c/141-secure-storage-ipc-sanitization` | 8 | 639 | 2026-11-13 | — |
| `lane-c/T3-07-expense-payment-authority` | 38 | 714 | 2026-11-06 | — |
| `lane-c/T3-20-who-owes` | 7 | 639 | 2026-11-16 | — |
| `playwright-booking-followon-20261206` | 69 | 0 | 2026-12-06 | — |
| `playwright-disposable-roadmap-95-20261203` | 52 | 0 | 2026-12-08 | — |
| `reconcile_t3_cards` | 3 | 505 | 2026-11-20 | — |
| `repaired/pr-225-rls-0241-least-privilege` | 5 | 505 | 2026-11-19 | — |
| `step1-foundation` | 371 | 1401 | 2026-10-12 | — |

## Fully merged into main, no open PR (1)

| Branch | Ahead of main | Behind main | Last commit | Pull requests |
|---|---:|---:|---|---|
| `fix/cancellation-finance-truthfulness-445` | 0 | 45 | 2026-11-25 | closed #482 |

## Merged PR, commits not in main (133)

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
| `refactor/queries-cast-helpers` | 1 | 1 | 2026-12-05 | merged #526 |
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

## Unmerged work, no open PR (379)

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
| `claude/clients-data-retire` | 3 | 0 | 2026-12-05 | — |
| `claude/cool-wozniak-dtw1ps` | 1 | 1218 | 2026-10-19 | closed #24 |
| `claude/equipment-draft-preview-rename-a5f063` | 3 | 842 | 2026-11-02 | — |
| `claude/extend-rental-labels` | 368 | 1401 | 2026-10-16 | — |
| `claude/fix-main-test-failures` | 2 | 1205 | 2026-10-19 | — |
| `claude/focused-fermat-6hhow0` | 1 | 0 | 2026-12-05 | — |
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
| `fix/cancellation-boundary-promotion-440` | 7 | 60 | 2026-11-25 | closed #450 |
| `fix/cancelled-handover-session-440` | 8 | 54 | 2026-11-25 | closed #464 |
| `fix/cancelled-serial-unit-pickup-440` | 16 | 54 | 2026-11-25 | closed #471 |
| `fix/ci-jsx-duplicate-attributes-1005` | 4 | 780 | 2026-11-03 | closed #76 |
| `fix/ci-law17-client-copy-20261104` | 2 | 744 | 2026-11-04 | closed #92 |
| `fix/ci-localization-assertions-20261106` | 4 | 715 | 2026-11-07 | closed #108 |
| `fix/ci-mock-tests-and-baseline-2026-10-14` | 428 | 1401 | 2026-10-15 | — |
| `fix/ci-t104-doc-test-20261120` | 1 | 484 | 2026-11-20 | closed #247 |
| `fix/ci-t5-13-six-assertions-20261108` | 1 | 711 | 2026-11-08 | closed #110 |
| `fix/clients-one-search` | 1 | 1202 | 2026-10-19 | — |
| `fix/custody-reconciled-440-20261125` | 5 | 52 | 2026-11-25 | closed #479 |
| `fix/docs-t711-one-way-domain-cutover-20261121` | 23 | 505 | 2026-11-21 | closed #280 |
| `fix/email-rejection-fixture-20261202` | 29 | 0 | 2026-12-02 | — |
| `fix/email-runtime-test-boundary-20261202` | 23 | 0 | 2026-12-02 | — |
| `fix/handover-hydration-unsaved-navigation-443` | 6 | 57 | 2026-11-25 | closed #459 |
| `fix/integration-runtime-regressions-20261202` | 28 | 0 | 2026-12-02 | — |
| `fix/main-green-20261103` | 7 | 778 | 2026-11-03 | closed #83 |
| `fix/mobile-dispatch-preview-20261125` | 4 | 72 | 2026-11-25 | closed #449 |
| `fix/offline-durability-2026-10-19` | 5 | 1208 | 2026-10-19 | closed #25 |
| `fix/operations-cases-filter-isolation-20261125` | 2 | 63 | 2026-11-25 | closed #441 |
| `fix/operations-shell-lifecycle-and-redirects` | 1 | 124 | 2026-11-24 | closed #403 |
| `fix/p0-sales-vat-truth-20261018` | 1 | 1218 | 2026-10-18 | — |
| `fix/payment-hold-link-ui-20261125` | 4 | 85 | 2026-11-24 | closed #421 |
| `fix/restore-evidence-fail-closed-20261203` | 32 | 0 | 2026-12-03 | — |
| `fix/scoped-delivery-digest-20261201` | 16 | 0 | 2026-12-01 | — |
| `fix/screenlock-native-confirm-20261104` | 1 | 777 | 2026-11-04 | — |
| `fix/session-evidence-fail-closed` | 7 | 1208 | 2026-11-10 | closed #26 |
| `fix/shell-native-confirm` | 2 | 782 | 2026-11-02 | — |
| `fix/shell-native-confirm-current-main-20261103` | 1 | 780 | 2026-11-03 | closed #73 |
| `fix/staging-inventory-0255-digest` | 1 | 356 | 2026-11-21 | closed #295 |
| `fix/staging-inventory-cancellation-drift-20261125` | 1 | 57 | 2026-11-25 | closed #456 |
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
| `integration/custody-qc-signed-handover-20261126` | 7 | 47 | 2026-11-25 | closed #481 |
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
| `recovered/ag/repair-pr-101` | 3 | 742 | 2026-11-07 | — |
| `recovered/ag/repair-pr-103` | 2 | 742 | 2026-11-07 | — |
| `recovered/ag/repair-pr-104` | 2 | 742 | 2026-11-06 | — |
| `recovered/ag/repair-pr-93` | 2 | 742 | 2026-11-06 | — |
| `recovered/apply_pr150_patch` | 2 | 639 | 2026-11-10 | — |
| `recovered/babin_rentals_scanner_t3_19` | 5 | 558 | 2026-11-15 | — |
| `recovered/backup-lane-c-t7` | 2 | 386 | 2026-11-21 | — |
| `recovered/backup/feat-t7-13-option-picker-ui-pre-rebase` | 9 | 300 | 2026-11-22 | — |
| `recovered/backup/feat-t7-14-20261122` | 7 | 277 | 2026-11-22 | — |
| `recovered/backup/lane-b-with-t5` | 26 | 982 | 2026-10-31 | — |
| `recovered/backup/pr-255-before-reconcile` | 16 | 410 | 2026-11-21 | — |
| `recovered/backup/pr-28-before-rebase` | 7 | 1161 | 2026-10-28 | — |
| `recovered/backup/T4-05-shift-handover-db98d26c` | 4 | 982 | 2026-10-28 | — |
| `recovered/backup/T4-06-export-df3c877f` | 5 | 982 | 2026-10-28 | — |
| `recovered/backup/t7-07-pre-rebase` | 16 | 497 | 2026-11-21 | — |
| `recovered/claude/app-improvements-57a6e7` | 1 | 884 | 2026-11-01 | — |
| `recovered/claude/babin-rentals-os-verify-957d27` | 2 | 886 | 2026-11-01 | — |
| `recovered/claude/babin-rentals-spec-review-8d330f` | 2 | 1012 | 2026-10-26 | — |
| `recovered/claude/extend-rental-labels` | 369 | 1401 | 2026-10-26 | — |
| `recovered/claude/fix-main-gates-security-contracts` | 4 | 860 | 2026-11-02 | — |
| `recovered/claude/hungry-gauss-e46f5d` | 426 | 1401 | 2026-10-26 | — |
| `recovered/claude/intelligent-ptolemy-050b04` | 434 | 1401 | 2026-10-26 | — |
| `recovered/claude/loving-tesla-99d1de` | 2 | 906 | 2026-11-01 | — |
| `recovered/claude/main-branch-setup-5c3c4f` | 424 | 1401 | 2026-10-26 | — |
| `recovered/claude/md-brief-gaps` | 372 | 1401 | 2026-10-26 | — |
| `recovered/claude/modest-hypatia-b79e4e` | 438 | 1401 | 2026-10-26 | — |
| `recovered/claude/modest-neumann-ccc071` | 32 | 1401 | 2026-10-26 | — |
| `recovered/claude/nervous-swartz-57bbce` | 426 | 1401 | 2026-10-26 | — |
| `recovered/claude/peaceful-grothendieck-10d979` | 426 | 1401 | 2026-10-26 | — |
| `recovered/claude/rental-workspace-files-review-30ac3a` | 1 | 1202 | 2026-10-20 | — |
| `recovered/claude/shadcn-ui-patterns-96cb4c` | 1 | 1034 | 2026-10-25 | — |
| `recovered/claude/top-ten-ui-ux-problems-e99d4d` | 7 | 1102 | 2026-11-01 | — |
| `recovered/claude/unruffled-hugle-26ac0d` | 428 | 1401 | 2026-10-26 | — |
| `recovered/claude/verify-957d27-r4-generic-refusal` | 3 | 860 | 2026-11-01 | — |
| `recovered/claude/verify-ai-generated-files-330a02` | 1 | 908 | 2026-11-01 | — |
| `recovered/claude/work-tree-feature-copy-2eb747` | 348 | 1401 | 2026-10-26 | — |
| `recovered/claude/zen-swartz-228eaa` | 341 | 1401 | 2026-10-26 | — |
| `recovered/docs/live-migration-drift` | 3 | 263 | 2026-11-23 | — |
| `recovered/docs/reconcile-merged-t3-cards` | 2 | 566 | 2026-11-14 | — |
| `recovered/docs/rental-protection-sop-20261124` | 14 | 118 | 2026-11-24 | — |
| `recovered/docs/rules-consolidation-20261104` | 9 | 746 | 2026-11-04 | — |
| `recovered/docs/rulings-2026-11-09` | 1 | 639 | 2026-11-10 | — |
| `recovered/docs/t3-10-after-hours-decision` | 1 | 505 | 2026-11-19 | — |
| `recovered/feat/all-surface-ui-coverage-20261024` | 5 | 1033 | 2026-10-31 | — |
| `recovered/feat/intelligence-training-center-eval-shell` | 8 | 226 | 2026-11-23 | — |
| `recovered/feat/inventory-workbar-alignment` | 6 | 1067 | 2026-10-24 | — |
| `recovered/feat/launch-migrations-2026-11-22` | 7 | 277 | 2026-11-22 | — |
| `recovered/feat/launch-sprint-b-public-catalogue` | 3 | 559 | 2026-11-15 | — |
| `recovered/feat/launch-sprint-c-client-portal` | 3 | 559 | 2026-11-15 | — |
| `recovered/feat/operations-workbar-alignment` | 8 | 1067 | 2026-10-24 | — |
| `recovered/feat/r-9-10-purchase-limit` | 4 | 529 | 2026-11-22 | — |
| `recovered/feat/r-9-12-accounts-reversals` | 3 | 529 | 2026-11-22 | — |
| `recovered/feat/r-9-13-coordinator-crew-equipment` | 3 | 529 | 2026-11-22 | — |
| `recovered/feat/r-9-6-cancellation-policy` | 6 | 529 | 2026-11-18 | — |
| `recovered/feat/r-9-8-driver-handover` | 4 | 509 | 2026-11-18 | — |
| `recovered/feat/reconcile-t7-suite` | 2 | 382 | 2026-11-21 | — |
| `recovered/feat/revenue-ux-month-to-date-labels` | 1 | 559 | 2026-11-15 | — |
| `recovered/feat/t7-02-booking-site-and-public-catalogue` | 2 | 386 | 2026-11-21 | — |
| `recovered/feat/t7-online-booking-touch-and-a11y-polish` | 1 | 160 | 2026-11-23 | — |
| `recovered/feat/unified-record-workspace-manage-stock` | 3 | 1054 | 2026-10-24 | — |
| `recovered/ff-merge` | 24 | 624 | 2026-11-10 | — |
| `recovered/fix/main-ci-0270-payapi-rental-submit` | 2 | 10 | 2026-11-26 | — |
| `recovered/fix/t3-17-fail-closed-extension-clash` | 3 | 554 | 2026-11-17 | — |
| `recovered/frontend_engineering_audit` | 10 | 558 | 2026-11-16 | — |
| `recovered/hollow_halo_leaps_03h32` | 4 | 472 | 2026-11-20 | — |
| `recovered/lane-a/phone-normalization-977` | 1 | 651 | 2026-11-16 | — |
| `recovered/lane-a/T0-03-triage-refresh` | 2 | 652 | 2026-11-09 | — |
| `recovered/lane-a/T0-04-branch-inventory-20261126` | 1 | 114 | 2026-11-26 | — |
| `recovered/lane-a/T0-04-branch-triage` | 3 | 955 | 2026-10-30 | — |
| `recovered/lane-a/T0-13-vitest-security-refresh` | 1 | 382 | 2026-11-21 | — |
| `recovered/lane-a/T1-03-ledger-reconciliation` | 1 | 639 | 2026-11-16 | — |
| `recovered/lane-a/T1-04-batch-0-close-the-six-anonymous` | 2 | 406 | 2026-11-21 | — |
| `recovered/lane-a/T1-10-live-batches-babin-applies` | 1 | 382 | 2026-11-21 | — |
| `recovered/lane-a/T1-15-switch-user-with-name-plus-pin` | 1 | 795 | 2026-11-05 | — |
| `recovered/lane-a/T1-17-two-step-sign-in-for-every` | 8 | 746 | 2026-11-19 | — |
| `recovered/lane-a/T1-18-sign-in-events-and-new-device` | 3 | 226 | 2026-11-23 | — |
| `recovered/lane-a/T2-12-id-collectors-review` | 3 | 995 | 2026-10-30 | — |
| `recovered/lane-a/T2-18-finish-evidence-capture-what-t2-16` | 31 | 624 | 2026-11-10 | — |
| `recovered/lane-a/T2-19-integration-review` | 2 | 545 | 2026-11-17 | — |
| `recovered/lane-a/T2-19-signature-at-return-when-damage-is` | 3 | 675 | 2026-11-09 | — |
| `recovered/lane-a/T2-20-confirmation-followup` | 8 | 505 | 2026-11-21 | — |
| `recovered/lane-a/T2-20-integration-review` | 56 | 545 | 2026-11-19 | — |
| `recovered/lane-a/T2-20-pack-handover-consumables` | 3 | 554 | 2026-11-15 | — |
| `recovered/lane-a/T2-22-current-audit` | 4 | 505 | 2026-11-19 | — |
| `recovered/lane-a/T2-23-allow-overbooking-on-chosen-products` | 3 | 545 | 2026-11-19 | — |
| `recovered/lane-a/T2-24-partner-stock-ui-copy` | 9 | 497 | 2026-11-20 | — |
| `recovered/lane-a/T2-25-print-every-line-the-pick-list` | 1 | 743 | 2026-11-04 | — |
| `recovered/lane-a/T2-intel-cards-polish` | 2 | 715 | 2026-11-09 | — |
| `recovered/lane-a/T8-03-change-plan-with-credit-for-unused` | 2 | 973 | 2026-11-02 | — |
| `recovered/lane-a/T9-01-catalogue-import` | 1 | 821 | 2026-11-05 | — |
| `recovered/lane-a/T9-01-catalogue-reconciliation` | 8 | 734 | 2026-11-19 | — |
| `recovered/lane-a/T9-02-booqable-rentals-block-the-os-calendar` | 2 | 505 | 2026-11-19 | — |
| `recovered/lane-a/T9-02-current-main-integration` | 15 | 497 | 2026-11-21 | — |
| `recovered/lane-a/T9-03-reconciliation-ruling-20261126` | 1 | 114 | 2026-11-26 | — |
| `recovered/lane-b/integrated-t3-counter-sale` | 42 | 505 | 2026-11-19 | — |
| `recovered/lane-b/T4-01-delivery-dispatch-on-the-database` | 2 | 942 | 2026-10-31 | — |
| `recovered/lane-b/T4-02-reschedule-a-delivery` | 1 | 896 | 2026-11-01 | — |
| `recovered/lane-b/T4-03-delivery-proof` | 7 | 777 | 2026-11-03 | — |
| `recovered/lane-b/T4-03-proof-of-delivery` | 2 | 896 | 2026-11-04 | — |
| `recovered/lane-b/T4-07-zones-gate-fixup` | 1 | 916 | 2026-11-01 | — |
| `recovered/lane-b/T4-07-zones-migration` | 4 | 963 | 2026-10-31 | — |
| `recovered/lane-b/T4-08-one-time-rider-link` | 1 | 904 | 2026-11-01 | — |
| `recovered/lane-b/T5-02-notification-centre` | 2 | 769 | 2026-11-03 | — |
| `recovered/lane-c/repair-t3-17-extend-rental-clash` | 2 | 554 | 2026-11-15 | — |
| `recovered/lane-c/T3-01-re-book` | 4 | 994 | 2026-10-31 | — |
| `recovered/lane-c/T3-07-expense-payment-authority` | 39 | 714 | 2026-11-07 | — |
| `recovered/lane-c/T3-09-structure-priced-bookings-reproduce-on-the` | 5 | 994 | 2026-11-01 | — |
| `recovered/lane-c/T3-10-screen-check-fixes` | 10 | 530 | 2026-11-19 | — |
| `recovered/lane-c/T3-17-extend-rental-two-taps` | 3 | 556 | 2026-11-15 | — |
| `recovered/lane-c/T3-17-preview-acceptance-fix` | 1 | 504 | 2026-11-19 | — |
| `recovered/lane-c/T3-17-preview-current` | 1 | 473 | 2026-11-20 | — |
| `recovered/lane-c/T3-22-availability-in-two-taps` | 1 | 639 | 2026-11-10 | — |
| `recovered/lane-c/T3-29-credit-security-226` | 1 | 505 | 2026-11-19 | — |
| `recovered/lane-c/T3-booking-form-parity` | 8 | 714 | 2026-11-08 | — |
| `recovered/lane-c/T7-03-client-accounts-by-verified-email` | 14 | 470 | 2026-11-20 | — |
| `recovered/lane-c/T7-03-online-booking-requests-and-client-portal` | 5 | 381 | 2026-11-21 | — |
| `recovered/lane-c/T7-06-esewa-and-khalti` | 17 | 497 | 2026-11-21 | — |
| `recovered/lane-c/T7-15-payment-link-from-any-booking` | 18 | 497 | 2026-11-21 | — |
| `recovered/lane-c/T7-16-store-analytics` | 19 | 497 | 2026-11-21 | — |
| `recovered/lane-nemotron/qa-lifecycle-gaps` | 1 | 971 | 2026-11-05 | — |
| `recovered/merge-test` | 21 | 658 | 2026-11-08 | — |
| `recovered/merge/codex-step1-into-main` | 432 | 1401 | 2026-10-26 | — |
| `recovered/park/main-checkout-uncommitted-20261102` | 1 | 842 | 2026-11-02 | — |
| `recovered/park/main-checkout-uncommitted-20261102-b` | 1 | 834 | 2026-11-02 | — |
| `recovered/park/main-checkout-uncommitted-20261102-d` | 1 | 802 | 2026-11-02 | — |
| `recovered/park/main-checkout-uncommitted-20261102-e` | 1 | 800 | 2026-11-02 | — |
| `recovered/pr-161` | 1 | 558 | 2026-11-15 | — |
| `recovered/pr-162` | 1 | 558 | 2026-11-15 | — |
| `recovered/pr-17` | 1 | 1386 | 2026-10-15 | — |
| `recovered/pr-96` | 1 | 742 | 2026-11-05 | — |
| `recovered/repair/pr-80-t2-18` | 28 | 658 | 2026-11-08 | — |
| `recovered/repair/pr-90-t2-17` | 4 | 729 | 2026-11-05 | — |
| `recovered/run_local_host_ip` | 39 | 566 | 2026-11-13 | — |
| `recovered/test-pr-238` | 1 | 423 | 2026-11-20 | — |
| `recovered/test/playwright-p0-acceptance` | 1 | 10 | 2026-11-26 | — |
| `recovered/test/pr338` | 9 | 254 | 2026-11-23 | — |
| `recovered/uncommitted-20261205` | 2 | 1 | 2026-12-05 | — |
| `recovered/verify_main_ci_mac` | 3 | 558 | 2026-11-15 | — |
| `recovered/wip/main-phase9-offline-2026-10-08` | 36 | 1401 | 2026-10-26 | — |
| `recovered/wip/online-booking-request-pay-link` | 2 | 117 | 2026-11-24 | — |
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
| `test/cancellation-ledger-baseline-445` | 2 | 58 | 2026-11-25 | closed #457 |
| `test/cancellation-serial-unit-boundary-440` | 12 | 54 | 2026-11-25 | closed #467 |
| `test/cancellation-session-completion-boundary-440` | 5 | 54 | 2026-11-25 | closed #463 |
| `test/disposable-expense-persistence-20261125` | 5 | 88 | 2026-11-24 | closed #419 |
| `test/disposable-rental-draft-20261125` | 2 | 88 | 2026-11-24 | closed #420 |
| `test/operations-custody-443` | 1 | 62 | 2026-11-25 | — |
| `test/operations-handover-acceptance-443` | 2 | 52 | 2026-11-25 | closed #469 |
| `test/operations-popup-navigation-20261125` | 4 | 62 | 2026-11-25 | closed #444 |
| `test/p0-finance-custody-baseline-20261129` | 1 | 0 | 2026-11-28 | — |
| `test/payment-client-isolation-20261125` | 3 | 65 | 2026-11-25 | closed #437 |
| `test/payment-hold-existing-links-430` | 1 | 54 | 2026-11-25 | closed #465 |
| `test/physical-pickup-cancellation-race-440` | 5 | 58 | 2026-11-25 | closed #455 |
| `test/whole-app-refinement-20261125` | 2 | 77 | 2026-11-25 | closed #422 |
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


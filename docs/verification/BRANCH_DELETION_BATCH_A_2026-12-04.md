# Remote branch deletion, batch A, 4 Dec 2026 (T0-04)

Owner approval: "Delete batch A (Recommended)", given in chat on 4 Dec 2026.
Scope: the 116 heads that `REMOTE_BRANCH_AUDIT_2026-12-04.md` puts in "Fully merged into main, no open PR". No other head was deleted.

## Result

| Measure | Value |
|---|---:|
| Verified safe before deletion | 116 of 116 |
| Deleted | 116 |
| Skipped (head moved or already absent) | 0 |
| Failed | 0 |
| Remote heads on origin before | 586 |
| Remote heads on origin after | 470 |

The 586 before-count is the 585 inventoried heads plus `fix/ci-required-check-docs-only-20261204`, which appeared on origin after the inventory. It is in no batch and was not touched.
After deletion, every inventoried head outside batch A is still on origin.

## Checks before each deletion

1. The head is still at the SHA the inventory recorded (9-character prefix).
2. The head is an ancestor of `origin/main`, so deleting it loses no commit.
3. GitHub compares `main...<head>` and reports 0 commits ahead.
4. No open pull request uses the head.
5. No worktree has the branch checked out.
6. It is not a protected name (`main`, `HEAD`, `backup/*`, `archive/*`, `recovery/*`).

Each deletion was a push with `--force-with-lease` pinned to the full SHA, and the head was read again just before the push. A head that had moved would have been skipped.

## Recreating a deleted branch

Every commit on these heads is already in `main`. To recreate one:

`git push origin <full-sha>:refs/heads/<name>`

The full SHAs are in the table below and in `BRANCH_DELETION_BATCH_A_2026-12-04.json`.

## Deleted heads

| Branch | Full SHA | Last commit (inventory) |
|---|---|---|
| `a11y/jsx-lint-fixes` | `a2c6873c2fdbba0f19d90a70da128f8b95023cf5` | 2026-11-02 |
| `audit/acceptance-status-evidence-20261122` | `d847a376957f05f380b1fac7eb53b47dfd6dac3b` | 2026-11-22 |
| `audit/eight-card-acceptance-verification-20261121` | `2be0452d9566c57724f3d888df6f085f36018013` | 2026-11-21 |
| `audit/eight-card-acceptance-verify` | `f3ec147fbf8696cecd39c67b381e43580ea0975a` | 2026-11-21 |
| `audit/windows-t1-02-staging-apply-draft-20261120` | `3c482d6deb7a2f63dc0e345b8f0ec22042256f2c` | 2026-11-20 |
| `ci/dual-full-ci-main` | `5f84b36a84ed8319aaf1753af9a128baf0f514dc` | 2026-11-10 |
| `ci/verify-contracts-fix` | `981e25818dafa1efc96da4d3de98130cdc8ed025` | 2026-11-02 |
| `ci/verify-fix-e111ca56` | `f393e1c6e1c5e352a4f017482c785070c25438b3` | 2026-11-02 |
| `claude/file-update-d4b7b1` | `5fd7ee8709b543c2a41d594bc3a9cbc906a0bfa6` | 2026-11-01 |
| `claude/rental-workspace-files-review-30ac3a` | `044df9382d945bd122f399d344adc2d49445a8b5` | 2026-10-19 |
| `claude/revenue-coordinator-gate-2026-11-19` | `28375db7dceddbd3225417f86258de6828b1c7af` | 2026-11-20 |
| `docs/advance-remaining-acceptance-cards-20261120` | `8911382c3c97b150c1c1de03e19ba5e1e1bb9c4c` | 2026-11-20 |
| `docs/ai01-api-discovery-20261126` | `012921888ad85c1e44c814bfc62fb81122f6d8c0` | 2026-11-25 |
| `docs/counter-dual-entry-trial-runbook` | `4bae074fa357ac55a0c9552795a0e3067792043c` | 2026-11-24 |
| `docs/reconcile-merged-cards-t1-t3-truth` | `5580329e880d613836b293db9eb48b5abeccb86d` | 2026-11-21 |
| `docs/sticker-station-universal-qr-20261126` | `06c9f5aaae1738d8ba7ede23f5b85944caabd5ce` | 2026-11-26 |
| `docs/supabase-staging-preflight-20261102` | `f336320566fdf324a803d9c85167474245b8697d` | 2026-11-10 |
| `docs/t0-09-ci-policy-reconcile-20261121` | `d399c85b286391bd720ddc977d46c372e173466d` | 2026-11-21 |
| `docs/t0-09-green-ci-and-protection-gap-20261121` | `5211c43ed6913ab97d63714a496ff4416cfd6318` | 2026-11-21 |
| `docs/t1-02-staging-readonly-reconcile-20261121` | `b4e87bce73cfd4fb393b9567034b50257f1675b5` | 2026-11-21 |
| `docs/t1-04-production-rpc-grants-audit-20261121` | `0dba4642bd5538de45d89183ec22d128f413fbd6` | 2026-11-21 |
| `docs/t7-01-t3-23-acceptance-reconcile-20261121` | `926036c8d37c93aa85a9f56d36cfb6116103cd18` | 2026-11-21 |
| `feat/day-x-launch-runbook-and-ui-hardening` | `e9b87474146bbdf978946c18dae484fc28461e9d` | 2026-11-24 |
| `feat/delivery-grid-and-nepali-reconciled` | `cf5f6483272ba530c389319d5f995bdcc22c6159` | 2026-11-20 |
| `feat/launch-migrations-2026-11-22` | `a5fbd145354b7eb97554f039bb7217ad5bcfa8c8` | 2026-11-23 |
| `feat/t7-14-away-switch-20261122` | `63ce5926765ea9b911e92c253f7b27b43b640416` | 2026-11-23 |
| `feat/ui-kpi-captions-and-movement-counts` | `89004ad61d9eca60598c4d7b0b2e14a794500118` | 2026-11-21 |
| `feat/week4-cutover-dry-run-and-smoke-test-protocol` | `72a1586cec69be0add2115647874ff711936c769` | 2026-11-24 |
| `feat/week5-release-candidate-manifest-and-disaster-recovery` | `dc1de58c4c51ef1f78c29999f12e8a0e3430bf26` | 2026-11-24 |
| `fix/booking-request-link-retry-20261125` | `32f7b35c53f9efe7d7174925a949e3cd4483a214` | 2026-11-24 |
| `fix/ci-dedupe-and-parallel-runner-plan-20261106` | `187e703f7d5b2c884d748163ffe3c227f0148afc` | 2026-11-10 |
| `fix/ci-staging-inventory-258` | `18f9006bcd6fb6f9497c9cecdedb98b8e76b064a` | 2026-11-21 |
| `fix/contrast-theme-roadmap-status-truth` | `a8f4b0a4ab294339cd9bd52c91efc6b991d4ff37` | 2026-11-23 |
| `fix/creation-no-false-success-20261125` | `a3c249e928f0fc55eadcff38adc0f5e650362d9c` | 2026-11-24 |
| `fix/docs-t109-resend-dns-provider-generated-20261121` | `8e0309d8445753fb356a3bd1b67b8e62e22b187e` | 2026-11-21 |
| `fix/handover-hydration-dirty-443` | `b4354f4c5e38c0d29db90ee2a43b442c28d36ff8` | 2026-11-25 |
| `fix/operations-submit-settlement-20261125` | `7f47f00fe482768e8ac7165865313887cf9940f9` | 2026-11-24 |
| `fix/p0-restore-main-ci-rental-submit-law17` | `2612056515f025c7f266b7c9198be996cb0baa0b` | 2026-11-26 |
| `fix/payment-database-hold-20261125` | `bd954ae3ee3ccb5de3eccbffb30063cfc94a9678` | 2026-11-25 |
| `fix/payment-fail-closed-20261125` | `0198b419efcd830fa7e10e3ce8d453466e384189` | 2026-11-24 |
| `fix/pr-35-rider-crypto-failclosed` | `764fbc08c4c31c1d79b6b31409aa6e865351cf42` | 2026-11-10 |
| `fix/resend-staging-recipient-guard-20261126` | `1da0d47142184accc19fa76df232a1949a6fb3b5` | 2026-11-26 |
| `fix/security-public-availability-visibility-20261121` | `fd1b69ddb725dc2c5640acc47fba2bcb724e2bd8` | 2026-11-21 |
| `fix/supabase-backend-stabilization-20261125` | `7bb852d1549875a9b9271b9657af0d5321dd8727` | 2026-11-25 |
| `fix/t1-03-migration-planner-fail-closed-20261121` | `20039a54b4e1ada0ec29c04a1372a520f6e4ad63` | 2026-11-21 |
| `fix/T1-16-truthful-settings-toggles` | `9fcef29047315aa2d65545a5c8b8939ed20794e2` | 2026-11-02 |
| `fix/T7-02-public-catalogue-availability-failclosed-20261123` | `6861a1c346978eaa791212edd69a3f8f17def7b4` | 2026-11-23 |
| `fix/t703-kyc-desk-role-hardening` | `655395154e8113fb257fa113002d919d213d6e41` | 2026-11-21 |
| `fix/week3-acceptance-typecheck` | `3ea541f96742f24506457d9009566e34b7df1a75` | 2026-11-24 |
| `integration/combined-launch-candidate-20261125` | `568f6b8314f8d87979215fb1911ac4d9aa468984` | 2026-11-25 |
| `integration/launch-consolidation-hold-20261125` | `45df39c50ca933d03c1ca0838c1c8e166987f27d` | 2026-11-25 |
| `integration/launch-repair-20261125` | `6b5fbc94e8173940f081240efc6e4254a6bc2264` | 2026-11-25 |
| `integration/physical-pickup-acceptance-440` | `247313951f962fff398d5fc16532b181cfd1b217` | 2026-11-25 |
| `integration/verified-custody-qc-20261126` | `e7372f20e48e09a1476f997bacc3cf388f31bc9b` | 2026-11-25 |
| `lane-a/floor-and-consumables-acceptance` | `7c6a46c5c46b308e608474f215aba5994c019c28` | 2026-11-22 |
| `lane-a/host-ops-verification-acceptance` | `9586896b7a1e00a932871660b99b4605cbb04623` | 2026-11-22 |
| `lane-a/T1-01-fresh-production-backup-plus-restore-drill` | `c546aa88588c0965e9e8c1bb2d0a3ed2e74067d6` | 2026-11-21 |
| `lane-a/T1-02-staging-project` | `5512a2f67ccd45b4d5d4e7cf9430801385e28be7` | 2026-11-21 |
| `lane-a/T1-02-T1-09-T9-01-reconcile-done` | `db78255c6498700be1c5d1e886721efbc851890a` | 2026-11-22 |
| `lane-a/T1-04-batch-0-close-the-six-anonymous` | `9f7d04becd065b781298e3e1371937214c91f8b2` | 2026-11-21 |
| `lane-a/T1-05-nine-role-seats-plus-read-only` | `00dfdd4de0d0278f134da9b8679b8733af773ede` | 2026-11-21 |
| `lane-a/T1-05-T2-20-staging-hosted-acceptance` | `7da2867420037b14626a8e4c3ffd57ca54134f6e` | 2026-11-22 |
| `lane-a/T1-06-reconcile-release-documentation` | `b98fb2fa65a623486ef6e043f52782e5daf8fa98` | 2026-11-21 |
| `lane-a/T1-06-storage-scoping-accepted-on-staging` | `dfa2d5bfbf8aafeb74c1ab384f4b032a5726349e` | 2026-11-21 |
| `lane-a/T1-06-T2-22-staging-acceptance` | `1554ff451f43056de6bc8472ae247055ee67adc5` | 2026-11-22 |
| `lane-a/T1-07-cloudflare-isolated-site-builds-20261123` | `50fa87266b80943ecd14cc9c77a8bf2ecc60c9f9` | 2026-11-23 |
| `lane-a/T1-09-email-evidence-verification` | `d404eb26dd5b5da7607d45e4935f57b6d8989961` | 2026-11-22 |
| `lane-a/T1-09-email-from-babinrentals-com` | `dbfca6ea7a072bbb4b719201c9359c2ea603f722` | 2026-11-21 |
| `lane-a/T1-15-switch-user-with-name-plus-pin` | `c1949808e268a3ae97bcf5a811b1d2f400e1d417` | 2026-11-02 |
| `lane-a/T2-09-bluetooth-scanner-at-the-packing-bench` | `f3dcf0c3a530f3d1cc028cc42ce7afd58ff16490` | 2026-10-28 |
| `lane-a/T2-09-main-integration` | `9b84ed8b6c6a015be868c386893a2cfb7512cd71` | 2026-10-30 |
| `lane-a/T2-13-T2-18-T7-04-staging-acceptance` | `6da9c69d7f7bf737bde93fe552d9901a1f7e919a` | 2026-11-22 |
| `lane-a/T2-15-damage-found-during-reset` | `9fbba3d9fc95b01a01a78cc94d265f315dccef59` | 2026-11-02 |
| `lane-a/T2-24-partner-stock-0253` | `a32130f53f4c4bf327a6fa719480864fb7b0c983` | 2026-11-20 |
| `lane-a/T2-25-current-main-printing` | `df00ea18d2edfc4b77ef4c7155dbbdbb5e79b5f6` | 2026-11-10 |
| `lane-a/T2-staging-floor-loop-acceptance` | `1a81d1962dc952607dc970ceb909a00cb8bf3316` | 2026-11-22 |
| `lane-a/T8-02-plans-admin-screen` | `19797dd7b4e9f3d4288a2aa39fbb38f7e7b82f45` | 2026-10-28 |
| `lane-a/T8-03-change-plan-with-credit-for-unused` | `fd989abb25535202646b0730d24bb77d6b7712ba` | 2026-10-28 |
| `lane-a/T8-04-renew-a-lapsed-membership` | `a00977c4c139d20b1840e275e3a407d6a4f83c9d` | 2026-11-02 |
| `lane-a/T8-06-crew-overtime-half-or-full-day` | `28cbd00b3ac80dbe6345ad7b42e505b1b7debfb6` | 2026-11-02 |
| `lane-a/T8-07-timesheet-by-the-day` | `d4a3a5508c9e3a7183c0ba383b3c7455e0632f82` | 2026-11-02 |
| `lane-a/T8-08-tds-on-crew-payouts` | `81ae091c93fe07c4db4dde0bc0f5e83cdbfa6eeb` | 2026-10-31 |
| `lane-a/T8-09-staff-renting-gear` | `fd08c9441d7af3db049d43c1566268e3b1b95317` | 2026-10-29 |
| `lane-a/T8-09-staff-renting-gear-finish` | `fd08c9441d7af3db049d43c1566268e3b1b95317` | 2026-10-29 |
| `lane-a/T9-01-bring-the-catalogue-and-clients-across` | `aaccd46d395a7da68a5222ac7a1f5c6e8e0077ff` | 2026-11-21 |
| `lane-b/card-5-graphite-repaint-glass-removal` | `d4486a4ac681da766b345089ad4aa36b2b6e9075` | 2026-11-12 |
| `lane-b/T4-01-delivery-dispatch-on-the-database` | `50da0a5cc103aaeb20c9a8278baba00eb895ae4e` | 2026-10-31 |
| `lane-b/T4-07-delivery-zones` | `4ef35a6a5918a6eeea82879c84728cbff21f7ec4` | 2026-10-31 |
| `lane-b/T4-12-bulk-edit-products` | `ebd02b5a7eb6a4cdb7b75d7680ffedff83a6db6a` | 2026-11-06 |
| `lane-b/T5-12-offer-emails-to-clients` | `6a2747412691e698438c31780898afd1479f5915` | 2026-11-07 |
| `lane-b/T5-13-edit-email-and-document-texts` | `eff029581d6207a7941c55f385cfe56628301374` | 2026-11-08 |
| `lane-b/T6-02-string-catalogue-and-lint` | `0e801c6de607b0c4855db8d480b6ad58966a3473` | 2026-11-04 |
| `lane-b/T6-06-wave-3-back-office` | `d7edd45bd40768c284ef641ea2f2c710d36a98c9` | 2026-11-05 |
| `lane-c/acceptance-reconciliation-t3-06-t3-23` | `3c039fe0b740421d344e88c2712fc7f22074dc98` | 2026-11-23 |
| `lane-c/client-auth-and-cutover-holds-acceptance` | `e02457e1c164fbb61c3d2053f2103135fb1ed939` | 2026-11-22 |
| `lane-c/T3-20-T3-23-accountant-acceptance` | `69c2e9cca812949d3dbf7298052a62066f8e7920` | 2026-11-22 |
| `lane-c/T3-deposits-agreements-subrent-acceptance` | `c221b95607309f2d65082f8467e9300131369f10` | 2026-11-22 |
| `lane-c/T3-smart-reservations` | `eaff8493550c6072fcda79e22713ef928223d599` | 2026-10-31 |
| `lane-c/T7-07-refunds-and-reconciliation` | `1ecdb950aa07946a9e821f28e9f4bf095907b6fb` | 2026-11-21 |
| `lane-c/T7-07-T7-10-reconcile-done` | `67542a0ee76ca56ae378642e6b2c7c490a9ae873` | 2026-11-22 |
| `lane-c/T7-10-security-review-the-n-7-gate` | `244f4ca9535f6ffc6aeb3c21141f0dcd264912eb` | 2026-11-21 |
| `lane-c/T7-11-launch` | `72e99c6306edfb31fb6306448aeffba7e693ad59` | 2026-11-21 |
| `lane-c/T7-online-booking-acceptance` | `c92515926479d5a0ca8e8eb6d5c62b5f97cdfaab` | 2026-11-22 |
| `lane-nemotron/nem-03-request-perf` | `9b84ed8b6c6a015be868c386893a2cfb7512cd71` | 2026-10-30 |
| `lane-nemotron/nem-04-responsive-a11y` | `9b84ed8b6c6a015be868c386893a2cfb7512cd71` | 2026-10-30 |
| `lane-nemotron/nem-05-release-gates` | `9b84ed8b6c6a015be868c386893a2cfb7512cd71` | 2026-10-30 |
| `lane-nemotron/T4-11-report-problem-20261103` | `ee3275455d8bbc3e2a84bb48c00d681f64571a36` | 2026-11-03 |
| `preview/staff-verified-20261125` | `2ff425c055183bc9da275ee741dd74183e745f73` | 2026-11-24 |
| `reconcile_card_acceptance` | `42dcb8d9ef742252461f8365cae12530edd07def` | 2026-11-20 |
| `refactor/queries-cast-helpers` | `6f47ea42a5075173febdcf3c1ff7f1fb93b0559b` | 2026-11-27 |
| `refactor/todo-cleanups-1-to-7` | `ea1304c89e1f14306fe98aad72fb621c90e09821` | 2026-11-27 |
| `review/windows-priority-reconciliation-20261122` | `b01eb667c618eb0d5d37a1c618ac190c84aa54a8` | 2026-11-22 |
| `security_acceptance_audit` | `09ea3c08db62848cc636c06f5e38405db07e7088` | 2026-11-23 |
| `test/supabase-role-isolation-20261123` | `915e25138e69be806d2f28028e89b3e7ff686651` | 2026-11-23 |
| `test/t3-device-emulation-current-main-20261120` | `f7be49f56c42968036437a29ee6ea3c395aad0b7` | 2026-11-20 |
| `test/week2-core-rental-hardening-matrix` | `dce8612a00fb9edcb2b744ba791ff6f68f5340ff` | 2026-11-24 |

## Still open

- Batch B: 132 merged-PR heads with commits not in `main`. Owner review first, then a separate decision.
- Unmerged heads: 216. Owner decides keep or abandon.
- Open pull request (103), checked out (15) and protected (3): kept.

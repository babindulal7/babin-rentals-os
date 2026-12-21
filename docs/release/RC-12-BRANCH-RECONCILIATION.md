# RC-12 Branch Reconciliation

- **Integration branch:** `integrate/release-rc-20261221` (now at `560f757c` + RC-12 docs)
- **Release branch:** `origin/release/v1-internal-trial` (`171eafb6d0`)
- **Reconciled:** Cherry-picked `5b3638eef` (`fix(security): restrict payment helper and tolerate legacy approvals view`) into `integrate/release-rc-20261221` as `560f757c` (preserving `0327` sweep naming and `test-phase3-security.mjs`). `561d83496` (`OS-BUG-01/02/03`) and `8af32f132` (`OS-BUG-04`) were already integrated.
- **Preserved:** `backup/local-wip-20261221` (`b90d89c36`) intact.
- **#674 SUPERSEDED (SEC-0322 collateral row scope):** PR #674 (`security/0322-collateral-row-scope`) was closed unmerged on 20 Dec 2026 at 18:58 UTC and stays closed. PR #681 superseded it: it merged the content into `main` as `1fa58b65b` at 18:46 UTC on 20 Dec 2026, and that commit is an ancestor of this branch. The remote branch is kept at `d4835fea2` with its history. No PR or merge for #674 is pending. Checked on 21 Dec 2026 against `37633951`: this branch has `supabase/migrations/0325_collateral_documents_row_scope.sql` (the security branch's 0322 file, renumbered; only two header comment lines differ), the same collateral receive, return, close-gate and query code, and no `return_notes` in `BookingDetail.tsx`. Its `0322` slot is `0322_law6_clients_credit_guard.sql`.

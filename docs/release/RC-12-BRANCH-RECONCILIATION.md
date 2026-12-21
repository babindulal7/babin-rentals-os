# RC-12 Branch Reconciliation

- **Integration branch:** `integrate/release-rc-20261221` (now at `560f757c` + RC-12 docs)
- **Release branch:** `origin/release/v1-internal-trial` (`171eafb6d0`)
- **Reconciled:** Cherry-picked `5b3638eef` (`fix(security): restrict payment helper and tolerate legacy approvals view`) into `integrate/release-rc-20261221` as `560f757c` (preserving `0327` sweep naming and `test-phase3-security.mjs`). `561d83496` (`OS-BUG-01/02/03`) and `8af32f132` (`OS-BUG-04`) were already integrated.
- **Preserved:** `backup/local-wip-20261221` (`b90d89c36`) intact.

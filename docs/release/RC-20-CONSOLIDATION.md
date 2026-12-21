# RC-20 Consolidation

- **Candidate branch:** `rc20/consolidation-20261222`
- **Base:** `origin/integrate/release-rc-20261221` (`4140cdd54`)
- **Consolidated commits:**
  - `f64a62d02` (cherry-picked `110271a9f`): RC-19 client write restrictions, identity privacy, evidence isolation, financial authority (`0330`–`0333` + rollbacks + `rc19-security-negatives.mjs`)
  - `cad42ddf4` (cherry-picked `7ede88753`): RC-19 `settleDeposit` unit fixtures act as Owner (R-1220.5)
  - `47640ac4a` (cherry-picked `fda9bd54d`): RC-19 verification record and browser acceptance status
  - `672109316`: `fix(migrations): repair 0328 REVERT block on RC-20 consolidation`

## Classification
- **Included:** RC-19 (`0330`–`0333` + security negatives), `0328` `REVERT` policy fix (`Owner/Admin/Manager/Coordinator`), `4140cdd54` prod dependency fixes.
- **Superseded:** PR #685 `0319` `REVERT` fix (already present in `integrate/release-rc-20261221` with O-69 21 Dec ruling).
- **Preserved:** Booqable remains authoritative during the Dec 31, 2026 internal parallel trial.

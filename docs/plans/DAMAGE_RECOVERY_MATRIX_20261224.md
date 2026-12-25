# Damage-management recovery — coverage matrix (RC-24, 24 Dec 2026)

## What was recovered
- **Commits (local branch `rc24/recovered-damage-zero-charge`, = `1c6fa1e92`):** `70d75e7c9` (ruling 2026-12-24,
  zero-charge damage is Owner-only), `1c6fa1e92` (review repairs for P7, decided records, inbox level, settled labels).
  Earlier repair `4b0cfad7f` (STALE-OVERWRITE refuse a damage decision on an already-decided finding), on
  `audit/pr695-release-repairs-20261223`.
- **Uncommitted at recovery time** in `C:/Users/use/Desktop/babin-zero-charge` (detached HEAD): changes to
  `supabase/migrations/0332_damage_zero_charge_owner_only.sql` and `src/__tests__/audit-0332-zero-charge-owner-only.test.ts`,
  plus untracked `src/__tests__/audit-0332-case-and-routing.test.ts`. Saved as patches under
  `D:/ClaudeCodeTemp/rc20/recovered/` (not in the repo).
- **Worktree not touched.** The branch name preserves the commits; nothing was reset or removed.

## Blocking issue: migration number
The zero-charge migration is named `0332_damage_zero_charge_owner_only.sql`. RC-24 already has
`0332_rc19_evidence_isolation.sql`. It cannot be integrated under 0332. A new number is needed after the global
collision check across all branches and PRs. 0377 is not claimed here.

## Coverage of DM-01 to DM-08
The DM register text is not in this repository. The matrix below uses the ruling `RULINGS-2026-12-24-zero-charge-damage.md`
and the commit messages. Entries marked "not in ruling" are not verified as covered.

| ID | Approved decision | Evidence in recovered work | Status |
|---|---|---|---|
| DM-01 | Keep assessed damage and absorbed amounts separate | Ruling: a Reject records Rs 0; "the absorbed amount is not stored. Owner question." | **Not covered** (open owner question) |
| DM-02 | Keep original estimates and rejection history | Ruling: the stored estimate keeps the threshold. No history rule found. | **Not verified** |
| DM-03 | Allow legitimate zero-charge outcomes | Zero-charge outcomes are allowed, but Owner-only (option b, Owner's answer 24 Dec). | **Covered, subject to confirmation** that Owner-only satisfies DM-03 |
| DM-04 | Fresh approval for post-approval financial amendments | Trigger refuses an approved finding re-costed to 0. Re-cost within the rank of both figures is allowed by design. | **Partial** (fresh approval for re-costs not stated) |
| DM-05 | Original damage raiser immutable | P7 check compares the stored raiser, which cannot be rewritten in the same write. Ruling: `created_by` can still be rewritten by a request outside an approval. | **Partial** (open audit-integrity item) |
| DM-06 | Financial clearance before financially consequential case closure | Ruling: case resolution is not reached by this change. | **Not covered** |
| DM-07 | Keep existing Admin restrictions pending routing verification | Ruling: who may change `managerApprovalsToOwner` (0293) is "not verified in this pass". | **Not verified** |
| DM-08 | Allow authorized assessment of previously un-costed findings | Ruling: "un-costed means Owner" not chosen. Inbox still sends an un-costed item to the Owner (INBOX-NULL, open). | **Partial / open** |

## Coverage of the 24 independent findings
The 24-item disposition register is not in the repository, and the release audit text is not available here.
Only the categories named in your directive can be matched:

| Finding category | Covered by | Status |
|---|---|---|
| Self-approval bypass through rewriting created_by | P7 guard (stored raiser checked) | Partial (see DM-05) |
| Restamping approved_by on decided records | Decided-record guard (0058 approver = actor) | Covered in recovered work; **not verified by run** |
| Unauthorized reopening or re-costing | Guard refuses reopen or re-cost unless the rank matches | Covered in recovered work; **not verified by run** |
| Insufficient authorization based on the stored assessment | Rank checked on the figure the change leaves | Covered in recovered work; **not verified by run** |
| Incorrect treatment of pending zero-charge assessments | Pending finding with NULL estimate read as 0; zero rule applies to written charge only | Covered in recovered work; needs the register to confirm |
| Incorrect settled-list status labels | Review repairs commit | Covered in recovered work; **not verified by run** |
| Misleading approval lock messages | DamageTab lock line names recorded estimate | Covered in recovered work; **not verified by run** |
| Revert behaviour does not undo guarded change | Revert drops triggers and functions | Partial (revert file is in 0332 slot, not yet integrated) |
| Regression tests passing for incorrect reasons | Held test uses `current_user`; latent risk noted | Partial (ruling notes the latent risk) |

## Approved damage-photo correction
Branch `origin/claude/damage-photos-20261222` (`9f322d3a6`) carries migration 0350 (damage photos).
**Not yet reviewed in this pass.** Do not integrate until its exact patch, numbering and tests are checked.

## Integration plan (not executed)
1. Port `70d75e7c9` and `1c6fa1e92` onto RC-24 as one reviewed change, with the migration renumbered after the global collision check.
2. Re-verify against DM-01 to DM-08 and the register, once the register is available.
3. Review the uncommitted 0332 patch and decide whether it replaces or extends the committed migration.
4. Run focused damage tests (DM-specific test files named above) before any full gate run.

# Rulings - 22 December 2026, the 31 December trial candidate

Babin's answers, chosen from options on 22 Dec 2026.

| # | Ruling | Changed where | Revert |
|---|---|---|---|
| RC19-1, RC19-2 | **The trial candidate is `rc19` plus the 21 December changes (R-1221.x) and the newest integration commits.** | Branch `claude/trial-candidate-20261222`. | Delete the branch; no source branch was changed. |
| RC-X | **Four extras are included:** the payment dropped-network fix, the counter screen fixes, the security patch (PR #689) and staff profiles. | Same branch. | Revert that merge commit. |

Engineering notes, not rulings:

- R-1222.4 names the security migration `0328`. On this line the same patch is `0329`, so the `0328` copy
  was left out. Its two extra revokes are `0335`. Staff profiles, written as `0329`, is `0336`.
- Where PR #689 predates the 21 December answers (password length 8, rider token in the request body
  only), the 21 December answers stand.
- `5d2ffcff1` (measured cockpit counts) was taken from `proposal/release-rc-20261221`; the rest of that
  branch was not. RC-17 is not included: its branch is not on GitHub.

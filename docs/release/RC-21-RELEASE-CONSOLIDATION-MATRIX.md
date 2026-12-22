# RC-21 Release consolidation matrix (FIX-01)

22 Dec 2026. Candidate branch: `claude/project-thread-5div6q`. Read-only comparison of every named branch and PR against it. Nothing was merged into `main` or `release/v1-internal-trial`.

## Recommended canonical candidate

`claude/project-thread-5div6q`. It contains every commit of the five release lines below (0 commits missing from each, checked with `git rev-list --count HEAD..<branch>`), plus the fixes and rulings listed in "Added on the candidate". The exact SHA that the 18 gates passed on is in `RC-21-FINAL-RELEASE-READINESS.md`.

## Branches

| Branch | Tip | Commits not in candidate | Status |
|---|---|---|---|
| `main` | `343798ce` | 0 | Contained |
| `release/v1-internal-trial` | `171eafb6` | 0 | Contained. Official trial branch, not advanced |
| `integrate/release-rc-20261221` | `c3507194` | 0 | Contained (merge `10cab411`) |
| `proposal/release-rc-20261221` | `df0d3a7d` | 0 | Contained (merge `b496fae4`, RC-16 token in URL fragment) |
| `rc19/security-remediation-20261222` | `d6abf5d4` | 0 | Contained. Base of the candidate |
| `coordinator/rc17-candidate-20261221` | — | not on GitHub | **Not compared.** Only on Babin's Windows machine |

## Pull requests

| PR | Head | Commits not in candidate | Finding | Action |
|---|---|---|---|---|
| #678 P0 trial repair | `79c012eb` | 6 by SHA | Same code reached the candidate under other SHAs (`561d8349`, `8af32f13`) through `release/v1-internal-trial` and `proposal`, then improved (`756d640d`, `5d2ffcff`). A trial merge of #679 gives add/add conflicts only in files the candidate already has in a newer form. | **Superseded.** Babin can close it |
| #679 OS-BUG-04 cockpit | `e4930263` | 2 by SHA | As #678 | **Superseded** |
| #685 Completion plan phase 1 | `fd87b5ed` | 0 | Fully contained | **Superseded** |
| #687 Booqable bridge audit | `e7eb05ec` | 0 | Merged into the candidate (`716df3a8`). Its migration 0329 renumbered to **0335** | Contained |
| #688 Rs 50,000 purchase threshold | `05fa3625` | 0 | Merged (`25f2288a`). Lifecycle L157 renumbered L160 | Contained |
| #689 Phase A UI audit + backend security | `6e699d14` | 5 | Its `0328_backend_security_hardening` is the candidate's 0329 with two extra lines: a revoke on `payment_intents` from `anon` (already done in 0258) and `revoke execute on get_calendar_feed(text) from authenticated`. The rest is UI copy work on `main`, not trial-critical | Calendar-feed revoke folded into 0329 on the candidate and checked by lifecycle L183 (see register FX-12). UI work left for a separate review |
| #690 Staff profiles | `6189530d` | 1 | Nonessential for the trial. Its migration 0329 collides | **Deferred.** 0336 reserved for it |

## Added on the candidate

| Commit | What |
|---|---|
| `188cdf28` | F1 to F9 audit fixes (Law 8 keys, VAT rounding, downtime holds) |
| `78b3e841` | F10: Extend clash decision sends the booking id |
| `3cdb42ce` | Deposit whole-paisa test settles as Owner (R-1220.5) |
| `17c00d66` | R-1222.11/.12/.14/.15, T9-02, W65 (0340 to 0344) |
| `4e87cb7d` | 0341 reconciled with 0335 |
| `a411a5bf` | R-1222.16 (O-99): damage on quantity stock (0345) |
| `da52289d` | AGB-01 to AGB-16 security fixes (0346 to 0349) |

## Duplicate and conflicting fixes found

| Item | Sources | Resolution |
|---|---|---|
| Migration number 0329 | #687 hold sync vs RC 0329 backend security vs #690 staff profiles | #687 → 0335, #690 → 0336 (reserved). Neither applied anywhere |
| Holds key | O-93 (#687, sum bulk lines) vs R-1222.14 (one hold per planning) | 0341 keys on product, period, status and planning id and keeps 0335's checks. Same held total |
| Decision and step numbers | O-89, O-98, L155 to L157 used twice | Later branch renumbered (O-99, L158 to L160) |
| #678/#679 vs release line | Same fixes, different SHAs | Candidate keeps the newer form |

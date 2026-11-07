# T2-26 — Shared intel card review

Local branch: `lane-a/T2-intel-cards-polish` in `.worktrees/intel-cards`.

Changes cover the shared client, equipment and booking preview frame and tabs. The header and
primary action stay outside the scrolling body. Selected tabs use a stronger underline, weight
and background. Arrow keys wrap; Home/End select the first/last section. Closing restores focus,
pending leave timers do not dismiss a focused preview, and linked requests are invalidated when
a preview closes or switches.

The approved follow-up removes duplicate names inside the shared frame and puts client balances /
open booking counts, equipment stock / earliest on-rent return, and booking stage / dates / next
step before tabs. Counts and balances come from the existing gated loaders. Stock state does not
claim date-based availability. The tab strip exposes explicit overflow controls. Open client is
primary; the existing permitted New booking destination is secondary. Linked navigation keeps a
named Back control and record type outside the scrolling body, with an inline retry on failure.
Loading placeholders, empty histories, failed requests, offline and money-restricted states are
distinct. Touch sheets share the actions and navigation.

Verification: the six focused suites passed 37/37 tests and include invoice restrictions for all four
money-blind roles, summary money omission, retries, offline cancellation, named Back navigation,
earliest due-return selection, touch long press, and preservation of typed notes through offline /
failed refresh / retry. On 7 Nov, five outdated auth/operations label expectations were corrected
without changing production behavior or weakening confirmation checks. Those three suites passed
56/56 tests, and the subsequent full mock run passed 6731/6731 tests in 557 files. See the newest
PROGRESS entry for the final ordered gate, build and coverage results.

Final continuation on 7 Nov: **all 17 local gates passed in CI order**, including build and the
full coverage run (6731/6731 tests, 557 files). The runner summary and measured coverage totals
are in `gates.txt`. This replaces the earlier failed/interrupted verification attempts; current
completion receipts match the verified source. Physical device and screen-reader acceptance,
and Babin's merge, remain pending.

`scripts/intel-visual-check.mjs` drives only the local mock preview at `http://127.0.0.1:3028` in
hidden Chrome. It refuses to continue unless mock sign-in is available and blocks requests to
other origins. It opens previews using Enter, scrolls their body to the bottom, measures frame /
close / action visibility, unique titles and tab overflow behavior, and saves summary and scrolled
screenshots for clients, inventory and rentals at 375, 820 and 1440 px. It explicitly selects the
requested entity type so nested client previews cannot substitute for booking checks. Three
additional dark checks at 820 px and a simulated 375 px touch sheet passed. The touch check
confirms both actions and their full-width layout. Results live in `measurements.json` (12 cases)
and `touch.json`. Use `--touch-only` to refresh the sheet check without replacing the desktop
measurements. Physical touch-device and screen-reader acceptance remain pending.

No database migrations, external writes or merge were performed.

Dependency audit on 7 Nov 2026 (`npm audit --json`): 36 vulnerability findings in the unchanged dependency
tree — 4 critical, 14 high, 15 moderate and 3 low. The raw local report is
`artifacts/intel-audit.json`. No dependency updates were applied as part of this UI change.

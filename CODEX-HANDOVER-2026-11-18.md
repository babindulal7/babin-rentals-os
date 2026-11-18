# Codex handover — 18 November 2026

## Completed

- Pushed `docs/owner-rulings-2026-11-09` at `33d9ba5a` and opened draft PR [#194](https://github.com/babindulal7/babin-rentals-os/pull/194).
- Pushed `docs/ci-merge-gate-20261117` at `216576da` and opened draft PR [#193](https://github.com/babindulal7/babin-rentals-os/pull/193). Both branches track origin.
- `git diff --check` and `npm run lint:progress` passed in both worktrees. Code and database gates were not run for these documentation-only branches. No merge or migration apply was performed.
- GitHub's latest response reported #194 conflicted and #193 mergeable; check again before acting. Both are based on older main. #193 references the owner rulings in #194.
- PR #194 flags stale contradictory wording: R-9.19 and R-9.20 settle the single cancellation policy and outside-valley quotes, while earlier text still calls these unconfirmed. Reconcile the grid wording with outside-valley quotes before merge. Do not invent an answer to the apparent 12-values versus quoted-outside-valley inconsistency; obtain clarification if needed.

## Immediate credential issue

The origin remote URL contains a GitHub token and it appeared in a command tool output. Treat it as exposed: the owner should revoke it, remove it from the remote URL, and set up secure authentication. Do not print the remote URL or token. `gh auth status` reported no login. The connected GitHub app was available for PR creation and read-only inventory.

## Owner decisions and boundaries

Do not implement the following without the owner's go-ahead: driver handover on assigned trips (R-9.8); purchase approval threshold (R-9.10); Accounts payment reversal (R-9.12); Coordinator crew pay and equipment/bundle permissions (R-9.13); delivery fee Settings grid (R-9.18); membership restart dialog (R-9.2); cancellation policy Settings selector (R-9.6). Permission changes require permissions documentation, database enforcement and tests together. Figures for cancellation and delivery are deferred to Babin in Settings.

Do not touch the live database or apply migrations. Migration 0163 has not been applied; the earlier backup-first approval conflicts with a later request to skip backup. Babin applies migrations. Obtain explicit written confirmation before any apply and recommend a full backup first.

Client portal sign-ups remain closed until D-5 passes. Keep the current VAT timing default until accountant confirmation. Unverified tax advice must not be implemented before written accountant approval. Seven accountant questions are drafted, not sent, due 30 November: O-5, O-6, O-7, O-14, O-17, cancellation-fee VAT, and invoice layout. T3-06 layout review needs the missing sample invoice PDF.

Setup decisions: staging Supabase free tier; new Cloudflare account; Resend for email. Staff roster and sub-rent partner list are still awaited. Label printer/scanner shortlist remains to be prepared.

## Open PR inventory at handover

GitHub search returned these open PRs on 18 November NPT. Status and mergeability can change. Creation dates below are UTC.

| PR | Created | Status | Subject |
|---|---|---|---|
| [#194](https://github.com/babindulal7/babin-rentals-os/pull/194) | Nov 17 | Draft; conflicted | Owner rulings |
| [#193](https://github.com/babindulal7/babin-rentals-os/pull/193) | Nov 17 | Draft | CI merge gate |
| [#192](https://github.com/babindulal7/babin-rentals-os/pull/192) | Nov 17 | Ready for review | Vite security fix |
| [#191](https://github.com/babindulal7/babin-rentals-os/pull/191) | Nov 17 | Draft | Accountant export pack |
| [#190](https://github.com/babindulal7/babin-rentals-os/pull/190) | Nov 17 | Draft | Receivables and statements |
| [#179](https://github.com/babindulal7/babin-rentals-os/pull/179) | Nov 16 | Draft | Staging preflight |
| [#178](https://github.com/babindulal7/babin-rentals-os/pull/178) | Nov 15 | Draft | Release card status |
| [#177](https://github.com/babindulal7/babin-rentals-os/pull/177) | Nov 15 | Draft | Loading performance |
| [#176](https://github.com/babindulal7/babin-rentals-os/pull/176) | Nov 15 | Draft | Error monitoring |
| [#175](https://github.com/babindulal7/babin-rentals-os/pull/175) | Nov 15 | Draft | Hosting configuration |
| [#160](https://github.com/babindulal7/babin-rentals-os/pull/160) | Nov 14 | Draft | Responsive and Nepali tests |
| [#157](https://github.com/babindulal7/babin-rentals-os/pull/157) | Nov 14 | Draft | Client portal |
| [#156](https://github.com/babindulal7/babin-rentals-os/pull/156) | Nov 14 | Draft | Public catalogue |

Babin decides which old PRs to keep or close and merges locally. Consult the original 18 November handover and repository authority documents for full details before taking further action.

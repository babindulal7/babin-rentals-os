# Batch B infrastructure verification · 3 December 2026

Baseline `main` was `9cc6cb9a81768dfc84a252b1ea938cbb22cde0e0`. PR [#544](https://github.com/babindulal7/babin-rentals-os/pull/544) was `d54fc7dbbd002b891195ca3ca24719a6d9babaa3`. Production, repository settings, Cloudflare settings and branches were unchanged. No roadmap status was promoted.

## T0-04 · Branch inventory and cleanup proposal

The [branch inventory](ROADMAP_95_BRANCH_INVENTORY_2026-12-03.csv) classifies all 584 remote heads in the snapshot, with their full SHAs and commit counts ahead of the baseline. The committed CSV (LF line endings) has SHA-256 `13541f308ef37821080167560bc168135b173cf755b017f72ec993f63918d006`.

| Class | Count | Disposition |
| --- | ---: | --- |
| Default branch | 1 | Retain |
| Heads of open PRs | 103 | Retain |
| Checked-out branches and recovery, backup, archive or checkpoint branches | 26 | Retain |
| Ahead of main | 340 | Retain and refer to the branch owner |
| Exact ancestry verified, zero ahead | 114 | Eligible for review |
| Unresolved | 0 | Hold if new unresolved heads appear |

The inventory compares `git ls-remote --heads origin` with paginated GitHub open PR heads, local worktree attachments and `git rev-list --count main..head` (zero also established through exact ancestry). GitHub branch metadata reported no protected branches. The hold category additionally covers local worktree attachments and recovery-oriented names. This is a point-in-time inventory because concurrent branches can move.

Only consider the 114 `verified-merged` rows for a first cleanup batch. Before proposing an exact subset to Babin, repeat the branch SHA, open PR, attached worktree, configured protection, linked workflow/deployment and recovery checks immediately before approval. Have an independent reviewer confirm each tip remains reachable from main and verify any required durable archive reference. Keep all branches with unique commits and all unresolved references out of the proposal. An approved operator would record the post-cleanup remote inventory. T0-04 stays open until the canonical approval, retention and post-cleanup checks are complete.

## T0-09 · CI enforcement proposal

- The [main CI run](https://github.com/babindulal7/babin-rentals-os/actions/runs/45953186644) passed both the Mac main smoke and full Mac CI jobs, including coverage, on the recorded main SHA.
- Independent Windows `npm run gates` exited 0, passing all 18 gates in CI order. The coverage suite passed 8,330/8,330 tests with no skips. PGlite rebuilt 275/275 migrations and lifecycle passed 102/102. Receipts record evidence-branch commit `fff2dbf0983d5f359050343e43bfe3f570e423fe` and unchanged runtime-source fingerprint `29dfec93b200b608950964841e8f4faaabf36377e09a30841ed3d6cd8ef8ea9c`. The diff from the audited main commit contains only Markdown and the CSV.
- The [ordinary PR check](https://github.com/babindulal7/babin-rentals-os/actions/runs/46868811249/job/143417201183) passed on the recorded #544 head. The separate full main job was skipped on the PR as designed. The workflow API reported `active`.
- The administrator-readable protection endpoint returned HTTP 404 `Branch not protected`. Both the effective rules for `main` and the repository rulesets list returned empty arrays.
- `npm audit --json` exited 1 against the main lockfile, with 15 moderate, one high and three critical findings. The high/critical package nodes reported were `cross-spawn`, `react-router`, `tinypool` and `vitest`. The finding count is dependency exposure metadata. Release dependency remediation and verification belong on the exact integration candidate.

Proposed owner configuration targets `main` only and requires changes through a pull request with the exact check name `typecheck · test · build` from GitHub Actions (App ID `15368`). Keep force pushes and deletion disabled. Apply the rule only after an approved workflow change makes the same check report successful code and docs-only PR outcomes, and verify both on exact heads first. Current `pull_request.paths-ignore` skips the entire workflow for docs-only changes, which would leave the required check pending on those PRs. Review any direct local merge-and-push practice against the proposed rule before activation. Keep the post-merge `Mac · full CI (main)` receipt separate. T0-09 remains `acceptance_pending` until enforcement and owner acceptance are recorded. [GitHub required-check troubleshooting](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks)

## T1-01 · Backup and restore

The three backup, dump and restore test files passed 16 cases on main and 18 on the existing restore-verifier repair `7c7acf2d8bdd045258d7a11832e77f23e40b7f5e`. Current main's PowerShell script drops a pre-existing caller-supplied target and continues after SQL errors, and its report generator can assert release acceptance despite missing observations. The repair rejects an occupied database name, binds verification to loopback and the selected port, stops on SQL error, requires an expected digest and writes an explicitly scoped private report. Use the verified repair for rehearsals.

The repair also passed a physical restore using a new PostgreSQL 17.12 cluster bound to loopback. The synthetic `pg_dump` was 13,016,185 bytes, SHA-256 `20cb899d18050cef70cfe3115d31fb5f27d48683dc8c7957eed69e6cf839e7eb`. `check:dump` passed. The PowerShell runner restored the file and generated observations for all 12 required tables. An independent SQL check verified 901 synthetic product rows and all three finance aggregates. A second attempt on the occupied sandbox refused to overwrite it and created no report. The first fixture omitted canonical finance columns and was refused without a report. The temporary cluster was stopped after the run.

Production backup acceptance requires Babin's full dump, off-device storage, approved SHA-256/size/date receipt and an approved private restore. Supplemental CSVs and synthetic fixtures cannot satisfy this card.

## T1-07 · Cloudflare hosting and preview

- Cloudflare Pages lists `babin-rentals-app` and `babin-rentals-client`, each with its default `pages.dev` domain only. Staff has one historical successful preview from `2ff425c055183bc9da275ee741dd74183e745f73` (25 November) and client has zero deployments. The staff project runs `npm run build:staff`. Both projects are Git-linked with automatic production deployment disabled and automatic preview deployment selection `none`. Their wildcard branch and watch-path includes are inactive while both deployment controls are off.
- The historical preview pointed to existing `babin-staging`. Unauthenticated HEAD requests to its root, deep link, service worker and marketing path each received a Cloudflare Access HTTP 302. This proves the Access challenge on the old preview. The Access application list reported no matching application on the planned custom hostname. No authenticated preview session was opened.
- `app.babinrentals.com` and `staging-app.babinrentals.com` resolve NXDOMAIN via the system resolver and 1.1.1.1. `book.babinrentals.com` points to `links2.resend-dns.com` and returned HTTP 400 at its root. This hostname currently has a mail link-tracking dependency that must be reconciled with the owner before any repoint.
- On the #544 head, the [isolated non-deploy build](https://github.com/babindulal7/babin-rentals-os/actions/runs/46868811226/job/143417200768) passed for both bundles. The [separate Workers build](https://github.com/babindulal7/babin-rentals-os/runs/143424149830) failed during its deploy step. Cloudflare build metadata shows build command `npm run build`, deploy command `npx wrangler preview`, and an exact commit match. The log reports a missing Wrangler `previews` block.
- The read-only account check, refreshed on 4 December, found a single Worker. Its build configuration returned Cloudflare code 12040, no config associated with the script tag, and its Git trigger list was empty. Historical Worker preview objects still exist. Both Git-linked Pages projects still had production disabled and preview mode `none`. The observed account had no configured Git-triggered Cloudflare deployment for this repository. The [follow-up PR #548](https://github.com/babindulal7/babin-rentals-os/pull/548) at `2b1343dc0b97112b6c1652af5ad9fde1b1f04abc` had a passing GitHub CI check and passing isolated build, with no Workers build check. The Pages acceptance still requires an owner-approved rollout.

Hosted staging deep-link, refresh, PWA, worker cache header and Access challenge acceptance remain open. Check the protected custom hostname and the preview/default hostnames separately after owner setup. [Pages previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/) and [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)

## T1-08 · Error monitoring

The 22 local monitoring tests passed for sanitization, curated path, release metadata and failure handling. The staff Pages preview configuration and historical deployment had no `VITE_SENTRY_DSN` or `VITE_APP_VERSION` variable recorded. After the owner configures the approved staging monitor and release version, a forced synthetic staging error observed in the staging monitoring project with the matching reference, release tag and no personal or financial values is still required. No hosted error was sent.

## T1-11 and T1-13 · Smoke test and staff provisioning

Use the [existing smoke sequence](../live/SMOKE_TEST.md) and [roster runbook](../runbooks/STAFF_PROVISIONING_AND_ROSTER_RUNBOOK.md). The runbook now distinguishes Coordinator's booking-scoped money access and armed MFA requirement, and uses explicit branch and staff profile IDs. On the audited main SHA, the two local cutover and staff suites passed 32 tests and the two directory suites passed 28. Combined with monitoring, all 82 cases passed with `VITE_DATA_SOURCE=mock`. An initial direct Vitest run omitted that environment setting and two directory suites refused to initialize. After [#496](https://github.com/babindulal7/babin-rentals-os/issues/496) clears staging provenance and exact scope, record each synthetic staff role, approved branch, sign-in and profile linkage, permitted controls, intended denials, and audit outcomes without publishing identifiers or credentials. Hosted synthetic results and Babin's later live roster/first-sign-in and post-batch role receipts remain open.

## T1-14 · Desktop performance

On 4 December, Playwright drove headless Chrome 158.0.8127.37 at 1440×900 on a Windows i5-1145G7 with 16 GB RAM. The production-mode Vite mock build ran on loopback. The harness blocked off-origin requests and service workers. Each cold sample started a new browser context with the mock Owner session after closing onboarding. Cold measurements start at navigation and end when Rentals search or Operations queue tabs are visible. Warm measurements start at a sidebar click and end at the same destination control.

| Destination | Cold samples (ms) | Cold median / worst (ms) | Warm samples (ms) | Warm median / worst (ms) |
| --- | --- | --- | --- | --- |
| Rentals | 1761, 1300, 1525, 1631, 1721, 1651 | 1641 / 1761 | 296, 442, 413, 493, 369, 453 | 428 / 493 |
| Operations | 1622, 1130, 1764, 1681, 1174, 1757 | 1652 / 1764 | 360, 224, 229, 432, 269, 299 | 284 / 432 |

The bundle entry was 750.82 kB minified and 188.20 kB gzip. Startup requested the scanner vendor bundle before using scanner controls. A separate cold and warm check aborted six requests for that vendor bundle. Rentals search and Operations queue tabs still appeared, and both directions of sidebar navigation worked. This checks those screen controls while the scanner bundle is unavailable. Completing a manual booking or floor task with the scanner unavailable still requires a workflow rehearsal.

These local measurements do not establish current staging performance. The canonical check requires the exact protected staging build on the supported counter browser, first usable booking and floor screens, warm route timings and no scanner dependency on core operations. The card's provisional first-usable budget is under three seconds on 4G. Physical iPad, scanner and printer acceptance remains Phase 2.

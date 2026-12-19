# Babin Rentals OS — Complete Browser Audit Execution

## Objective
Execute existing Playwright workflows and complete the frontend audit autonomously within approved boundaries.

## Execution
1. Fetch latest origin/main; inspect trial-review and its relationship to main.
2. Confirm audit branch and commit SHA.
3. Inspect existing workflows: playwright-cloud-smoke.yml, playwright-disposable.yml, e2e.yml.
4. Verify required secret names exist without exposing values; confirm staging isolation, synthetic accounts, runner availability and existing Actions allowance.
5. Run cloud staging smoke, then disposable cloud auth, then authenticated staging E2E only after confirming writes are isolated and authorized.
6. Download reports, screenshots, traces and artifacts.

Use existing workflow_dispatch workflows; do not create duplicates. From an authorized terminal, substitute the verified audit branch for trial-review if necessary:

```sh
gh workflow run playwright-cloud-smoke.yml --ref trial-review
gh workflow run playwright-disposable.yml --ref trial-review
gh workflow run e2e.yml --ref trial-review
```

Run sequentially after reviewing each result. Smoke uses staging URL and anon key; authenticated staging also requires synthetic Owner, Manager and Staff email/password secrets. Disposable auth requires the compatible online Mac ARM64 runner and isolated local stack. Verify actual workflow definitions before execution.

## Complete frontend coverage
Audit every existing route and module: Authentication, Today, Rentals, Calendar, Inventory, Clients, Payments, Documents, Expenses, Reports, Operations, Preparation and packing, Dispatch and handover, Returns, Cleaning and QC, Maintenance, Crew Assist, Rental Intelligence, Staff management, Settings, Roles and permissions, Client portal. Discover additional routes from source and record them too.

## UI/UX coverage
- Desktop, tablet and mobile; Chromium and WebKit.
- Navigation, routing, sidebar collapse, buttons, forms, drawers, dialogs, tables, filters and search.
- Loading, empty and error states; responsive overflow; typography, spacing and accessibility.
- Console errors, broken links, failed network requests, offline and reconnect behavior.
- Financial privacy and permission-controlled visibility; verify backend enforcement, not just hidden UI.

## Configuration-driven administration
Review latest approved owner direction for Rental OS and UI/UX Skin. Ordinary staff permissions, approval authority, business preferences and workspace preferences should be configurable through Settings within approved security boundaries. Use existing approved policies as defaults. Never weaken mandatory access controls. Record new scope as findings rather than expanding the release freeze without approval.

## Findings management
Update existing MASTER_AUDIT.md, coverage.csv and findings.json in their canonical locations. Discover these before writing; preserve existing evidence. For each finding record unique ID, module/route, severity, device/browser, reproduction, expected and actual behavior, screenshot/trace, root cause, proposed correction and verification status. Distinguish passed, failed, blocked and untested. Never mark untested functionality passed. Record commit SHA and run IDs.

## Repair process
1. Fix critical security and operational defects first.
2. Fix broken functionality, navigation, responsive defects and visual inconsistencies.
3. Run focused local regression tests and consolidate compatible fixes.
4. Run final integrated verification; commit and push verified changes.
5. Merge eligible changes only after required checks and approvals; synchronize local and GitHub main without destroying local work.

## Restrictions
- No duplicate workflows or unnecessary repeated full CI.
- No credential exposure, production data changes, live migrations, additional spending, deployment or cutover.
- No bypass of protected security requirements.
- Preserve existing work; no force pushes.
- Escalate genuine security, legal, financial or irreversible decisions.

## Acceptance checklist
- [ ] All routes inspected
- [ ] Desktop browser verification
- [ ] iPad browser verification
- [ ] Mobile browser verification
- [ ] Authentication and permissions
- [ ] Complete rental lifecycle
- [ ] Settings and staff administration
- [ ] Financial privacy
- [ ] Critical bugs resolved
- [ ] Final integrated verification

## Final deliverable
One consolidated audit report with verified coverage, unresolved defects, release blockers, evidence links and final commit SHA. Continue autonomously within these boundaries. This document is an execution plan, not evidence that any tests have passed.

## Owner runner policy — 20 December 2026
Use only owner-operated self-hosted Windows X64 and macOS ARM64 runners. No GitHub-hosted fallback. Smoke runs on Windows; staging E2E runs on both; disposable auth remains on Mac. Verify runner labels, free disk, memory, Node and browser prerequisites before dispatch. Run the three workflows sequentially to avoid overlapping heavy jobs on the same physical machine. If a runner is offline, mark blocked. Preserve staging isolation and existing test coverage.

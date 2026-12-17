# Babin Universal Development Workflow

**Policy:** Local First → Main → Verify → Fix → Verify Again
**Scope:** babindulal7/babin-rentals-os, babindulal7/babin-sticker-studio, babindulal7/uiux-skin-bros
**Owner:** Babin Dulal

## 1. Objective

The owner is the sole project decision-maker. Multiple AI agents may assist development, but routine pull requests, duplicate CI jobs, and unnecessary release builds must not slow down delivery. Develop and verify locally, integrate coherent batches into main, verify the integrated commit, repair failures locally, and repeat until green.

## 2. Install this policy in all repositories

Save this identical file as `docs/DEVELOPMENT-WORKFLOW.md` in each repository. Update existing AGENTS.md, CLAUDE.md and .github/copilot-instructions.md (where applicable) to reference it, preserving unrelated instructions. Other agents must read the policy before editing. Do not overwrite existing documentation wholesale.

Inventory open PRs, worktrees, uncommitted changes, required checks and branch protection before migration. Preserve all unique work. Reconcile existing PRs in dependency order; never close or discard unintegrated work. Do not bypass branch protection. If direct pushes are blocked, use one consolidated integration PR until the owner explicitly approves changing protection.

## 3. Standard development cycle

1. Fetch origin and inspect main, local status, and active agents. Use a clean worktree if existing changes belong to another task.
2. Synchronize from origin/main using fast-forward only. Never reset or overwrite another agent's work.
3. Implement a coherent batch locally on main or a temporary local integration branch. Assign exclusive ownership of overlapping files. Use one integration writer per repository at a time.
4. Inspect the diff, run applicable lint, formatting, typecheck, unit tests, build and affected browser/integration tests using the repository's actual scripts. Fix failures before pushing. Run full local verification for broad or high-risk changes.
5. Commit with a descriptive message. Fetch again; integrate any upstream changes and rerun affected verification. Push to main without force when authorized and permitted.
6. Record the exact pushed SHA. Run standard GitHub CI once for that integrated commit. Wait for required checks; do not confuse skipped or queued jobs with passes.
7. If CI fails, inspect logs, reproduce locally, repair, verify locally and push a new commit. Rerun an unchanged SHA only for demonstrated infrastructure/transient failure.
8. Continue until all required gates pass. Report SHA, checks, failures, skipped gates, and remaining blockers. Do not claim completion prematurely.

## 4. CI configuration

- Audit actual workflow triggers and runner labels before editing YAML.
- Standard CI runs on pushes to main; retain manual workflow_dispatch. During transition preserve required PR checks for existing PRs and protected branches.
- Consolidate redundant workflows and test commands only after proving equivalent coverage. Keep security, coverage and correctness gates.
- Use concurrency groups scoped to workflow and branch; cancel superseded ordinary CI runs, not unrelated repositories, deployments, release signing, or migration jobs.
- Use path-aware platform verification with a conservative fallback for shared code, dependencies, lockfiles, build configuration, workflow changes and uncertain impact. Required checks must report a valid result even when optional jobs are skipped.
- Cache dependencies using lockfile and platform/runtime keys. Never reuse stale test results as proof of a new SHA.
- Use installer builds, full cross-platform regression and expensive screenshot suites for relevant changes, manual requests and release candidates. Do not remove essential platform coverage.
- Release candidates must pass all applicable full gates at the exact release SHA. Never publish automatically merely because standard CI passes.

## 5. Runner coordination

Sticker Studio currently has observed runner names BABIN-MAC-FULL-CI, Babins-Mac-mini and BABIN-WIN-STICKER. Verify actual labels, availability, host resources and workflow assignments before routing. Do not assume these runners are registered in the other repositories.

Use general Mac or available authorized hosted runners for portable checks; dedicated Mac for full Mac verification; Windows for Windows-native tests and installer smoke. Do not route Windows-native tests to Mac. Avoid competing heavy jobs on the same physical machine. Diagnose queues using requested labels, online/busy status and active jobs. Cancel only obsolete jobs; do not interrupt a valid current verification unnecessarily. No new paid runners or spending without owner approval.

## 6. Repository-specific safeguards

### Sticker Studio

Preserve QR/barcode correctness, label geometry, print scaling, category icons, logo fallback, library/import/export, duplicate-print warning-only behavior and print history. Test Electron packaging, installer upgrade/rollback and platform-specific behavior when relevant. Physical print and scan checks remain manual evidence gates for releases affecting printing. Do not modify real user data during automated tests.

### UIUX Skin

Preserve shared tokens, responsive layouts, navigation, drawers, filters, accessibility and component contracts. Run affected visual/browser regression. Coordinate versioned skin integration into Sticker Studio and Rental OS; verify consumers before adopting breaking changes.

### Babin Rentals OS

Keep security/RLS, permissions, branch privacy, financial correctness, booking lifecycle, inventory, migrations and audit gates. Validate migration numbering and real PostgreSQL behavior in disposable environments for database changes. Do not apply live migrations, alter production data, deploy, or cut over integrations without separate owner approval. Use additional review or an integration PR for high-risk changes where required.

## 7. Mac and Windows local synchronization

Run in each existing repository checkout, on each machine. Inspect status first. Stop if dirty, divergent, or occupied by another agent; reconcile without destructive commands.

```sh
git status --short
git fetch origin
git switch main
git pull --ff-only origin main
git rev-parse HEAD
git rev-parse origin/main
```

These commands work in macOS shells and Windows PowerShell with Git installed. Compare both SHAs. Install dependencies using the repository's lockfile and documented package manager only when needed. Do not start duplicate runner listeners. Do not delete local branches or worktrees until unique changes are accounted for.

## 8. Rollback and safety

Preserve the last verified main SHA and release artifacts. If main breaks, prioritize repair; if necessary revert the offending commit using a new commit, never rewrite shared history. Keep secrets, production data, credentials and private customer records out of logs and commits. This policy does not authorize deployment, live data changes, release publication, spending, or destructive operations.

## 9. Implementation acceptance checklist

- [ ] Identical policy committed in all three repositories and linked from agent instructions.
- [ ] Existing PR work reconciled without loss; branch protection respected.
- [ ] CI workflow audit completed and redundant jobs safely consolidated.
- [ ] Main push triggers standard verification; obsolete runs cancel correctly.
- [ ] Relevant platform and security checks still execute; manual full verification works.
- [ ] Mac and Windows checkouts synchronized and exact SHAs reported.
- [ ] Latest main verified per repository, or blockers explicitly reported.
- [ ] No unauthorized deployment, production mutation, release or spending.

## 10. Agent execution instruction

Implement this policy across the three repositories, not merely document it. Begin with Sticker Studio, then UIUX Skin, then Rental OS. Inspect existing configuration before changes. Use repository-native commands, make coherent commits, coordinate with other agents, and verify each change. Report actual evidence and blockers. Ask the owner only for decisions requiring permissions, destructive actions, spending, branch protection changes or production authorization. Never fabricate successful execution or claim local synchronization on a machine you cannot access.

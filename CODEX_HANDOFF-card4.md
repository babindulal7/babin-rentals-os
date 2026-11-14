# Codex handoff: card 4 — register D-UX-01 to D-UX-05 as O-23 to O-27

Docs only. Babin merges; do not merge.

## Current state

- Branch: `docs/ux-card4-register-dux` (already pushed to `origin`).
- Commit on branch: `17663d48` — `docs(plans): register D-UX-01 to D-UX-05 as O-23 to O-27`.
- Base: `main` (was `942a7ca4` when branched).
- Draft PR: **not yet opened**. Open it as a draft against `main` with the title and body below.
- Worktree on this machine: `C:\Users\use\Desktop\babin-rentals-os-card4` (no `node_modules`).

## Step 1 — check out and refresh

```bash
git fetch origin docs/ux-card4-register-dux main
git checkout docs/ux-card4-register-dux
git rebase origin/main
```

If the rebase conflicts, the only files this card touches are:
`PLAN.md`, `PROGRESS.md`, `docs/OPEN_DECISIONS.md`,
`docs/ui-ux/06_SIX_STAGE_OPERATIONS.md`, `docs/ui-ux/09_USABILITY_AND_ACCEPTANCE.md`,
`docs/ui-ux/10_ROADMAP_AND_BACKLOG.md`.
Keep both sides' new content; do not drop other entries.

## Step 2 — run the checks

```bash
npm ci
npm run typecheck
npm run lint
VITE_DATA_SOURCE=mock npm test
npm run lint:shell
npm run lint:ui-copy
npm run check:contrast
npm run build
node scripts/lint-progress.mjs
```

Record each exit code. This card is docs-only, so no UI screenshots are required.

## Step 3 — fix PROGRESS.md if needed

The entry `## 2026-11-10 — Card 4: register D-UX-01 to D-UX-05 as O-23 to O-27 (docs only)`
says the full check list was **not run**. Once Step 2 passes, update its **Verified** section
with the exit codes, and re-run `node scripts/lint-progress.mjs`. Do not change the Completion
block unless `npm run completion` produces a new one.

## Step 4 — push (only if Step 2 is green)

```bash
git push -u origin docs/ux-card4-register-dux
```

If the push fails with a network error, retry up to 4 times with waits of 2s, 4s, 8s, 16s.

## Step 5 — open the draft PR

Title:

```
docs(plans): register D-UX-01 to D-UX-05 as O-23 to O-27
```

Body:

```markdown
## Summary
- Registers the five unanswered UX decisions (D-UX-01 to D-UX-05) as O-23 to O-27 in `PLAN.md` §4.2 and as section 22 of `docs/OPEN_DECISIONS.md`, each with its default.
- Adds the O-numbers beside each D-UX id in `docs/ui-ux/06` and `10`.
- Removes the sentence in `docs/ui-ux/09` that let a docs-only PR use link and file audits instead of the local checks.

No decision is answered. Babin's answers are still needed.

## Checks
- (paste exit codes from Step 2)

## Revert
Revert the commit.
```

Do not add attribution lines to the PR or the commit.

## Do not

- Do not answer O-23 to O-27. They are Babin's decisions.
- Do not change any other file.
- Do not merge the PR.
- Do not apply anything to a Supabase project.

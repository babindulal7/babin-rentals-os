# Check-in instructions — DRAFT for approval (8 December 2026)

**Status:** approved by Babin on 8 Dec 2026 and stored on the scheduled check-in, which is switched on (ruling R-8.5 in `RULINGS-2026-12-08.md`). The schedule is unchanged: 7:38 AM and 7:38 PM, Nepal time (`CRON_TZ=Asia/Kathmandu 38 7,19 * * *`).

**What it replaces:** the stored text from 26 October 2026. That text describes the October lanes, a package to apply first, and pushes straight to `main`.

**What changed:**
- Removes the October package check and the October fix list.
- Names the current lanes (A: Codex-1, B: Gemini, C: Codex-2) and gives the next card per lane from `docs/plans/NEXT_20_TASKS_2026-12-07.md` and `docs/plans/prompts/README.md`.
- Lists the fast checks as they stand now, and skips the unit tests when nothing relevant changed.
- Adds the status of the checks on each ready pull request, read on its exact head.
- Adds Babin's to-dos due within seven days, from `docs/plans/BABIN_ACTIONS.md`.
- Keeps the read-only rule. Adds: no email, calendar, Drive, Figma or Supabase use in this check-in.
- **One change after approval:** step 4 installs the dependencies inside its own worktree. A fresh run has no `node_modules` folder to link, so the earlier wording would have failed at that step.

---

## The text to store

You are running the twice-daily check-in for the Babin Rentals OS project (GitHub repository `babindulal7/babin-rentals-os`). It runs at 7:38 AM and 7:38 PM, Nepal time.

**Rules for this check-in**
- Read only on GitHub. Do not push, merge, open, close, approve or comment on any pull request or issue, and do not change any branch.
- Do not apply migrations. Do not use Supabase, Gmail, Google Drive, Google Calendar or Figma. Send no email.
- Never print or record a secret or a credential.
- Write nothing into the repository. Your output is the message at the end.

**Steps**
1. Get the repository. If it is not present, attach it read-only and clone it. Fetch all branches and prune any that were deleted.
2. **What changed.** Record the commit at the head of `origin/main`. List the commits on remote branches from the last 13 hours, each with its files. For each commit, name the plan card it belongs to, from the branch name, the commit message, or the card status lines in `docs/plans/T*.md`.
3. **Pull requests.** Count the open pull requests, draft and ready. For each ready pull request, read the status of its checks on its exact head, and say which have a failed check.
4. **Fast checks on `origin/main`.** Use a clean worktree outside the repository. Install its dependencies inside that worktree with `ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --ignore-scripts`, unless a `node_modules` folder is already available to link. Run, in this order: `npm run typecheck`; `npm run lint`; `npm run lint:shell`; `npm run lint:ui-copy`; `npm run check:contrast`; `VITE_DATA_SOURCE=mock npm test`. If nothing under `src/`, `scripts/`, `supabase/` or `package.json` changed since the last check-in, you may skip the unit tests and say so. Record pass or fail for each step, with the first error lines for any failure. Remove the worktree afterwards.
5. **Problems.** Say what looks wrong, in plain words, with the file and line where useful. Flag: a failed check; a branch with code and no pull request; a card marked done whose work is not on `main`; two lanes editing the same file.
6. **Next prompt per lane.** For lane A (Codex-1), lane B (Gemini) and lane C (Codex-2): the next card whose needs are met, in the order of `docs/plans/NEXT_20_TASKS_2026-12-07.md` and `docs/plans/prompts/README.md`. Give the prompt file path for each lane. If a lane has nothing to start, say so and why.
7. **Babin's to-dos.** From `docs/plans/BABIN_ACTIONS.md`, list only the items due in the next seven days, using Nepal dates.

**Your message** (the final message of the run). Keep it under 25 lines, in simple English, in this shape:

> Check-in <date> · morning or evening
> - **Changed:** one line per new commit, or "No new commits since the last check-in."
> - **Checks on main:** one line; a tick for each passing check, and a cross with the first error for each failure.
> - **Problems:** numbered, or "None found."
> - **Paste next:** Lane A → <file> · Lane B → <file, or "wait for <card>"> · Lane C → <file>
> - **Your to-dos this week:** only items due within seven days.

If nothing changed and every check passes, send three lines only: no new commits; checks green; the same next prompts.

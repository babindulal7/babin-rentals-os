# Repo map: what is at the root, and why

A newcomer's guide to the top level of this repository. Every row below was checked against the files themselves (`ls`, `git ls-files`, `git grep`, and reading the config). It says what each thing **is**, **who reads it**, and **whether it has to stay at the root**.

This page is a map, not a source of truth. For product state, status of the live database and hosting, read [`CURRENT_STATE.md`](CURRENT_STATE.md) and [`../PROGRESS.md`](../PROGRESS.md). For which document wins in a disagreement, read [`00_READ_FIRST.md`](00_READ_FIRST.md).

Rule of thumb: a file stays at the root when a tool finds it there **by convention** (Vite, npm, ESLint, Playwright, Docker, Vercel, git) or when a script, CI job or other document names it by that exact path. Moving one of those breaks a tool or a link.

## Read these first (people and agents)

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `CLAUDE.md` | Project instructions for Claude Code sessions: hard rules, the authority clause, session-end blocks. | Claude Code, at the start of every session; `scripts/check-rule-consistency.mjs` also reads it. | Yes. Claude Code loads it from the project root. |
| `AGENTS.md` | Short instructions for coding agents: authority order, lanes, commands. | Agents (Codex, Gemini and others) and humans. `scripts/check-rule-consistency.mjs` reads it. | Yes, by convention; `docs/AGENT_WORKFLOW.md` and other documents name it by root path. |
| `README.md` | Setup, deployment, laws and conventions. | Everyone. | Yes. It is the repo's front page, and `.dockerignore` explicitly keeps it. |
| `PLAN.md` | The go-live roadmap: finish line, tracks, decisions index. | Everyone; `CLAUDE.md` and `AGENTS.md` link to it by root path. | Yes (linked by path). No tool parses it. |
| `PROGRESS.md` | The running log of what changed and how it was verified, newest first. Very large (over 3 MB). | Every session at start and end. | Yes. `scripts/lint-progress.mjs` and `scripts/completion.mjs` read it from the root and `.github/workflows/ci.yml` runs the lint. |
| `RULINGS-*.md` (27 files) | Babin's dated product rulings. See [`RULINGS_INDEX.md`](RULINGS_INDEX.md). | Everyone, newest first. | Yes, in practice. No script reads them, but `CLAUDE.md`, `AGENTS.md`, `README.md` and many other documents and code comments cite them by root filename. Rulings are never moved or edited by this map. |

## App source and build config (tracked)

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `package.json`, `package-lock.json` | npm scripts, dependencies, lockfile. `"main"` points at `electron/main.cjs`. | npm, CI, Dockerfile (`COPY package.json package-lock.json`), Vercel (`npm ci`). | Yes. |
| `vite.config.ts` | Vite build and dev config. The default build takes `index.html`, `marketing.html` and `booking.html` as inputs and writes `dist/`; `--mode staff` builds only `index.html` into `dist-staff/`, and `--mode client` builds only `marketing.html` and `booking.html` into `dist-client/`. | Vite. | Yes. |
| `index.html` | Entry page of the staff app. | Vite (listed as an input in `vite.config.ts`). | Yes. |
| `marketing.html` | Entry page of the public marketing site (loads `src/marketing/main.tsx`). | Vite (`vite.config.ts` input). | Yes. The config resolves it from the root. |
| `booking.html` | Entry page of the online booking site (loads `src/booking/main.tsx`). | Vite (`vite.config.ts` input). | Yes. Same reason. |
| `tsconfig.json` | TypeScript config for `src/` (includes `src`, excludes `src/archive`; defines the `@/` alias). | `tsc` (`npm run typecheck`, `npm run build`), editors. | Yes. |
| `tsconfig.node.json` | TypeScript config whose only `include` is `vite.config.ts`. | Nothing names it: `git grep` finds no reference in `package.json`, `scripts/`, `.github/`, `Dockerfile`, `vite.config.ts` or `tsconfig.json`. | Not proven safe to move. Leave it. |
| `vitest.config.ts` | Unit-test config, deliberately separate from `vite.config.ts`. | Vitest (`npm run test` goes through `scripts/run-tests.mjs`). | Yes. Vitest finds it at the root. |
| `playwright.config.ts` | End-to-end config against the staging backend; refuses to start without the staging URL. Test dir is `tests/e2e`. | Playwright, CI (`e2e.yml`). | Yes. |
| `playwright.disposable.config.ts` | End-to-end config for the disposable local Supabase stack used in CI. | `scripts/run-disposable-playwright.mjs`. | Yes (a script names it). |
| `eslint.config.js` | ESLint flat config. Scope is `src/` only. | ESLint (`npm run lint`). | Yes. ESLint finds it at the root. |
| `capacitor.config.ts` | Capacitor (mobile wrapper) settings: app id, `webDir: 'dist'`, security flags. | Capacitor, which reads it from the project root by convention. Nothing in `package.json` or `scripts/` names it. | Yes, by convention. |

## Deployment

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `Dockerfile` | Two-stage image: Node builds the bundle, nginx serves it. | `docker build`. | Yes. |
| `.dockerignore` | Keeps secrets, `node_modules`, `.git`, agent state and most `*.md` out of the Docker build. | `docker build`. | Yes, beside the Dockerfile. |
| `nginx.conf` | nginx rules for the Docker image (SPA rewrite, caching, headers). Its own comments say `vercel.json` carries the equivalent rules and the two must agree. | `Dockerfile` (`COPY nginx.conf`) and `scripts/antigravity-gate-runner.mjs`. | Yes (named by path). |
| `vercel.json` | Vercel build settings, rewrites and security headers. | Vercel. | Yes. |

## Environment files

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `.env.example` | Template: copy to `.env.local` and fill in. Contains no secrets. | People; `.gitignore` explicitly un-ignores it. | Yes. |
| `.env.mock` | Settings for mock mode (`VITE_DATA_SOURCE=mock`, seeded corpus). Tracked, no secrets. | Vite when run with `--mode mock` (`npm run dev:mock`); `scripts/wipe-user-data.mjs` edits it. | Yes. Vite resolves `.env.<mode>` from the root. |
| `.env.mock.example` | Commented explanation of mock mode. | People. Nothing names it in code. | Not proven needed at root. It sits beside `.env.mock`; leave it. |

## Git and tooling dotfiles

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `.gitignore` | What git does not track. Also the best list of local-only folders (see below). | git. | Yes. |
| `.gitattributes` | Line endings: LF for text files (the file explains why), CRLF for `.ps1`/`.bat`. | git. | Yes. |
| `.github/` | GitHub Actions workflows (`.github/workflows/`, 8 `.yml` workflows, including `ci.yml`). | GitHub, the self-hosted runners, `tools/workstation-sync/sync.mjs` (names `ci.yml`). | Yes. GitHub only reads this path. |
| `.agents/` | Agent skill definitions (`.agents/skills/<name>/SKILL.md`, 8 skill folders: banner-design, brand, design, design-system, rentals-intelligence, slides, ui-styling, ui-ux-pro-max). | AI coding agents. `.dockerignore` excludes it from builds. | Treat as yes. It is a tool-discovered folder. |
| `.git` | Git's own data. In a linked worktree (like this one) it is a one-line file pointing at the main repo; in the main checkout it is a folder. | git. | Yes. |

## Code and content folders (tracked)

| Entry | What it is | Who reads it | Must stay at root? |
|---|---|---|---|
| `src/` | The web app: `actions/`, `modules/`, `pages/`, `components/`, `hooks/`, `events/`, `lib/`, `data/`, `booking/`, `marketing/`, `i18n/`, `styles/`, `types/`, `__tests__/`, and `archive/` (screens ruled out of the app; excluded from `tsc`). | Vite, tsc, ESLint, Vitest. | Yes. |
| `public/` | Static files copied as-is into the build (icons, `_headers`, `_redirects`, `robots.txt`, `push-worker.js`, preview pages). | Vite (default public directory; `vite.config.ts` does not override it). | Yes. |
| `supabase/` | Database: `migrations/`, `functions/` (Edge Functions), `config.toml`, `pglite-prelude.sql`, `preflight_0062.sql`, `rollbacks/`. Never apply a migration to the live project without Babin's approval (N-5). | Supabase CLI, `scripts/` database tools, CI. | Yes. |
| `scripts/` | Node scripts behind the npm commands (gates, database checks, tests, local DB, completion report, linters). | `package.json`, CI. | Yes. |
| `tests/` | Playwright end-to-end tests in `tests/e2e/`. Unit tests live beside the code in `src/`. | Playwright (`testDir: './tests/e2e'`). | Yes. |
| `docs/` | Nearly all documentation (a few READMEs sit beside their code, for example `tools/workstation-sync/README.md`). Start at [`00_READ_FIRST.md`](00_READ_FIRST.md). | People and agents. | Yes. Many documents link into it. |
| `packages/design-tokens/` | Design-token package, aliased as `@babin-rentals/design-tokens` in `tsconfig.json` and `vite.config.ts`. | Vite, tsc. | Yes (alias paths name it). |
| `electron/` | Electron desktop shell (`main.cjs`, `preload.cjs`, `secure-storage-path.cjs`). | `package.json` (`"main"` and the `electron*` scripts). | Yes (named by path). |
| `src-tauri/` | Tauri desktop shell config (`tauri.conf.json`, `Cargo.toml`, `src/main.rs`). Its config runs `npm run dev` and `npm run build` and serves `../dist`. | The Tauri CLI. No npm script mentions it. | Yes, by convention (`../dist` is relative to it). |
| `android/` | Android project (`android/app/`), the Capacitor wrapper. | Android tooling and Capacitor. | Yes, by convention. |
| `tools/workstation-sync/` | Safe 15-minute `main` sync helper for the Windows workstations (its README says what its status is). | Run by hand or by a scheduled task. | Not needed at root for any tool, but nothing is gained by moving it. |

## Local-only and ignored (not in a fresh clone)

These are listed in `.gitignore`. They appear on a machine once someone runs something. Do not commit them.

| Entry | What it is | Notes |
|---|---|---|
| `node_modules/` | Installed npm dependencies. | In this worktree it is a link to the main checkout's copy, not its own install. |
| `dist/` | Build output. | `dist-staff/` and `dist-client/` are other build outputs from `vite.config.ts`; they are not named in `.gitignore`. |
| `.env`, `.env.local`, `.env.*.local`, `.env.staging.local` | Real settings and credentials. | Ignored by the `.env.*` pattern. `playwright.config.ts` reads `.env.staging.local`. Never commit or print these (N-8). |
| `.claude/` | Claude Code local config and worktrees. | |
| `.localdb/` | The Docker-free local database and file store (`npm run db:local`, `npm run storage:local`). | Rebuildable from `supabase/migrations`. |
| `backups/` | Database backup output. | Contains client personal data. |
| `coverage/`, `playwright-report/`, `test-results/` | Test run output. | |
| `.lifecycle-result.json`, `.pglite-result.json`, `.test-result.json`, `.coverage-result.json` | One-run measurement files that `npm run completion` and CI read. | |
| `.worktrees/`, `artifacts/`, `.codex-temp/`, `.impeccable/`, `/graft/`, `receipts/`, `review-receipts/`, `md2/` | Agent and session scratch, worktrees, caches. | Regenerable, not history. |

## When you add something at the root

Ask first: does a tool need it there? If not, put it in `docs/`, `scripts/` or `tools/`. Add a row here in the same change.

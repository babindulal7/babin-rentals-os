# Master Browser Audit — Babin Rentals OS (internal trial RC)

Date: 22 Dec 2026 (session clock may show 21 Dec UTC). Status: **IN PROGRESS — browser phases BLOCKED on Cloudflare Access sign-in.**

## 1. Verdict in one paragraph

No browser acceptance has been performed. Four things are verified by non-browser evidence: (1) the intended candidate, (2) the staging database identity and migration state, (3) that the cloud smoke workflow is read-only and isolated to staging, (4) the state of the migrations behind OS-BUG-01–03. The deployed frontend SHA is **not** verified. Every module, role and journey remains **NOT TESTED** in the browser (see `coverage.csv`). Nothing here is a PASS for browser acceptance.

## 2. Baseline (Phase 1)

| Item | Value | Evidence | Status |
|---|---|---|---|
| Intended candidate | `integrate/release-rc-20261221` @ `4140cdd541bba3cd9002565a0faf6871df3887a1` | `docs/release/RC-21-RECONCILIATION.md` (canonical branch line) | VERIFIED (docs) |
| `main` | `343798ce5` | `git ls-remote origin refs/heads/main` | VERIFIED |
| `trial-review` | `1640ec70e` | `git ls-remote` | VERIFIED — **older than the RC**: it is an ancestor of `main` and of `release/v1-internal-trial`, and the RC contains all of `main` plus 75 more commits. |
| `release/v1-internal-trial` | `171eafb6d` | `git ls-remote` | VERIFIED. Not an ancestor of the RC. Not the candidate. |
| Deployed frontend SHA | **UNVERIFIED** | Cloudflare Pages metadata is not reachable from available tools (see §6, B-1) | BLOCKED |
| Staging DB | `babin-staging`, project `klhmsrunqrdxjudyhnkm`, ap-southeast-1, Postgres 17.11 | Supabase `list_projects`; `tests/e2e/staging-guard.test.mjs` pins this ref | VERIFIED |
| Non-staging project | `babindulal7's Project`, project `sxguwvgoserhdolewibb` | Supabase `list_projects`; the staging guard explicitly **rejects** this ref | Not touched |
| Staging migration state | See §4 | `list_migrations`, read-only `information_schema` | VERIFIED (DB read) |

**Correction to the repo record.** `docs/verification/P0_TRIAL_REPAIR_2026-12-20.md` says migration 0297 and 0303 are not applied on staging. That was true on 20 Dec at about 17:19 UTC. Staging now lists `0297_settings_revisions_and_reasons` and `0303_damage_finding_decline` (applied 20 Dec 18:43–18:44 UTC), and the columns exist: `damage_findings.decline_reason/declined_at/declined_by`, `settings.revision/last_reason`, `settings_history.reason/revision`.

## 3. Cloud smoke (approved, read-only)

- Workflow: `.github/workflows/playwright-cloud-smoke.yml`, `workflow_dispatch` only.
- Steps inspected before dispatch: `npm ci --ignore-scripts`; `node --test tests/e2e/staging-guard.test.mjs`; `playwright install`; `npx playwright test tests/e2e/smoke.spec.ts`; artifact upload.
- `smoke.spec.ts` performs three checks: login form renders; anonymous `/rentals` redirects to `/login`; a bogus email (`nobody@example.invalid`) with a wrong password shows `#login-error`. It writes nothing and uses no staff credentials.
- Dispatched on `integrate/release-rc-20261221`. Run `50898165811`. **Result pending at the time of writing** (see §7 for the recorded outcome once it completes).
- Expected outcome: the staging host is behind Cloudflare Access, so the login/redirect assertions are likely to fail for an access reason, not an app reason. That would be recorded as a BLOCKED smoke, not a PASS.

## 4. Staging migration state vs the candidate (read-only)

- Staging ledger has `0001`–`0295` and most timestamped files, plus `0296`, `0297`, `0303`, `0305` and `0322`.
- Candidate has `0319_client_message_events_hardening.sql` and `0322_law6_clients_credit_guard.sql`. Staging has `0322` but **not** `0319`.
- Staging has no `0304`, `0306`–`0318`, `0319`, `0320`, `0321`. Those are in the candidate's history and must be reconciled before a staging acceptance run can be trusted.
- Ledger hygiene issues on staging: `0188` appears under two names (`0188_smart_reservation_holds`, `0188_staff_renting_gear`); `0270`, `0273`, `0274`, `0275`, `0276`, `0269` appear twice under different timestamps; several rows `20261123000260`–`…269` have no name. Not reconciled. This is a process defect, not yet a product defect.

## 5. Migrations 0297 and 0303 — review (read-only)

**0297 `settings_revisions_and_reasons`** — adds `settings.revision`, `last_reason`, `settings_history.reason/revision`; rewrites `settings_write_history()`; drops and recreates `set_setting` with `p_expected_revision` and `p_reason`. Gates: Owner/Admin only, stale-revision refusal, 500-char reason cap, idempotency by client UUID. Dependencies: 0158 trigger, 0293 `set_setting`. Rollback as stated in the file: drop the new function and re-run 0293's definition with its grants; the added columns stay. **Risk:** dropping a function that any caller uses with the old five-argument signature will break callers that have not moved; the file says the old one is dropped first to avoid ambiguity, so verify no client still calls the five-argument form before any future rollback.

**0303 `damage_finding_decline`** — adds `decline_reason`, `declined_at`, `declined_by`; a check constraint `damage_findings_decline_is_whole`; a trigger `enforce_damage_decline` that stamps the actor, requires a 10+ character reason, blocks decline of Approved or voided findings, blocks decline+cost-change in one write, and ranks by `auth_can_approve_damage`. Column-level grant exposes only `declined_at`/`declined_by` to `authenticated`; `decline_reason` is masked for money-blind roles in `damage_findings_v` (Law 6). Rollback: drop the two triggers and the function, restore the 0184 view; columns stay (Law 3). **Risk:** the view rebuild must match the 0184 shape exactly for money-blind roles; this has not been exercised in a browser.

Neither migration needs a DB change now. Both are already on staging. The open item is whether staging's copy matches the candidate file byte-for-byte; that needs a `supabase` diff, not done here.

## 6. Blockers

| ID | Blocker | Who clears it |
|---|---|---|
| B-1 | Deployed frontend SHA not verifiable: Cloudflare Pages deployment metadata is not reachable with the tools here (the Cloudflare Developer Platform MCP is deprecated and covers Workers only; the `plugin:cloudflare` server needs authorization). | Owner: authorize the Cloudflare plugin (`/mcp`), or read the Pages deployment list in the dashboard and give the commit SHA. |
| B-2 | Browser acceptance blocked by Cloudflare Access on `trial-review.babin-rentals-app.pages.dev`. | Owner signs in in the built-in browser pane. |
| B-3 | Nine-role browser sessions need synthetic accounts. Secrets exist only as names (`E2E_OWNER_*`, `E2E_MANAGER_*`, `E2E_STAFF_*`). Owner/Manager/Staff have secrets; the other six roles (Admin, Warehouse, Coordinator, Accounts, Technician, Driver, Client — nine enum values total) have **no** secrets defined. | Owner: confirm which synthetic accounts exist on staging and approve creating the others (creation is an account action, Owner-approved). |
| B-4 | The "ten critical end-to-end journeys" are not defined in the repo (searched `docs/`). | Owner: name them, or accept a proposed list for approval. |
| B-5 | The original spec `BABIN_OS_MASTER_BROWSER_AUDIT.md` is not in the repo. Used `docs/BROWSER_AUDIT_EXECUTION.md` as the spec. | Owner: confirm, or re-upload. |
| B-6 | RC-21 `BL-02` (OS-035 fallback unenforced; RC-17 uncommitted edits) and `BL-03` (local `npm ci` EPERM) are open. | Engineering; not in browser scope. |

## 7. Smoke result

**BLOCKED — no test executed.** Run `50898165811` (runner BABIN-WIN-01, branch `integrate/release-rc-20261221`) was cancelled at 21:29 UTC, 28 minutes after dispatch:

- Job started 21:01:47; checkout and setup-node took about 7 minutes.
- `npm ci --ignore-scripts` ran 21:09:23 → 21:27:07 and was cancelled.
- The job has `timeout-minutes: 25`, which ends at 21:26:47. The cancellation matches that timeout.
- Steps after `npm ci` (staging guard, Playwright install, smoke spec) were skipped. Nothing reached staging. No writes.

Cause: dependency install is too slow on this runner, or it stalled. Not an app defect. Re-running needs a decision on the runner's network or cache, or a longer timeout. A re-run is not done without your approval.

## 8. Roadmap mapping

- T1-11 (role smoke per role): **not started** in the browser; B-2/B-3 block it.
- T2-01 (staging acceptance): **not started.** The card text is not in `docs/plans/CARD_VERIFICATION_2026-12-12.md` (only the README example), so the card cannot be cited precisely.
- T9-09 (usability): `docs/plans/BABIN_ACTIONS.md` schedules usability round 2 for 20 Jan. No overlap with this run.
- T1-14 (performance): `CARD_VERIFICATION_2026-12-12.md` says first-load timing on a phone and iPad over 4G is still to do. Not started here.
- T9-01 (catalogue and clients): `acceptance_pending`; needs staging evidence. This audit's Clients module would provide it only after B-2 is cleared. **Coordination:** I have not contacted the T9-01 agent; the overlap is noted here so it can be coordinated.

## 9. Restrictions observed

- No deployment, no merge to `main`, no migration applied, no write to any Supabase project, no PR opened, no spend beyond the one approved smoke dispatch.
- No secret values were read or printed; only secret names.
- No code was edited.


## 10. Update — Cloudflare connector and browser access (22 Dec)

**Deployed SHA, verified via Cloudflare Pages metadata (connector `d198bd96`, account user `babindulal7@gmail.com`):**
- `trial-review` — its only deployment is `8a3f9e4b`, built from **`1640ec70e`** on 19 Dec (branch `trial-review`). The hostname alias therefore serves `1640ec70e`. BA-001 is closed for the SHA question.
- RC candidate — preview `80adc294` on `integrate/release-rc-20261221` built from **`4140cdd541`** (21 Dec 19:49 UTC). This is the candidate that needs browser testing; it is not yet the trial host.
- Latest `babin-rentals-app` deployment is `1d2370c3` from `proposal/release-rc-20261221` at `df0d3a7d` — a different branch, not the candidate.
- Production (`main`, `343798ce5`, deployment `6869c6c2`) — not touched.
- Every hostname in the `babin-rentals-app` project (trial-review, the RC preview, the root) returns 302 to Cloudflare Access for an unauthenticated request. The browser pane is now past Access.

**Browser, read-only so far:**
- `/login`: renders email, password and submit fields. Page title "Babin Rentals OS". Smoke check 1 — **PASS (browser)**.
- Anonymous `/rentals`: the page renders the staff navigation shell (Today, Operations, Rentals, Calendar, Crew Assist, Inventory, Clients, Finance, Tools, Settings) and a status bar reading **"2 saved offline changes could not sync"** with a "Retry sync" button. Smoke check 2 expects a redirect to `/login`. This does **not** match, so check 2 is **FAIL (browser, pending confirmation)** — the shell may come from a cached service-worker or an earlier session in this browser profile, which has not been established.
- Console: `Failed to register a ServiceWorker ... sw.js: An unknown error occurred when fetching the script.` The app runs without its offline layer.
- **Not clicked:** "Retry sync". Those two queued offline writes must not be replayed against staging until someone has identified their origin, their target and their safety (BA-009).
- Smoke check 3 (bad credentials) not run yet.

**Not done:** no login with any staff account. Passwords are the owner's synthetic secrets; I have not read or entered them. Role-by-role testing waits for the owner to sign in as each synthetic role, or to approve me using them.

## 11. Owner browser pass (read-only), 22 Dec

- **Identity:** the pane is signed in as the staging **Owner** account (`EMP-STG-OWNER-PERSONAL`, project `klhmsrunqrdxjudyhnkm`, aal1). It covers Owner only. The other eight roles are still untested.
- **Target:** `trial-review` = `1640ec70e` (Cloudflare-verified). This is **not** the RC `4140cdd54`. Results below describe the trial host, not the candidate.
- **Read-only, observed:** Today (loads after ~8 s), Rentals (15 bookings), Operations (queues), Calendar (grid), Crew Assist (empty roster), Inventory (17 models), Clients (4 with outstanding), Finance (dashboard), Tools (index), Settings (loads; two RPCs return 400).
- **Not done:** no create, edit, payment, sync or delete. Retry sync was not clicked. Forms, dialogs, responsive layouts, accessibility and the other 8 roles remain NOT TESTED.
- **New findings:** BA-011 (offline scan inserts fail: `created_by` NOT NULL), BA-012 (Clients vs Finance outstanding disagree — definition to confirm), BA-013 (Settings 400 on two editor RPCs), BA-014 (leftover "delete me" audit fixture on staging).
- **Session:** the staging token expires 21 Dec 23:01 UTC. Re-sign-in will be needed.

## 12. Decisions recorded (22 Dec)

- **Test target:** RC (`4140cdd54`) chosen. Blocked: RC preview `80adc294` and its branch alias return 404 "Deployment Not Found". Older previews (e.g. `6f95e253`) also 404. Only `trial-review` (`1640ec70e`) and production serve. Testing the RC needs a new preview deployment, which is a deployment action and needs owner approval.
- **Other deployment seen:** a new preview `7eb2ce4c` from `rc19/security-remediation-20261222` (`fda9bd54`) appeared at 22:10 UTC. Not created by this audit; noted for coordination.
- **Queued offline writes:** left untouched, per decision. No sync, clear or export.
- **Outstanding balances (BA-012):** recommendation is to show both figures, each labelled (Clients: owed on bookings; Finance: invoiced and unpaid). This is a money-definition decision for Babin and is not yet ruled.

## 13. Incident: unintended production deployment (22 Dec, reverted)

- **What happened:** I called the Cloudflare Pages API to create a preview of `integrate/release-rc-20261221` with body `{ "branch": "integrate/release-rc-20261221" }`. The API created deployment `b153f4fa` for **branch `main`, environment `production`**, commit `343798ce5`. The body did not select the RC branch as intended.
- **Impact:** none observed. The deployment was `active` at `clone_repo` and never served. Production stayed on `6869c6c2` (`main` @ `343798ce5`), verified after cleanup.
- **Reversal:** deleted `b153f4fa` via `DELETE /pages/projects/babin-rentals-app/deployments/b153f4fa…` (success). Confirmed it no longer appears in the deployment list.
- **Not mine:** preview `6395bb70` (`integrate/release-rc-20261221` @ `c350719`, 22:25 UTC) and preview `7eb2ce4c` (`rc19/security-remediation-20261222`, 22:10 UTC) were created by another session. Both return 404 at the time of checking. The RC branch head moved from `4140cdd54` to `c350719` (docs commit).
- **Lesson:** do not create deployments through the API without an explicit branch/environment check. The RC preview was approved; the production deployment was not.
- **Status:** the RC is still untested in the browser. The trial host remains `1640ec70e`.

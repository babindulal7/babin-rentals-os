# RC-21 Browser acceptance matrix (FIX-08)

22 Dec 2026. **Status: BLOCKED. No browser test was run on any build in this round.**

| Target | What happened | Blocker |
|---|---|---|
| Deployed build, `https://trial-review.babin-rentals-app.pages.dev` | Opened once. It goes to the Cloudflare Access sign-in page "Log in to Babin Rentals OS — Staff preview deployments", which offers only a Cloudflare account sign-in. Not bypassed. | Needs a staging-only Access login for the test browser, then staging app accounts for the nine roles |
| Consolidated candidate, local mock mode (`npm run dev:mock`) | Not run | This environment cannot download a Playwright browser (download refused), and the remote browser cannot open localhost |
| Repo Playwright suite (`tests/e2e`, 13 specs) | Not run | Needs `BABIN_STAGING_SUPABASE_URL`, `BABIN_STAGING_ANON_KEY` and Owner/Manager/staff test accounts (see `playwright.config.ts`) |

## What is needed (staging only, needs Babin's approval)

1. A Cloudflare Access rule that lets one test identity into the staff preview, or a service token for it.
2. Nine staging app accounts, one per role: Owner, Admin, Manager, Coordinator, Warehouse, Technician, Accounts, Driver, Client. Create them only after approval; never on live.
3. The staging deployment rebuilt from the candidate SHA, so the browser tests run on the candidate and not on an older build.
4. Then run on Babin's Mac or Windows runner: `npm run test:e2e` at desktop, tablet (768 px) and mobile (390 px) widths, capturing screenshots, console errors and failed requests per route.

Earlier browser evidence for older builds is in `docs/release/RC-12-BROWSER-ACCEPTANCE.md`, `RC-13-BROWSER-ACCEPTANCE.md` and `RC-14-BROWSER-READINESS.md`; it does not count for this candidate.

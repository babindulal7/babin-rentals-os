# DRAFT card — Task 01: Windows disposable isolation and Docker ownership

**Not placed in any plan track.** No card for Task 01 exists in `docs/plans/`, and `PLAN.md` does not name it. Placing it there is an owner decision: which track, which lane, and whether it is go-live. The fields below are a proposal only.

```
### T01 · Windows disposable isolation and Docker ownership   status: todo · size: L · lane: Windows Antigravity · [proposed: not placed]
What     — Build a Windows browser-acceptance harness that runs the disposable Supabase stack and Playwright tests inside a dedicated, exclusive, network-isolated Docker engine, with every resource owned by the run and cleaned up safely.
Why      — The candidate harness (PR #573, `f593178e`) is hosted-Linux only. Windows work needs a reviewed local mode that keeps the original test semantics. Preparation helpers are in docs/verification/TASK01_WINDOWS_PREP_2026-12-09/.
Where    — Playwright disposable harness (scripts/run-disposable-playwright.mjs, playwright.disposable.config.ts, tests/e2e/helpers.ts, tests/e2e/fixture.ts); the helpers in docs/verification/TASK01_WINDOWS_PREP_2026-12-09/.
Database — none (synthetic local stack only; no staging or live migration).
Done when —
  1. A dedicated Windows Docker engine is shown to be exclusive: inventory captured before any write, no pre-existing containers or volumes, built-in networks only.
  2. Outbound isolation is observed, not asserted: routes and DNS blocked, with controlled sinks; no real Supabase, Resend or Fonepay probe.
  3. The Supabase CLI applies the ownership label `org.babin.disposable-run` at creation, verified on every resource, or a reviewed alternative is approved.
  4. The observation adapter records real Docker and network state; the helpers accept evidence only from it.
  5. Cleanup re-inspects each resource before deletion and stops on any drift; `verifyClean` returns BASELINE_RESTORED.
  6. The Windows local mode keeps the original test list, 280 migrations including 0062, exact ACL allowlist, and role, payment and cancellation assertions. No hosted-Linux markers are spoofed.
  7. Both helper test suites still pass (51 and 31) on the exact head.
  8. Independent reviewer sign-off recorded in PROGRESS.md. Nothing merged, deployed, or changed in staging or live.
Needs    — Owner: a dedicated Windows Docker engine; placement of this card in a track. PR #573 stays open (owner decision, 9 Dec). Its head `f593178e` is fetched locally: a Mac CI consolidated release candidate (137 files), not a Windows harness. Check the packages against it before reuse.
```

Open questions for the owner: which track and whether it is go-live. (PR #573: answered, stays open.)

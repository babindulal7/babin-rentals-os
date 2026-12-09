# Task 01 — Windows preparation helpers (not done)

Status: **preparation only.** Task 01 is not done. These are pure decision helpers. Neither runs Docker, changes the network or starts a stack.

Source: two uploaded packages, for candidate PR #573 (`f593178ec140eeaa6cca128d9a4c019bf1a92f66`). That commit is not present in this clone, so the packages were not checked against the code they were written for.

## Contents

- `network-isolation/` — `network-guard.mjs` (URL policy, isolation-evidence check, browser environment builder) and its tests.
- `docker-ownership/` — `ownership-guard.mjs` (baseline and current inventory checks, owned-stack capture, cleanup plan that is plan-only, clean verification) and its tests.

## Changes made when copied into the repo

- `childEnv` now sets `VITE_DATA_SOURCE` to `local-supabase` instead of `live`. The app treats any value other than `mock` as the non-mock path, so behaviour is unchanged, but the label no longer reads as the production project. The test asserts the new value.

## Verification

- `node --test network-guard.test.mjs` in `network-isolation/`: 51 of 51 pass (Node 24.19.0, Windows).
- `node --test ownership-guard.test.mjs` in `docker-ownership/`: 31 of 31 pass (Node 24.19.0, Windows).
- Not run: any Docker command, any Supabase CLI stack, any browser, any real network probe.
- Vitest only includes `src/**`, so these tests do not join the repo suite. Run them with `node --test`.

## Still required before Task 01 can be marked done (from the packages' own READMEs)

1. A dedicated, exclusive Windows Docker engine with no existing containers or volumes, and an observed (not asserted) isolation boundary.
2. Proof that the Supabase CLI can apply the ownership label `org.babin.disposable-run` at creation time. If it cannot, a reviewed alternative is needed.
3. A read-only observation adapter that records real Docker and network state; the helpers accept booleans but do not prove them.
4. A per-step cleanup executor that re-inspects each resource before deleting it. `cleanupPlan` produces a plan only.
5. A Windows-specific local execution mode in the Playwright harness. The current harness requires hosted Linux CI markers, and the helpers must not spoof them.
6. Independent reviewer sign-off. No merge, deployment, staging or live change, or new spending is covered by these files.

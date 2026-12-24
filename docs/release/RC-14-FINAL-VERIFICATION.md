# RC-14 Final Verification

- **Mac Standard CI (`50787494281` on `8ab4cab7b`):** **PASS**
- **Windows PG17 concurrency (`50787507771` on `8ab4cab7b`):** **PASS**
- **Windows PR smoke (`50792433315` on `910d5c150`):** **PASS**
- **Local `npm run gates` (`0ef98ad83`):** **18/18 PASS** (`9,220/9,220` unit, `328/328` PGlite, `130/130` lifecycle)
- **Targeted `560f757c` verification:** `approvals.schema-compat.test.ts` (2/2), `roleTasks.sections.test.ts` (10/10), `batch2StagingBundle.test.ts` (9/9), `test-phase3-security.mjs` (12/12) — **PASS**
- **Local `npm run gates` (`21f01a772`):** `Typecheck`, `Lint source`, `test:local-api-guards` **PASS**; `test:coverage` **FAIL** (Vitest worker `onTaskUpdate` RPC timeout).

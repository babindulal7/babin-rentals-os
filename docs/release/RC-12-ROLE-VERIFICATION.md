# RC-12 Role Verification

- **Local RBAC & PGlite RLS:** `rbac.test.ts`, `roleSecurityMatrix.test.ts`, `rolePermissionsNegative.test.ts` (281/281), `check:security` (18 Phase 0 SQL regressions + `test-phase3-security.mjs` 12/12), and `check:lifecycle` (130/130) all **PASS**.
- **Hosted 9-role staging session verification:** **BLOCKED** (no staging credentials).

# RC-20 Security Tests

- **`npm run check:pglite` (`a379822b`):** **328/328** migrations applied, 0 failed; 53 views, 23 anon functions, 127 triggers, 286 definer functions, 3 staff-only tables, 7 public-catalogue privacy cases — **0 violations**.
- **`npm run check:lifecycle` (`a379822b` + `package-lock.json`):** **PASS** (exit 0, includes `L148` 0319 client view reads, base-table denial, and Warehouse denial).
- **`npm run gates` (`e12ed86a`):** **18/18 PASS** (9,220+ unit tests, `test-booking-financial-integrity` 13/13, `check:security` 18 Phase 0 SQL regressions + `test-phase3-security.mjs` 12/12).

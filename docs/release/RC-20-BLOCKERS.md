# RC-20 Blockers

1. **T1-01 (P0):** Missing owner-held full SQL dump, off-device SHA-256 checksum, and isolated restore rehearsal.
2. **T0-09 (P0):** GitHub branch protection/rulesets unverified; R-1218.2 manual-dispatch CI policy vs automatic PR CI acceptance wording.
3. **Remote CI (P0/P1):** Exact-SHA macOS ARM64 (`ci.yml`) and Windows x64 PG17 (`windows-pg17-concurrency.yml`) runs require owner push/dispatch authorization.
4. **Staging / Browser (P1):** Authenticated 9-role staging browser acceptance, Cloudflare staging isolation (T1-07), and Sentry DSN/event (T1-08) require staging credentials.
5. **Booqable / Parallel Trial (P1):** T9-01 reconciliation and T9-03 14-day dual-entry trial (1–29 Jan 2027) remain future-dated.

# RC-20 Verification

- **Candidate SHA (pre-docs):** `6721093165e7a7c808a5aff958fca326696b3c22`
- **Status:** `npm ci` in progress in `rc20/consolidation-20261222` before running `npm run gates`, `check:pglite`, `rc19-security-negatives.mjs`, and `verify-migration-reverts.mjs`.
- **Prior verified baseline (`748b32f4c`):** `verify-migration-reverts` 4/4, `check:pglite` 327/327, `check:security` PASS, `check:lifecycle` 130/130, `test:local-api-guards` 19/19+3/3, `db:plan:selftest` 12/12+5/5, `test:server-contracts` 68/68, `test:partial-return` 58/58.
- **Remote CI:** Not yet dispatched (requires owner/coordinator push + `gh workflow run ci.yml` / `windows-pg17-concurrency.yml`).

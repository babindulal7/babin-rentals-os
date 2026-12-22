# RC-21 Reconciliation

- **Canonical Branch:** `integrate/release-rc-20261221` @ `4140cdd541bba3cd9002565a0faf6871df3887a1`
- **Concurrent Local Edits Observed (preserved untouched):** `src/lib/approvals/decideApproval.ts`, `decideApproval.test.ts`, `damage.ts`, `lateFee.ts`, `approvals.ts`, `rbac.ts`, `docs/release/RC-17-RECONCILIATION.md`.
- **Migration `0319`:** Reconciled (`a379822b` client-only views `auth_user_role() = 'Client'`; `8ab4cab7b` inline `-- REVERT` drop views; `328/328` PGlite PASS).
- **Dependencies:** `package-lock.json` updated via `npm audit fix --omit=dev` (`0` critical, `0` high production advisories; `4` moderate build-time `glob`/`minimatch` via `vite-plugin-pwa`). `npm ci` hit Windows `EPERM` on locked `.node` binary.

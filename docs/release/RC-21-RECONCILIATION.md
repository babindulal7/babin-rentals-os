# RC-21 Reconciliation

- **Canonical Branch:** `integrate/release-rc-20261221` @ `764d26300` (includes `aa5b82934` RC-17 routing default, `c35071944` `O-78`–`O-81` answers, `6e76ff46a` RC-17/RC-21/browser-audit docs, `764d26300` `OS-035` / `R-1220.5` enforcement)
- **Migrations:** `0319` reconciled (`a379822b` client-only views; `8ab4cab7b` inline `-- REVERT`). `0330` written & verified locally (`OS-035` / `R-1220.5` Owner-only deposit release, payment reversals, online payment refunds; not applied per N-5). Next free: `0331`.
- **Dependencies:** `package-lock.json` updated via `npm audit fix --omit=dev` (`0` critical, `0` high production advisories; `4` moderate build-time `glob`/`minimatch` via `vite-plugin-pwa`). `npm ci` hit Windows `EPERM` on locked `.node` binary.

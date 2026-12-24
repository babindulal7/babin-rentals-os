# RC-17.4 — Security and Dependency Closure

Date: 2026-12-22 (NPT)
Branch: `integrate/release-rc-20261221`

## 1. Production Dependency Audit (`npm audit --omit=dev`)

- **0 critical**, **0 high**, **4 moderate** advisories.
- All 4 moderate advisories (`glob` / `minimatch` via `workbox-build` -> `vite-plugin-pwa`) are **build-time only** (PWA precache manifest generation) and are not reachable in the browser runtime bundle.
- All critical/high advisories reported in full `npm audit` are in `devDependencies` only; `npm audit fix --force` was not run to avoid breaking `vite-plugin-pwa` / dev tooling.

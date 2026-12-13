# src-tauri/

A Tauri 2 desktop shell. **Dormant scaffold: it is not wired into the build.**

## Why it is dormant

Checked against the repo:

- `package.json` has no `@tauri-apps/*` dependency and no `tauri` script. Nothing in `npm run ...`
  builds or starts this folder.
- No CI workflow in `../.github/workflows/` mentions Tauri.
- The folder has no `build.rs` and no icon set, which a Tauri build normally needs.
- `tauri.conf.json` expects the dev server on `http://localhost:5173`, but this repo's Vite dev server
  defaults to port 3000 (`../vite.config.ts`).

So treat it as a starting sketch, not a working app. The desktop shell that actually runs from this
repo is [`../electron/`](../electron/README.md).

## What is in it

| File | What it holds |
|---|---|
| `Cargo.toml` | Package `babin-rentals-os-desktop` 0.1.0; depends on `tauri` 2, `tauri-plugin-stronghold`, `serde`, `serde_json`. |
| `tauri.conf.json` | Product name, identifier `com.babinrentals.desktop`, a 1280x800 window, a content-security policy, and `frontendDist` set to `../dist`. |
| `src/main.rs` | Starts Tauri with the Stronghold plugin. |

## Where the app already expects it

`src/lib/secureStorage.ts` has a Tauri Stronghold adapter that is chosen when `window.__TAURI__` or
`window.__TAURI_INTERNALS__` exists, and `src/lib/__tests__/secureStorage.test.ts` tests it with a fake `__TAURI__`. Nothing in this repo
builds a Tauri app that would run it.

Status of the desktop shell as a product decision is not set in this file. See
[`../PLAN.md`](../PLAN.md) and [`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md). A feasibility
note is at [`../docs/platform/TAURI_STRONGHOLD_FEASIBILITY.md`](../docs/platform/TAURI_STRONGHOLD_FEASIBILITY.md).

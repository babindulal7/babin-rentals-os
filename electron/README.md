# electron/

A small Electron wrapper that opens the web app in a desktop window and gives it encrypted
storage for sign-in tokens.

## Status: runnable locally, no packaged installer

- `electron` is a dev dependency and `package.json` has `"main": "electron/main.cjs"`.
- There is **no packaging setup** (no electron-builder or forge config in `package.json`), so nothing
  here produces an installer. Use it from a checkout.
- Whether anyone uses it for real work is not recorded in code. Check
  [`../docs/CURRENT_STATE.md`](../docs/CURRENT_STATE.md) and [`../PROGRESS.md`](../PROGRESS.md) before assuming.

## Files

| File | What it does |
|---|---|
| `main.cjs` | Creates the window. Loads the Vite dev server (`ELECTRON_START_URL`, default `http://localhost:3000`), or with `--dist` / `ELECTRON_SERVE_DIST` serves the built `dist/` folder from a small local static server. Registers three IPC handlers: `safe-storage-get`, `safe-storage-set`, `safe-storage-remove` (Electron `safeStorage`, files under the app's user-data folder). |
| `preload.cjs` | Exposes `window.electronAPI` (`isElectron`, `platform`, `ping`, `secureStorage.getItem/setItem/removeItem`) to the page. |
| `secure-storage-path.cjs` | Turns a storage key into a file path and rejects keys that could escape the folder or name a Windows device. Unit-tested by `scripts/test-electron-storage-path.test.mjs`. |

The page side is `src/lib/secureStorage.ts`, which detects `window.electronAPI` and uses it; it is
imported by `src/lib/supabase.ts`.

## Run it

| Command | What it does |
|---|---|
| `npm run electron:dev` | Starts Vite, waits for port 3000, then opens Electron. |
| `npm run electron:preview` | Builds the app, then opens Electron on the built `dist/`. |
| `npm run electron` | Opens Electron only (start the web app yourself). |

`npm run test:local-api-guards` includes a syntax check of `main.cjs` and the storage-path test (along with the local-API guard checks).

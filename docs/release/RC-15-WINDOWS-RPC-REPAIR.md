# RC-15 Windows RPC Repair

- **Symptom:** `[vitest-worker]: Timeout calling "onTaskUpdate"` during `npm run test:coverage` on Windows.
- **Root Cause:** Vitest default worker pool concurrency saturated Windows CPU/IPC during `v8` coverage + `jsdom` + PGlite.
- **Fix (`e12ed86a`):** Added `...(process.platform === 'win32' ? { maxWorkers: 2 } : {}),` in `vitest.config.ts`. No tests disabled, no coverage thresholds lowered, macOS/Linux untouched.
- **Result:** `npm run gates` passed **18/18** (exit 0).

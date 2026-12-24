# RC-14 Root Cause

- **Investigated:** `task-410` (`npm run gates` on `376339512`) `test:coverage` failure.
- **Finding:** All **880/880 test files (9,222/9,222 tests)** passed with zero assertion or coverage-threshold failures. The non-zero exit was caused by a Vitest worker RPC timeout (`Error: [vitest-worker]: Timeout calling "onTaskUpdate"`) under Windows CPU/memory load during the 25-minute coverage run.
- **Re-run (`task-440` on `21f01a772`):** `Typecheck`, `Lint source`, `test:local-api-guards` passed; `test:coverage` again hit the Windows worker RPC timeout.

# Owner-approved security batch 1 — 2026-12-11

Status: approved requirements; implementation and acceptance pending. Base: 33ab2318cda8f7757a05f2bd08c72de2314dc981 (PR #592). No deployment or hosted database changes authorized.

| ID | Approved requirement | Acceptance |
|---|---|---|
| S1 | Warehouse sees operational branch data, not sensitive information | Direct API denial of sensitive columns; stock-check fallback still works |
| S2 | Sensitive business settings restricted by role | Server-side read/write tests, hydration and export tests |
| S3 | Staff directory Owner and authorized management only | Direct view/RPC tests; preserve minimum operational identity lookup |
| S4 | Technician and Driver denied Business and People | Route, search, export and API tests |
| S5 | Hide inaccessible settings tabs | Default permitted landing; direct restricted URLs fail closed; desktop and phone tests |
| S6 | Audit logs Owner, Admin, Manager only | Direct API and navigation tests |
| S7 | Numbering read/edit authorized roles only | Direct registry denial; authorized configuration; operational document issuance remains functional |

## Implementation constraints

- Do not treat UI hiding as database enforcement.
- Exact management and numbering role allowlists must be reconciled with the permissions matrix; default deny ambiguous privileges. Preserve existing audit restrictions.
- Inventory branch fallback must be decoupled before narrowing branch reads. Use minimal operational projection, not broad table grants.
- Preserve automatic numbering through narrowly scoped trusted operations; do not grant registry editing to all staff.
- Preserve existing assertions unless an explicitly approved navigation change requires updating the expected behavior; add direct URL and role tests.
- Draft SQL and disposable synthetic tests first. Independent review and exact-head CI required. No merge, deployment, live data changes or additional spending.

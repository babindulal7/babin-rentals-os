# Agent Instructions — Babin Rentals OS

Read [docs/DEVELOPMENT-WORKFLOW.md](docs/DEVELOPMENT-WORKFLOW.md) before making any changes. All agents working in this repository must follow the **Local First → Main → Verify → Fix → Verify Again** workflow.

## Local Verification

Run applicable checks locally before pushing coherent batches to `main`:

```bash
npm run typecheck
npm run lint
npm run test:local-api-guards
VITE_DATA_SOURCE=mock npm run test:coverage
npm run check:pglite
npm run db:plan:selftest
node scripts/test-booking-financial-integrity.mjs
npm run check:security
npm run check:lifecycle
npm run test:server-contracts
npm run test:partial-return
npm run build
```

## Safeguards

- Preserve security/RLS, permissions, branch privacy, financial correctness, booking lifecycle, inventory, migrations, and audit gates.
- Validate migration numbering and real PostgreSQL behavior in disposable environments (`PGlite` / local Supabase) for database changes.
- Never apply live migrations, alter production data, deploy, or cut over integrations without separate owner approval.

# Codex navigation guide

Start at `AGENTS.md` (the full rules for Codex), then `docs/00_READ_FIRST.md`, `CLAUDE.md`, `docs/PERMISSIONS.md`, newest `RULINGS-*.md`, `docs/PRODUCT_RULES.md`, `docs/CURRENT_STATE.md` and the newest `PROGRESS.md` entry. This page is a short map; where it and `AGENTS.md` differ, `AGENTS.md` wins. `PLAN.md` and `docs/plans/README.md` define task ownership and gates. Babin's latest explicit product ruling outranks older specifications; Foundation is the fallback. Permissions follow PERMISSIONS and stricter wins.

| Concern | Source |
|---|---|
| Routes and shells | `src/App.tsx`, `src/components/shell/` |
| Engines and permissions | `src/lib/`, especially `rbac.ts`, `money.ts`, `pricingPipeline.ts` |
| Writes and database enforcement | `src/actions/`, `supabase/migrations/` |
| Read queries | `src/lib/queries/` |
| Screens | `src/modules/`; never `src/archive/` as current implementation |
| Translation and acceptance | `src/i18n/`, `src/lib/i18n.ts`, `src/lib/languageReadiness.ts` |
| Task ownership and migrations | `docs/plans/T*.md`, `docs/plans/prompts/`, `docs/plans/MIGRATION_LEDGER.md` |
| Verification | `package.json`, `scripts/run-gates.mjs`, `.github/workflows/ci.yml`, `docs/verification/` |

Use `rg --files` and focused searches. Read only the newest progress entry, then search older entries by topic. Historical audits and stored receipts do not certify current source.

Use one worktree/branch per agent and task. Read the card's Where/Needs/Done when fields and nested instructions. Shared files require explicit card ownership. Awaiting merge or owner/device acceptance is not done.

For review, provide the concrete problem and resulting behavior, changed surfaces, authority, base/head or fingerprint, actual gate results, migration status, and remaining acceptance. Review the diff before pushing. Babin merges and applies live migrations. Run the complete local gate list, check changed screens at required widths/roles, log PROGRESS, run completion and lint:progress. Never fabricate approval or a successful save.

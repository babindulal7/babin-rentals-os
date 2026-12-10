# T0-04 — Seven-path reconciliation

Review-only. Prior integration commit: `ba8408be0aecd2b0e8f34597c7a7c6ed105bcf2c`. Source PR #570: `f3630a028b93250268a237bf0e0843a677d5cd10`. No new launch schedule, roadmap cards, application permissions, migrations, deployment, settings, or provider activation. All release gates remain on HOLD.

| Path | Disposition |
|---|---|
| .github/workflows/playwright-disposable.yml | Retain existing 2b6bcb2529bcc4ab1a069cc822563c2c9a488760. #570 widens push triggers and adds PR/manual dispatch on hosted Ubuntu. Do not import trigger expansion or modify runner policy; existing Mac-only CI and no paid fallback constraints stand. This is an explicit deferred workflow difference, not a combined Playwright pass. |
| PROGRESS.md | Preserve all 836 prior date-heading entries byte-for-byte, add six source-only entries identified by headings. Mark imported receipts historical, not combined verification. Do not overwrite any pre-existing historical entries (duplicate headings are not unique keys). Current completion counter requires a runner. |
| docs/plans/T7_ONLINE_BOOKING.md | Preserve stricter T7-09 acceptance_pending text (portal/server integration and configured-domain acceptance still pending); incorporate #570's previously recorded owner-ruling wording, not a new schedule commitment. |
| docs/plans/T9_CUTOVER.md | Preserve corrected T9-01 acceptance_pending text; incorporate recorded Booqable rulings. Sync conflict priority, subscription access end and domain redirect remain unresolved; no cutoff or live action authorized. |
| scripts/run-disposable-playwright.mjs | Identical 8b4072d7bd6466165b555d450c23225326bd6df1 in both trees; no edit. |
| tests/e2e/helpers.ts | Identical 1a98e30fcbad0598ee761422c7bfd70027534bf7 in both trees; no edit. |
| tests/e2e/operations-p0-acceptance.spec.ts | Keep stronger #567 real label click (no force), two-item assertion, both native financial gate denials, scoped Close, persisted state and API authorization checks. Update Warehouse business/people/system/branches expectations to match imported UI gates. Tests not executed on combined head. |

Additional source document: RULINGS-2026-12-08.md copied as exact source blob 86e995991aa04ae9f32c5e69899eb3707f3aa46a to preserve provenance for T7/T9. Related open decisions remain in [source register](https://github.com/babindulal7/babin-rentals-os/blob/f3630a028b93250268a237bf0e0843a677d5cd10/docs/OPEN_DECISIONS.md); do not infer answers. Other #570 documents and Booqable email bridge scripts remain outside this selective integration.

Source compare for all seven paths performed by exact blob identity and line diff. Full CI, independent review, Playwright and hosted nine-role tests are outstanding. No full fresh branch-ancestry classification or cleanup authorization. T0-04 stays doing, roadmap unchanged. Do not merge or deploy.

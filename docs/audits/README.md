# docs/audits/ — dated audits and sweeps

Everything here is **historical**. Under [Rule 3 of `00_READ_FIRST.md`](../00_READ_FIRST.md), a dated audit is a measurement taken on one day. Do not repeat its findings, scores or blocker counts as if they were true today. For the current state, use [`../CURRENT_STATE.md`](../CURRENT_STATE.md) and [`../../PROGRESS.md`](../../PROGRESS.md). Before you rely on any P0 or P1 item in here, check it as Rule 4 of that file says.

New dated reports go in `docs/audits/<yyyy-mm>/`, with the date in the file name and the banner from [`../AUDIT_BANNER_TEMPLATE.md`](../AUDIT_BANNER_TEMPLATE.md) at the top.

File counts below are counted with `find` in the branch where this README was written. They do not include this README (the folder holds 279 files with it) and they drift as files are added.

## Layout

| Folder | Files | What is in it |
|---|---|---|
| [`2026-08/`](2026-08/) | 13 | August 2026: bug sweeps of the engines, wiring and data-flow audits, form audit, capability mapping, a functional audit, and a UI/UX audit. |
| [`2026-09/`](2026-09/) | 12 | September 2026: full-system and lifecycle audits, a TODO sweep, missing-pages audit, local-first map, remediation audit, QA reports, and an Ollama/Gemma audit report. |
| [`2026-10/`](2026-10/) | 7 | October 2026: shell clearance audit, UI/UX audit disposition, import and release verification, revenue-credit reconciliation, a feature expansion plan, a wireframe review, and a Nemotron performance audit. |
| [`2026-10-03-audit/`](2026-10-03-audit/) | 19 | The 3 October 2026 audit pack: numbered reports `01` to `16` (executive summary through the rental-decomposition plan), `AUDIT_2026-10-03.md`, and two September sweeps that were filed alongside it (`UIUX_SWEEP_2026-09-20.md`, `UX32_RECONCILIATION_2026-09-21.md`). **Merged here from the old `docs/audit/` folder**; no tracked files are left at `docs/audit/` in this branch. |
| [`ASTRA-2026-10-19/`](ASTRA-2026-10-19/) | 5 | The ASTRA audit of 18 to 19 October 2026: full-app audit, security audit, UI/UX audit, bug register, fix roadmap. |
| [`2026-11/`](2026-11/) | 10 | November 2026: `backend-stabilization-2026-11-25.md` and `browser-uat/build-candidate-232ba00a/` (nine numbered files, `00` to `08`: environment record, route inventory, control matrix, journeys, defects, responsive and accessibility checks, security boundaries, independent verification, owner release decision). |
| `2026-12/` | not present yet | The place for December 2026 reports. The folder is created when the first one lands. |
| [`card3-cleanup/`](card3-cleanup/) | 158 | Screenshots only: `baseline/` (104) and `after-css/` (54). |
| [`l1/`](l1/) | 5 | Screenshots of the booking-detail page and the record-payment dialog. |
| [`precision-cinema-baseline/`](precision-cinema-baseline/) | 21 | "Before" screenshots plus `baseline_measurements.json`. |
| [`precision-cinema-after/`](precision-cinema-after/) | 17 | "After" screenshots plus `after_measurements.json`. |
| Loose files in this folder | 11 | Not counting this README. See the next table. |

The four screenshot folders (`card3-cleanup`, `l1`, `precision-cinema-baseline`, `precision-cinema-after`) are not month-based. They stay at the top level because the capture scripts write to those exact paths (see "Do not move" below).

### Loose files (not in a month folder)

| File | Topic |
|---|---|
| `RULE_CONFLICT_AUDIT_2026-11-04.md` | Audit of where the repository's rules disagree with each other. |
| `MAC_MINI_ANTIGRAVITY_CI_PR_2026-11-10.md` | CI and pull-request reconciliation audit on the Mac mini. |
| `PRECISION_CINEMA_COMPACT_DENSITY_AUDIT_AND_PLAN.md` | Compact-density audit and plan. |
| `fake-data-inventory.md`, `fake-data-candidates.csv`, `fake-data-cleanup-results.md` | Inventory, candidate list and results of a fake-data clean-up. |
| `frontend-engineering-audit-2026-11-15.md`, `frontend-engineering-matrix-2026-11-15.csv`, `frontend-audit-evidence-2026-11-15.md`, `frontend-audit-tasks-2026-11-15.md`, `frontend-release-gates-2026-11-15.md` | The 15 November 2026 frontend engineering audit and its matrix, evidence, tasks and release gates. |

## Do not move

These paths are written or read by code, so renaming or moving them breaks something. This list is from `git grep` in `scripts/`, not a guarantee that it is complete, so search again before you move anything.

| Path | Who uses it |
|---|---|
| `card3-cleanup/` | `scripts/capture-card3-screenshots.mjs` writes `baseline/` and `after-css/` here. |
| `l1/` | `scripts/capture-l1-screenshots.mjs` |
| `precision-cinema-baseline/` | `scripts/capture-precision-baseline.mjs` |
| `precision-cinema-after/` | `scripts/capture-precision-after.mjs` |
| `RULE_CONFLICT_AUDIT_2026-11-04.md` | `scripts/check-rule-consistency.mjs` reads it. |
| `2026-09/OLLAMA_GEMMA_AUDIT_REPORT.md` | `scripts/dev-tools/ollama/ollama-gemma-audit.mjs` writes it. |

## Related

- [`../00_READ_FIRST.md`](../00_READ_FIRST.md): the authority order and the audit rules.
- [`../reference/DOC_STATUS.md`](../reference/DOC_STATUS.md): which older documents can still be trusted.
- [`../verification/README.md`](../verification/README.md): dated evidence and receipts, kept apart from audits.

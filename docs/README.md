# docs/ — where things live

This is the map of the `docs/` folder. It tells you what each folder is for, how far to trust it, and which ones must not be moved.

**Read these first, in this order:** [`00_READ_FIRST.md`](00_READ_FIRST.md) (the rules for trusting documents), then [`../PLAN.md`](../PLAN.md) (the roadmap), then [`../PROGRESS.md`](../PROGRESS.md) (what is actually built). For what is true right now, use [`CURRENT_STATE.md`](CURRENT_STATE.md). This map does not repeat status, counts of what is built, or anything about the live database or hosting.

The "Tier" column uses the words from the directory guide in [`00_READ_FIRST.md`](00_READ_FIRST.md) section 3 (Active Truth, Reference, Reference Only, Historical Only). Where a folder is not listed there, the column says so and gives the rule that applies. I did not invent a tier for those.

File counts are files on disk, counted with `find` in the branch where this map was written, and they include the README files this change adds. They drift; treat them as a rough size, not a promise.

---

## Loose files directly in `docs/`

There are 42 `.md` files at the top of `docs/` (counted with `ls`, including this README). Most are the Active Truth documents (rules, permissions, architecture, workflows, open decisions) and the dated `RULINGS-*.md` files. Their tiers are in [`00_READ_FIRST.md`](00_READ_FIRST.md) section 3. Start there rather than scanning the folder listing.

Two helper files are worth knowing:

| File | What it is |
|---|---|
| [`AUDIT_BANNER_TEMPLATE.md`](AUDIT_BANNER_TEMPLATE.md) | The warning banner to put at the top of a historical audit or superseded plan. |
| [`DOC_MIGRATION_MAP.md`](DOC_MIGRATION_MAP.md) | Records an earlier move of audits, completed plans and derivation notes out of the repo root into `docs/`. |

---

## Folder map

| Folder | Files | What it holds | Tier | Pinned? (do not move or rename) |
|---|---|---|---|---|
| [`plans/`](plans/README.md) | 151 | Build-ready task cards per track (T0 to T10), the owner checklist, the migration ledger, and agent prompts (`plans/prompts/`, one per card). | Active Truth | **Yes.** Tests read several of the `T*.md` cards and `BABIN_ACTIONS.md`; `scripts/check-rule-consistency.mjs` reads `plans/README.md`. Claim migration numbers in `plans/MIGRATION_LEDGER.md`. |
| [`ui-ux/`](ui-ux/README.md) | 17 | UI/UX planning hub: numbered framework files 01 to 15 plus a shell-adoption note. Its own README says it is a proposed planning framework, not a ruling. | Not listed in section 3. Read its README banner first. | No code reads it. |
| [`runbooks/`](runbooks/) | 10 | Step-by-step procedures: backups and restore, email setup, hosting setup, cutover protocol, Booqable wind-down, staff provisioning. | Not listed in section 3. Procedures; check each file's date and header. | **Yes.** Tests read four of them (`BOOQABLE_ARCHIVAL_AND_CANCELLATION.md`, `BOOQABLE_RUNOFF_TRACKING.md`, `DAY_X_CUTOVER_PROTOCOL.md`, `TRANSACTIONAL_EMAIL_SETUP.md`). |
| [`live/`](live/) | 26 | Cutover and launch records: migration-ledger snapshots (`schema_migrations_*.txt`), apply plans, smoke-test protocol, launch runbook, reconciliation notes. | Not listed in section 3. Dated records: Rule 3 applies. For current status go to [`CURRENT_STATE.md`](CURRENT_STATE.md) and [`../PROGRESS.md`](../PROGRESS.md). | **Yes.** `scripts/plan-migrations.mjs` (reads the newest snapshot in this folder), `scripts/build-production-bundles.mjs` and `scripts/cutover-user-run.test.mjs` read the `schema_migrations_*.txt` snapshots; `scripts/build-staging-inventory.mjs` takes one as its `--ledger` input; two tests read `SMOKE_TEST_PROTOCOL.md` and `DAY_X_LAUNCH_EXECUTION_RUNBOOK_2026-12-31.md`. |
| [`production/`](production/) | 7 | A production deployment playbook and generated SQL bundles (`production/bundles/`). | Not listed in section 3. | **Yes.** `scripts/build-production-bundles.mjs` writes into `production/bundles/`. |
| [`security/`](security/) | 17 | Security decision records, a production advisor triage sheet, staging acceptance material (`security/acceptance/`) and SQL patches (`security/patches/`). | Not listed in section 3. Dated records: Rule 3 applies. | **Yes.** `scripts/generate-triage-csv.mjs` writes the `PROD_ADVISOR_TRIAGE_*.csv`; `scripts/verify-staging-hosted.mjs` reads `security/acceptance/staging_fixtures_manifest.json`. |
| [`compliance/`](compliance/) | 2 | Nepal IRD billing compliance brief and accountant questions. | Not listed in section 3. The brief marks itself as a draft that needs accountant input. | **Yes.** One test reads `IRD_EBILLING_COMPLIANCE_BRIEF.md`. |
| [`intelligence/`](intelligence/) | 15 | The "intelligence" track (recommendations and AI gateway): acceptance matrix, evidence notes, source inventory, and PR submissions (`rental/`, `submissions/`). | Not listed in section 3. Dated records: Rule 3 applies. | **Yes, by name.** Source code under `src/lib/rentalIntelligence/` lists `rental/EXISTING_VS_PROPOSED_MATRIX.md` and `rental/RECOMMENDATION_DATA_SOURCE_MAP.md` as source references, and a test header cites `INT_END_TO_END_ACCEPTANCE_MATRIX_2026-11-23.md`. |
| [`booqable/`](booqable/00-INDEX.md) | 39 | Booqable reference material: the reference spec, verification notes, adoption lists, and a `layer-d/` sub-folder of per-screen notes. | Not listed in section 3. Open `00-INDEX.md` first; it names `REFERENCE_SPEC_v2.5.md` as the authority inside this folder. | **Yes.** Source code and migrations cite `REFERENCE_SPEC_v2.5.md` by path in comments. |
| [`pages/`](pages/INDEX.md) | 56 | One note per screen describing what the code did on the day it was written, with `file:line` references. | Not listed in section 3. Dated snapshots: Rule 3 applies. Check the date in `INDEX.md`. | Cited by path from source comments. Keep names stable. |
| [`design/`](design/) | 8 | Design direction and aesthetic specs, and reference images (`design/smart-intel-v1/`). | Not listed in section 3. Several files call themselves proposed direction, not shipped change. | No code reads it. |
| [`diagrams/`](diagrams/) | 40 | Five diagrams (architecture, offline sync, payment and invoice lifecycle, purchase-request approval, rental booking to return), each as HTML, JSON and PNG files. | Not listed in section 3. | No code reads it. |
| [`platform/`](platform/) | 3 | Native-shell notes: Capacitor Android feasibility, Tauri feasibility, iOS build guide. | Not listed in section 3. | No code reads it. |
| [`ci/`](ci/) | 1 | Notes on the Windows self-hosted CI runners. | Not listed in section 3. | No code reads it. Note that `.github/workflows/ci.yml` ignores changes under `docs/**`. |
| [`decisions/`](decisions/) | 1 | A single decision record (T2-23, product overbooking). Open decisions live in [`OPEN_DECISIONS.md`](OPEN_DECISIONS.md), not here. | Not listed in section 3. | No code reads it. |
| [`proposals/`](proposals/) | 1 | A design proposal (sticker station and universal QR). | Not listed in section 3. It is a proposal, not a ruling. | No code reads it. |
| [`reviews/`](reviews/) | 4 | Four wave-based CSV review sheets for UI strings. | Not listed in section 3. | Cited by path in `PROGRESS.md`. Keep names stable. |
| [`release/`](release/) | 5 | Three dated release folders from October 2026 (baseline, blockers, header positions, security audit, delivery dispatch). | Not listed in section 3. Dated records: Rule 3 applies. | No code reads it. |
| [`reference/`](reference/) | 6 | Screen catalogue, functional bug index, `DOC_STATUS.md` (which old documents can still be trusted), and a few other lookups. | Reference Only | No code reads it. |
| [`derivations/`](derivations/) | 2 | Background design reasoning and the wireframe ruling log. | Historical Only | No code reads it. |
| [`archive/`](archive/) | 30 | Superseded documents, old changelogs, executed plans (`archive/completed-plans/`) and old hosting files (`archive/hosting/`). | `completed-plans/` is Historical Only in section 3. Section 3 also lists one file here, the design knowledge atlas, as Reference. Treat the rest as superseded. | Do not build from it. |
| [`audits/`](audits/README.md) | 279 | Dated audits, sweeps and their screenshots. See its README for the layout. | Historical Only | **Yes.** Several screenshot scripts write into `audits/card3-cleanup/`, `audits/l1/`, `audits/precision-cinema-after/` and `audits/precision-cinema-baseline/`; `scripts/check-rule-consistency.mjs` reads `audits/RULE_CONFLICT_AUDIT_2026-11-04.md`. |
| [`verification/`](verification/README.md) | 1340 | Dated evidence: receipts, acceptance reports, staging manifests, browser captures. See its README for the groups. | Not listed in section 3. Dated evidence: Rule 3 applies. | **Yes.** Many scripts and tests read or write files here by exact name. See its README. |

---

## Where do I put a new doc?

Pick the first line that fits.

| You are writing... | Put it in |
|---|---|
| A dated report: an audit, sweep, review, or point-in-time measurement | `docs/audits/<yyyy-mm>/`, using the month it was written. Add the date to the file name and put the [`AUDIT_BANNER_TEMPLATE.md`](AUDIT_BANNER_TEMPLATE.md) banner at the top. |
| Notes about a native or desktop shell (Capacitor, Tauri, iOS, Android) | `docs/platform/` |
| Design direction, aesthetic specs or reference images | `docs/design/` |
| A build task card for a track | `docs/plans/` (see [`plans/README.md`](plans/README.md)) |
| A step-by-step procedure someone will follow | `docs/runbooks/` |
| A product law, permission or ruling | Do not start a new file. Follow [`00_READ_FIRST.md`](00_READ_FIRST.md) and [`AGENT_WORKFLOW.md`](AGENT_WORKFLOW.md); rulings are logged in the three places that [`PERMISSIONS.md`](PERMISSIONS.md) section 15 (rule B-2) lists. |
| An unresolved product question | An entry in [`OPEN_DECISIONS.md`](OPEN_DECISIONS.md), indexed in `PLAN.md` section 4.2. Never invent the answer. |

Three habits keep the tree usable:

1. **Search before you move anything.** Scripts and tests hard-code many `docs/...` paths. Run `git grep -n "docs/<the-path>"` first, and fix every hit in the same change. The "Pinned?" column above lists the known ones.
2. **Do not put a status in a dated file.** Status lives in [`CURRENT_STATE.md`](CURRENT_STATE.md) and [`../PROGRESS.md`](../PROGRESS.md). A dated report only says what was true on its date.
3. **Plain words.** Call the people who rent "clients" (the project word rule).

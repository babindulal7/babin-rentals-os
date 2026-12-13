# src/i18n

Translation data for the staff app: English and Nepali. This folder holds data only. The code that
reads it is [`../lib/i18n.ts`](../lib/i18n.ts) (`t()`, language switching, coverage counts) and
[`../lib/languageReadiness.ts`](../lib/languageReadiness.ts).

## Layout

```
src/i18n/
  en/<namespace>.json         English strings
  ne/<namespace>.json         Nepali strings, same namespace file names as en/
  catalogues.ts               imports every JSON file and builds the lookup tables
  glossary.ne.json            the approved Nepali term list
  review-approvals.json       per-string Nepali review records
  release-readiness.json      per-module sign-off evidence for turning Nepali on
  glossary.ne.test.ts         tests that keep the glossary honest
  __tests__/                  Nepali layout and smoke tests
```

## Namespace JSON convention

- One file per module, with the **same file name in `en/` and `ne/`**. Both folders currently hold
  the same 16: `admin`, `auth`, `calendar`, `clients`, `core`, `crew`, `documents`, `finance`,
  `inventory`, `notes`, `operations`, `rentals`, `reports`, `settings`, `today`, `tools`.
- Each file is a **flat** object. The key is a dotted string and the value is the text:
  `"action.save": "Save"` in `en/core.json`, with the Nepali text under the same key in
  `ne/core.json`. Keys are not nested.
- `core.json` holds the shared vocabulary (actions, navigation, common labels). A module's own
  strings go in that module's file.
- Keep keys unique across files: `catalogues.ts` merges all namespaces into one table
  (`FULL_CATALOGUE_EN`, `FULL_CATALOGUE_NE`), and a later file overrides an earlier one with the same key.
- Lookup falls back: Nepali, then English, then the key itself. A missing Nepali string shows
  English, not a blank.
- **Adding a namespace** means creating both JSON files and adding the import and the entries to
  all four tables in `catalogues.ts` (`MODULE_CATALOGUES_EN`, `MODULE_CATALOGUES_NE`,
  `FULL_CATALOGUE_EN`, `FULL_CATALOGUE_NE`).

## Glossary and review files

| File | Purpose |
|---|---|
| `glossary.ne.json` | The Nepali term list. Each term has an id, English, Nepali, optional alternates, and an `approved` date; a term is usable only when that date is set. It also lists what is never translated (numbers and dates stay Latin, amounts such as "NPR 12,500", booking and invoice numbers, serials, brand names) and style notes. Changing an approved term needs a new dated ruling. Read by [`../lib/glossaryStore.ts`](../lib/glossaryStore.ts) and bundled as its own chunk (`app-i18n`) by `vite.config.ts`. |
| `review-approvals.json` | For each reviewed string key: the English and Nepali text that was reviewed, who reviewed it and when. |
| `release-readiness.json` | For each module: whether conversion is complete and who checked the layout and when. Read by `lib/languageReadiness.ts`, which decides whether Nepali may be enabled. |

Process and sign-off history are in
[`../../docs/plans/T6_NEPALI.md`](../../docs/plans/T6_NEPALI.md) and
[`../../docs/plans/T6-01-GLOSSARY-REVIEW.md`](../../docs/plans/T6-01-GLOSSARY-REVIEW.md). Whether Nepali
is switched on in a given build is a status question; see
[`../../docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md) and [`../../PROGRESS.md`](../../PROGRESS.md).

## Tools

| Command | What it does |
|---|---|
| `npm run i18n:export -- --out=<file>` | Exports strings for review as CSV, or JSON with `--format=json`; filter with `--wave=` or `--module=` (`scripts/i18n-review-export.mjs`). Without `--out` it prints to the terminal. |
| `npm run i18n:import -- --file=<file>` | Reads a reviewed sheet back in; it works on `ne/*.json` and `review-approvals.json` (`scripts/i18n-review-import.mjs`, optional `--strict`). |
| `npm run test:i18n-review` | Tests for those two scripts. |
| `npm run lint:ui-copy` | Copy check that also runs the i18n review tests. |
| `npx vitest run src/i18n` | The glossary and Nepali layout tests in this folder. |

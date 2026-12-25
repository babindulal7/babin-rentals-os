# Booqable bridge remaining blockers — 22 December 2026

Each blocker says what was tried, what access is missing, and the exact approval a live action would need. No live action was taken.

## Access blockers

| # | Blocker | What was searched | Missing access | Unblocks |
|---|---|---|---|---|
| B-1 | **Apps Script source of the Sheets bridge** | Google Drive search for Apps Script files and for `UrlFetchApp`, `Code.gs`, `BSSV4`, "bridge"; GitHub code search across every repository this session can reach (`babindulal7/babin-rentals-os` only). The bridge workbook's `START_HERE` tab says to paste `Code.gs` from a setup zip; that zip was not found. Other repositories of Babin's (for example the rentals-intelligence repo) were not added to this session and were not searched. | The Apps Script project (its script ID, or an export of the `.gs` files), or the repository it lives in, added to the session read-only. | F-10 to F-14, F-16, F-17, F-19, F-21 root causes; applying `bridge-invariants.mjs` rules to the real code. |
| B-2 | **Booqable live API (read-only)** | No Booqable connector in this session. The API token is a credential (N-8) and was not requested. | A read-only Booqable export of orders #1674 and #1476 with line items, deposits, collateral, adjustments, payments and refunds, redacted of client details. | F-01, F-02 (O-89); F-03, F-04 (O-90); F-15 (O-95). |
| B-3 | **Trigger and execution history** of the bridge and office report jobs | Not visible through the Sheets connector. | Apps Script "Executions" and "Triggers" pages, read-only (owner can export or screenshot). | F-14 (reports stuck on 23 Nov), F-10 (time-budget stops). |
| B-4 | **Sharing settings of the bridge client tab** | Only the workbook's own note was read. | The owner looks at Share in Google Sheets. | F-06 (O-94). |

Quotas: the Sheets connector answered every read; no throttling was hit. Reads were spread over about five minutes and no call was retried.

## Live actions that need Babin's approval

| Action | Why it waits | Approval needed |
|---|---|---|
| Apply migration 0335 (O-93 version, adds `booqable_line_ids`) to staging, then live | N-5 | Babin's yes for staging, following `BRIDGE_2026-12-22_STAGING_0329.md`; live is a separate yes after the backup step. |
| Change the Apps Script bridge (publish gate, checkpoint, equipment state, overall status) | Live code; Booqable is the authority | Babin names who deploys, after a copy of the workbook is taken. Rollback: restore the previous Apps Script version and the workbook copy. |
| Run a live lines/plannings publish | Could overwrite published tabs with a partial stage | Babin's go after `publishEligibility` passes on the stage and a workbook copy exists. |
| Re-run or reschedule the office report job | Trigger change | Babin's go, after B-3 shows why it stopped. |
| Close the anyone-with-link client tab | Sharing change | Babin, in Google Sheets (O-94). |
| Correct any order balance (#1674, #1476, cancelled-but-paid, #713) | Finance policy; Booqable is the authority | Babin's ruling on O-89 / O-90, then the change is made in Booqable, not in the bridge. |

## Open owner decisions

O-89 to O-96 in `docs/OPEN_DECISIONS.md` §30 (indexed in `PLAN.md` §4.2). Each default is "nothing changes".

> 8 Nov visual refresh: the desk-role screenshots and checks.json now show the redesigned
> navigation, section cards and total panel. These are browser captures of the existing mock
> bundle with the current source CSS applied. Warehouse captures and the structured functional
> test receipts below remain the 7 Nov baseline. No new functional-test pass is claimed for
> the CSS refresh; its build and visual checks are recorded in the latest PROGRESS entry.
# Shared booking form — local review

Worktree: `.worktrees/booking-form-parity` · branch: `lane-c/T3-booking-form-parity`.

## Behavior

- New booking, saved Draft, Quote and Booked share section navigation, form fields and summary.
- Saved fields are disabled. Edit unlocks the existing form; Save waits for the database and Cancel
  reloads the saved values. Optional crew and delivery sections can collapse without losing input.
- Saved summaries use invoice totals. Refundable deposits remain separate from rental totals and
  outstanding balances. Editing preserves saved VAT, structured line prices and crew charges.
- Pre-Pack amendments replace reservations and recalculate the Draft invoice in one transaction.
  Stale revisions explain what changed; retries reuse the request key. Conflicts roll back all edits.
- Issued documents refuse edits. Packed item removal requires Warehouse unpack. Later custody
  operations retain their existing workflow. Coordinator receives no individual crew-pay fields.
- Payments and documents remain available below the saved form to keep the phone header usable.

## Browser evidence

Local built mock app only; synthetic records. `checks.json` records New, Draft, Quote and Confirmed
at 375/820/1440 (Draft at 375/1440), plus Draft Edit. All measured document widths fit the viewport.
`warehouse/checks.json` covers the saved Booked operational view at all three widths, with no
pricing navigation or displayed currency. Existing issued synthetic invoices correctly prevent Edit.
Database saves are verified with real local Postgres through the lifecycle test, not the mock adapter.

Screenshots were inspected for section order, readable labels, saved status, action clarity and
phone layout. Active section contrast was corrected. A crowded phone header prompted moving
Payments & documents below the form; final source verification covers that follow-up.

Physical phone/iPad, hosted staging and two simultaneous devices are not verified here. An early
browser run overlapped service-worker generation and logged registration errors. The final completed
mock build contains `sw.js`, and its browser pass logged no exception or HTTP error. These captures
are page-layout evidence, not an offline/PWA claim. The Operations control uses the existing compact
menu, matching the operational record header and preserving a full phone touch target.

## Database and release boundary

Migration 0226 is local only. No live Supabase changes, deployment, push or merge was performed.
T3-18 remains open for later Handover/linked-booking behavior and staging acceptance. Babin merges
and applies the reviewed migration using the project backup procedure. Apply migration 0226 before
shipping this app bundle: invoice-line reads use its new superseded-history column.

## Verification

Typecheck, source lint and local API guards passed. Full mock suite: 6,739/6,740 passed. The unrelated
RecordForm PAN-summary focus assertion failed under workstation contention; its complete file then
passed 32/32 without a source change. That original failed receipt is preserved.

Clean migration build, financial integrity, authenticated security, lifecycle (64/64), server contracts,
partial-return reservations, progress/receipt checks, page-shell and UI-copy checks passed. Contrast:
106/106. Production build passed. The final full coverage run passed all 6,740 tests in 556 files,
including the earlier failing focus case. Current source fingerprint matched. Final database rerun:
220/220 migrations and 64/64 lifecycle checks. Generated completion output is in PROGRESS.md;
structured evidence is in `verification.json`. Hosted/device acceptance remains separate.

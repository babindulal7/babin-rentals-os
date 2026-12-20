# DUET-09 — Booqable migration readiness

Agent A, 21 Dec 2026. Booqable stays authoritative until the separately approved Day X cutover. Nothing was imported, written or synced. Live was read with one aggregate query (counts only, no rows).

## Where things stand

| Item | State | Evidence |
|---|---|---|
| Live OS data | **Empty of bookings and clients**: 0 bookings, 0 clients, 204 products, 0 external holds, 0 sync log rows (read-only counts, 21 Dec). The sample catalogue was cleared on 13 Dec (#633). CLAUDE.md's "246 bookings and a Booqable bridge" (N-5) is out of date. | Supabase `execute_sql`, aggregate only |
| Booqable bridge | A read-only Google Sheet snapshot (owner's RIS v5.0 note on #666, 18 Dec): 1,667 orders, 442 customers, 542 catalogue records, 289 stock records; rental lines 28,295 of 46,888 read; plannings 0 of 14,817. The OS does not read it yet; RIS v5.0 ingestion is scope-approved but is new work, outside this feature freeze. | #666 comment |
| Import preview (in the app) | `src/lib/booqableMigration.ts` (`auditMigration`): reads the six bridge tabs as CSV (Equipment_Catalog, Customers_Secure, Stock_Items, Orders, Rental_Plannings, Sync_Status), caps size and age (20 MB, 50,000 rows, 24 h), fails closed on unknown order statuses and active planning conflicts, and reports mapped / candidate / ambiguous / unmatched per dataset with blocker and review exceptions. Unit-tested in the suite. | source, unit tests |
| Catalogue and client reconciliation | `scripts/reconcile-booqable-backup.mjs` (T9-01): applies the chain to PGlite and compares Booqable products and customers with the OS; counts computed at run time; IDs pseudonymised. Needs the owner's local export folder (`RECONCILE_BACKUP_ROOT`); not runnable here. | source |
| Double-booking with Booqable holds | Pass in PGlite: lifecycle T9-02 (external holds and OS reservations exclude each other), L122 (repeated hold sync updates the same rows; a cancelled sync releases them), L123 (a released OS reservation does not block a Booqable hold). | lifecycle 132/132 |
| Cutover dry-run and rehearsal scripts | **Gone from main.** #670 removed #639's DeepSeek cutover evidence, the Booqable dry-run and report scripts, and the rehearsal and preview scripts (R-1219.3). The matcher stayed. | #670 description |

## Checklist status

| Plan item | Status |
|---|---|
| Bridge synchronisation status | Read from the owner's note only; the OS has no live sync rows. |
| Import and reconciliation scripts | Reviewed (above). |
| Client identity, product and unit mapping, bundles | Logic present (`auditMigration` matching); **not run on real data**. |
| Historical bookings, active rentals | Plannings 0 of 14,817 read in the bridge; the matcher reports active orders and plans, so this waits on the bridge. |
| Outstanding invoices, balances, deposits | Bridge reported NPR 2,722,579.39 outstanding at its last reconcile; not compared with anything in the OS yet. |
| Approved pricing discrepancies | O-88 (a) (tier engine port) is pre-launch; until then floor staff cannot book tiered items (R-1221.2). |
| Duplicate prevention, idempotency | Hold sync idempotent (L122); `client_uuid` on every write. |
| Discrepancy register | Template below. |
| Dry-run and rollback instructions | Outline below; the scripts need restoring (D-10). |

## Discrepancy register (template)

| # | Dataset | Booqable key (pseudonym) | OS match | Kind (missing / ambiguous / amount / status / date) | Booqable value | OS value | Decision (keep Booqable / keep OS / fix source) | Owner |
|---|---|---|---|---|---|---|---|---|

Rows come from `auditMigration` exceptions and `reconcile-booqable-backup.mjs`; no customer names or phone numbers go in this file or in GitHub.

## Dry-run and rollback (outline)

1. Fresh backup of the target (staging first), encrypted (D-9).
2. Export the bridge tabs as CSV within 24 hours of the run; run the in-app preview; every blocker must be zero, every review row decided in the register.
3. Import into **staging** only, with each row's `client_uuid` derived from the Booqable key, so a re-run changes nothing.
4. Compare: product and unit counts, client counts, open orders and their date windows, outstanding per client, deposits held. Totals must match the bridge's reconciled figures.
5. Rollback = restore the step 1 backup (no row deletes; Law 3). Live only after staging passes and Babin approves Day X.

## Blocked on Babin

- **D-10:** restore #639's Booqable dry-run and report scripts (removed by the #666 revert) for the cutover rehearsal, or rebuild them small after the trial? Without them, steps 3 and 4 have no tool.
- Access to the bridge export or the local Booqable backup folder for a real run (customer data stays on his machine).

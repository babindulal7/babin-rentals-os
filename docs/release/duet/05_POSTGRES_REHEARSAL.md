# DUET-07 — PostgreSQL 17 rehearsal

Agent A, 21 Dec 2026. **PostgreSQL 17.12** (official `postgres:17` image, Debian 17.12-1.pgdg13+1) in a disposable local container bound to 127.0.0.1:55499. Schema from the candidate `claude/duet-a-release-20261221`; data is the synthetic corpus the chain seeds (0012, 0047, 0082: 125 bookings, 120 invoices, 93 payments, 89 deposits, 220 units). No hosted project, no customer data. Tools: `docs/release/duet/tools/` (`pg17-apply.mjs`, `snapshot.sql`, `catalogue.sql`, `race.mjs`).

Staging runs PostgreSQL 17.11 and live 17.6 (Supabase `list_projects`); this rehearsal is 17.12.

| Step | Result | Detail |
|---|---|---|
| All migrations from scratch | **Pass** | `pg17-apply.mjs <repo> duet_fresh --fresh`: prelude + 328 files, one transaction each, 0 failures (about 3 s). 190 tables, 360 public functions, 379 policies; TRUNCATE granted to anon/authenticated on 0 tables; 0 security-definer functions without a pinned `search_path`. Repeated as `duet_fresh2` with the committed tool: same catalogue hashes. |
| Upgrade from the recorded staging baseline | **Pass** | Baseline = every file up to 0297 (staging has 0291-0297), the four timestamp files, 0303, 0305, 0322 = 302 files, matching staging's applied set (staging applied the timestamp files earlier in its history; same objects). Then the 26 pending files in the order in `02_DATABASE_MIGRATION_AUDIT.md` §5 (with 0302, D-6 option a): 0 failures. |
| Catalogue after upgrade = catalogue from scratch | **Pass** | `catalogue.sql` md5 per category, `duet_fresh` vs `duet_upgrade`: functions `2599790357bc…`, policies `9ffc80223386…`, table grants `05add1b5683a…`, column grants `4314c5759e71…`, triggers `168fe34f1e6c…`, columns `488460795c72…` — identical. |
| Money, reservations and relationships before and after the upgrade | **Pass** | `snapshot.sql` before and after the 26 files, identical: invoices 120, total 7,846,892.00, paid 3,154,425.40, outstanding 4,692,466.60; payments 93 summing 3,154,425.40; deposits 89, received 582,500.00; live reservations 210; booking line units 18; bookings without a client 0; invoices without a booking 0. |
| Transaction failure recovery | **Pass, with one caveat** | 0300 with an injected `select 1/0` before its `commit`: error, `document_access_tokens` not created, nothing left behind. **Caveat:** a statement *after* a file's own `commit;` runs outside that transaction. With `psql -1`, 0298 plus an error appended after its `commit` left 0298 applied. Apply each file with `ON_ERROR_STOP=1` and without `-1`, and check the ledger row after each file. |
| Approved rollback procedures | **Pass** | On a copy of the upgraded database: reverts 0319, 0316, 0315, 0301, 0300, 0322 applied; 0298's revert **refused** ("0327 … is applied; revert 0327 first"). Data identical to before (snapshot). With one membership percentage written into `booking_discounts`, 0316's revert **refused** and the value and trigger stayed. |
| RLS and function grants | **Pass (catalogue)** | Grants and policies match the PGlite-tested chain by construction (same files); hashes above. Role-by-role behaviour is in `03_SECURITY_VERIFICATION.md` (PGlite). |
| Migration ledger consistency | **Pass** | `_rehearsal_ledger` holds one row per applied file (328 fresh; 302 + 26 upgrade). |
| Quantity-item double booking under real concurrency | **Pass** | `race.mjs`: a Quantity product with stock 3; two connections each try to hold 2 units for the same dates at the same moment, 20 rounds. Every round one succeeded and the other was refused by the capacity trigger ("would have 4 units held … stock on hand is 3"); over-booked rounds 0. The trigger's `for update` on the product row serialises the two. |

## Not covered here

- Supabase-specific behaviour the prelude only imitates (`auth` schema, PostgREST, Storage, JWT expiry).
- The same probes on the owner's Mac or Windows runner: run `node docs/release/duet/tools/pg17-apply.mjs <repo> <db> --fresh` against a local PostgreSQL 17 on port 55499.

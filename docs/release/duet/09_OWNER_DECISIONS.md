# Owner decisions for the Duet release

Each row: the question, the options, Agent A's suggestion, and the answer when Babin gives it. Work that does not depend on a row continues meanwhile.

| # | Question | Options | Suggestion | Answer |
|---|---|---|---|---|
| D-1 | Which line is the internal-trial candidate: `main` or `release/v1-internal-trial`? | (a) main, then re-cut the trial branch from it; (b) keep the trial branch and back-port to it | (a): main has #681's merged chain and CI; the trial branch holds the same SQL under other numbers | open |
| D-2 | If 0316 ever has to be undone on a database, may the revert drop the two membership percentage columns? | (a) forward recovery: drop 0316's triggers and functions, keep the columns and their values; (b) the full revert in #684, which deletes those values | (a): no money data is lost, and it can be finished later | open |
| D-1 answer | — | — | — | **Answered 21 Dec (Babin, "Yes to both", 22:10 UTC 20 Dec):** build the candidate on main. |
| D-3 | O-87: how is a cancellation fee billed? | (a) one line on the Draft invoice; (b) separate invoice; (c) by hand | (a) | **Answered 20 Dec 22:06 UTC (Babin, "Use both suggestions"): (a).** R-1221.1, 0329. |
| D-4 | O-88: floor bookings of tiered products | (a) port the engine; (b) floor refused, desk books; (c) flag for re-quote | (b) for trial, (a) before launch | **Answered 20 Dec 22:06 UTC (Babin, "Use both suggestions"): (b) now, (a) before launch.** R-1221.2, 0329. |
| D-5 | Where does the one executable revert for 0298, 0300, 0301, 0315, 0316 and 0319 live? | (a) `supabase/rollbacks/*.sql` (tested in the unit suite; #684 and main); (b) the REVERT comment blocks in the migration files (#685, O-61's wording) | (a): it runs in the gates; then the comment blocks become pointers. Both copies agree today only where noted in `01_PR_CONSOLIDATION.md` | open |
| D-6 | 0327 (the 8 sweep fixes) redefines the public QR resolver from 0302 and revokes on `qr_tokens`, so it cannot apply while 0302 is held out (O-59). Which way? | (a) apply 0302 together with 0327 (the resolver then shows public items only, and signed-in users cannot write tokens); (b) keep 0302 held and split 0327's QR sections into a later file, so the payment and booking-rule fixes apply now | (b) if QR labels are not part of the trial; (a) if they are | open |

# November 27 checks

Local source was `3b5ccb5d`. Remote main was `d9bdc131` when checked. Local findings apply to the local source unless specified.

| # | Result |
|---|---|
| 1 | Both jobs passed on remote main in [run 45915515281](https://github.com/babindulal7/babin-rentals-os/actions/runs/45915515281). |
| 2 | One commit on each side since `0708655b`. Local adds the disposable Playwright batch. Remote adds payment-hold, migration-prefix and rental-submit fixes. |
| 3 | Staging browser guard passed 3/3. |
| 4 | The disposable config registers desktop, iPad and mobile. The P0 spec defines four scenarios across those profiles, covering discard and retry, held handover, partial return and Warehouse restrictions. Popup next/back has separate coverage. No browser execution asserted. |
| 5 | The workflow uses a six-branch push allowlist plus manual dispatch. The local branch is outside the push list. Profile results are named in the reporter within one job, without separate jobs or an upload step. |
| 6 | Held handover seeds a cable and tripod of one each and leaves the other line pending. Partial return seeds two cables and receives one per session, matching the assertions. |
| 7 | Three-day order evidence covers 108, 119, 143, 168, 267, 278, 281 and 300. Completion of the product sample requires 20 distinct matched product identifiers and independent three-day quotes from both systems on the same terms. |
| 8 | Synthetic comparison below. |
| 9 | The worksheet has reviewer and evidence columns. It lacks dedicated 20:00 close time, OS versus physical cash, Fonepay/bank and Booqable inputs, inventory conflicts and final Owner/accountant sign-off fields. |
| 10 | Synthetic streak example below. |
| 11 | The cutover card and worksheet still show January 11–31 and a five-day exit rule. The December plan says one month of December dual-entry with a December 31 launch target. The November 25 ruling requires 14 unbroken days and written sign-off before freeze. |
| 12 | The launch-plan matrix, hosted verifier and DB checker exist. The backup and WhatsApp rows point to operational evidence outside the repository, and the runbook still marks them pending. The displayed migration counts are a dated baseline. |
| 13 | Migration planner passed 12 classifier checks and 5 safety tests. |
| 14 | Pinned staging preflight refused local drift, including duplicate 0270 and 275 files versus 266 pinned. Its historical drift assertion passed. The separately invoked read-only verifier tests passed 7/7. |
| 15 | Backup, dump checker and restore-drill tooling tests passed 16/16 using fixtures. |
| 16 | Receipt regression tests passed 11/11. |
| 17 | UI copy found zero developer-text violations. Both companion suites passed 6/6. |
| 18 | Contrast passed 97/97 across shipped themes. |
| 19 | The performance branch uses dynamic imports for ZXing and the PDF generators. Local source inspection only. |
| 20 | Progress lint passed. Completion requires fresh database and lifecycle receipts for this checkout. The existing coverage receipt is historical. |
| 21 | Pricing pipeline passed 22 tests. The booking calculation suite passed 151 tests, including the Foundation §2.8 rental total of NPR 139,506. |
| 22 | Money and rounding passed 56 tests. |
| 23 | Discount boundaries passed 5 tests. |
| 24 | Product deposit setup passed 6 tests. |
| 25 | Sales VAT truth and completeness passed 11 tests. |
| 26 | Payment prefill passed 12 tests, including invoice selection and protecting manually entered amounts. |
| 27 | Payment method defaults passed 8 tests, including preserving the operator's choice if an account lookup returns late. |
| 28 | Refund identity passed 4 tests, including original receipt selection and the reversal limit. |
| 29 | Consumable pricing and restock passed 8 tests. |
| 30 | Pricing structures passed 15 tests. The seasonal fixture stops December 31. Add coverage for a booking spanning December 31 and January 1 and a booking starting immediately after the expiry date. |
| 31 | Operational day passed 15 tests. |
| 32 | Rental-day counting passed 18 tests. |
| 33 | Breakpoint agreement passed 7 tests. |
| 34 | Calendar integration and availability modal passed 4 tests. They cover opening the modal, current custody, the next free date and hiding daily rates from Warehouse. Source review found that a failed detail fetch clears the detail and can fall back to the catalogue quantity. It does not set a dedicated fetch error. Those four tests do not cover that fallback. |
| 35 | Availability completeness passed 35 tests. |
| 36 | Bundle stock demand passed 15 tests. |
| 37 | Partner stock passed 3 tests. |
| 38 | Reset reservation fail-closed reads passed 5 tests. |
| 39 | Added a database close and reopen before verifying that all 20 queued events persisted and replayed. Both tests passed with simulated IndexedDB. |
| 40 | Both floor outbox tests passed on the original source, including duplicate-key replay handling and an empty retry after a successful flush. |
| 41 | Offline identity passed 4 tests. |
| 42 | Offline custody passed 13 tests. |
| 43 | Floor role money-blindness audit passed 13 tests, covering quote subtotal and rental total, delivery fees and revenue, equipment purchase prices and daily rates, scanner payload configuration and the Handover payment control. |
| 44 | Electron storage path tests passed 3/3. |
| 45 | Mock and live backend selection passed 4/4. |
| 46 | Fixture scan flagged `ShadowIntelligenceReview.tsx:29` and `TrainingCenter.tsx:48`. |
| 47 | Page shell lint passed across 1,013 files. |
| 48 | Transition lint flagged 12 hardcoded durations in booking, shell, inventory and settings code. |
| 49 | Glossary runtime passed 1 test and glossary store passed 4. With no approved revision for a term, the original Nepali is used. |
| 50 | Glossary settings passed 3 tests, covering role restrictions, loading, error, empty, offline and retaining draft wording after a refused save. |

## Three-day quote example

Use the same product and variant, quantity one, the same three operational days, the same rate structure and the same tax and discount treatment in both systems. At 100,000 paisa per day the subtotal is 300,000 paisa. A 30,000 paisa discount leaves 270,000 taxable paisa. VAT at 13% is 35,100 paisa, so the expected rental total is 305,100 paisa (NPR 3,051). Report the 100,000 paisa refundable deposit separately. Compare each amount in integer paisa using the recorded rounding rule and capture the observed variance and both quote references. This example uses synthetic inputs.

## Reconciliation example

A discrepancy at the December 5 close breaks the streak. If December 6 through 19 all reconcile to the rupee and have zero inventory or booking discrepancies, the fourteenth clean close is December 19 at 20:00 NPT. A freeze still requires written Owner and accountant sign-off and the remaining cutover gates.

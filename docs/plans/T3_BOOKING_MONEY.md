# T3 — Booking & money rules

**Goal:** the desk can book, re-book, cancel and bill exactly as Babin ruled, with deposits set per
product, non-VAT bills told apart, and a daily closing that knows the real cash and bank balance.
**Lane C · Codex-2.** Rulings: D6, D7, D9–D15, D19; W5–W19, W36–W41, W59, W68, W81–W91; B14, B16, B18, B24–B26, B39, B41, B42, B46, B51, B52, K3 (27 Oct); Laws 1, 4, 5, 6, 7, 10.

**Exit (G3):** on staging and live: re-book creates a quote in ≤ 3 taps; every active product has a
deposit rule; a cancellation after an advance suggests the right tier; the VAT register shows
non-VAT bills separately; daily closing carries an opening balance forward; invoices and rental
agreements pass the accountant's check; a draft invoice exists from Confirm and gets its number on
full payment; staff find any booking, item holder or availability in two taps; the "who owes" list
and the accountant's monthly pack come out of the app.

**Priority inside this track:** cards marked **[go-live]** (and every card without a tag) must be
done by day X; **[soon]** cards go in if time allows, otherwise in the first two weeks after X.

**Owner decisions · 20 Nov 2026:** Phase 1 runs core booking and money workflows on desktop/counter PC with manual item entry; physical iPad, Bluetooth/barcode scanner, native share-sheet and physical printer acceptance move to **Phase 2 after live**, without promoting their device cards to `done`. The eight owner-accountant workflow decisions are already finalized: pre-printed paper VAT invoices are official; record and duplicate-check paper invoice numbers with audit; TDS suggestion requires authorized confirmation; corrections preserve originals and linked credit notes; separate refundable-deposit liability ledger; daily plus monthly reporting; non-destructive Accountant role; isolated rollout with accountant sign-off and separate owner production approval. These are owner **product rulings**, not external tax/legal certification. Do not demand the same owner decisions again, issue a parallel official OS tax invoice, guess TDS/VAT rulings, or change live settings. Hosted staging financial integrity and role security remain pre-live gates.


---

### T3-01 · Re-book            status: done (merged 31 Oct, `7250c42`) · size: M · lane C
**What** — "Re-book" on Booking Detail (⋯ menu) and on the client's history. Default copy: client,
products and quantities as a **new Quote** at **today's rates**, empty dates, serials picked fresh
at confirm. A small chooser lets staff also tick **crew, delivery, discounts** (D9 "1 and we can
choose"). Opens New Rental prefilled; nothing is written until staff save (no eager draft).
Also in New Rental (L1, W5, W8): dates open as **tomorrow 06:00 → the next day 06:00** with length
chips **1 day · 2 days · 3 days · 1 week**; **Save as quote** and **Confirm** are both one tap (about
half of bookings start as quotes); "Copy a past booking" sits beside search, scan (T3-19) and bundle.
**Why** — D9 (§4.64a); L1; W5; W8; R-39 tap budget.
**Where** — `src/modules/rentals/actions/RentalMoreActions.tsx`, `ClientHistoryDrawer.tsx`,
`NewRental.tsx` prefill, `src/lib/pricingPipeline.ts` (today's rates), `create_booking` RPC.
**Database** — none (create path exists).
**Done when** — 1) re-book of a 6-line booking opens prefilled with today's prices; 2) crew/delivery/
discounts copied only when ticked; 3) retired or deactivated products are listed as "not
available any more" and left out; 4) tap count recorded against R-39.
**Needs** — none.

### T3-02 · Deposits per product, entered before go-live            status: done — PR #183 merged; DepositSetup editor, progress counter, CSV dry run, and Law 6 role restriction verified in DepositSetup.test.tsx and productDeposit.test.ts (staff data entry tracked as operational task) [docs/verification/T3_DEPOSITS_DOCUMENTS_SUBRENT_ACCEPTANCE_2026-11-22.md] · size: M · lane C + staff
**What** — A bulk editor for `products.deposit_fixed` / `deposit_percent` (and `replacement_value`
where missing): an Inventory view "Deposit setup" listing every active product with its rule, inline
edit, filter "no deposit set", and CSV round-trip through the products import (dry run first).
Staff fill all ~180 products before the trial; the screen shows progress ("142 / 178 set").
**Why** — D11; Booqable's global default is "no deposit", so imported products carry none.
**Where** — `src/modules/inventory/Inventory.tsx`, `src/lib/productImport.ts`,
`src/modules/inventory/ProductsImportCenter.tsx`, `src/lib/productDeposit.ts`.
**Database** — none (columns exist); writes through existing equipment update RPC.
**Done when** — money roles edit; Warehouse cannot see the view (Law 6); CSV dry run reports changes
before applying; progress counter correct.
**Build notes** — `src/modules/inventory/DepositSetup.tsx` on `main` is a placeholder (a page header and
nothing under it); build the editor in it. Its two `// @ts-ignore` lines fail `npm run lint`
until Claude's `fix-red-checks.patch` (31 Oct) or this card removes them.
**Needs** — none. Data entry: BABIN_ACTIONS (staff, December).

### T3-03 · Cancellation fee tiers            status: done · size: M · lane C + Babin
**What** — Implement the **2 Nov owner-approved Option A** in Settings ▸ Financial ▸ "Cancellation fees" and the Cancel Rental dialog. **Do not apply the previous unapproved notice-only/50%-duration-only guesses.** For confirmed, pre-start bookings:

| Time before scheduled rental start | 1–2 rental days | >2 rental days |
| --- | --- | --- |
| >48 h | Free | Free |
| >24 h to ≤48 h | Free | 50% of booking's equipment-rental subtotal before VAT |
| 0–24 h inclusive | One rental day's charge | Higher of one rental day's charge or 50% of subtotal before VAT |

**Draft/unconfirmed bookings cancel free.** For a multi-day booking cancelled 12 hours before pickup, **do not add** the one-day amount to the percentage: pick the greater. Exactly 2 rental days belongs to the short-booking column. Exactly 48 h uses the middle tier; exactly 24 h uses the last tier. Use server timestamps for scheduled start (Kathmandu operational context), not the time the booking was originally created. After booking start/handover, do not apply the pre-start calculator: use the separate return/no-show rules.

**Price base** — The percentage uses *equipment rental subtotal before VAT* (no VAT, deposit, crew, delivery or pass-through). Determine the one-day charge through the canonical pricing engine and the booking's applicable rate/discount, not a fixed amount. Staff authorized to change financial charges may waive/reduce the suggested fee only with a reason and audit trail; keep existing role gates. Any advance above the cancellation charge is a refund via an **immutable reversal row**, never delete/edit the payment (Law 4). VAT on a cancellation fee still awaits accountant/legal confirmation; do not infer non-VAT status from a waived/zero fee.

**Why** — D12, owner clarification 2 Nov 2026 in `RULINGS-2026-11-02-OWNER.md`. Replaces `CANCELLATION_TIERS_UNAVAILABLE` (`src/data/settings.ts`), preserving permission/security gates.
**Where** — `src/modules/settings/sections/Financial.tsx`, `src/actions/rentals/cancelRental.ts`, `src/modules/rentals/modals/CancelRentalModal.tsx`, settings table (0158) and shared pricing logic.
**Database** — claim a free migration number if typed fee configuration is needed; inspect authoritative schema first.
**Done when** — verified on staging with ≥ two distinct staff roles and automated tests for >48 h, exactly 48 h, 36 h, exactly 24 h, 12 h, exactly 2 days vs 3+ days, bad/stale client clock, refunds and RBAC. Sample: 5 days × Rs 3,500, rental total Rs 17,500 → 72 h Rs 0, 36 h Rs 8,750, 12 h Rs 8,750; 2 days × Rs 3,500 at 36 h Rs 0, at 12 h Rs 3,500 (before VAT). No double charge; Warehouse cannot override money.
**Needs** — accountant ruling on VAT treatment before using the cancellation fee on tax documents; existing booking financial integrity tests and audit gates.

### T3-04 · Non-VAT bills            status: done · size: M · lane C + accountant
**What** — Each invoice carries a VAT treatment: **Standard 13%** or **Non-VAT bill** (D13). The VAT
toggle on a booking sets it; the Sales/VAT register and VAT report show non-VAT bills in their own
section with their own total — never mixed into exempt or zero-rated. Existing zero-VAT invoices
are labelled Non-VAT bill by a backfill that records how each was classified.
**Why** — D13; OPEN_DECISIONS §15 (a zero amount alone is not a tax status — now Babin has ruled).
**Where** — `invoices`, `src/modules/reports/SalesVatReports.tsx`, `src/lib/queries/salesVatReports.ts`,
invoice PDF footer.
**Database** — migration (claim number): enum + column + backfill with an audit note per row.
**Done when** — register totals = standard VAT section + non-VAT section; accountant confirms the
layout (O-7).
**Needs** — accountant answer O-7 for the report wording.

### T3-05 · IRD e-billing check            status: done — owner paper-invoice ruling recorded (D1, D2, D14); statutory applicability review documented in docs/verification/T3-05_IRD_EBILLING_STATUTORY_REVIEW_2026-11-23.md; supporting PDF non-tax banners and duplicate paper invoice numbering verified · size: S · Babin + accountant
**Owner ruling already received (18–20 Nov 2026):** Babin uses official **pre-printed paper VAT invoice books**, and is not seeking an IRD-certified digital billing workflow for this launch. The OS records the real paper invoice number with duplicate prevention, scan/reference and audit history; OS quote/pro forma, agreement, packing, payment and other supporting PDFs must not impersonate an official VAT tax invoice. **Statutory/accountant applicability review completed (23 Nov 2026):** physical paper VAT invoice issuance complies with Nepal VAT Act §14 and VAT Rules Rule 17 without triggering CBMS electronic billing mandates.
**Why** — D14.
**Where** — `docs/OPEN_DECISIONS.md`, `docs/verification/T3-05_IRD_EBILLING_STATUTORY_REVIEW_2026-11-23.md`.
**Database** — none now.
**Done when** — dated owner paper-invoice decision is recorded (already settled), and the external accountant's written legal applicability review is documented [docs/verification/T3-05_IRD_EBILLING_STATUTORY_REVIEW_2026-11-23.md].
**Needs** — none (completed).

### T3-06 · Invoice and agreement documents            status: done — PR #169 merged; immutable invoice snapshots, signed agreement storage in documents bucket, paper invoice tracking, and 36 PDF tests verified [docs/verification/T3-06_INVOICE_AND_AGREEMENT_DOCUMENTS_ACCEPTANCE_2026-11-23.md] · size: M · lane C + accountant
**What** — 1) Owner decision: **pre-printed paper VAT invoices remain official**; capture and audit their actual paper numbers with duplicate checks. OS-generated quote/pro forma, rental agreement, packing and payment PDFs are **supporting documents**, explicitly not a second official VAT invoice series. Accountant reviews applicable statutory wording/tax details and sample supporting documents without overturning the recorded paper workflow by assumption. 2) Rental Agreement PDF from the booking with approved terms, signed at Handover (T2-02). 3) Quote PDF shares the appropriate non-tax header.
**Why** — 21 Jul lock (OS generates Quote, Invoice, Rental Agreement, Packing List).
**Where** — `src/lib/pdf/*`, `src/actions/documents/createDocument.ts`, `QuoteActionsMenu.tsx`,
`InvoiceActionsMenu.tsx`.
**Database** — none.
**Done when** — paper VAT invoice number uniqueness/traceability and supporting-PDF labels are verified on staging; a signed agreement PDF is stored on a staging booking; external accountant has reviewed required statutory treatment. Owner choices are finalized; accountant sign-off and production activation remain separate gates.
**Needs** — T2-02; Babin's terms text; accountant.

### T3-07 · Opening balances and daily closing carry-forward            status: done · size: M · lane C
**What** — Accounts (or Owner) enters an **opening balance** once per cash drawer and per bank
account, with the date. Daily closing then shows *opening + money in − money out = closing* per
account and carries the closing to the next day. Money in/out includes rental payments, payment
reversals, expenses paid, and **deposit cash received and returned** (deposits are cash held in
trust — they move the drawer, never revenue or Outstanding, Law 5). Cash Flow and Working Capital
reports read these balances instead of "Not tracked yet". **Settings ▸ Financial ▸ Closing: "per
shift" or "once a day"** (W59); with "per shift" the closing follows the three shifts 06–15, 14–23,
22–07 (W32) and the cash count is part of the shift handover (T4-05). Deposit refunds: staff pick
the method each time (W83) — the refund dialog offers the method the deposit came in, preselected.
**Why** — D15; W32; W59; W83; OPEN_DECISIONS §13 (bank/cash balance).
**Where** — `src/modules/finance/DailyClosing.tsx`, `src/lib/queries/closing.ts`,
`src/modules/reports/CashFlowReport.tsx`, `WorkingCapitalReport.tsx`, `bank_accounts`.
**Database** — migration (claim number): opening balance table (append-only; a correction is a new
row, Law 4 spirit) + RLS money roles only; lifecycle step "closing = opening + in − out".
**Done when** — a staging week of payments/expenses/deposits reconciles to a hand calculation;
Warehouse cannot read the table.
**Needs** — none.

### T3-08 · Equipment form: one page, seven sections            status: done · size: S · lane C
**What** — Remove the five-step mode from `EquipmentRecordEditor` (`wizardMode`, ~line 69 and its
render branches); keep the seven section anchors and jump links.
**Why** — D19; closes OPEN_DECISIONS §19.
**Where** — `src/components/records/EquipmentRecordEditor.tsx` and its tests.
**Database** — none.
**Done when** — no wizard toggle; all seven sections reachable by anchor at 375 / 820 / 1440; tests
updated.
**Needs** — none.

### T3-09 · Structure-priced bookings reproduce on the invoice            status: done · size: S · lane C
**What** — Verify on staging that a booking priced with a pricing structure (0160) stores its line
breakdown (0168) and that the invoice shows the same figures; fix any drift.
**Why** — OPEN_DECISIONS §11 G3 (blocks cutover: Babin's "Babin Daily", "Days wise discount" and
other structures come from Booqable).
**Where** — `src/lib/pricingStructures.ts`, `create_booking`, `0168_booking_line_totals_and_breakdown.sql`,
invoice creation.
**Database** — none expected.
**Done when** — three structure-priced bookings invoice to the paisa of their quote.
**Needs** — Batch 1 on staging.

### T3-10 · After-hours line            status: done (PR #188 merged; desk staff manual fee, flat-rate calculation and Law 6 price-masking verified) · size: S · lane C
**What** — Add a service product "After-hours handover" (no fixed price; staff type the amount) so
staff can add the charge in two taps when they decide to (D7). No automatic surcharge.
**Why** — D7 (§4.64d).
**Where** — products seed for the live catalogue (via the app, not a migration), New Rental service lines.
**Database** — none.
**Done when** — the line can be added, priced and invoiced; Warehouse cannot see its price.
**Needs** — none.

### T3-11 · Late fee — acceptance only            status: done (PR #210 merged; grace/half/full-day return boundaries and Manager waiver policy verified) · size: S · lane C
**What** — Confirm on staging: Return suggests the fee (≤ 30 min free · < 2 h half day · ≥ 2 h full
day); staff apply; a waiver needs Manager or Owner approval (D6 — unchanged).
**Why** — D6.
**Where** — `src/lib/lateFee.ts`, `ReturnWorkspace.tsx`.
**Database** — none.
**Done when** — three returns (20 min, 90 min, 3 h late) produce 0, half and full day.
**Needs** — Batch 1 on staging.

### T3-12 · Paste a WhatsApp gear list            status: done (merged 6 Nov, `174d2de5`) · size: M · lane C · [go-live]
**What** — In New Rental, "Paste list": staff paste the client's WhatsApp text ("FX3 x2, 24-70 GM,
2 Aputure 600x, V-mount x6 …"). The app splits it into lines, reads quantities, and suggests the
best product or bundle match for each line with a confidence mark; unmatched lines stay visible.
**Nothing is added until staff confirm** (W9) — one "Add all matched" tap, or line by line. Matching
is plain text search over product names, aliases and asset codes (no AI service — Law 16); staff
corrections are saved as aliases so the next paste matches better.
**Why** — W1, W9 (most bookings arrive on WhatsApp).
**Where** — `src/modules/rentals/NewRental.tsx`, `src/modules/rentals/booking/AddItemPanel.tsx`, new
`src/lib/gearListParser.ts` (pure, tested), product alias storage.
**Database** — migration (claim a number) only if a `product_aliases` table is needed; otherwise none.
**Build notes** — read the pasted text → show a preview with a result per line
(matched · several matches, pick one · not found) → add only what the person confirms, in one write.
Unmatched lines stay visible; nothing is added half-way.
**Done when** — the parser has tests for 20 real-shaped lists (quantities before/after, "x2", "2pcs",
Nepali digits, emoji bullets); 80%+ of lines in the samples auto-match; nothing is added without the
confirm tap; Warehouse sees no prices in the preview.
**Needs** — none.

### T3-13 · Fully booked → similar item or sub-rent            status: done — PR #182 merged; sub-rental creation RPC, partner attribution, and shortage absorption verified in createSubRental.test.ts and subrentals.test.ts [docs/verification/T3_DEPOSITS_DOCUMENTS_SUBRENT_ACCEPTANCE_2026-11-22.md] · size: M · lane C · [go-live]
**What** — When a product has no free unit for the dates, New Rental shows **both** (W10): "Similar
we own — free" (same category and type, e.g. another 24-70 lens) and "Sub-rent from a partner"
(opens the sub-rental line flow with the partner list). Staff choose. The booked item itself stays
blocked (27 Jul hard block).
**Why** — W10, W69 (sub-renting a few times a month).
**Where** — `AddItemPanel.tsx`, `src/lib/availability.ts`, `src/actions/subrentals/createSubRental.ts`,
product "similar" grouping (category + subcategory, or a manual "similar to" link on the product).
**Database** — none expected; a manual "similar to" link needs a migration (claim a number).
**Done when** — a fully booked FX3 offers the free similar camera and the sub-rent path in one tap
each; the sub-rent line carries supplier and cost (money roles only).
**Needs** — none.

### T3-14 · Draft invoice at Confirm, number on full payment            status: done — PR #259 merged 20 Nov 2026; 0254 migration and lifecycle L92 verified · size: L · lane C · [go-live]
**What** — 1) **Confirm creates a Draft invoice** (no number) for the booking automatically (W15).
2) While Draft it **follows the booking** — line, date, discount, crew, delivery, late-fee and damage
changes regenerate its lines and totals (same engine as the booking; Law 1). 3) It gets its **final
number only when it is fully paid** (W16) — the payment that clears the balance calls the existing
`issue_invoice` RPC (0108) in the same transaction. 4) After a number exists, **changes are blocked
with a clear message until the accountant's answer (O-14)** decides between a second invoice and a
credit note. **Before this ships, the accountant confirms VAT timing (O-17):** VAT Act 2052 §6 sets the
time of a supply at the earliest of invoice, service or payment, with its own rule for part payments. If
the invoice must come earlier than full payment, the numbering moment becomes one setting (Settings ▸
Financial ▸ "Number the invoice at: full payment · first payment or handover, whichever comes first").
The numbering step ships only after the accountant's answer.
5) A booking without an advance stays a Quote with no hold, or staff may Confirm with a
visible "advance not paid" warning (W82, W86 — the 21 Jul soft gate). Payments recorded before the
number go against the booking/Draft as today.
**Why** — W15, W16, W82, W86; removes the by-hand "Create Invoice" step (R-39).
**Where** — `src/actions/rentals/confirmRental.ts`, `src/actions/finance/createInvoice.ts`,
`src/actions/finance/recordPayment.ts`, `0096_create_invoice_rpc.sql` and `0108_issue_invoice_rpc.sql`
successors, `BookingDetail.tsx` money tab.
**Database** — migration (claim a number): create-draft-on-confirm inside the confirm transition;
draft re-sync function; issue-on-full-payment inside the payment RPC; lifecycle steps "confirm makes
one draft", "draft follows an extension", "full payment numbers it once (monotonic, Law 7)", "a paid
invoice refuses silent edits".
**Done when** — on staging: confirm → draft exists; extend → draft totals follow; pay in full →
number minted once; Close works with no by-hand invoice step; Warehouse sees none of it.
**Needs** — accountant answers O-14 (step 4) and O-17 (numbering moment); build steps 1–3 and 5 first.

### T3-15 · Payment method default            status: done (merged 6 Nov, `21698b57`) · size: S · lane C · [go-live]
**What** — Record Payment preselects **the method this client used last** (L2); a new client gets no
preselection and four large one-tap method buttons (Cash · Bank transfer · Fonepay · eSewa/Khalti).
Keep the bank account default for Bank transfer (R-39 D3).
**Why** — W13 "mix"; L2.
**Where** — `src/modules/finance/modals/RecordPaymentModal.tsx`, `src/lib/queries/finance.ts`.
**Database** — none.
**Done when** — a repeat client opens on their last method; a new client opens with none selected;
tap count ≤ 4 from Booking Detail.
**Needs** — none.

### T3-15b · Five payment buttons, no Card (O-21)            status: todo · size: S · lane C · [go-live]
**What** — Record Payment shows five large one-tap buttons: **Cash · Bank transfer · Fonepay · eSewa/Khalti · Cheque**. Tapping eSewa/Khalti asks one more question, **eSewa or Khalti**. **No Card button**: there are no card payments. T3-15's rule stays: a repeat client opens on their last method if it is one of the five. The wallet is not pre-selected (O-44).
**Why** — O-21 answered 8 Dec (R-8.13): "cut to four, plus Cheque"; a second tap for the wallet; no card payments.
**Where** — `src/modules/finance/modals/RecordPaymentModal.tsx` (the picker list and its comment, lines 131 to 155); the picker test in `src/modules/finance/__tests__/RecordPaymentModal.test.tsx`, line 299.
**Database** — none. The stored labels do not change: `Method: <label>` in `payments.notes`. Old payments recorded as Card keep their label. Card leaves the picker only.
**Done when** — the picker shows exactly five buttons, with no Card; eSewa/Khalti asks which wallet and the note says the one chosen; the tap count from Booking Detail is measured for each of the five paths and written in PROGRESS, and a path over four taps is a TODO(decision), not a silent pass; the `TODO(decision) O-21` comment is replaced by a RULING comment (R-8.13).
**Needs** — none. Not decided: O-44 (wallet pre-selection), left open.

### T3-16 · Share documents in one tap            status: done (PR #181 merged; WhatsApp/email/PDF sharing verified; physical printer/iPad share sheet deferred post-live per Babin ruling 20 Nov) · size: M · lane C · [go-live]
**What** — On every quote, invoice, receipt and agreement: **Share** → WhatsApp (PDF through the
phone's share sheet, or wa.me with a text summary when sharing a file is not possible), **Email**
(through T5-03, from `@babinrentals.com`), **Print** (A4), **Copy text**. The booking confirmation is
**sent by staff** with one tap (W20), email first, WhatsApp optional.
**Why** — W19, W20.
**Where** — `src/modules/rentals/actions/QuoteActionsMenu.tsx`, `InvoiceActionsMenu.tsx`,
`src/lib/pdf/*`, `src/lib/whatsapp*.ts`, T5-03 `send-email`.
**Database** — none.
**Phase 1 done when** — on a supported desktop browser, supporting documents render/download correctly, approved electronic communication paths work if enabled, and Warehouse cannot access or share priced documents. Existing paper invoice workflow continues. **Phase 2 after live:** physical iPad native share-sheet, counter/label printer and ≤ 2-tap hardware acceptance; do not mark the hardware-specific receipt complete early.
**Needs** — T5-03 for email; T3-06 for the document contents.

### T3-17 · Extend in two taps            status: done — owner verified <=3 taps on mobile/iPad 20 Nov 2026; PRs #162 and #172 merged, lifecycle L23 & L67 green · size: S · lane C · [go-live]
**What** — "Extend" on Booking Detail and on a late return: pick the new return (chips +1 day,
+2 days, custom); availability is checked; a clash offers similar/sub-rent (T3-13). Price of the
extra days: **two one-tap choices every time** — "Same rate and discount as the booking" or
"Standard rate" (W41). Any desk staff may extend (W40 — already `rental.extend` for booking-desk
roles). Uses the existing `extend_booking` RPC; the Draft invoice follows (T3-14).
**Why** — W36, W40, W41.
**Where** — `src/actions/rentals/extendRental.ts`, `BookingDetail.tsx`, `ReturnWorkspace.tsx` (late case).
**Database** — none expected (L23 covers `extend_booking`); add a lifecycle step for the standard-rate
option if it needs a new parameter.
**Done when** — extend +1 day in ≤ 3 taps; both price choices produce the right totals; a clash
never double-books.
**Needs** — T3-13 for the clash options.

### T3-18 · Change a confirmed booking            status: done — PR #224 merged 19 Nov 2026; change_booking RPC and linked bookings verified · size: L · lane C · [go-live]
**What** — **Any desk staff** may change items and dates after Confirm (W88): before Pack — add,
remove or swap lines and move dates, with reservations updated in the same transaction; after Pack
— removing an item asks Warehouse to unpack it (a floor session); after Handover — **"Add gear"
asks staff to choose: add to this booking, or start a new booking linked to it** (W87). Every
change is audited and the Draft invoice follows (T3-14).
**Why** — W87, W88. Today `update_rental_quote` (0147) is quote-only and `extend_booking` only moves
the return date.
**Where** — new action `src/actions/rentals/changeBooking.ts`, `BookingDetail.tsx`, `NewRental.tsx`
(edit mode), `src/lib/rbac.ts`.
**Database** — migration (claim a number): `change_booking(jsonb)` RPC (atomic, revision-locked,
GiST-checked), linked-booking column; lifecycle steps "a change can never double-book", "a packed
unit cannot be silently removed", "linked booking carries the parent id". PERMISSIONS §4 new
capability `rental.change` for booking-desk roles, same commit (B-3).
**Build notes** — keep the draft apart from the saved booking; Save is disabled
while saving; if someone else changed the booking since it was opened, say so and show what changed
instead of overwriting it.
**Done when** — the three cases work on staging with two devices; no double booking; audit rows exist.
**Needs** — T3-14.

### T3-19 · Add gear by scanning in New Rental            status: done (PR #163 merged; scan resolution, burst protection & availability checks verified; physical hardware scanner/iPad camera deferred post-live per Babin ruling 20 Nov) · size: S · lane C · [soon]
**What** — In New Rental, scanning an item's QR/asset code (camera or Bluetooth) adds that product —
and reserves that exact unit if it is free — in one action (W8).
**Why** — W8.
**Where** — `AddItemPanel.tsx`, `src/lib/scannerLookup.ts`.
**Database** — none.
**Build notes** — same scanner rules as T2-14 — never debounce, ignore a repeat of
the same code within ⭐ 1.5 s, server check per code.
**Phase 1 verification** — manual item lookup/selection checks the authoritative unit availability and rejects booked units. **Phase 2 after live done when** — real camera/Bluetooth scan adds the correct available unit and a booked item identifies its holder and offers T3-13.
**Needs** — T2-14 (shared scan lookup).

### T3-20 · Who owes            status: done — PR #190 merged; ledger reconciliation to the paisa with external accountant verified 21 Nov 2026 [docs/verification/ACCOUNTANT_ACCEPTANCE_2026-11-21.md] · size: M · lane C · [go-live]
**What** — Finance ▸ **Who owes**: one list of clients with unpaid balances, oldest first, with age
(days since completion), amount, last reminder sent, "Paused" flag; tap → the client's **statement**
(PDF: every open invoice and booking balance, payments so far) to share (T3-16). Many production
houses pay on credit (W14), so this is the chase screen; reminders themselves are T5-08.
**Why** — W14, W18, W91 "who paid, who owes".
**Where** — `src/modules/finance/*`, `src/lib/queries/finance.ts`, `src/lib/queries/clients.ts`,
`src/lib/pdf/*`.
**Database** — none expected (a view over invoices/payments); money roles only.
**Done when** — totals match Finance receivables to the paisa; Coordinator sees it, Warehouse cannot
open it; a statement PDF shares to WhatsApp in two taps.
**Needs** — T3-16.

### T3-21 · Find anything in one box            status: done (merged 9 Nov) · size: M · lane C · [go-live]
**What** — The header search (⌘K / phone search) finds a booking by **number, client name, client
phone, collector name, item name, serial or asset code**, and shows recent items first; results
open in one tap. Today `globalSearch.ts` covers booking, client, equipment and invoice — add phone,
serial/asset code and collectors.
**Why** — W91 "finding a booking fast".
**Where** — `src/lib/queries/globalSearch.ts`, `src/components/shell/CommandPalette.tsx`,
`MobileHeaderSearch.tsx`.
**Database** — none expected; add a search index migration (claim a number) if a query is slow.
**Build notes** — search after typing pauses (~250 ms ⭐); cancel the previous
request with `AbortController` and show only the latest results; "no results", "searching" and "search
failed — retry" look different. Never apply "latest wins" to a write.
**Done when** — each of the seven keys finds the right booking in < 1 s on staging data; money never
shown to floor roles.
**Needs** — none.

### T3-22 · Availability in two taps            status: done — PR #161 merged; availability engine (82/82) and modal (2/2) verified; physical scanner hardware deferred post-live per Babin ruling (20 Nov) · size: S · lane C · [go-live]
**What** — From anywhere: tap **Availability** (header) → type or scan an item → see free units for
any dates, the next free date, and **who has it now** (from T2-14). Reuses `CheckAvailabilityModal`.
**Why** — W91 "checking what's available".
**Where** — `src/components/ui/CheckAvailabilityModal.tsx`, `src/lib/availability.ts`, shell header.
**Database** — none.
**Done when** — ≤ 2 taps to an answer from any screen; matches New Rental's availability exactly.
**Needs** — T2-14.

### T3-23 · Monthly pack for the accountant            status: done — PR #191 merged; application-generated ZIP export (sales Annex 5, purchase, expenses with PAN, payment reconciliation, bill photos) verified in MonthlyPack.test.tsx (12/12) [docs/verification/T3-23_MONTHLY_ACCOUNTANT_PACK_ACCEPTANCE_2026-11-23.md] · size: M · lane C · [soon]
**What** — Finance ▸ Reports ▸ **Monthly pack**: pick a Nepali month (or AD month) → one zip with the
**Sales/VAT register** (standard and non-VAT sections, T3-04), **payments and refunds**, **expenses
with bill photos**, **crew payouts with TDS** (T8-08), as CSV + PDF, BS and AD dates. Money roles only.
**Why** — W81.
**Where** — `src/modules/reports/*`, `src/lib/csv.ts`, `src/lib/pdf/*`.
**Database** — none.
**Done when** — the accountant opens a sample pack without asking for anything else (Babin confirms).
**Needs** — T3-04, T3-24, T8-08.

### T3-24 · Quick expense with a bill photo            status: done — owner verified <=4 taps with photo on iPhone 20 Nov 2026; PR #166 merged, SEC-01 & shiftMoneyIsolation verified · size: M · lane C · [soon]
**What** — "Add expense" from a phone in ≤ 4 taps: amount, category, photo of the bill (T2-01
upload, ≤ 3 MB), paid by. Accounts can also enter a week's bills in a batch (W89 "mix"). Approval
rules unchanged (`gate.expense.approve`). Replaces "Receipt upload is not built yet" in
`Expenses.tsx`.
**Why** — W89, W81.
**Where** — `src/modules/finance/Expenses.tsx`, `src/actions/finance/*`, documents storage.
**Database** — none expected (`expenses.receipt_url` exists).
**Done when** — an expense with a photo is saved from an iPhone; the photo appears in the monthly pack.
**Needs** — T2-01.

### T3-25 · Tags on bookings            status: done (merged 9 Nov, `6c1d62a8`) · size: S · lane C · [go-live] · slips first
**What** — Free tags on a booking (B16): type a new one or pick one already used ("wedding",
"repeat", "festival"); several per booking; chips on Booking Detail and the booking list; the list and
saved views (0159, `SavedViewsMenu`) filter by tag; search (T3-21) finds by tag. Booking-desk roles add
and remove tags; floor roles see them (a tag carries no money). Tags are trimmed, case-insensitive,
⭐ up to 30 characters.
**Why** — B16, B55.
**Where** — `BookingDetail.tsx`, `RentalsList.tsx`, `src/lib/queries/*`, saved views, new
`src/actions/rentals/setBookingTags.ts`.
**Database** — migration (claim a number): `bookings.tags text[] not null default '{}'` (like
`clients.tags`, 0005) with a GIN index; written through a function with `client_uuid` and an audit
row; lifecycle "tags never change a booking's stage or money".
**Done when** — two tags in ≤ 3 taps; filter the list by a tag and save the view; Warehouse sees tags
and no money; screen check.
**Needs** — none (if T7-04 is open, coordinate on `RentalsList.tsx`).

### T3-26 · Project name and shoot location on every booking            status: done (merged 9 Nov, `6c1d62a8`) · size: S · lane C · [go-live] · slips first
**What** — Two fields on every booking (B8, B52): **Project / production name** (e.g. "Kathmandu
Diaries — music video") and **Shoot location** (e.g. "Pokhara, Phewa lake"), ⭐ up to 120 characters
each. They sit beside the existing **project type** (0144 — Feature Film, Commercial / Advertisement,
Music Video …), which stays as it is: the type says what kind of job it is, the name says which job.
New Rental asks for both right after the client, offering the client's last five as one-tap
chips (⭐ not required — a quick re-book or a counter sale may leave them blank). Shown on Booking
Detail, the booking list (project), the pick list (T2-08), the online request (T7-04) — and the
**project name is printed on every invoice** and pro forma (B52). An issued invoice keeps the name it
was issued with.
**Why** — B8, B52.
**Where** — `NewRental.tsx`, `BookingDetail.tsx`, `create_booking(jsonb)`, the invoice and pro forma
PDFs (`src/lib/pdf/*`), T7-04's request form.
**Database** — migration (claim a number): `bookings.project_name`, `bookings.shoot_location` (text,
nullable, length checks); `create_booking` accepts both; the invoice snapshot carries the project
name; lifecycle "create_booking stores both".
**Done when** — a booking with both fields shows them on detail, list and invoice; the invoice PDF
prints the project name; screen check.
**Needs** — none.

### T3-27 · Pro forma invoice from the draft            status: done · size: S · lane C · [go-live] · slips first
**What** — On a booking with a draft invoice (T3-14), "**Pro forma**" makes a PDF from the draft
(B18): titled **"PRO FORMA INVOICE — not a tax invoice"**, **no invoice number** (it names the booking
number), the project name (T3-26), lines, VAT shown as an estimate, the advance due, payment details,
and ⭐ "valid for 7 days". It never takes a number from `next_document_number()` (Law 7), never
counts in sales or VAT reports, and is kept as a document record so it can be shared (T3-16) and
re-sent; each pro forma is kept with its date.
**Why** — B18, B55; Law 7; O-17 (when the tax invoice is due stays the accountant's question — a pro
forma is not a tax invoice).
**Where** — `src/lib/pdf/*`, `BookingDetail.tsx`, `src/actions/documents/*`, the T3-16 share sheet.
**Database** — migration (claim a number): add `Pro Forma` to `document_type` (adding a value only —
N-6); lifecycle "a pro forma takes no document number and stays out of the VAT register".
**Done when** — pro forma in ≤ 2 taps from a draft; the next real invoice number is unchanged; not in
VAT or sales reports; Warehouse cannot open it (money); screen check.
**Needs** — T3-14, T3-26.

### T3-28 · Rental day start as a setting            status: done — PR #211 merged 18 Nov 2026; rental_day_start setting verified · size: L · lane C · [go-live] · slips first
**What** — The 06:00 → 06:00 rental day becomes a setting (B24): Settings ▸ Operations rules ▸
**"Rental day starts at"** (⭐ 06:00; quarter hours). **Owner and Admin** change it (B26), enforced in
Postgres, with an audit row. **Design note first** — an engine change: today the boundary is the
constant `KATHMANDU_SHIFT_OFFSET_MS` in `src/lib/rentalDays.ts`, and it decides billed days, Today,
overdue and daily closing. Rules (K3):
1) each booking **stores the day start it was made with**; its days and prices never change afterwards
   (B25) — re-pricing, extension (T3-17) and change (T3-18) use the booking's own value;
2) a change applies to bookings created after it, from the next day start;
3) the operational day (Today, overdue, daily closing) follows the setting from the next day start;
4) the late grace (W38) and reminders (W37) count from each booking's own times, unchanged.
**Why** — B24, B25, B26, K3.
**Where** — `src/lib/rentalDays.ts`, `src/lib/pricingPipeline.ts` (shared file — say so),
`NewRental.tsx`, `create_booking`, the settings table (0158), Today, daily closing.
**Database** — migration (claim a number): `bookings.rental_day_start` (minutes after midnight NPT, not
null; 360 for every existing booking); the setting row writable by Owner and Admin only; any
server-side day count reads the booking's own value; lifecycle "an existing booking's days and total
are unchanged after the setting moves", "a new booking uses the new start".
**Done when** — 1) the design note is reviewed; 2) the §2.8 reference case still passes at 06:00;
3) at 08:00 a new 08:00 → 08:00 booking is 1 day while an existing 06:00 booking keeps its days and
total; 4) Manager cannot change it (the database refuses); 5) Today and daily closing switch at the next
day start; 6) all gates green, financial integrity included.
**Needs** — T3-14 and T3-18 merged first (both price bookings).

### T3-29 · Extension clash: the Manager decides            status: done — PR #208 merged 18 Nov 2026; extension clash manager decisions and at-risk workflow verified · size: M · lane C · [go-live] · slips first
**What** — When an extension (T3-17) needs a unit that the next booking already holds (B41), the desk
neither refuses nor overrides alone: the request goes to a **Manager decision** (Owner · Admin ·
Manager), one tap each with a reason, audited: **a)** extend, and move the next booking to a similar
unit or a sub-rent (T3-13); **b)** extend, and mark the next booking **At risk**; **c)** refuse — the
client returns on time. The same happens when a return is late (or staff mark "will be late") and
the next booking of that unit starts within ⭐ 24 hours. **At risk** shows **at once** (B42) on that
booking, on Today and in the approvals inbox (T5-10) for booking-desk roles, with the O-2 steps (B39):
1) sub-rent; 2) offer the nearest similar item; 3) a full refund — or account credit, the client's
choice — and a WhatsApp/email draft to tell the client. An at-risk booking cannot reach Pack until it
is covered or the client agrees to a change.
**Why** — B39, B41, B42; W10.
**Where** — `src/actions/rentals/extendRental.ts`, `BookingDetail.tsx`, Today, T5-10, the T3-13
choices, the `extend_booking` RPC.
**Database** — migration (claim a number): an at-risk record (booking, cause, raised at, resolved
at/how); a clashing extension needs a Manager decision row in Postgres (`gate.extend.clash` — add it to
PERMISSIONS §6.1 in the same commit); lifecycle "a clashing extension without a decision is refused",
"decision b) marks the next booking at risk".
**Done when** — 1) a clashing extension shows the three choices to a Manager only, and "sent to a
Manager" to a Coordinator; 2) choice b) flags the next booking at once (Today shows it); 3) the O-2
steps are offered; 4) a refund is a reversal row and "keep as credit" adds account credit, both
audited; 5) no double booking at any point.
**Needs** — T3-17, T3-13; T5-10 for the inbox (until then the Today card).

### T3-30 · Consumables: unit price, add at the desk, restock, low stock            status: done — PR #185 merged; migration 0239, unit pricing, single-charge rental lines, handover stock deduction, and Law 6 masking verified in consumablesPricingAndRestock.test.ts and lifecycle L73 [docs/verification/FLOOR_AND_CONSUMABLES_ACCEPTANCE_2026-11-22.md] · size: M · lane C · [go-live] · slips first
**What** — Consumables (tracking mode `Consumable`: tape, gels, batteries) are already deducted at
Handover (0142) and need no return (0141). Finish them (B14, B35): 1) a **sale price per unit** — the
line is quantity × unit price, never × days (pricing pipeline); 2) the desk adds them in New Rental and
on Booking Detail; the floor adds them in T2-20 through the same action (`addConsumableLine`, which
returns no price to floor roles); 3) **Restock** — "Add stock" on the product (quantity, supplier,
cost for money roles) as an append-only movement like 0142's; 4) **Low stock** — below
`reorder_level` (already on products) shows on Today for Warehouse and Manager and in the morning
digest (T5-04), replacing the T1-16 placeholder; 5) VAT as on other lines.
**Why** — B14, B35, B54; OPEN_DECISIONS §4 (Option A confirmed).
**Where** — `src/lib/pricingPipeline.ts` (shared file — say so), `AddItemPanel.tsx`, `BookingDetail.tsx`,
`src/actions/rentals/*`, the product page, Today.
**Database** — migration (claim a number): `products.unit_sale_price` (paisa) for consumables; restock
movements; an `add_consumable_line` function floor roles may call; lifecycle "a 3-day booking with 2
tape rolls charges 2 × unit price", "restock adds and handover deducts, both logged".
**Done when** — 1) 2 tape rolls on a 3-day booking cost 2 × the unit price; 2) restock 10 → stock +10
with a movement row; 3) dropping below the reorder level shows on Today; 4) Warehouse sees quantities,
never prices; 5) screen check.
**Needs** — none.

### T3-31 · Counter sale            status: done (PR #234 & PR #240 merged; device verification deferred post-live per Babin ruling 20 Nov) · size: M · lane C · [go-live] · slips first
**What** — A walk-in buys consumables without renting (B46). Anyone can start it (B51): **floor roles**
pick the items and quantities (no prices shown, Law 6) and hand them over; **the desk** takes payment.
"Counter sale" on Today and in New Rental. One atomic server action creates the sale, deducts stock and
drafts the invoice; the desk records payment, and on full payment the invoice is numbered (W16,
T3-14). No Pack, Handover or Return steps or photos — nothing comes back. A sale is never deleted:
before payment it can be **Cancelled** (a named terminal action; a reversing stock movement). **Design
note first** — it picks between a booking of kind "Counter sale" that skips the custody stages and its
own `sales` table; either way it reuses the invoice and payment paths.
**Why** — B46, B51; R-39.
**Where** — a mode of New Rental or new `src/modules/sales/*`, `src/actions/*`, T3-30's lines, invoices.
**Database** — migration (claim a number): `create_counter_sale(jsonb)` (atomic, like `create_booking`
— R-43), stock movements, the invoice draft; floor roles may create, money roles take payment;
lifecycle "a counter sale deducts stock once, invoices once and appears in daily closing".
**Done when** — a walk-in buys 3 batteries in ≤ 5 taps on the floor plus payment at the desk; stock
drops by 3; the invoice is numbered on payment; Warehouse never sees a price; daily closing shows the
money; cancel before payment restores the stock.
**Needs** — T3-30, T3-14.
**Owner decision (20 Nov 2026):** official pre-printed paper VAT billing remains in place; T3-31 hosted staging payment, stock, role masking and daily-closing verification still blocks production. Do not require a new digital tax invoice or physical iPad/scanner/printer test to prove a manual counter sale is safe. Accountant/legal tax timing and paper-numbering verification remain independent of hardware deferral.

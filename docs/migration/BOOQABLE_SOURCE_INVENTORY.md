# Booqable Source Inventory — what the six-tab contract can and cannot prove

**Status:** read-only inventory. No export was imported, no hosted database was
read, and no client data is stored in this repository.
**Authority:** the CSV contract is fixed by `src/lib/booqableMigration.ts`
(`SOURCE_TABS` and `sourceHeaders`). The gap register is
`docs/migration/source-inventory.json`.
**Lane:** DS-R01, 15 Dec 2026. Prior evidence is labelled DOCUMENTED (copied from
an earlier report, not re-measured here).

---

## 1. The six tabs the product can already read

The migration screen accepts exactly six files. A file is rejected if a required
header is absent, if the snapshot is older than 24 hours, or if it exceeds
20 MB / 50,000 rows (`MAX_SNAPSHOT_BYTES`, `MAX_ROWS`).

| Tab | Exact required headers | Row identity | What the OS derives |
|---|---|---|---|
| `Equipment_Catalog` | `Product ID`, `Name`, `SKU`, `Product Type`, `Tracking Type`, `Archived`, `Base Price NPR (provisional)` | Product ID | Products, bundles, tracking mode, provisional base rate |
| `Customers_Secure` | `Customer ID`, `Name`, `Archived` | Customer ID | Client identity only (no contact columns in the contract) |
| `Stock_Items` | `Stock Item ID`, `Product ID`, `Identifier`, `Status`, `Archived` | Stock Item ID | Serialised units and their parent product |
| `Orders` | `Order ID`, `Order #`, `Status`, `Starts at (ISO)`, `Stops at (ISO)`, `Customer ID` | Order ID | Booking header: number, status, window, client reference |
| `Rental_Plannings` | `Planning ID`, `Order ID`, `Item ID`, `Planning Type`, `Quantity`, `Status`, `Reserved From (ISO)`, `Reserved Till (ISO)` | Planning ID | Reservation windows and reserved quantities |
| `Sync_Status` | `Dataset`, `Last success (NPT)`, `Rows`, `Status` | Dataset | Freshness proof for the other five tabs |

`Customers_Secure` is presented as “Clients” in the UI
(`migrationDatasetLabel`). The filename is kept as exported; the secure export
is not renamed.

### 1.1 What each tab is actually used for

- **Equipment_Catalog** — name/SKU matching to the OS catalogue, archived
  filtering, bundle detection (`Product Type`), serialised vs quantity tracking,
  and the provisional base rate used for the owner's four rate rulings.
- **Customers_Secure** — client matching by folded name. The contract carries
  **no email and no phone**, so the 78 missing-email and 64 missing-phone
  exceptions in the historical baseline cannot be repaired from this file.
- **Stock_Items** — serialised unit identity (`Identifier`), parent product, and
  archived/status filtering. Quantity-tracked products have no rows here; their
  count comes from `Equipment_Catalog` only if the export carries it, which this
  contract does not require.
- **Orders** — booking number, provider status, pickup/return window, client
  reference. It is a **header-only** dataset.
- **Rental_Plannings** — the only place a product and a quantity meet a booking.
  It is a reservation view, not an invoice line: it carries no rate, no days
  billed, no discount, no tax and no total.
- **Sync_Status** — freshness gate. A tab whose last success is older than 24
  hours is treated as stale.

### 1.2 Order statuses the matcher recognises

`started`, `reserved`, `draft`, `concept`, `new` are live; `stopped`,
`archived`, `canceled` are past and never block cutover. A status outside that
list is an exception, not a silent pass.

---

## 2. What the six-tab contract does **not** contain

This is the central finding of DS-R01. The contract can prove catalogue,
client and reservation identity. It **cannot** prove a single rupee of history.

| Missing dataset | Why it matters | Consequence |
|---|---|---|
| Invoice headers | Opening receivable per booking | Cannot derive what a client owed on cutover day |
| Invoice lines | Historical rate × quantity × days, discounts | Cannot verify a historical total, only report it if separately supplied |
| Payments and refunds | Cash actually received | Cannot derive paid-to-date or outstanding |
| Credit notes | Corrections after issue | Cannot reconcile a reduced balance |
| Security deposits | Liability held for a booking | Cannot separate deposit liability from rental receivable |
| Tax / VAT lines | 13% VAT composition | Cannot verify tax or file returns from the export |
| Order line items | Equipment on a specific order | Only inferable from `Rental_Plannings`, which has no money |
| Cancellation metadata | Who cancelled, when, why | `Orders.Status` is a status string, not an audit trail |
| Damage / late fees | Post-return charges | Cannot reconstruct a closed balance that included them |
| Currency / FX | NPR-only assumption | A non-NPR row would be silently mis-scaled |
| Created/updated actors and timestamps | Law 8 provenance | Cannot attribute a historical write |

**`Orders` has no line items and no money columns.** That is not an oversight in
the parser; it is what the contract requires. Any financial reconciliation
therefore needs a **new, owner-produced financial export contract** (section 4).
Absence of a dataset must never be read as zero.

### 2.1 Documented counts (not re-measured in this lane)

These figures come from earlier T9-01 evidence and are repeated only to size the
problem:

- 197 source products, 325 clients, 22 bundles.
- 274 CSV variants, 9 pricing structures, 4 seasonal rulesets.
- 193 new / 4 updated products; 324 new / 1 updated client.
- 153 exception rows: 78 missing email, 64 missing phone, 7 zero base price,
  4 rate discrepancies.

The four rate discrepancies are the ones the owner ruled on 14 Dec 2026
(`APPROVED_RATE_DISPOSITIONS`): Blazar Great Joy → Rs 5,000, BLAZAR MANTIS →
Rs 7,000, Meike → Rs 4,000 (adopt Booqable), NiSi ATHENA → Rs 9,000 (retain OS).
Historical booking and invoice prices are never rewritten by this lane.

---

## 3. Identity tables the migration writes

| Table | Key | Purpose |
|---|---|---|
| `external_refs` | `(provider, entity, external_id)` unique | One local row per provider row. A duplicate is refused (`23505`). |
| `external_invoices` | provider invoice id | Historical total and tax in minor units, separate from the OS invoice ledger. |

A rerun inserts nothing. A mapping that points at a missing local row is a
`DANGLING_MAPPING` blocker in the reconciliation engine, because a mapping the
matcher believes is worse than no mapping at all.

---

## 4. Required financial export contract (owner action)

No live reconciliation can start until the owner produces these files (or
confirms an equivalent API export). Column names are proposals; the requirement
is the data, not the spelling. Amounts must be **integer paisa** or a decimal
string with at most two fractional digits; timestamps must carry an offset.

### 4.1 `Invoices.csv`

`Invoice ID`, `Invoice #`, `Order ID`, `Customer ID`, `Issued at (ISO)`,
`Status`, `Subtotal NPR`, `Tax NPR`, `Total NPR`, `Currency`

- `Status` must map to draft / issued / paid / void.
- `Total` must equal `Subtotal + Tax`; a mismatch is a blocker.
- Rows with `Currency` other than NPR need an explicit FX note.

### 4.2 `Invoice_Lines.csv`

`Line ID`, `Invoice ID`, `Item ID`, `Description`, `Quantity`, `Days`,
`Unit Rate NPR`, `Line Total NPR`, `Discount NPR`

- `Line Total` must equal `Quantity × Days × Unit Rate − Discount` for
  equipment lines; crew and transport lines may use a different formula and must
  say so.
- `Item ID` must exist in `Equipment_Catalog`.

### 4.3 `Payments.csv`

`Payment ID`, `Invoice ID`, `Order ID`, `Customer ID`, `Paid at (ISO)`,
`Amount NPR`, `Type`, `Method`, `Reference`

- `Type` is `payment` or `refund` only.
- A refund may not exceed payments net of earlier refunds.
- A payment may not exceed the invoice total unless it is explicitly an advance;
  advances need their own row and owner ruling.

### 4.4 `Credit_Notes.csv`

`Credit Note ID`, `Invoice ID`, `Issued at (ISO)`, `Amount NPR`, `Reason`

- Credit notes may not exceed the invoice total.
- A void invoice with money still held must be settled by refund or credit.

### 4.5 `Deposits.csv`

`Deposit ID`, `Order ID`, `Required NPR`, `Held NPR`, `Refunded NPR`,
`Status`, `Received at (ISO)`, `Refunded at (ISO)`

- `Refunded` may not exceed `Held`.
- A deposit is a liability. It is **never** subtracted from an invoice
  outstanding amount.

### 4.6 Control totals

Each file must arrive with a row count and a checksum (SHA-256) in a manifest.
The reconciliation engine reports its own fingerprint; the owner compares the
two before accepting a dry run.

---

## 5. `opening_balances` is not a client receivable

The OS already has a table called `public.opening_balances`
(`0214_opening_balances.sql`, `0236_opening_balances_append_only.sql`). It is the
**cash/bank drawer float** at the start of an operational day: one row per
account and date, `numeric(14,2)`, written by the Owner.

It is **not** the migrated client receivable balance. To keep the two from ever
being summed together, every new identifier in this lane is named
`...Receivable...`:

- `BookingReceivable`, `ClientReceivable`
- `OpeningReceivableTotals`, `OpeningReceivableReport`, `OpeningReceivableResult`
- `computeOpeningReceivables`
- report field `openingReceivables`

A migrated receivable must arrive as invoices + payments + credit notes so the
OS derives `outstanding_amount`. It must never be posted into
`opening_balances`.

---

## 6. Coverage against the eight required defect classes

| Required class | Six-tab contract | Extended dataset (section 4) | Where enforced |
|---|---|---|---|
| Duplicate equipment / client identity | Yes | — | `migrationReconciliation.ts` |
| Duplicate SKU | Yes | — | `migrationReconciliation.ts` |
| Wrong quantity | Partly (`Rental_Plannings.Quantity`) | Invoice quantity cross-check | `migrationReconciliation.ts` |
| Missing booking reference | Yes | Payments/credits/deposits/refs | `migrationReconciliation.ts` |
| Pricing difference | Provisional base rate only | Historical line rates | `migrationReconciliation.ts`, four approved dispositions |
| Conflicting reservations | Yes (serial and quantity sweeps) | — | `migrationReconciliation.ts` |
| Unmapped equipment | Yes | Invoice line item refs | `migrationReconciliation.ts` |
| Invalid financial record | **No** | Yes | `migrationReconciliation.ts` |

The first seven classes can be exercised on today's contract. The eighth needs
the financial contract; until then it is a **defined, tested engine waiting for
data**, not a proven live result.

---

## 7. Safety rules for this inventory

1. No real export is committed. The repository carries synthetic fixtures only.
2. No hosted or staging database is read or written by this lane (N-5).
3. The owner's four rate rulings are evidence, not defaults; changing a number
   requires a new dated ruling.
4. A missing dataset is reported as missing, never as zero.
5. Historical booking and invoice prices are reported, never rewritten.

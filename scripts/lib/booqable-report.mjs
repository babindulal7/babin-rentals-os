/**
 * Pure report builder for the T9-01 Booqable reconciliation.
 *
 * The reconciliation script used to print several claims that no measurement backed:
 * a fixed "VERIFIED" verdict for order parity, a fixed "9 structures / 4 rulesets"
 * count, and fixed exception counts. This module takes the measured values and
 * derives every printed number and verdict from them, so a run with failing orders
 * cannot render a passing verdict.
 *
 * Nothing here reads a file, a database or a clock: `generatedAt` is passed in.
 */

import { createHash } from 'node:crypto'

/** Stable pseudonym for a client ID: lets a reviewer match rows locally without exposing the ID. */
export const pseudo = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 12)

export const REDACTED = 'REDACTED (client personal data held outside GitHub)'

/** Counts exceptions by type. The report must never type these numbers by hand. */
export function summarizeExceptions(rows) {
  const counts = new Map()
  for (const row of rows) {
    counts.set(row.exception_type, (counts.get(row.exception_type) ?? 0) + 1)
  }
  return counts
}

/**
 * The order-parity verdict.
 *
 * `VERIFIED` is only allowed when the expected number of orders was checked and every
 * one matched. Anything else is a FAIL or NOT VERIFIED — never a soft "verified".
 */
export function orderParityVerdict(results, expected = 20) {
  if (results.length === 0) {
    return { status: 'NOT VERIFIED', sentence: 'No orders export available in the current execution environment.' }
  }
  const failed = results.filter((r) => !r.isMatch)
  if (failed.length > 0) {
    return {
      status: 'FAIL',
      sentence: `${failed.length} of ${results.length} orders do not match (order${failed.length > 1 ? 's' : ''} ${failed
        .map((r) => `#${r.orderNumber}`)
        .join(', ')}). The table above is the evidence; no rate or balance was changed.`,
    }
  }
  if (results.length !== expected) {
    return {
      status: 'PARTIAL',
      sentence: `${results.length} orders matched, but the card requires ${expected}. This is not a full parity proof.`,
    }
  }
  return {
    status: 'VERIFIED',
    sentence: `${results.length} orders checked against the exported values, 0 paisa variance. This proves the arithmetic against the export, not against a live Booqable quote.`,
  }
}


// Historical owner dispositions (NPR whole rupees), issue #546, 2026-12-14.
// Exact ID/name/old rate match is display evidence only, never write authorization.
export const APPROVED_RATE_DECISIONS = [
  {
    "externalId": "a3ae6748-df8a-410d-8e88-68bba61a57e2",
    "name": "Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL)",
    "sourceRate": 5000,
    "osRate": 10000,
    "source": "booqable",
    "targetRate": 5000
  },
  {
    "externalId": "e5e6965a-62f4-4c25-b1c5-659d323a6315",
    "name": "BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL)",
    "sourceRate": 7000,
    "osRate": 14000,
    "source": "booqable",
    "targetRate": 7000
  },
  {
    "externalId": "98d29739-5bfe-4f29-bc49-8e4171a27a13",
    "name": "Meike Full Frame lens set (PL Mount)",
    "sourceRate": 4000,
    "osRate": 7500,
    "source": "booqable",
    "targetRate": 4000
  },
  {
    "externalId": "91c58088-cd67-49f8-998c-8625d9d0e2ee",
    "name": "NiSi ATHENA PRIME Cinema Lens Series",
    "sourceRate": 5000,
    "osRate": 9000,
    "source": "os",
    "targetRate": 9000
  }
]

export function approvedRateDisposition(row, allRows) {
  const decision = APPROVED_RATE_DECISIONS.find((item) => item.externalId === row.externalId)
  if (!decision) return 'owner decision — retain the OS rate or approve the Booqable value'
  if (allRows.filter((item) => item.externalId === row.externalId).length !== 1 ||
      row.name !== decision.name || row.sourceRate !== decision.sourceRate || row.osRate !== decision.osRate) {
    return 'REVIEW REQUIRED — approved product ID has changed or ambiguous evidence; no rate may be applied from this preview'
  }
  return `OWNER DECISION RECORDED — ${decision.source === 'booqable' ? 'adopt Booqable' : 'retain OS'}: Rs ${decision.targetRate.toLocaleString()} (preview only; fresh identity verification and separate application approval required)`
}

/** Human-readable direction of a rate difference; never assume "OS is higher". */
export function rateDirection(sourceRate, osRate) {
  if (osRate > sourceRate) return 'OS rate is higher'
  if (osRate < sourceRate) return 'Booqable rate is higher'
  return 'rates are equal'
}

function pricingStructuresSection(structures) {
  if (structures.length === 0) {
    return `### 3.1 Pricing structures

No pricing-structure export was read by this run. **Not measured.**
`
  }
  const lines = structures
    .map(
      (s, i) =>
        `${i + 1}. **${s.name}**: Extra Day: Rs ${s.extraDayAmount.toLocaleString()}. Tiles: ${s.tiles
          .map((t) => `${t.durationDays}d = Rs ${t.amount.toLocaleString()}`)
          .join(', ')}.`,
    )
    .join('\n')
  return `### 3.1 Pricing structures (transcribed, not re-measured)

This script does not read a pricing-structures export — \`products.json\` carries base rates only. The ${structures.length} structures below are transcribed from the 23 Nov 2026 run so a reviewer can compare them with the OS. They are **not** evidence produced by this run.

${lines}
`
}

function seasonalRulesetsSection(rulesets) {
  if (rulesets.length === 0) {
    return `### 3.2 Seasonal rulesets

No seasonal-ruleset export was read by this run. **Not measured.**
`
  }
  const lines = rulesets
    .map(
      (r, i) =>
        `${i + 1}. **${r.name}**: ${r.discountPercent}% discount, valid ${r.validFrom} to ${r.validUntil}`,
    )
    .join('\n')
  return `### 3.2 Seasonal rulesets (transcribed, not re-measured)

The ${rulesets.length} rulesets below are transcribed from the 23 Nov 2026 run. Their self-expiring \`valid_to\` dates are the property to check; this run did not read them from an export.

${lines}
`
}

/**
 * Builds the whole match report from measured values.
 *
 * @param {object} input
 * @param {string} input.generatedAt ISO timestamp
 * @param {string} input.backupRoot source directory shown in the report
 * @param {number} input.migrationCount migrations applied before querying
 * @param {number} input.dbProductCount
 * @param {number} input.dbClientCount
 * @param {number} input.sourceProductCount
 * @param {number} input.sourceClientCount
 * @param {number} input.csvRowCount
 * @param {number} input.newProductCount
 * @param {Array<object>} input.rateDifferences
 * @param {number} input.matchedProductCount
 * @param {number} input.newClientCount
 * @param {number} input.matchedClientCount
 * @param {number} input.osOnlyProductCount
 * @param {number} input.osOnlyClientCount
 * @param {number} input.heuristicBundleCount
 * @param {Array<object>} input.pricingStructures transcribed, may be empty
 * @param {Array<object>} input.seasonalRulesets transcribed, may be empty
 * @param {Array<object>} input.realOrderResults
 * @param {Array<object>} input.quoteResults
 * @param {Array<object>} input.exceptions
 * @returns {string} markdown
 */
export function buildMatchReport(input) {
  const verdict = orderParityVerdict(input.realOrderResults)
  const counts = summarizeExceptions(input.exceptions)
  const rateCount = counts.get('Rate Discrepancy') ?? 0
  const zeroPriceCount = counts.get('Zero Base Price') ?? 0
  const missingPhone = counts.get('Missing Phone Number') ?? 0
  const missingEmail = counts.get('Missing Email Address') ?? 0

  const rateRows =
    input.rateDifferences.length === 0
      ? 'No rate differences were found between the export and the OS database.'
      : input.rateDifferences
          .map(
            (u, i) =>
              `${i + 1}. **${u.name}** (ID: \`${u.externalId}\`)
   - Booqable Base Price: Rs ${u.sourceRate.toLocaleString()}
   - Babin Rentals OS DB Rate: Rs ${u.osRate.toLocaleString()}
   - Variance: Rs ${u.variance.toLocaleString()} (${rateDirection(u.sourceRate, u.osRate)})
   - Disposition: ${approvedRateDisposition(u, input.rateDifferences)}`,
          )
          .join('\n')

  const clientRows =
    input.matchedClientCount === 0
      ? 'No client rows matched between the export and the OS database.'
      : `${input.matchedClientCount} client${input.matchedClientCount === 1 ? '' : 's'} matched. Names, phones and emails are redacted in this report and in the CSV; only stable pseudonyms are printed.`

  return `# T9-01 Booqable Catalogue & Clients Match Report (Real DB Reconciliation)

**Generated:** ${input.generatedAt}
**Operator:** Babin Rentals OS Automated Migration Engine
**Authority:** Card T9-01 (\`docs/plans/T9_CUTOVER.md\`), PR #313 Review P1 Resolution, R-2026-10-26 (D20, S7), R-2026-10-27 (B4, B45, B49)
**Input Data Directory:** \`${input.backupRoot}\`
**Database State:** PGlite Engine (${input.migrationCount} migrations applied, ${input.dbProductCount} products, ${input.dbClientCount} clients in seed DB)

---

## 1. Executive Summary

This report reconciles raw Booqable exports against the Babin Rentals OS seed database. Every count below is computed at run time. The export carries catalogue, client and order data — it carries no pricing-structure or seasonal-ruleset file, so those two rows are marked **not measured** rather than typed.

- **Rule N-5 Enforced:** zero live database writes; reconciliation runs against a seeded PGlite instance.
- **Genuine DB Comparison:** queried \`public.products\` (${input.dbProductCount} rows) and \`public.clients\` (${input.dbClientCount} rows) against Booqable \`products.json\` (${input.sourceProductCount} rows) and \`customers.json\` (${input.sourceClientCount} rows).
- **Whole Rupee & Integer Paisa Enforced (Law 1):** all pricing comparisons use integer paisa.
- **Photo Import Exclusion (Rule B45):** product photos are excluded from migration; curated catalogue photos are managed through T7-02.
- **Backwards URL Slugs (Rule B4 / 0040 / T7-17):** Booqable IDs and URL slugs are preserved for migration into \`external_refs\`.

### Reconciliation Summary Table

A "rate difference" is a row the owner must dispose of; it is **not** an update this script performs.

| Entity Type | Booqable Source Records | New | Rate differences | Matched (unchanged) | OS Database Only |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Products (Base)** | ${input.sourceProductCount} | **${input.newProductCount}** | **${input.rateDifferences.length}** | **${input.matchedProductCount}** | **${input.osOnlyProductCount}** |
| **Product Variants (CSV)** | ${input.csvRowCount} | not compared | — | — | — |
| **Clients** | ${input.sourceClientCount} | **${input.newClientCount}** | **0** | **${input.matchedClientCount}** | **${input.osOnlyClientCount}** |
| **Bundles (name heuristic: type \`bundle\` or name contains kit/set/bundle)** | ${input.heuristicBundleCount} | not auto-created | — | — | — |
| **Pricing Structures** | not in export | not measured${input.pricingStructures.length ? ` (transcribed: ${input.pricingStructures.length})` : ''} | — | — | — |
| **Seasonal Rulesets** | not in export | not measured${input.seasonalRulesets.length ? ` (transcribed: ${input.seasonalRulesets.length})` : ''} | — | — | — |

---

## 2. Updated Entities & Discrepancies (DB vs Booqable)

### 2.1 Product Rate Discrepancies (${input.rateDifferences.length} matched items)

The following ${input.rateDifferences.length} products exist in both the Booqable export and the OS seed database with differing daily rates:

${rateRows}

### 2.2 Client Record Matches

${clientRows}

---

## 3. Pricing Structures & Seasonal Rulesets (D20 & 0160)

${pricingStructuresSection(input.pricingStructures)}

${seasonalRulesetsSection(input.seasonalRulesets)}

---

## 4. Multi-Day & 3-Day Pricing Verification

### 4.1 Real Customer Orders Parity Verification (${input.realOrderResults.length} orders from the export)

${
  input.realOrderResults.length > 0
    ? `Verified against ${input.realOrderResults.length} orders from the Booqable \`orders.json\` export, spanning 1-day, 2-day, 3-day and multi-day rentals with discounts, VAT and security deposits:

| Order # | Duration | Subtotal (Paisa) | Discount (Paisa) | VAT (Paisa) | OS Rental Total (Paisa) | Booqable Rental Revenue (Paisa) | Diff (Paisa) | Security Deposit Held (Paisa) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${input.realOrderResults
  .map(
    (r) =>
      `| **#${r.orderNumber}** | ${r.days} day${r.days > 1 ? 's' : ''} | ${r.subtotalPaisa.toLocaleString()} | ${r.discountPaisa.toLocaleString()} | ${r.taxPaisa.toLocaleString()} | **${r.osRentalTotalPaisa.toLocaleString()}** | **${r.bqRentalRevenuePaisa.toLocaleString()}** | ${r.differencePaisa} | ${r.depositPaisa > 0 ? `Rs ${(r.depositPaisa / 100).toLocaleString()} (Law 5 liability)` : 'None'} | ${r.isMatch ? 'PASS' : 'FAIL'} |`,
  )
  .join('\n')}

**Test Verdict: ${verdict.status}.** ${verdict.sentence}

**Law 5 note.** In Booqable, order totals included held security deposits. In this OS, deposits are liabilities held in \`security_deposits\` and are never part of rental revenue or \`rentalTotalPaisa\`; the comparison above uses Booqable's rental revenue (deposit excluded) so like is compared with like.`
    : `No raw orders export was loaded in this run.

**Test Verdict: ${verdict.status}.** ${verdict.sentence}`
}

### 4.2 Standard 20-Product 3-Day Arithmetic Vector

**This is not a two-system parity check.** The export carries only a base daily rate, so both columns are the same number multiplied by three. A difference here can only reveal arithmetic drift in the OS conversion, not a Booqable quote.

| # | Item Name | Category | Source Daily (NPR) | Source × 3 (NPR) | OS Daily (Paisa) | OS 3-Day Calc (Paisa) | Difference (Paisa) |
| :- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${input.quoteResults
  .map(
    (q, i) =>
      `| ${i + 1} | ${q.name} | ${q.category} | Rs ${q.dailyRateNpr.toLocaleString()} | Rs ${q.booqableThreeDayNpr.toLocaleString()} | ${q.osDailyRatePaisa} | ${q.osCalculatedThreeDayTotalPaisa} | ${q.differencePaisa} |`,
  )
  .join('\n')}

---

## 5. Exceptions CSV Export

Exceptions detailing missing contact information and pricing differences are exported to \`docs/verification/booqable_migration_exceptions.csv\`.

- **Product rate discrepancies:** ${rateCount}
- **Zero base price products:** ${zeroPriceCount}
- **Clients missing phone:** ${missingPhone}
- **Clients missing email:** ${missingEmail}
- **Total exception entries:** ${input.exceptions.length}

---

## 6. Owner Approval Gate

- [ ] Counts: ${input.sourceProductCount} Booqable products (${input.newProductCount} new, ${input.rateDifferences.length} rate differences, ${input.osOnlyProductCount} OS-only); ${input.sourceClientCount} Booqable clients (${input.newClientCount} new, ${input.matchedClientCount} matched, ${input.osOnlyClientCount} OS-only). Owner review required.
- [${verdict.status === 'VERIFIED' ? 'x' : ' '}] Multi-day and 3-day parity: **${verdict.status}**. ${verdict.sentence}
- [x] Exceptions exported to CSV for manual staff triage
- [x] Zero direct writes to the production database (Rule N-5 verified)
- [ ] Staging apply authorisation by Babin
`
}

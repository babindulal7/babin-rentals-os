/**
 * DS-06 regression tests for the T9-01 report builder.
 *
 * These pin the property the old generator lacked: a verdict or count that is not
 * derived from a measurement must not be printed. In particular, a failing order
 * can never produce "VERIFIED", and the pricing-structure/ruleset counts come from
 * the transcribed arrays, not from a typed "9" and "4".
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMatchReport,
  orderParityVerdict,
  rateDirection,
  summarizeExceptions,
} from './lib/booqable-report.mjs'

const order = (orderNumber, isMatch = true) => ({
  orderNumber,
  days: 3,
  subtotalPaisa: 100_000,
  discountPaisa: 0,
  taxPaisa: 13_000,
  depositPaisa: 0,
  osRentalTotalPaisa: 113_000,
  bqRentalRevenuePaisa: isMatch ? 113_000 : 114_000,
  differencePaisa: isMatch ? 0 : 1_000,
  isMatch,
})

const structures = [
  {
    name: 'Test Daily',
    extraDayAmount: 2_000,
    tiles: [
      { durationDays: 1, amount: 5_000 },
      { durationDays: 3, amount: 9_500 },
    ],
  },
  {
    name: 'Test Weekly',
    extraDayAmount: 1_500,
    tiles: [
      { durationDays: 1, amount: 3_500 },
      { durationDays: 2, amount: 5_500 },
    ],
  },
]

const rulesets = [
  { name: 'TEST25', discountPercent: 10, validFrom: '2027-06-01', validUntil: '2027-08-31' },
  { name: 'TEST NEW YEAR', discountPercent: 15, validFrom: '2027-04-10', validUntil: '2027-04-20' },
  { name: 'TEST CHRISTMAS', discountPercent: 8, validFrom: '2027-12-28', validUntil: '2028-01-05' },
]

function input(overrides = {}) {
  return {
    generatedAt: '2026-12-14T00:00:00.000Z',
    backupRoot: 'C:/synthetic/export',
    migrationCount: 295,
    dbProductCount: 70,
    dbClientCount: 40,
    sourceProductCount: 4,
    sourceClientCount: 2,
    csvRowCount: 6,
    newProductCount: 1,
    rateDifferences: [
      { name: 'Blazar Great Joy', externalId: 'p1', sourceRate: 5_000, osRate: 10_000, variance: 5_000 },
      { name: 'Meike Full Frame', externalId: 'p2', sourceRate: 9_000, osRate: 7_500, variance: 1_500 },
    ],
    matchedProductCount: 1,
    newClientCount: 1,
    matchedClientCount: 1,
    osOnlyProductCount: 0,
    osOnlyClientCount: 0,
    heuristicBundleCount: 2,
    pricingStructures: structures,
    seasonalRulesets: rulesets,
    realOrderResults: Array.from({ length: 20 }, (_, i) => order(100 + i)),
    quoteResults: [
      {
        name: 'Alpha',
        category: 'Bulk',
        dailyRateNpr: 1_000,
        booqableThreeDayNpr: 3_000,
        osDailyRatePaisa: 100_000,
        osCalculatedThreeDayTotalPaisa: 300_000,
        differencePaisa: 0,
        isMatch: true,
      },
    ],
    exceptions: [
      { entity_type: 'product', exception_type: 'Rate Discrepancy' },
      { entity_type: 'product', exception_type: 'Rate Discrepancy' },
      { entity_type: 'product', exception_type: 'Zero Base Price' },
      { entity_type: 'client', exception_type: 'Missing Email Address' },
    ],
    ...overrides,
  }
}

test('an empty orders export is NOT VERIFIED, never a pass', () => {
  const verdict = orderParityVerdict([])
  assert.equal(verdict.status, 'NOT VERIFIED')
  assert.match(verdict.sentence, /no orders export/i)
})

test('one mismatched order is a FAIL and names it', () => {
  const results = Array.from({ length: 20 }, (_, i) => order(100 + i, i !== 7))
  const verdict = orderParityVerdict(results)
  assert.equal(verdict.status, 'FAIL')
  assert.match(verdict.sentence, /1 of 20/)
  assert.match(verdict.sentence, /#107/)
})

test('fewer than the required 20 orders is PARTIAL, not VERIFIED', () => {
  const verdict = orderParityVerdict(Array.from({ length: 10 }, (_, i) => order(i)))
  assert.equal(verdict.status, 'PARTIAL')
  assert.match(verdict.sentence, /requires 20/)
})

test('20 matching orders is VERIFIED', () => {
  assert.equal(orderParityVerdict(Array.from({ length: 20 }, (_, i) => order(i))).status, 'VERIFIED')
})

test('rate direction is computed, never assumed', () => {
  assert.equal(rateDirection(5_000, 10_000), 'OS rate is higher')
  assert.equal(rateDirection(9_000, 7_500), 'Booqable rate is higher')
  assert.equal(rateDirection(5_000, 5_000), 'rates are equal')
})

test('exception counts come from the rows', () => {
  const counts = summarizeExceptions(input().exceptions)
  assert.equal(counts.get('Rate Discrepancy'), 2)
  assert.equal(counts.get('Zero Base Price'), 1)
  assert.equal(counts.get('Missing Email Address'), 1)
})

test('a passing report derives its summary, structure and exception counts', () => {
  const report = buildMatchReport(input())

  assert.match(report, /\*\*Test Verdict: VERIFIED\.\*\*/)
  assert.match(report, /\| \*\*Products \(Base\)\*\* \| 4 \| \*\*1\*\* \| \*\*2\*\* \| \*\*1\*\* \| \*\*0\*\* \|/)
  assert.match(report, /transcribed: 2/)
  assert.match(report, /transcribed: 3/)
  assert.match(report, /The 2 structures below/)
  assert.match(report, /The 3 rulesets below/)
  assert.match(report, /- \*\*Product rate discrepancies:\*\* 2/)
  assert.match(report, /- \*\*Zero base price products:\*\* 1/)
  assert.match(report, /- \*\*Clients missing email:\*\* 1/)
  assert.match(report, /- \*\*Total exception entries:\*\* 4/)
  assert.match(report, /\*\*Meike Full Frame\*\*/)
  assert.match(report, /Booqable rate is higher/)
  assert.match(report, /not auto-created/)
  assert.match(report, /not a two-system parity check/i)
})

test('a failing order can never render a VERIFIED report', () => {
  const results = Array.from({ length: 20 }, (_, i) => order(100 + i, i !== 7))
  const report = buildMatchReport(input({ realOrderResults: results }))

  assert.match(report, /\*\*Test Verdict: FAIL\.\*\*/)
  assert.doesNotMatch(report, /\*\*Test Verdict: VERIFIED\.\*\*/)
  assert.match(report, /- \[ \] Multi-day and 3-day parity: \*\*FAIL\*\*/)
})

test('no orders renders NOT VERIFIED in both places', () => {
  const report = buildMatchReport(input({ realOrderResults: [] }))
  assert.match(report, /\*\*Test Verdict: NOT VERIFIED\.\*\*/)
  assert.match(report, /- \[ \] Multi-day and 3-day parity: \*\*NOT VERIFIED\*\*/)
})

test('no structures or rulesets renders NOT MEASURED, not a typed count', () => {
  const report = buildMatchReport(input({ pricingStructures: [], seasonalRulesets: [] }))
  assert.match(report, /No pricing-structure export was read by this run\. \*\*Not measured\.\*\*/)
  assert.match(report, /No seasonal-ruleset export was read by this run\. \*\*Not measured\.\*\*/)
  assert.doesNotMatch(report, /transcribed: 0/)
})

const approvedRows = [
  { externalId: 'a3ae6748-df8a-410d-8e88-68bba61a57e2', name: 'Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL)', sourceRate: 5000, osRate: 10000, variance: 5000 },
  { externalId: 'e5e6965a-62f4-4c25-b1c5-659d323a6315', name: 'BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL)', sourceRate: 7000, osRate: 14000, variance: 7000 },
  { externalId: '98d29739-5bfe-4f29-bc49-8e4171a27a13', name: 'Meike Full Frame lens set (PL Mount)', sourceRate: 4000, osRate: 7500, variance: 3500 },
  { externalId: '91c58088-cd67-49f8-998c-8625d9d0e2ee', name: 'NiSi ATHENA PRIME Cinema Lens Series', sourceRate: 5000, osRate: 9000, variance: 4000 },
]

test('approved dispositions use the exact external IDs and approved rates, preview only', () => {
  const expected = ['adopt Booqable: Rs 5,000', 'adopt Booqable: Rs 7,000', 'adopt Booqable: Rs 4,000', 'retain OS: Rs 9,000']
  const report = buildMatchReport(input({ rateDifferences: approvedRows }))
  for (const text of expected) assert.ok(report.includes(text))
  assert.equal((report.match(/OWNER DECISION RECORDED/g) ?? []).length, 4)
  assert.match(report, /separate application approval required/)
})

test('changed prices or product names require review despite a known external ID', () => {
  for (const row of [{ ...approvedRows[0], sourceRate: 6000 }, { ...approvedRows[0], osRate: 12000 }, { ...approvedRows[0], name: 'Different name' }]) {
    const report = buildMatchReport(input({ rateDifferences: [row] }))
    assert.match(report, /REVIEW REQUIRED/)
    assert.doesNotMatch(report, /OWNER DECISION RECORDED/)
  }
})

test('duplicated discrepancy IDs cannot be treated as approved', () => {
  const report = buildMatchReport(input({ rateDifferences: [approvedRows[0], approvedRows[0]] }))
  assert.equal((report.match(/REVIEW REQUIRED/g) ?? []).length, 2)
  assert.doesNotMatch(report, /OWNER DECISION RECORDED/)
})

test('a matching name without the approved external ID cannot inherit the decision', () => {
  const report = buildMatchReport(input({ rateDifferences: [{ ...approvedRows[0], externalId: 'unknown-id' }] }))
  assert.match(report, /owner decision — retain the OS rate or approve the Booqable value/)
  assert.doesNotMatch(report, /OWNER DECISION RECORDED/)
})

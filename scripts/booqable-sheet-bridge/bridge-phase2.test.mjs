// Bridge audit Phase 2 (BR-03, BR-04, BR-05, BR-07), 2026-12-22. Synthetic rows only: the order
// shapes copy the amounts of the real exceptions, never their IDs, numbers or clients.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { discrepancyRegister, orderLinesOnly, datasetFreshness, dashboardHealth, syncAlerts, cutoffLagHours, mergePage, nextCheckpoint, publishEligibility } from './bridge-invariants.mjs'

const AT = '2026-12-22T05:10:00+05:45'
const o = (n, status, total, paid, due) => ({ id: `syn-${n}`, number: `S${n}`, status, total, paid, due, currency: 'NPR' })

// Same amounts as the 13 orders read on 22 Dec (Orders sync 04:43:51 NPT), synthetic IDs.
const SHAPES = [
  o(1, 'reserved', '11526', '0', '22726'),   // like #1674
  o(2, 'draft', '15029', '0', '40029'),      // like #1476
  o(3, 'canceled', '12147.5', '0', '12147.5'), // like #713
  o(4, 'canceled', '70000', '70000', '-70000'),
  o(5, 'canceled', '12000', '12000', '-12000'),
  o(6, 'canceled', '8500', '1000', '-1000'),
  o(7, 'canceled', '8500', '5000', '-5000'),
  o(8, 'canceled', '5085', '5085', '-5085'),
  o(9, 'canceled', '1500', '1000', '-1000'),
  o(10, 'canceled', '2260', '2260', '-2260'),
  o(11, 'stopped', '57483.1', '57500', '-16.9'),
  o(12, 'stopped', '1000', '2000', '-1000'),
  o(13, 'stopped', '18500', '19000', '-500'),
]

test('BR-03 register: every shape gets one row in whole paisa, nothing netted', () => {
  const { rows, sums } = discrepancyRegister(SHAPES, AT)
  assert.equal(rows.length, 13)
  const by = Object.fromEntries(rows.map((r) => [r.order_number, r]))
  assert.equal(by.S1.unexplained_gap_paisa, 1120000)
  assert.equal(by.S1.gross_receivable_paisa, 2272600)
  assert.equal(by.S2.unexplained_gap_paisa, 2500000)
  assert.equal(by.S3.category, 'CANCELED_WITH_DUE')
  assert.equal(by.S3.held_on_cancelled_paisa, 0)
  assert.equal(by.S11.client_credit_paisa, 1690)
  assert.equal(by.S11.category, 'OVERPAID')
  // the seven cancelled-and-paid orders hold Rs 96,345
  const held = rows.filter((r) => r.category === 'CANCELED_BUT_PAID')
  assert.equal(held.length, 7)
  assert.equal(held.reduce((s, r) => s + r.held_on_cancelled_paisa, 0), 9634500)
  // credits and receivables stay separate sums; a credit never reduces another order's receivable
  assert.equal(sums.client_credit_paisa, 1690 + 100000 + 50000)
  assert.equal(sums.gross_receivable_paisa, 2272600 + 4002900)
  // deposits, refunds and cancellation charges are unknown, not zero
  for (const r of rows) { assert.equal(r.deposit_paisa, null); assert.equal(r.refund_paisa, null); assert.equal(r.cancellation_charge_paisa, null) }
})

test('BR-03: a cancelled order with total above paid is not a receivable (Booqable due = -paid)', () => {
  const { rows } = discrepancyRegister([o(6, 'canceled', '8500', '1000', '-1000')], AT)
  assert.equal(rows[0].gross_receivable_paisa, 0)
  assert.equal(rows[0].client_credit_paisa, 0)
  assert.equal(rows[0].held_on_cancelled_paisa, 100000)
})

test('BR-03: a clean order is not listed; VAT-inclusive totals are taken as they are', () => {
  const { rows } = discrepancyRegister([o(20, 'started', '11300', '5000', '6300')], AT)
  assert.equal(rows.length, 0)
})

test('BR-03: a partial refund that lowers paid keeps due = total - paid and is not flagged', () => {
  const { rows, sums } = discrepancyRegister([o(21, 'stopped', '10000', '7000', '3000')], AT)
  assert.equal(rows.length, 0)
  assert.equal(sums.gross_receivable_paisa, 300000)
})

test('BR-03: a sub-paisa amount is unreadable, never rounded', () => {
  const { rows } = discrepancyRegister([o(22, 'stopped', '100.005', '0', '100.005')], AT)
  assert.equal(rows[0].category, 'UNREADABLE_AMOUNT')
})

const NOW = '2026-12-22T00:00:00Z'
const fresh = (name, extra = {}) => ({ name, lastSuccessAt: '2026-12-21T23:00:00Z', lastAttemptAt: '2026-12-21T23:00:00Z', lastAttemptOk: true, sourceCount: 10, destinationCount: 10, discrepancies: 0, maxAgeHours: 6, ...extra })

test('BR-05: each state is detected from its own fields', () => {
  assert.equal(datasetFreshness(fresh('a'), NOW).state, 'OK')
  assert.equal(datasetFreshness(fresh('a', { lastSuccessAt: '2026-12-19T13:42:00Z', lastAttemptAt: '2026-12-19T13:42:00Z' }), NOW).state, 'STALE')
  assert.equal(datasetFreshness(fresh('a', { lastAttemptAt: '2026-12-21T23:30:00Z', lastAttemptOk: false }), NOW).state, 'FAILED')
  assert.equal(datasetFreshness(fresh('a', { destinationCount: 6 }), NOW).state, 'PARTIAL')
  assert.equal(datasetFreshness(fresh('a', { discrepancies: 2 }), NOW).state, 'UNRECONCILED')
  assert.equal(datasetFreshness(fresh('a', { sourceCount: undefined }), NOW).state, 'UNKNOWN')
  assert.equal(datasetFreshness(fresh('a', { lastSuccessAt: null }), NOW).state, 'UNKNOWN')
})

test('BR-05: an Orders OK is not shown as OK while a report it feeds is stale (22 Dec shape)', () => {
  const h = dashboardHealth([
    fresh('Orders'),
    fresh('Rental_Line_Items', { sourceCount: 47298, destinationCount: 47298 }),
    fresh('Data_Health', { lastSuccessAt: '2026-12-19T07:57:00Z', lastAttemptAt: '2026-12-19T07:57:00Z', dependsOn: ['Orders', 'Rental_Line_Items'] }),
    fresh('Report_Daily_BS', { lastSuccessAt: '2026-11-23T16:12:47Z', lastAttemptAt: '2026-11-23T16:12:47Z', maxAgeHours: 26, dependsOn: ['Orders'] }),
    fresh('Dashboard', { dependsOn: ['Orders', 'Data_Health'] }),
  ], NOW)
  assert.equal(h.overall, 'NOT HEALTHY')
  const shown = Object.fromEntries(h.rows.map((r) => [r.name, r.shown_state]))
  assert.equal(shown.Orders, 'OK')
  assert.equal(shown.Report_Daily_BS, 'STALE')
  assert.equal(shown.Dashboard, 'DEPENDENCY_NOT_OK')
})

test('BR-05: every row carries last success, last attempt, both counts and the discrepancy count', () => {
  const r = dashboardHealth([fresh('Orders')], NOW).rows[0]
  for (const k of ['last_success_at', 'last_attempt_at', 'source_count', 'destination_count', 'discrepancy_count', 'age_hours']) assert.ok(k in r, k)
  assert.equal(dashboardHealth([fresh('Orders')], NOW).overall, 'HEALTHY')
})

test('BR-04: alerts fire for failed, stale and stuck runs, and are stable across re-evaluation', () => {
  const sets = [
    fresh('Orders'),
    fresh('Rental_Plannings', { lastAttemptAt: '2026-12-21T23:40:00Z', lastAttemptOk: false }),
    fresh('Report_Daily_BS', { lastSuccessAt: '2026-11-23T16:12:47Z', lastAttemptAt: '2026-11-23T16:12:47Z' }),
    fresh('Rental_Line_Items', { runningSince: '2026-12-21T22:00:00Z' }),
  ]
  const a = syncAlerts(sets, NOW)
  assert.deepEqual(a.map((x) => `${x.name} ${x.kind}`).sort(), ['Rental_Line_Items STUCK_RUN', 'Rental_Plannings FAILED', 'Report_Daily_BS STALE'])
  assert.deepEqual(syncAlerts(sets, NOW).map((x) => x.key), a.map((x) => x.key))
})

test('BR-04: the 22 Dec line publish lags its window cutoff by about 9 hours', () => {
  assert.equal(cutoffLagHours('2026-12-21T13:39:10Z', '2026-12-21T22:43:22Z'), 9.1)
})

test('BR-07: an interrupted sync resumes from the old checkpoint and a replay adds nothing', () => {
  let stage = new Map()
  const p1 = [{ id: 'l1', order_id: 'syn-1', updated_at: '2026-12-21T10:00:00Z' }, { id: 'l2', order_id: 'syn-1', updated_at: '2026-12-21T10:01:00Z' }]
  stage = mergePage(stage, p1)
  // run dies before page 2: checkpoint stays put
  assert.equal(nextCheckpoint('2026-12-20T00:00:00Z', { complete: false, errors: 1, windowEnd: '2026-12-21T13:39:10Z' }), '2026-12-20T00:00:00Z')
  // resume replays page 1, then page 2 with a duplicate bulk line repeated in the same page
  stage = mergePage(stage, p1)
  stage = mergePage(stage, [{ id: 'l3', order_id: 'syn-2', updated_at: '2026-12-21T11:00:00Z' }, { id: 'l3', order_id: 'syn-2', updated_at: '2026-12-21T11:00:00Z' }])
  assert.equal(stage.size, 3)
  const elig = publishEligibility({ header: ['id', 'order_id'], rows: [...stage.values()], idKey: 'id', sourceCount: 3, windowComplete: true, refs: [{ key: 'order_id', ids: new Set(['syn-1', 'syn-2']) }] })
  assert.equal(elig.eligible, true)
  assert.equal(nextCheckpoint('2026-12-20T00:00:00Z', { complete: true, errors: 0, windowEnd: '2026-12-21T13:39:10Z' }), '2026-12-21T13:39:10Z')
})

test('O-89: an unpaid deposit that fills the gap leaves the receivable and is reported as a deposit', () => {
  const { rows, sums } = discrepancyRegister([
    { id: 'syn-d1', number: 9001, status: 'reserved', total: '11526', paid: '0', due: '22726', deposit: '11200', depositPaid: '0' },
  ], 'T')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].category, 'DUE_INCLUDES_UNPAID_DEPOSIT')
  assert.equal(rows[0].deposit_unpaid_paisa, 1120000)
  assert.equal(rows[0].gross_receivable_paisa, 1152600)
  assert.equal(rows[0].unexplained_gap_paisa, 0)
  assert.equal(sums.deposit_unpaid_paisa, 1120000)
})

test('O-89: without deposit fields, or with a deposit that does not match, the gap stays unexplained', () => {
  const { rows } = discrepancyRegister([
    { id: 'syn-d2', number: 9002, status: 'reserved', total: '11526', paid: '0', due: '22726' },
    { id: 'syn-d3', number: 9003, status: 'draft', total: '15029', paid: '0', due: '40029', deposit: '20000', depositPaid: '0' },
  ], 'T')
  assert.deepEqual(rows.map((r) => r.category), ['DUE_NOT_TOTAL_MINUS_PAID', 'DUE_NOT_TOTAL_MINUS_PAID'])
  assert.equal(rows[0].deposit_paisa, null)
  assert.equal(rows[1].deposit_paisa, 2000000)
  assert.equal(rows[1].unexplained_gap_paisa, 2500000)
})

test('O-93/F-31: only order lines count; cart and document lines are reported, not dropped silently', () => {
  const { lines, excluded } = orderLinesOnly([
    { orderId: 'o1', ownerType: 'orders' }, { orderId: '', ownerType: 'carts' },
    { orderId: '', ownerType: 'documents' }, { orderId: '', ownerType: 'documents' }, { orderId: '', ownerType: 'orders' },
  ])
  assert.equal(lines.length, 1)
  assert.deepEqual(excluded, { carts: 1, documents: 2, orders_without_order_id: 1 })
})

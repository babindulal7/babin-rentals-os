// Bridge audit 2026-12-22: reference invariants for the Booqable -> Sheets bridge. Synthetic rows only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toPaisa, orderExceptions, outstandingSummary, publishEligibility, mergePage, nextCheckpoint, equipmentState, overallSyncState } from './bridge-invariants.mjs'

const AT = '2026-12-22T03:50:00+05:45'
const cats = (rows) => rows.map((r) => r.category).sort()

test('money parses to whole paisa and refuses more than 2 decimals or text', () => {
  assert.equal(toPaisa('11526'), 1152600)
  assert.equal(toPaisa('1,000.5'), 100050)
  assert.equal(toPaisa('-16.90'), -1690)
  assert.equal(toPaisa('0.005'), null)
  assert.equal(toPaisa('n/a'), null)
  assert.equal(toPaisa(''), 0)
})

test('shape of #1674: reserved, total 11,526, paid 0, due 22,726 is flagged, not corrected', () => {
  const r = orderExceptions([{ id: 'syn-1', number: 'S1', status: 'reserved', total: '11526', paid: '0', due: '22726', currency: 'NPR' }], AT)
  assert.deepEqual(cats(r), ['DUE_NOT_TOTAL_MINUS_PAID'])
  assert.equal(r[0].delta_paisa, 1120000)
  assert.equal(r[0].finding_status, 'UNVERIFIED')
})

test('shape of #1476: a draft with due above total is the same category', () => {
  const r = orderExceptions([{ id: 'syn-2', number: 'S2', status: 'draft', total: '15029', paid: '0', due: '40029' }], AT)
  assert.deepEqual(cats(r), ['DUE_NOT_TOTAL_MINUS_PAID'])
  assert.equal(r[0].delta_paisa, 2500000)
})

test('partial payment, overpayment, negative due, closed with due', () => {
  const rows = orderExceptions([
    { id: 'a', status: 'started', total: '1000', paid: '400', due: '600' },
    { id: 'b', status: 'stopped', total: '1000', paid: '1500', due: '-500' },
    { id: 'c', status: 'stopped', total: '1000', paid: '0', due: '1000' },
  ], AT)
  assert.deepEqual(cats(rows.filter((x) => x.order_id === 'a')), [])
  assert.deepEqual(cats(rows.filter((x) => x.order_id === 'b')), ['OVERPAID'])
  assert.deepEqual(cats(rows.filter((x) => x.order_id === 'c')), ['CLOSED_WITH_DUE'])
})

test('cancelled orders: paid but not refunded, and a due left on a cancelled order', () => {
  const rows = orderExceptions([
    { id: 'x', status: 'canceled', total: '5000', paid: '5000', due: '-5000' },
    { id: 'y', status: 'canceled', total: '12147.5', paid: '0', due: '12147.5' },
    { id: 'z', status: 'canceled', total: '800', paid: '0', due: '0' },
  ], AT)
  assert.deepEqual(cats(rows), ['CANCELED_BUT_PAID', 'CANCELED_WITH_DUE'])
})

test('a deposit carried in due shows as a delta until the source deposit line is read (VAT-inclusive total untouched)', () => {
  // VAT-inclusive total 1,130 (1,000 + 13%), deposit 500 in Booqable's due. The checker never adds or removes VAT.
  const r = orderExceptions([{ id: 'd', status: 'reserved', total: '1130', paid: '0', due: '1630' }], AT)
  assert.equal(r[0].delta_paisa, 50000)
  assert.equal(r[0].category, 'DUE_NOT_TOTAL_MINUS_PAID')
})

test('discounted order where due matches total minus paid is clean', () => {
  assert.deepEqual(orderExceptions([{ id: 'e', status: 'reserved', total: '900', paid: '100', due: '800', discount: '100' }], AT), [])
})

test('duplicate order IDs and unreadable amounts are reported', () => {
  const rows = orderExceptions([
    { id: 'f', status: 'reserved', total: '1', paid: '0', due: '1' },
    { id: 'f', status: 'reserved', total: '1', paid: '0', due: '1' },
    { id: 'g', status: 'reserved', total: '1.234', paid: '0', due: '1' },
  ], AT)
  assert.deepEqual(cats(rows), ['DUPLICATE_ORDER_ID', 'UNREADABLE_AMOUNT'])
})

test('a netted outstanding that matches can hide overpaid orders', () => {
  const s = outstandingSummary([
    { status: 'stopped', due: '1000' },
    { status: 'stopped', due: '-200' },
    { status: 'canceled', due: '-999' },
    { status: 'draft', due: '5000' },
  ])
  assert.deepEqual(s, { netted_paisa: 80000, positive_only_paisa: 100000, negative_orders: 1, offset_paisa: 20000 })
})

test('publish is refused for a partial, headerless, duplicated or orphaned stage, and allowed for a complete one', () => {
  const orders = new Set(['o1', 'o2'])
  const ok = { header: ['id', 'order_id'], idKey: 'id', sourceCount: 2, windowComplete: true,
    rows: [{ id: 'l1', order_id: 'o1' }, { id: 'l2', order_id: '' }], refs: [{ key: 'order_id', ids: orders, allowBlank: true }] }
  assert.equal(publishEligibility(ok).eligible, true)
  assert.equal(publishEligibility({ ...ok, windowComplete: false }).eligible, false)
  assert.equal(publishEligibility({ ...ok, header: null }).eligible, false)
  assert.match(publishEligibility({ ...ok, sourceCount: 3 }).reasons.join(), /differ from source count 3/)
  assert.match(publishEligibility({ ...ok, rows: [...ok.rows, { id: 'l1', order_id: 'o1' }] }).reasons.join(), /repeat an ID/)
  assert.match(publishEligibility({ ...ok, rows: [{ id: 'l1', order_id: 'o9' }, { id: 'l2', order_id: 'o1' }] }).reasons.join(), /does not exist/)
})

test('resume after interruption, replayed page, record changed mid-scan, archived record: same result as one clean run', () => {
  const p1 = [{ id: 'a', updated_at: '2026-12-01', qty: 1 }, { id: 'b', updated_at: '2026-12-01', qty: 1 }]
  const p2 = [{ id: 'c', updated_at: '2026-12-01', qty: 1, archived: true }]
  const clean = mergePage(mergePage(new Map(), p1), p2)
  // interrupted after p1, resumed: p1 replayed, b changed during the scan, then p2
  let s = mergePage(new Map(), p1)
  s = mergePage(s, p1)
  s = mergePage(s, [{ id: 'b', updated_at: '2026-12-02', qty: 2 }])
  s = mergePage(s, p2)
  s = mergePage(s, [{ id: 'b', updated_at: '2026-12-01', qty: 1 }]) // stale replay loses
  assert.equal(s.size, 3)
  assert.equal(s.get('b').qty, 2)
  assert.equal(s.get('c').archived, true)
  assert.equal(clean.size, 3)
})

test('the checkpoint advances only after a complete, error-free window', () => {
  const prev = '2026-06-16T23:12:28Z'
  assert.equal(nextCheckpoint(prev, { complete: false, errors: 0, windowEnd: '2026-07-16T00:00:00Z' }), prev) // TIME_BUDGET pause
  assert.equal(nextCheckpoint(prev, { complete: true, errors: 1, windowEnd: '2026-07-16T00:00:00Z' }), prev) // a 429 or 5xx in the window
  assert.equal(nextCheckpoint(prev, { complete: true, errors: 0, windowEnd: '2026-07-16T00:00:00Z' }), '2026-07-16T00:00:00Z')
})

test('equipment is never shown as "none" when lines are stale or unavailable, and sync OK needs every table OK', () => {
  assert.equal(equipmentState({ linesPublishedOk: false, linesStale: false, lineCount: 0 }), 'UNAVAILABLE')
  assert.equal(equipmentState({ linesPublishedOk: true, linesStale: true, lineCount: 0 }), 'STALE')
  assert.equal(equipmentState({ linesPublishedOk: true, linesStale: false, lineCount: 0 }), 'NO_EQUIPMENT')
  assert.equal(overallSyncState([{ name: 'Orders', state: 'OK' }, { name: 'Rental_Line_Items', state: 'STALE' }]), 'NOT OK: Rental_Line_Items STALE')
})

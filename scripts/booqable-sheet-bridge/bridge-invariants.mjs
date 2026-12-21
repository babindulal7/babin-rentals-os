/**
 * Booqable -> Google Sheets bridge: reference invariants (bridge audit 2026-12-22).
 *
 * REFERENCE ONLY. The live bridge is an Apps Script bound to the bridge workbook; its source was not
 * reachable from this repository (docs/bridge/BRIDGE_2026-12-22_REMAINING_BLOCKERS.md). This module
 * states, as tested code, the checks that bridge must pass before it marks a sync OK or publishes a
 * stage. It reads plain rows (exported or synthetic), changes nothing and holds no client data:
 * outputs carry order IDs, order numbers, statuses and amounts only.
 *
 * Accounting caveat (RC-4): `due - (total - paid)` is reported, never corrected. Booqable's due can
 * include a security deposit or another adjustment that the Orders tab does not show, so a non-zero
 * delta is UNVERIFIED until the source order's deposit and adjustment lines are read.
 */

const MONEY = /^-?\d+(\.\d{1,2})?$/

/** Whole paisa from a sheet value, or null when the value is not a 2-decimal number. */
export function toPaisa(value) {
  const text = String(value ?? '').trim().replace(/,/g, '')
  if (text === '') return 0
  if (!MONEY.test(text)) return null
  const [whole, frac = ''] = text.replace('-', '').split('.')
  const paisa = Number(whole) * 100 + Number((frac + '00').slice(0, 2))
  return text.startsWith('-') ? -paisa : paisa
}

const OPEN = new Set(['reserved', 'started'])
const CLOSED = new Set(['stopped'])
const NOT_ACCEPTED = new Set(['draft', 'new', 'concept'])

/**
 * Classify each order. Returns one exception per finding, each PII-free:
 * { order_id, order_number, status, category, expected_paisa, actual_paisa, delta_paisa, checked_at, finding_status }
 */
export function orderExceptions(orders, checkedAt) {
  const out = []
  const seen = new Map()
  for (const o of orders) {
    const base = { order_id: o.id, order_number: o.number ?? '', status: o.status, checked_at: checkedAt }
    const add = (category, expected, actual, finding_status = 'UNVERIFIED') =>
      out.push({ ...base, category, expected_paisa: expected, actual_paisa: actual, delta_paisa: actual === null || expected === null ? null : actual - expected, finding_status })

    if (!o.id) { add('MISSING_ORDER_ID', null, null, 'REPRODUCED'); continue }
    seen.set(o.id, (seen.get(o.id) ?? 0) + 1)
    if (o.currency && o.currency !== 'NPR') add('NON_NPR_CURRENCY', null, null, 'REPRODUCED')
    const total = toPaisa(o.total), paid = toPaisa(o.paid), due = toPaisa(o.due)
    if (total === null || paid === null || due === null) { add('UNREADABLE_AMOUNT', null, null, 'REPRODUCED'); continue }
    const status = String(o.status || '').toLowerCase()
    const expected = total - paid

    if (status === 'canceled' || status === 'cancelled') {
      if (paid > 0) add('CANCELED_BUT_PAID', 0, paid)
      if (due > 0) add('CANCELED_WITH_DUE', 0, due)
      continue
    }
    if (due !== expected) add('DUE_NOT_TOTAL_MINUS_PAID', expected, due)
    if (due < 0) add('OVERPAID', 0, due)
    if (CLOSED.has(status) && due > 0) add('CLOSED_WITH_DUE', 0, due, 'INFO')
    if (NOT_ACCEPTED.has(status) && paid > 0) add('UNACCEPTED_BUT_PAID', 0, paid)
  }
  for (const [id, n] of seen) {
    if (n > 1) out.push({ order_id: id, order_number: '', status: '', category: 'DUPLICATE_ORDER_ID', expected_paisa: 1, actual_paisa: n, delta_paisa: n - 1, checked_at: checkedAt, finding_status: 'REPRODUCED' })
  }
  return out
}

/**
 * Outstanding over accepted orders (reserved + started + stopped), netted and positive-only.
 * A netted figure that matches Booqable can still hide overpaid orders offsetting unpaid ones.
 */
export function outstandingSummary(orders) {
  let netted = 0, positiveOnly = 0, negativeOrders = 0
  for (const o of orders) {
    const status = String(o.status || '').toLowerCase()
    if (!OPEN.has(status) && !CLOSED.has(status)) continue
    const due = toPaisa(o.due)
    if (due === null) continue
    netted += due
    if (due > 0) positiveOnly += due
    if (due < 0) negativeOrders += 1
  }
  return { netted_paisa: netted, positive_only_paisa: positiveOnly, negative_orders: negativeOrders, offset_paisa: positiveOnly - netted }
}

/**
 * May a staged table replace its published table? Every reason must be empty.
 * stage: { header: string[]|null, rows: object[], idKey, sourceCount, windowComplete, refs?: [{key, ids:Set, allowBlank}] }
 */
export function publishEligibility(stage) {
  const reasons = []
  if (!stage.header || !stage.header.includes(stage.idKey)) reasons.push('stage has no header row with the ID column')
  if (!stage.windowComplete) reasons.push('the fetch window did not finish')
  const ids = new Set()
  let blank = 0, dup = 0
  for (const r of stage.rows) {
    const id = r[stage.idKey]
    if (!id) { blank++; continue }
    if (ids.has(id)) dup++
    ids.add(id)
  }
  if (blank) reasons.push(`${blank} staged rows have no ID`)
  if (dup) reasons.push(`${dup} staged rows repeat an ID`)
  if (!Number.isInteger(stage.sourceCount)) reasons.push('source count unknown')
  else if (ids.size !== stage.sourceCount) reasons.push(`staged unique IDs ${ids.size} differ from source count ${stage.sourceCount}`)
  for (const ref of stage.refs ?? []) {
    let missing = 0
    for (const r of stage.rows) {
      const v = r[ref.key]
      if (!v) { if (!ref.allowBlank) missing++; continue }
      if (!ref.ids.has(v)) missing++
    }
    if (missing) reasons.push(`${missing} staged rows point at a ${ref.key} that does not exist`)
  }
  return { eligible: reasons.length === 0, unique_ids: ids.size, reasons }
}

/**
 * Resumable, idempotent staging: rows keyed by ID; a replayed page changes nothing; a newer
 * updated_at wins; an archived record is kept and marked, not dropped.
 */
export function mergePage(stage, page, idKey = 'id') {
  const next = new Map(stage)
  for (const r of page) {
    const id = r[idKey]
    if (!id) throw new Error('page row without an ID')
    const prev = next.get(id)
    if (!prev || String(r.updated_at ?? '') >= String(prev.updated_at ?? '')) next.set(id, { ...r })
  }
  return next
}

/** The checkpoint moves only after a complete, error-free window; otherwise the old one stays. */
export function nextCheckpoint(previous, run) {
  if (run.complete && run.errors === 0 && run.windowEnd) return run.windowEnd
  return previous
}

/** What a dependent sheet should say about equipment for an order. Never "no equipment" when the data is not complete. */
export function equipmentState({ linesPublishedOk, linesStale, lineCount }) {
  if (!linesPublishedOk) return 'UNAVAILABLE'
  if (linesStale) return 'STALE'
  return lineCount > 0 ? 'HAS_EQUIPMENT' : 'NO_EQUIPMENT'
}

/** A sync row may say OK only when every table it depends on is fresh and complete. */
export function overallSyncState(tables) {
  const bad = tables.filter((t) => t.state !== 'OK')
  return bad.length === 0 ? 'OK' : `NOT OK: ${bad.map((t) => `${t.name} ${t.state}`).join(', ')}`
}

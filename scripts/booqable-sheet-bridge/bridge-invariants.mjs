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

// ---------------------------------------------------------------------------------------------
// Phase 2 (BR-03, BR-04, BR-05), 2026-12-22. Reference code only, as above.
// ---------------------------------------------------------------------------------------------

/**
 * BR-03 order-level discrepancy register, whole paisa. Each order is one row; nothing is netted
 * across orders or clients. Deposit, refund and cancellation-charge columns stay null (UNVERIFIED)
 * because the Orders tab does not carry them: the Booqable order's own lines must be read first.
 * Booqable writes due = -paid on a cancelled order even when total > paid, so a cancelled order's
 * paid money is reported as "held on a cancelled order", not as a credit or a charge.
 */
export function discrepancyRegister(orders, checkedAt) {
  const rows = []
  const sums = { gross_receivable_paisa: 0, client_credit_paisa: 0, held_on_cancelled_paisa: 0, unexplained_gap_paisa: 0, deposit_unpaid_paisa: 0 }
  for (const o of orders) {
    const total = toPaisa(o.total), paid = toPaisa(o.paid), due = toPaisa(o.due)
    const status = String(o.status || '').toLowerCase()
    const row = {
      order_id: o.id, order_number: o.number ?? '', status, checked_at: checkedAt,
      total_paisa: total, paid_paisa: paid, due_paisa: due,
      gross_receivable_paisa: 0, client_credit_paisa: 0, held_on_cancelled_paisa: 0,
      unexplained_gap_paisa: 0, deposit_paisa: null, deposit_unpaid_paisa: 0, refund_paisa: null, cancellation_charge_paisa: null,
      category: 'OK', finding_status: 'OK',
    }
    if (total === null || paid === null || due === null) { rows.push({ ...row, category: 'UNREADABLE_AMOUNT', finding_status: 'REPRODUCED' }); continue }
    if (status === 'canceled' || status === 'cancelled') {
      row.held_on_cancelled_paisa = paid
      if (due > 0) { row.category = 'CANCELED_WITH_DUE'; row.finding_status = 'UNVERIFIED' }
      else if (paid > 0) { row.category = 'CANCELED_BUT_PAID'; row.finding_status = 'UNVERIFIED' }
    } else {
      if (due > 0) row.gross_receivable_paisa = due
      if (due < 0) row.client_credit_paisa = -due
      row.unexplained_gap_paisa = due - (total - paid)
      // RULING 2026-12-22 (Babin, O-89): read deposit fields when the bridge carries them. An
      // unpaid deposit that exactly fills the gap moves out of the receivable into
      // deposit_unpaid_paisa (a deposit is a liability, never rental revenue). Absent fields leave
      // the gap unexplained; nothing is inferred and no balance is changed.
      const dep = toPaisa(o.deposit), depPaid = toPaisa(o.depositPaid)
      if (o.deposit !== undefined && o.deposit !== '' && o.deposit !== null) row.deposit_paisa = dep
      if (row.unexplained_gap_paisa !== 0 && dep !== null && depPaid !== null && dep - depPaid === row.unexplained_gap_paisa) {
        row.deposit_unpaid_paisa = dep - depPaid
        row.gross_receivable_paisa = Math.max(0, due - row.deposit_unpaid_paisa)
        row.unexplained_gap_paisa = 0
        row.category = 'DUE_INCLUDES_UNPAID_DEPOSIT'; row.finding_status = 'MATCHES_DEPOSIT_FIELD'
      } else if (row.unexplained_gap_paisa !== 0) { row.category = 'DUE_NOT_TOTAL_MINUS_PAID'; row.finding_status = 'UNVERIFIED' }
      else if (due < 0) { row.category = 'OVERPAID'; row.finding_status = 'UNVERIFIED' }
    }
    for (const k of Object.keys(sums)) sums[k] += row[k]
    if (row.category !== 'OK') rows.push(row)
  }
  return { rows, sums }
}

/**
 * Rental_Line_Items mixes owner types: order lines, cart lines and document (quote/invoice)
 * lines that repeat order lines. Equipment use or income built from it must count order lines
 * only. Returns the order lines and a count of what was left out, so nothing is dropped silently.
 */
export function orderLinesOnly(lines) {
  const kept = [], excluded = {}
  for (const l of lines) {
    const owner = String(l.ownerType ?? '').toLowerCase()
    if (owner === 'orders' && l.orderId) kept.push(l)
    else { const k = owner === 'orders' ? 'orders_without_order_id' : (owner || 'blank'); excluded[k] = (excluded[k] ?? 0) + 1 }
  }
  return { lines: kept, excluded }
}

const HOUR = 3600 * 1000

/**
 * BR-05 freshness of one dataset. ds: { name, lastSuccessAt, lastAttemptAt, lastAttemptOk,
 * sourceCount, destinationCount, discrepancies, maxAgeHours, dependsOn? }. Times are ISO strings.
 * States: FAILED, PARTIAL, UNRECONCILED, STALE, UNKNOWN, OK. OK needs all of: a success, the
 * newest attempt succeeded, age within limit, both counts known and equal, no discrepancies.
 */
export function datasetFreshness(ds, nowIso) {
  const now = Date.parse(nowIso)
  const success = ds.lastSuccessAt ? Date.parse(ds.lastSuccessAt) : NaN
  const attempt = ds.lastAttemptAt ? Date.parse(ds.lastAttemptAt) : NaN
  const age_hours = Number.isFinite(success) ? Math.round(((now - success) / HOUR) * 10) / 10 : null
  const base = { name: ds.name, last_success_at: ds.lastSuccessAt ?? null, last_attempt_at: ds.lastAttemptAt ?? null,
    source_count: ds.sourceCount ?? null, destination_count: ds.destinationCount ?? null,
    discrepancy_count: ds.discrepancies ?? null, age_hours }
  const reasons = []
  let state = 'OK'
  if (!Number.isFinite(success)) { state = 'UNKNOWN'; reasons.push('no successful sync recorded') }
  if (Number.isFinite(attempt) && ds.lastAttemptOk === false && (!Number.isFinite(success) || attempt >= success)) {
    state = 'FAILED'; reasons.push('the newest attempt failed')
  }
  if (state === 'OK' || state === 'UNKNOWN') {
    if (!Number.isInteger(ds.sourceCount) || !Number.isInteger(ds.destinationCount)) {
      if (state === 'OK') state = 'UNKNOWN'
      reasons.push('a record count is missing')
    } else if (ds.destinationCount < ds.sourceCount) {
      state = 'PARTIAL'; reasons.push(`destination ${ds.destinationCount} below source ${ds.sourceCount}`)
    } else if (ds.destinationCount !== ds.sourceCount || (ds.discrepancies ?? 0) > 0) {
      state = 'UNRECONCILED'; reasons.push(ds.destinationCount !== ds.sourceCount ? `destination ${ds.destinationCount} differs from source ${ds.sourceCount}` : `${ds.discrepancies} discrepancies open`)
    }
  }
  if (state === 'OK' && age_hours !== null && age_hours > ds.maxAgeHours) { state = 'STALE'; reasons.push(`last success ${age_hours} h ago, limit ${ds.maxAgeHours} h`) }
  return { ...base, state, reasons }
}

/**
 * BR-05 dashboard roll-up. A dataset is shown OK only when it and every dataset it depends on are
 * OK; the overall line is HEALTHY only when every dataset is OK. Never an unconditional OK.
 */
export function dashboardHealth(datasets, nowIso) {
  const own = new Map(datasets.map((d) => [d.name, datasetFreshness(d, nowIso)]))
  const resolve = (name, seen = new Set()) => {
    const d = datasets.find((x) => x.name === name)
    const r = own.get(name)
    if (!d || !r) return { state: 'UNKNOWN', blockedBy: [name] }
    if (seen.has(name)) return { state: 'UNKNOWN', blockedBy: [`dependency loop at ${name}`] }
    seen.add(name)
    const blockedBy = []
    for (const dep of d.dependsOn ?? []) {
      const s = resolve(dep, new Set(seen))
      if (s.state !== 'OK') blockedBy.push(dep)
    }
    if (r.state !== 'OK') return { state: r.state, blockedBy }
    return blockedBy.length ? { state: 'DEPENDENCY_NOT_OK', blockedBy } : { state: 'OK', blockedBy }
  }
  const rows = datasets.map((d) => { const r = own.get(d.name); const s = resolve(d.name); return { ...r, shown_state: s.state, blocked_by: s.blockedBy } })
  const bad = rows.filter((r) => r.shown_state !== 'OK')
  return { overall: bad.length ? 'NOT HEALTHY' : 'HEALTHY', not_ok: bad.map((r) => `${r.name} ${r.shown_state}`), rows }
}

/**
 * BR-04 failed-sync alert rule. Raise one alert per dataset when the newest attempt failed, when
 * the last success is older than its limit, or when an attempt has run past its time budget
 * (a lock held by a dead run). Same input, same alert keys: safe to evaluate on every trigger.
 */
export function syncAlerts(datasets, nowIso, { runBudgetMinutes = 30 } = {}) {
  const now = Date.parse(nowIso)
  const out = []
  for (const ds of datasets) {
    const f = datasetFreshness(ds, nowIso)
    if (f.state === 'FAILED') out.push({ key: `${ds.name}:failed:${ds.lastAttemptAt}`, name: ds.name, kind: 'FAILED' })
    if (f.state === 'STALE' || (f.state === 'UNKNOWN' && !ds.lastSuccessAt)) out.push({ key: `${ds.name}:stale:${ds.lastSuccessAt ?? 'never'}`, name: ds.name, kind: 'STALE' })
    if (ds.runningSince && now - Date.parse(ds.runningSince) > runBudgetMinutes * 60000) out.push({ key: `${ds.name}:stuck:${ds.runningSince}`, name: ds.name, kind: 'STUCK_RUN' })
  }
  return out
}

/**
 * BR-04/07 incremental window: records changed after the window's cutoff are not in the publish
 * even when the publish says OK. Returns the hours the published table lags its cutoff.
 */
export function cutoffLagHours(cutoffIso, publishedAtIso) {
  return Math.round(((Date.parse(publishedAtIso) - Date.parse(cutoffIso)) / HOUR) * 10) / 10
}

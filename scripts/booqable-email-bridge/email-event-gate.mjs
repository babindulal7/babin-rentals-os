const maximumAgeMs = 2 * 60 * 60 * 1000;
export const businessSender = 'babinrentals@gmail.com';

function positiveAge(value, now) {
  const age = now - Date.parse(value);
  return Number.isFinite(age) && age >= 0 && age < maximumAgeMs;
}

function freshSnapshot(snapshot, now) {
  return snapshot?.status === 'OK' && snapshot.consistent === true &&
    Array.isArray(snapshot.rows) && snapshot.rows.length > 0 &&
    snapshot.rows.length === snapshot.rowCount && positiveAge(snapshot.lastSuccess, now);
}

function brRecipientEmail_(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (!email) return { reason: 'missing' };
  if (/[*•●…]/u.test(email) || /^x{3,}(?:[.@]|$)/i.test(email)) return { reason: 'masked' };
  const [local, domain] = email.split('@');
  const validDomain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
  if (email.length > 254 || !local || local.length > 64 || !domain ||
      email.split('@').length !== 2 ||
      !/^[a-z0-9!#$%&'+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'+/=?^_`{|}~-]+)*$/i.test(local) ||
      !validDomain.test(domain)) return { reason: 'invalid' };
  if (/^(?:test|unknown|none|noemail|noreply|no-reply|placeholder)$/i.test(local) ||
      /(?:^|\.)(?:example\.(?:com|net|org)|invalid|test|localhost)$/i.test(domain)) {
    return { reason: 'placeholder' };
  }
  return { email };
}

function uniqueRows(rows) {
  const index = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || index.has(row.id)) return null;
    index.set(row.id, row);
  }
  return index;
}

function determineEvent(previous, current) {
  if (previous.status === 'reserved' && current.status === 'started') return 'pickup';
  if (previous.status === 'started' && current.status === 'stopped') return 'return';
  return null;
}

export function planEmailDryRun({ orders, recipients, baseline, now }) {
  if (!freshSnapshot(orders, now) || !freshSnapshot(recipients, now)) {
    return { state: 'blocked-snapshot', candidates: [] };
  }
  const current = uniqueRows(orders.rows);
  const directory = uniqueRows(recipients.rows);
  if (!current || !directory) return { state: 'blocked-duplicate-id', candidates: [] };
  const prior = baseline?.complete && Array.isArray(baseline.rows)
    ? uniqueRows(baseline.rows) : null;
  const nextBaseline = {
    complete: true,
    checkedAt: new Date(now).toISOString(),
    ordersPublishedAt: orders.lastSuccess,
    rows: orders.rows.map(({ id, status, customerId }) => ({ id, status, customerId }))
  };
  if (!prior || !positiveAge(baseline.checkedAt, now)) {
    return { state: 'rebaseline', candidates: [], nextBaseline };
  }
  if (!Number.isFinite(Date.parse(baseline.ordersPublishedAt)) || Date.parse(orders.lastSuccess) <= Date.parse(baseline.ordersPublishedAt)) {
    return { state: 'unchanged-publication', candidates: [] };
  }
  const addressCounts = new Map();
  for (const entry of directory.values()) {
    if (entry.valid !== true || !brRecipientEmail_(entry.email).email) continue;
    const key = entry.email.trim().toLowerCase();
    addressCounts.set(key, (addressCounts.get(key) || 0) + 1);
  }
  const candidates = [];
  for (const [orderId, order] of current) {
    const previous = prior.get(orderId);
    if (!previous) continue;
    const event = determineEvent(previous, order);
    if (!event) continue;
    const recipient = directory.get(order.customerId);
    let match = 'exact';
    if (!order.customerId || order.mappingConflict ||
        previous.customerId !== order.customerId) match = 'blocked-mapping';
    else if (!recipient || recipient.valid !== true || !brRecipientEmail_(recipient.email).email) {
      match = 'blocked-recipient';
    } else if (addressCounts.get(recipient.email.trim().toLowerCase()) !== 1) {
      match = 'blocked-shared-address';
    }
    candidates.push({
      key: orderId + ':' + event,
      orderId,
      event,
      evidence: previous.status + ' → ' + order.status,
      match,
      action: event === 'pickup' ? 'send-pickup' : 'draft-return'
    });
  }
  return { state: 'checked', candidates, nextBaseline };
}

// The existing worker must recheck current state and refresh mail evidence
// while it owns the durable event claim. An unresolved attempt always blocks.
export function gateEmailAction(candidate, evidence) {
  if (candidate.match !== 'exact') return candidate.match;
  if (evidence.sender !== businessSender) return 'blocked-sender';
  if (evidence.hasExclusiveClaim !== true || evidence.processed !== false ||
      evidence.uncertainSend !== false) return 'blocked-replay';
  if (evidence.mappingVerified !== true) return 'blocked-mapping';
  if (evidence.sentMatch || evidence.draftMatch || evidence.manualMatch) return 'blocked-existing-mail';
  if (evidence.mailCheckComplete !== true || evidence.manualReconciled !== true ||
      evidence.sentMatch !== false || evidence.draftMatch !== false || evidence.manualMatch !== false) {
    return 'blocked-mail-evidence';
  }
  if (candidate.event === 'pickup' && evidence.currentStatus === 'started') return 'eligible-pickup-send';
  if (candidate.event === 'return' && evidence.currentStatus === 'stopped') return 'eligible-return-draft';
  return 'blocked-current-status';
}

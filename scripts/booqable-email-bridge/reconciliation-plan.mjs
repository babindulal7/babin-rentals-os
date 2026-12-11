// Read-only reconciliation planning. Revisions and digests must come from a validated provider adapter; never manufacture them from poll order.
// No import, persistence, network, automatic reservation or dual-confirmation authority.
export function planReconciliation(input) {
  const hold = reason => ({state:"hold",reason,mayWrite:false});
  const validId = v => typeof v === "string" && v.length > 0 && v.length <= 256 && v.trim() === v;
  const validRevision = v => Number.isSafeInteger(v) && v >= 0;
  const validDigest = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  if (!input || input.feedHealthy !== true || !Number.isFinite(input.now) || !Number.isFinite(input.observedAt) ||
      input.observedAt > input.now || input.now - input.observedAt >= 300000) return hold("snapshot-unhealthy-or-stale");
  if (!Array.isArray(input.mappings) || !Array.isArray(input.receipts) || !input.event) return hold("missing-evidence");
  const e = input.event;
  if (!validId(e.externalId) || !validRevision(e.revision) || !validDigest(e.digest)) return hold("invalid-event");
  if (input.mappings.some(m => !m || !validId(m.externalId) || !validId(m.localId))) return hold("invalid-mapping");
  const external = input.mappings.filter(m => m.externalId === e.externalId);
  if (external.length !== 1) return hold("missing-or-duplicate-external-mapping");
  const localId = external[0].localId;
  if (input.mappings.filter(m => m.localId === localId).length !== 1) return hold("duplicate-local-mapping");
  if (input.receipts.some(r => !r || !validId(r.externalId) || !validId(r.localId) || !validRevision(r.revision) || !validDigest(r.digest))) return hold("invalid-receipt");
  const prior = input.receipts.filter(r => r.externalId === e.externalId || r.localId === localId);
  if (prior.some(r => r.externalId !== e.externalId || r.localId !== localId) ||
      new Set(prior.map(r => r.revision)).size !== prior.length) return hold("conflicting-receipt");
  const latest = prior.reduce((a,b)=>!a || b.revision>a.revision?b:a, null);
  if (latest && e.revision < latest.revision) return hold("out-of-order");
  if (latest && e.revision === latest.revision) return latest.digest === e.digest ?
    {state:"replay",reason:"already-recorded",mayWrite:false} : hold("same-revision-different-content");
  if (input.osChangedSinceBaseline !== false) return hold("os-conflict-or-unknown");
  return {state:"review",reason:"manual-reconciliation-required",localId,mayWrite:false};
}

// This preview accepts operator-supplied local evidence, not verified provider state.
// Only the worker's current time is authoritative for the freshness calculation.
export function previewReconciliationEvidence(text, now = Date.now()) {
  const hold = reason => ({ state: 'hold', reason, mayWrite: false });
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 1024 * 1024) return hold('invalid-evidence-file');
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return hold('invalid-evidence-file');
    const result = planReconciliation({ ...parsed, now });
    return { state: result.state, reason: result.reason, mayWrite: false };
  } catch { return hold('invalid-evidence-file'); }
}

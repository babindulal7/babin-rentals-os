/** Metadata only. A signed provider event is not proof of sender identity. */
export interface InboundEvent {
  eventId: string
  providerEmailId: string
  alias: string
  senderLabel: string
  subject: string
  occurredAt: string
}
function object(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
function safeLabel(v: unknown, limit: number): string | null {
  if (typeof v !== 'string' || v.length > limit || /[\x00-\x1f\x7f]/.test(v)) return null
  return v.trim()
}
/** No domain-wide catchall; exactly one configured alias per message in this initial review. */
export function normalizeInboundEvent(eventId: string, raw: unknown, aliases: readonly string[]): InboundEvent | null {
  const e = object(raw)
  const d = object(e?.data)
  if (e?.type !== 'email.received' || !d || !eventId.trim() || eventId.length > 256 ||
      typeof d.email_id !== 'string' || !uuid.test(d.email_id) ||
      !Array.isArray(d.to) || d.to.length !== 1 || typeof d.to[0] !== 'string' ||
      typeof e.created_at !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(e.created_at) ||
      !Number.isFinite(Date.parse(e.created_at))) return null
  const alias = d.to[0].trim().toLowerCase()
  if (alias.length > 320 || !email.test(alias) || !aliases.includes(alias)) return null
  const senderLabel = safeLabel(d.from, 998)
  const subject = safeLabel(d.subject ?? '', 998)
  if (!senderLabel || subject === null) return null
  return {eventId,providerEmailId:d.email_id,alias,senderLabel,subject,occurredAt:new Date(e.created_at).toISOString()}
}

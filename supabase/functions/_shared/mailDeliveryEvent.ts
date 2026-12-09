/**
 * Normalize already authenticated Resend events into immutable metadata.
 * This is not a webhook endpoint or signature verifier. Never call it on
 * unverified input, and never mutate the completed email_log row.
 */
export type DeliveryStatus = 'scheduled' | 'provider_accepted' | 'delayed' |
  'delivered' | 'bounced' | 'complained' | 'failed' | 'suppressed'

const statuses: Readonly<Record<string, DeliveryStatus>> = Object.freeze({
  'email.scheduled': 'scheduled',
  'email.sent': 'provider_accepted',
  'email.delivery_delayed': 'delayed',
  'email.delivered': 'delivered',
  'email.bounced': 'bounced',
  'email.complained': 'complained',
  'email.failed': 'failed',
  'email.suppressed': 'suppressed',
})

export interface DeliveryEvent {
  eventId: string
  providerEmailId: string
  recipient: string
  occurredAt: string
  status: DeliveryStatus
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null
}

/** Pass event ID from the verified Svix envelope, not the JSON body. */
export function normalizeDeliveryEvent(eventId: string, raw: unknown): DeliveryEvent | null {
  const event = record(raw)
  if (!event || typeof event.type !== 'string' ||
      !Object.prototype.hasOwnProperty.call(statuses, event.type)) return null
  const status = statuses[event.type]
  const data = record(event.data)
  if (!status || !data || !eventId.trim() || eventId.length > 256 ||
      typeof data.email_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.email_id) ||
      !Array.isArray(data.to) || data.to.length !== 1 ||
      typeof data.to[0] !== 'string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.to[0]) ||
      typeof event.created_at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T/.test(event.created_at) ||
      !Number.isFinite(Date.parse(event.created_at))) return null
  return {
    eventId,
    providerEmailId: data.email_id,
    recipient: data.to[0],
    occurredAt: new Date(event.created_at).toISOString(),
    status,
  }
}

/** A complaint or bounce is a reason to stop further automatic dispatch.
 * The worker must enforce this using a persistent recipient suppression store.
 */
export function requiresSuppression(status: DeliveryStatus): boolean {
  return status === 'bounced' || status === 'complained' || status === 'suppressed'
}

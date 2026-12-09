/**
 * Delivery webhook orchestration. The runtime adapter must supply a verified
 * Svix/Resend SDK verifier and an atomic, idempotent event store.
 * No provider calls, secrets, or database writes occur in this module itself.
 */
import { normalizeDeliveryEvent, type DeliveryEvent } from './mailDeliveryEvent.ts'
import { normalizeInboundEvent, type InboundEvent } from './mailInboundEvent.ts'

type StoreResult = 'stored' | 'duplicate' | 'quarantined'

export interface DeliveryWebhookDependencies {
  inbound?: { aliases: readonly string[]; record: (event: InboundEvent) => Promise<StoreResult> }

  verify: (rawBody: string, headers: { id: string; timestamp: string; signature: string }) => Promise<unknown>
  /** Must bind provider ID + recipient to a trusted dispatch and deduplicate event ID atomically.
   * A missing dispatch should be quarantined, never used to fabricate a send.
   */
  record: (event: DeliveryEvent) => Promise<'stored' | 'duplicate' | 'quarantined'>
}

const maxBytes = 256 * 1024

export async function handleDeliveryWebhook(request: Request, deps: DeliveryWebhookDependencies): Promise<Response> {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const id = request.headers.get('svix-id')
  const timestamp = request.headers.get('svix-timestamp')
  const signature = request.headers.get('svix-signature')
  if (!id || !timestamp || !signature || id.length > 256 || signature.length > 4096) {
    return new Response(null, { status: 400 })
  }
  if (!/^\d{1,12}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    return new Response(null, { status: 401 })
  }
  if (!request.body) return new Response(null, { status: 400 })
  let rawBody: string
  try {
    const reader = request.body.getReader()
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    let size = 0
    const parts: string[] = []
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return new Response(null, { status: 413 })
      }
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    rawBody = parts.join('')
  } catch {
    return new Response(null, { status: 400 })
  }
  let authenticatedEvent: unknown
  try {
    authenticatedEvent = await deps.verify(rawBody, { id, timestamp, signature })
  } catch {
    return new Response(null, { status: 401 })
  }
  const event = normalizeDeliveryEvent(id, authenticatedEvent)
  // One provider endpoint can handle delivery and the explicitly enabled inbound path.
  const inbound = deps.inbound ? normalizeInboundEvent(id, authenticatedEvent, deps.inbound.aliases) : null
  if (!event && !inbound) return new Response(null, { status: 204 })
  try {
    const result = event ? await deps.record(event) : await deps.inbound!.record(inbound!)
    if (result !== 'stored' && result !== 'duplicate' && result !== 'quarantined') {
      return new Response(null, { status: 503 })
    }
    return new Response(null, { status: 204 })
  } catch {
    // Retryable; never acknowledge before durable storage succeeds.
    return new Response(null, { status: 503 })
  }
}

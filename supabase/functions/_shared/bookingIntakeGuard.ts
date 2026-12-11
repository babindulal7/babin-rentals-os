/**
 * Review-only authenticated intake guard. No HTTP route or DB write is enabled
 * by this module. The caller supplies trusted JWT verification and a committed
 * service-only limiter. Guest intake stays on hold until its identity/ID policy
 * is implemented. Never import into a browser bundle.
 */
import { verifyTurnstile } from './turnstileSiteverify.ts'

type Actor = { id: string; email: string; emailVerified: boolean; isStaff: boolean }
type GuardResult =
  | { allowed: true; actor: { id: string; email: string }; payload: Record<string, unknown> }
  | { allowed: false; code: 'INVALID_REQUEST' | 'AUTH_REQUIRED' | 'FORBIDDEN' | 'CHALLENGE_FAILED' | 'RATE_LIMITED' | 'UNAVAILABLE' }

export interface IntakeDependencies {
  verifySession: (bearer: string) => Promise<Actor | null>
  consumeAccountLimit: (key: string) => Promise<boolean>
  captcha: { secret: string; hostname: string }
  hmacSecret: string
  providerFetch?: typeof fetch
}
const keys = new Set([
  'client_name', 'client_email', 'client_phone', 'project_name', 'shoot_location',
  'start_date', 'end_date', 'fulfillment_type', 'delivery_zone_id', 'delivery_address', 'lines',
])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function bookingAccountKey(id: string, secret: string): Promise<string> {
  const encoder = new TextEncoder()
  if (!uuid.test(id) || encoder.encode(secret).length < 32) throw new Error('Invalid limiter configuration')
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode('booking:submit_account:v1:' + id.toLowerCase()))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function guardBookingIntake(
  input: unknown,
  authorization: string | null,
  deps: IntakeDependencies,
): Promise<GuardResult> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { allowed: false, code: 'INVALID_REQUEST' }
  const request = input as Record<string, unknown>
  if (Object.keys(request).some(k => k !== 'payload' && k !== 'turnstileToken')) return { allowed: false, code: 'INVALID_REQUEST' }
  const payload = request.payload
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { allowed: false, code: 'INVALID_REQUEST' }
  const body = payload as Record<string, unknown>
  if (Object.keys(body).some(k => !keys.has(k))) return { allowed: false, code: 'INVALID_REQUEST' }
  if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) return { allowed: false, code: 'AUTH_REQUIRED' }
  try {
    const actor = await deps.verifySession(authorization.slice(7))
    if (!actor || !uuid.test(actor.id)) return { allowed: false, code: 'AUTH_REQUIRED' }
    if (actor.isStaff !== false || actor.emailVerified !== true || !actor.email.trim()) return { allowed: false, code: 'FORBIDDEN' }
    const key = await bookingAccountKey(actor.id, deps.hmacSecret)
    // Consume before calling provider to bound unsuccessful attempts as well.
    if (await deps.consumeAccountLimit(key) !== true) return { allowed: false, code: 'RATE_LIMITED' }
    const captcha = await verifyTurnstile(request.turnstileToken, { ...deps.captcha, action: 'guest_booking' }, deps.providerFetch)
    if (!captcha.allowed) return { allowed: false, code: 'CHALLENGE_FAILED' }
    // Never accept actor identifiers or an alternate email from request body.
    // Final SQL must validate line inputs, availability, ID requirement, prices,
    // idempotency and <=3 open requests in a serialized transaction.
    return { allowed: true, actor: { id: actor.id, email: actor.email }, payload: { ...body, client_email: actor.email } }
  } catch {
    return { allowed: false, code: 'UNAVAILABLE' }
  }
}

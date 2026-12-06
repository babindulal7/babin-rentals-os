/**
 * Server-only Cloudflare Siteverify adapter. Never import into browser bundles.
 * The caller supplies trusted server configuration (not request-supplied policy).
 * A successful result is necessary, not sufficient: public intake still needs
 * shared rate limits and non-bypassable server authorization.
 */
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export type TurnstileAction = 'email_otp' | 'guest_booking' | 'payment_attempt'
export type TurnstileResult = { allowed: true } | {
  allowed: false
  code: 'MISCONFIGURED' | 'INVALID_TOKEN' | 'PROVIDER_UNAVAILABLE' | 'CONTEXT_MISMATCH'
}

export async function verifyTurnstile(
  token: unknown,
  policy: { secret: string; hostname: string; action: TurnstileAction },
  request: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<TurnstileResult> {
  if (!policy.secret.trim() || !policy.hostname.trim() ||
      !['email_otp', 'guest_booking', 'payment_attempt'].includes(policy.action)) {
    return { allowed: false, code: 'MISCONFIGURED' }
  }
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) {
    return { allowed: false, code: 'INVALID_TOKEN' }
  }
  try {
    const response = await request(SITEVERIFY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: policy.secret, response: token }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return { allowed: false, code: 'PROVIDER_UNAVAILABLE' }
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { allowed: false, code: 'PROVIDER_UNAVAILABLE' }
    }
    const result = data as Record<string, unknown>
    if (result.success !== true) return { allowed: false, code: 'INVALID_TOKEN' }
    if (result.hostname !== policy.hostname || result.action !== policy.action) {
      return { allowed: false, code: 'CONTEXT_MISMATCH' }
    }
    const issued = typeof result.challenge_ts === 'string' ? Date.parse(result.challenge_ts) : NaN
    const age = now() - issued
    if (!Number.isFinite(age) || age > 300_000 || age < -30_000) {
      return { allowed: false, code: 'INVALID_TOKEN' }
    }
    return { allowed: true }
  } catch {
    // No provider body, raw token, secret, or network error is returned or logged.
    return { allowed: false, code: 'PROVIDER_UNAVAILABLE' }
  }
}

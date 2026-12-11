import { describe, expect, it, vi } from 'vitest'
import { verifyTurnstile } from '../../supabase/functions/_shared/turnstileSiteverify'

const now = () => Date.parse('2026-12-04T12:00:00Z')
const policy = { secret: 'synthetic-secret', hostname: 'client.example.invalid', action: 'guest_booking' as const }
const token = 'synthetic-token'
const valid = { success: true, hostname: policy.hostname, action: policy.action, challenge_ts: '2026-12-04T11:59:00Z' }
const provider = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () =>
  new Response(JSON.stringify(body), { status }))

describe('server-only Turnstile Siteverify adapter', () => {
  it('posts a token to the fixed provider endpoint and validates trusted context', async () => {
    const call = provider(valid)
    expect(await verifyTurnstile(token, policy, call, now)).toEqual({ allowed: true })
    expect(call).toHaveBeenCalledTimes(1)
    const [url, init] = call.mock.calls[0]!
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify')
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('error')
    expect(JSON.parse(String(init?.body))).toEqual({ secret: policy.secret, response: token })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([undefined, null, '', ' ', 'x'.repeat(2049), 42])('rejects malformed tokens without network calls', async value => {
    const call = provider(valid)
    expect(await verifyTurnstile(value, policy, call, now)).toEqual({ allowed: false, code: 'INVALID_TOKEN' })
    expect(call).not.toHaveBeenCalled()
  })

  it.each([{ secret: '' }, { hostname: '' }])('rejects incomplete trusted configuration', async invalid => {
    const call = provider(valid)
    expect(await verifyTurnstile(token, { ...policy, ...invalid }, call, now)).toEqual({ allowed: false, code: 'MISCONFIGURED' })
    expect(call).not.toHaveBeenCalled()
  })

  it.each([{ success: false }, { success: 'true' }, { success: false, 'error-codes': ['timeout-or-duplicate'] }])('rejects unsuccessful and replayed tokens', async body => {
    expect(await verifyTurnstile(token, policy, provider(body), now)).toEqual({ allowed: false, code: 'INVALID_TOKEN' })
  })

  it.each([{ hostname: 'other.example.invalid' }, { action: 'email_otp' }, { hostname: undefined }])('rejects wrong or absent provider context', async context => {
    expect(await verifyTurnstile(token, policy, provider({ ...valid, ...context }), now)).toEqual({ allowed: false, code: 'CONTEXT_MISMATCH' })
  })

  it.each(['2026-12-04T11:54:59Z', '2026-12-04T12:00:31Z', 'invalid', undefined])('rejects expired, future or malformed challenge times', async challenge_ts => {
    expect(await verifyTurnstile(token, policy, provider({ ...valid, challenge_ts }), now)).toEqual({ allowed: false, code: 'INVALID_TOKEN' })
  })

  it('fails closed on provider failure, invalid JSON, timeout and malformed bodies', async () => {
    const calls = [
      provider(valid, 503), provider(null), provider([]),
      vi.fn<typeof fetch>(async () => new Response('not JSON')),
      vi.fn<typeof fetch>(async () => { throw new Error('sensitive provider error') }),
      vi.fn<typeof fetch>(async () => { throw new DOMException('timeout', 'TimeoutError') }),
    ]
    for (const call of calls) {
      expect(await verifyTurnstile(token, policy, call, now)).toEqual({ allowed: false, code: 'PROVIDER_UNAVAILABLE' })
    }
  })
})

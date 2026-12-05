import { describe, expect, it, vi } from 'vitest'
import { bookingAccountKey, guardBookingIntake, type IntakeDependencies } from '../../supabase/functions/_shared/bookingIntakeGuard'

const actor = { id: '11111111-1111-4111-8111-111111111111', email: 'verified@example.invalid', emailVerified: true, isStaff: false }
const secret = 'synthetic-key-for-tests-only-32-bytes-min'
const input = { payload: { client_name: 'Test', client_email: 'untrusted@example.invalid' }, turnstileToken: 'synthetic' }
const auth = 'Bearer synthetic-jwt'
function deps(): IntakeDependencies {
  return {
    verifySession: vi.fn(async () => actor),
    consumeAccountLimit: vi.fn(async () => true),
    captcha: { secret: 'synthetic', hostname: 'client.example.invalid' },
    hmacSecret: secret,
    providerFetch: vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      success: true, hostname: 'client.example.invalid', action: 'guest_booking', challenge_ts: new Date().toISOString(),
    }))),
  }
}
describe('review-only booking intake guard', () => {
  it('binds verified actor and email rather than browser values', async () => {
    const d = deps()
    expect(await guardBookingIntake(input, auth, d)).toMatchObject({
      allowed: true, actor: { id: actor.id, email: actor.email }, payload: { client_email: actor.email },
    })
    expect(d.verifySession).toHaveBeenCalledWith('synthetic-jwt')
    expect(d.consumeAccountLimit).toHaveBeenCalledWith(await bookingAccountKey(actor.id, secret))
  })
  it('derives deterministic domain-separated keys without exposing actor identity', async () => {
    const key = await bookingAccountKey(actor.id, secret)
    expect(key).toMatch(/^[0-9a-f]{64}$/)
    expect(key).toBe(await bookingAccountKey(actor.id, secret))
    expect(key).not.toBe(await bookingAccountKey('22222222-2222-4222-8222-222222222222', secret))
    expect(key).not.toBe(await bookingAccountKey(actor.id, secret + 'rotated'))
    await expect(bookingAccountKey(actor.id, 'short')).rejects.toThrow()
  })
  it.each([null, 'invalid', 'Bearer '])('holds guest and malformed auth', async header => {
    const d = deps()
    expect(await guardBookingIntake(input, header, d)).toEqual({ allowed: false, code: 'AUTH_REQUIRED' })
    expect(d.consumeAccountLimit).not.toHaveBeenCalled()
  })
  it.each([{ user_id: actor.id }, { requester_auth_uid: actor.id }, { client_id: actor.id }])('rejects browser-supplied identity fields', async extra => {
    const d = deps()
    expect(await guardBookingIntake({ ...input, payload: { ...input.payload, ...extra } }, auth, d)).toEqual({ allowed: false, code: 'INVALID_REQUEST' })
    expect(d.verifySession).not.toHaveBeenCalled()
  })
  it.each([{ isStaff: true }, { emailVerified: false }])('denies staff or unverified email', async change => {
    const d = { ...deps(), verifySession: async () => ({ ...actor, ...change }) }
    expect(await guardBookingIntake(input, auth, d)).toEqual({ allowed: false, code: 'FORBIDDEN' })
    expect(d.consumeAccountLimit).not.toHaveBeenCalled()
  })
  it('denies invalid session without falling back to guest', async () => {
    const d = { ...deps(), verifySession: async () => null }
    expect(await guardBookingIntake(input, auth, d)).toEqual({ allowed: false, code: 'AUTH_REQUIRED' })
  })
  it('denies rate exhaustion before contacting provider', async () => {
    const d = { ...deps(), consumeAccountLimit: async () => false }
    expect(await guardBookingIntake(input, auth, d)).toEqual({ allowed: false, code: 'RATE_LIMITED' })
    expect(d.providerFetch).not.toHaveBeenCalled()
  })
  it('denies provider failure and database failure', async () => {
    const d = { ...deps(), providerFetch: vi.fn<typeof fetch>(async () => new Response('{}', { status: 503 })) }
    expect(await guardBookingIntake(input, auth, d)).toEqual({ allowed: false, code: 'CHALLENGE_FAILED' })
    expect(await guardBookingIntake(input, auth, { ...deps(), consumeAccountLimit: async () => { throw new Error('db down') } })).toEqual({ allowed: false, code: 'UNAVAILABLE' })
  })
})

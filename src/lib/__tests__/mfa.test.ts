import { describe, expect, it } from 'vitest'
import { hasFreshTotp, MFA_TRUST_WINDOW_SECONDS } from '../mfa'

describe('hasFreshTotp', () => {
  const now = 2_000_000_000

  it('accepts a timestamped TOTP verification for exactly 30 days', () => {
    expect(hasFreshTotp([{ method: 'totp', timestamp: now - MFA_TRUST_WINDOW_SECONDS }], now)).toBe(true)
    expect(hasFreshTotp([{ method: 'mfa/totp', timestamp: now - 60 }], now)).toBe(true)
  })

  it('refuses an expired, future, missing or string-only method', () => {
    expect(hasFreshTotp([{ method: 'totp', timestamp: now - MFA_TRUST_WINDOW_SECONDS - 1 }], now)).toBe(false)
    expect(hasFreshTotp([{ method: 'totp', timestamp: now + 1 }], now)).toBe(false)
    expect(hasFreshTotp(['totp'], now)).toBe(false)
    expect(hasFreshTotp(undefined, now)).toBe(false)
  })

  it('does not mistake a password method for the second factor', () => {
    expect(hasFreshTotp([{ method: 'password', timestamp: now }], now)).toBe(false)
  })
})

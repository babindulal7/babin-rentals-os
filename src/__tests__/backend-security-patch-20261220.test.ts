// RULING 2026-12-20 (backend security patch, fixes 3 and 4): regression tests for
// the Edge Function guards and the config contract. No network, no provider call.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { constantTimeEqual, isServiceBearer } from '../../supabase/functions/_shared/notificationGuards'
import { corsHeadersFor, parseAllowedOrigins } from '../../supabase/functions/_shared/cors'
import { handlePushDispatchHold } from '../../supabase/functions/_shared/pushDispatchHold'

const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8')

describe('constant-time secret comparison (fix 4)', () => {
  it('matches only identical strings', () => {
    expect(constantTimeEqual('synthetic-key-abc', 'synthetic-key-abc')).toBe(true)
    expect(constantTimeEqual('synthetic-key-abc', 'synthetic-key-abd')).toBe(false)
    expect(constantTimeEqual('synthetic-key-abc', 'synthetic-key-abc-extra')).toBe(false)
    expect(constantTimeEqual('', '')).toBe(true)
    expect(constantTimeEqual('', 'x')).toBe(false)
  })

  it('rejects a differing first byte and a differing last byte alike', () => {
    expect(constantTimeEqual('Xynthetic-key', 'synthetic-key')).toBe(false)
    expect(constantTimeEqual('synthetic-kex', 'synthetic-key')).toBe(false)
  })

  it('is used by the service bearer check', () => {
    expect(isServiceBearer('Bearer synthetic-service', 'synthetic-service')).toBe(true)
    expect(isServiceBearer('Bearer synthetic-servicf', 'synthetic-service')).toBe(false)
    expect(isServiceBearer('Bearer synthetic-service-', 'synthetic-service')).toBe(false)
  })

  it('no longer compares the service key with a plain === in the guard source', () => {
    const guard = read('supabase/functions/_shared/notificationGuards.ts')
    expect(guard).toContain('constantTimeEqual(presented, serviceKey)')
    expect(guard).not.toMatch(/===\s*serviceKey/)
  })
})

describe('origin allow-list for staff-facing functions (fix 4)', () => {
  it('parses a comma-separated secret, trimming blanks', () => {
    expect(parseAllowedOrigins(' https://ops.example.test , https://app.example.test,, ')).toEqual([
      'https://ops.example.test',
      'https://app.example.test',
    ])
    expect(parseAllowedOrigins('')).toEqual([])
    expect(parseAllowedOrigins(undefined)).toEqual([])
    expect(parseAllowedOrigins(null)).toEqual([])
  })

  it('echoes only an origin that is on the list', () => {
    const allowed = ['https://ops.example.test']
    const granted = corsHeadersFor('https://ops.example.test', allowed)
    expect(granted['Access-Control-Allow-Origin']).toBe('https://ops.example.test')
    expect(granted['Vary']).toBe('Origin')
  })

  it('sends no allow-origin header for an unlisted origin, a missing origin, or an empty list', () => {
    const allowed = ['https://ops.example.test']
    expect(corsHeadersFor('https://evil.example.test', allowed)).not.toHaveProperty('Access-Control-Allow-Origin')
    expect(corsHeadersFor(null, allowed)).not.toHaveProperty('Access-Control-Allow-Origin')
    expect(corsHeadersFor('https://ops.example.test', [])).not.toHaveProperty('Access-Control-Allow-Origin')
  })

  it('never returns a wildcard origin', () => {
    for (const origin of [null, 'https://ops.example.test', '*']) {
      expect(corsHeadersFor(origin, ['https://ops.example.test'])['Access-Control-Allow-Origin']).not.toBe('*')
    }
  })

  it('does not reflect a listed-looking origin with a different scheme or port', () => {
    const allowed = ['https://ops.example.test']
    expect(corsHeadersFor('http://ops.example.test', allowed)).not.toHaveProperty('Access-Control-Allow-Origin')
    expect(corsHeadersFor('https://ops.example.test:8443', allowed)).not.toHaveProperty('Access-Control-Allow-Origin')
  })

  it('the push hold handler answers an allowed origin and withholds an unlisted one', async () => {
    const serviceKey = 'synthetic-service-key'
    const allowed = ['https://ops.example.test']
    const withOrigin = (origin: string) => new Request('https://functions.example.test/push-send', {
      method: 'OPTIONS',
      headers: { Origin: origin },
    })
    const ok = await handlePushDispatchHold(withOrigin('https://ops.example.test'), serviceKey, allowed)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://ops.example.test')
    const denied = await handlePushDispatchHold(withOrigin('https://evil.example.test'), serviceKey, allowed)
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('the push hold handler with no allow-list exposes no cross-origin response', async () => {
    const res = await handlePushDispatchHold(new Request('https://functions.example.test/push-send', {
      method: 'OPTIONS',
      headers: { Origin: 'https://ops.example.test' },
    }), 'synthetic-service-key')
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})

describe('unsubscribe split out of send-email (fix 3)', () => {
  it('send-email no longer carries the unauthenticated unsubscribe branch', () => {
    const src = read('supabase/functions/send-email/index.ts')
    expect(src).not.toContain("action === 'unsubscribe'")
    expect(src).not.toContain('process_client_unsubscribe')
    expect(src).not.toContain('isUnsubscribe')
    expect(src).not.toContain("'Access-Control-Allow-Origin': '*'")
    expect(src).toContain("requestCorsHeaders(req, Deno.env.get('ALLOWED_ORIGINS'))")
  })

  it('client-unsubscribe calls the same RPC with the service client and never returns the raw database message', () => {
    const src = read('supabase/functions/client-unsubscribe/index.ts')
    expect(src).toContain("adminClient.rpc('process_client_unsubscribe'")
    expect(src).toContain("p_raw_token: token.trim()")
    expect(src).toContain("'Unsubscribe request unavailable'")
    expect(src).not.toMatch(/json\(\s*\{\s*error:\s*error\.message/)
  })

  it('the in-app unsubscribe action invokes client-unsubscribe, not send-email', () => {
    const src = read('src/actions/marketing/offerCampaigns.ts')
    expect(src).toContain("supabase.functions.invoke('client-unsubscribe'")
    expect(src).not.toContain("invoke('send-email'")
  })
})

describe('Edge Functions stop returning raw error text (fix 4)', () => {
  it('rider-link returns a fixed message for non-refusal RPC errors and the catch-all', () => {
    const src = read('supabase/functions/rider-link/index.ts')
    expect(src).not.toContain('JSON.stringify({ error: error.message })')
    expect(src).not.toContain('JSON.stringify({ error: message })')
    expect(src).toContain('This request could not be completed. Please try again or contact the office.')
  })

  it('calendar-feed never sends the database message as the response body', () => {
    const src = read('supabase/functions/calendar-feed/index.ts')
    expect(src).not.toMatch(/new Response\(\s*error\.message/)
    expect(src).not.toMatch(/new Response\(\s*message,/)
    expect(src).toContain('Calendar feed not found.')
  })
})

describe('verify_jwt and CORS are stated per function (fixes 3 and 4)', () => {
  const config = read('supabase/config.toml')
  const block = (name: string) => {
    const start = config.indexOf(`[functions.${name}]`)
    expect(start, `missing [functions.${name}]`).toBeGreaterThan(-1)
    const rest = config.slice(start + `[functions.${name}]`.length)
    const next = rest.search(/\n\[/)
    return next === -1 ? rest : rest.slice(0, next)
  }

  it.each(['client-unsubscribe', 'calendar-feed', 'rider-link', 'pay-init', 'pay-verify'])('%s is deployed with verify_jwt = false', name => {
    expect(block(name)).toMatch(/verify_jwt\s*=\s*false/)
  })

  it.each(['send-email', 'morning-digest', 'push-send'])('%s keeps verify_jwt = true', name => {
    expect(block(name)).toMatch(/verify_jwt\s*=\s*true/)
  })

  it('calendar-feed and rider-link keep their own token checks once verify_jwt is off', () => {
    expect(read('supabase/functions/calendar-feed/index.ts')).toContain('get_calendar_feed')
    expect(read('supabase/functions/rider-link/index.ts')).toContain('tokenHash')
  })
})

describe('local auth and MFA config (fix 5)', () => {
  const config = read('supabase/config.toml')
  const section = (header: string) => {
    const start = config.indexOf(header)
    expect(start, `missing ${header}`).toBeGreaterThan(-1)
    const rest = config.slice(start + header.length)
    const next = rest.search(/\n\[/)
    return next === -1 ? rest : rest.slice(0, next)
  }

  // OWNER DECISION 24 Dec 2026 (O-78): minimum 8 characters with uppercase, lowercase, digits and
  // symbols. Supersedes R-1222.19 (letters and digits), R-1222.11 (12) and R-1222.18 (four classes).
  it('minimum password length is 8, the length in docs/PERMISSIONS.md (OWNER DECISION 24 Dec 2026, O-78)', () => {
    expect(section('\n[auth]\n')).toMatch(/^minimum_password_length\s*=\s*8\s*$/m)
    expect(read('docs/PERMISSIONS.md')).toContain('8 chars minimum with uppercase letters, lowercase letters, digits and symbols')
    expect(read('docs/PERMISSIONS.md')).not.toContain('(12 chars')
  })

  it('passwords need upper and lower case, digits and symbols, minimum 8 (OWNER DECISION 24 Dec 2026, O-78)', () => {
    expect(section('\n[auth]\n')).toMatch(/^password_requirements\s*=\s*"lower_upper_letters_digits_symbols"\s*$/m)
    expect(section('\n[auth]\n')).toMatch(/^minimum_password_length\s*=\s*8\s*$/m)
  })

  it('email confirmation is on for the local stack', () => {
    expect(section('\n[auth.email]\n')).toMatch(/^enable_confirmations\s*=\s*true\s*$/m)
  })

  it('TOTP enrolment and verification are on, and the AAL2 gate is not armed in config', () => {
    expect(section('\n[auth.mfa.totp]\n')).toMatch(/^enroll_enabled\s*=\s*true\s*$/m)
    expect(section('\n[auth.mfa.totp]\n')).toMatch(/^verify_enabled\s*=\s*true\s*$/m)
    expect(config).not.toMatch(/^\s*twoStepAuthRequired\s*=/m)
  })
})

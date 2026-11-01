// @vitest-environment jsdom
/**
 * R3 / R4 (RULINGS-2026-11-01): the rider token is minted by the Edge Function, and a refused
 * link gets one generic answer.
 *
 * - `token.ts` is the pure half of the function, imported straight from supabase/functions.
 * - The client half is run with IS_MOCK = false and a stubbed `functions.invoke`, to prove the
 *   browser sends no token or hash of its own and never reaches `supabase.rpc`.
 * - `index.ts` runs under Deno and cannot be imported here, so its two promises are pinned by
 *   reading the source, as other suites do for SQL.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RIDER_LINK_INVALID_MESSAGE as EDGE_INVALID_MESSAGE,
  RIDER_TOKEN_BYTES,
  generateRiderToken,
  sha256Hex,
} from '../../../../supabase/functions/rider-link/token'

const invoke = vi.fn()
const rpc = vi.fn()

vi.mock('../../supabase', () => ({
  IS_MOCK: false,
  supabase: {
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    rpc: (...args: unknown[]) => rpc(...args),
    from: vi.fn(),
  },
}))

import {
  RIDER_LINK_INVALID_MESSAGE,
  createRiderLink,
  fetchRiderJobByToken,
  riderCompleteJobDelivery,
  riderMarkJobPickedUp,
} from '../riderLink'

const edgeSource = readFileSync(
  resolve(__dirname, '../../../../supabase/functions/rider-link/index.ts'),
  'utf8',
)

/** A non-2xx answer the way supabase-js hands it back: `error.context` is the Response. */
function httpError(status: number, body: unknown) {
  return {
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify(body), { status }),
  }
}

describe('Edge Function token minting (R3)', () => {
  it('mints a 128-bit lowercase-hex token from the CSPRNG', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const t = generateRiderToken()
      expect(t).toMatch(/^[0-9a-f]{32}$/)
      expect(t).toHaveLength(RIDER_TOKEN_BYTES * 2)
      seen.add(t)
    }
    expect(seen.size).toBe(200)
  })

  it('draws from crypto.getRandomValues and refuses to fall back to Math.random', () => {
    const getRandomValues = vi.spyOn(crypto, 'getRandomValues')
    const math = vi.spyOn(Math, 'random')
    generateRiderToken()
    expect(getRandomValues).toHaveBeenCalledTimes(1)
    expect(math).not.toHaveBeenCalled()
    getRandomValues.mockRestore()
    math.mockRestore()
  })

  it('throws when the runtime has no CSPRNG instead of minting a weak token', () => {
    vi.stubGlobal('crypto', {})
    try {
      expect(() => generateRiderToken()).toThrow(/secure random/i)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('hashes with SHA-256 (known vector), 64 hex chars — what char_length(token_hash) = 64 requires', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('the function source mints the token itself and never accepts one from the caller on create', () => {
    expect(edgeSource).toMatch(/generateRiderToken\(\)/)
    const createBlock = edgeSource.slice(
      edgeSource.indexOf('async function createLink'),
      edgeSource.indexOf('Deno.serve'),
    )
    // Only the job and the rider's details are read from the request body — never a token or hash.
    expect(createBlock).toMatch(/const \{ job_id, rider_name, rider_phone \} = body/)
    expect(createBlock).not.toMatch(/body\.token|body\.p_token_hash|body\.token_hash/)
    expect(createBlock).not.toMatch(/console\.\w+\([^)]*(rawToken|tokenHash)/)
  })
})

describe('generic refusal for unusable links (R4)', () => {
  it('the function source never returns the database message on a rider action', () => {
    const serve = edgeSource.slice(edgeSource.indexOf('Deno.serve'))
    // A message may be logged, but must never be placed in a response body.
    expect(serve).not.toMatch(/json\([^)]*(error|err)\.message/)
    expect(serve).not.toMatch(/\b410\b/)
    expect(serve.match(/refuseLink\(/g)).toHaveLength(3) // get_job, pickup, deliver
    const refuse = edgeSource.slice(edgeSource.indexOf('function refuseLink'), edgeSource.indexOf('function isUuid'))
    expect(refuse).toContain('json(404, { error: RIDER_LINK_INVALID_MESSAGE })')
    expect(edgeSource).toContain('RIDER_LINK_INVALID_MESSAGE')
  })

  it('client and function use the same wording', () => {
    expect(RIDER_LINK_INVALID_MESSAGE).toBe(EDGE_INVALID_MESSAGE)
  })
})

describe('browser client against the Edge Function (R3 / R4)', () => {
  beforeEach(() => {
    invoke.mockReset()
    rpc.mockReset()
  })

  it('create sends no token and no hash, never calls rpc, and returns the server-minted token once', async () => {
    invoke.mockResolvedValue({
      data: { success: true, link_id: 'link-1', token: 'a'.repeat(32), expires_at: '2026-11-02T00:00:00.000Z' },
      error: null,
    })
    const out = await createRiderLink('job-1', ' Ram Rider ', ' 9801234567 ', 'Coordinator')

    expect(invoke).toHaveBeenCalledTimes(1)
    const [fn, opts] = invoke.mock.calls[0] as [string, { body: Record<string, unknown> }]
    expect(fn).toBe('rider-link')
    expect(opts.body).toEqual({
      action: 'create',
      job_id: 'job-1',
      rider_name: 'Ram Rider',
      rider_phone: '9801234567',
    })
    expect(Object.keys(opts.body)).not.toContain('token')
    expect(Object.keys(opts.body)).not.toContain('p_token_hash')
    expect(rpc).not.toHaveBeenCalled()
    expect(out.rawToken).toBe('a'.repeat(32))
    expect(out.linkId).toBe('link-1')
    expect(out.linkUrl).toContain(`/rider/${'a'.repeat(32)}`)
    expect(out.expiresAt).toBe('2026-11-02T00:00:00.000Z')
  })

  it('create surfaces the staff-facing refusal from the function (role / branch)', async () => {
    invoke.mockResolvedValue({ data: null, error: httpError(403, { error: 'Branch access denied' }) })
    await expect(createRiderLink('job-1', 'Ram Rider', '9801234567', 'Coordinator')).rejects.toThrow(
      'Branch access denied',
    )
    expect(rpc).not.toHaveBeenCalled()
  })

  it('create still refuses a role that may not issue links before any network call', async () => {
    await expect(createRiderLink('job-1', 'Ram Rider', '9801234567', 'Client')).rejects.toThrow(
      'Your role is not authorized to create rider links.',
    )
    expect(invoke).not.toHaveBeenCalled()
  })

  it.each([
    ['fetch', () => fetchRiderJobByToken('tok')],
    ['pickup', () => riderMarkJobPickedUp('tok')],
    ['deliver', () => riderCompleteJobDelivery('tok', 'Suman Receiver')],
  ])('%s: a refused link shows the one generic message and never falls back to rpc', async (_name, call) => {
    invoke.mockResolvedValue({ data: null, error: httpError(404, { error: RIDER_LINK_INVALID_MESSAGE }) })
    await expect(call()).rejects.toThrow(RIDER_LINK_INVALID_MESSAGE)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('an unreadable transport error still shows the generic message, not transport wording', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request to the Edge Function' } })
    await expect(fetchRiderJobByToken('tok')).rejects.toThrow(RIDER_LINK_INVALID_MESSAGE)
  })

  it('a thrown-away fetch with a missing token is still refused locally', async () => {
    await expect(fetchRiderJobByToken('   ')).rejects.toThrow('A valid rider delivery token is required.')
    expect(invoke).not.toHaveBeenCalled()
  })
})
